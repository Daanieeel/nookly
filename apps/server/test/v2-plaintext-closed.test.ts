import { ApiRequestError } from "@nookly/shared/api";
import { afterEach, describe, expect, it } from "bun:test";
import {
  DESKTOP,
  HOOK_TIMEOUT,
  MemoryTokens,
  PASSWORD,
  type TestServer,
  addPage,
  addTask,
  device,
  startServer,
  syncOnce,
  titleOf,
} from "./helpers.ts";
import { V2Device } from "./v2-helpers.ts";

/// FINDINGS T9: once an account is `on`, nothing plaintext is written for it again, whatever
/// the server's own `e2ee` switch says, and there is no way back.

let server: TestServer | null = null;
afterEach(async () => {
  await server?.stop();
  server = null;
}, HOOK_TIMEOUT);

async function person(s: TestServer, username: string) {
  const tokens = new MemoryTokens();
  const api = s.client(tokens);
  const user = await api.signUp({ username, password: PASSWORD }, DESKTOP);
  if (!tokens.token) throw new Error("no session token");
  return { api, user, v2: new V2Device(s, tokens.token, user.id) };
}

const code = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return null;
  } catch (error) {
    if (error instanceof ApiRequestError) return error.code;
    throw error;
  }
};

describe("an account that turned encryption on", () => {
  it("is asked for a personal dataset first, and only ever turns on", async () => {
    server = await startServer({ E2EE: "true" });
    const ada = await person(server, "ada");
    const early = await ada.v2.request("/v2/account/e2ee", { state: "on" });
    expect(early.status).toBe(409);
    expect((await ada.v2.hello()).account).toEqual({ e2ee: "off" });
    await ada.v2.create("personal");
    const first = await ada.v2.request("/v2/account/e2ee", { state: "on" });
    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ e2ee: "on" });
    expect((await ada.v2.request("/v2/account/e2ee", { state: "on" })).status).toBe(200);
    expect((await ada.v2.request("/v2/account/e2ee", { state: "off" })).status).toBe(422);
    expect((await ada.v2.hello()).account).toEqual({ e2ee: "on" });
  });

  it("is never written to in plaintext again, but can still read", async () => {
    server = await startServer({ E2EE: "true" });
    const ada = await person(server, "ada");
    const phone = device(ada.api);
    await phone.engine.enable();
    addTask(phone, "t1", "Before");
    await syncOnce(phone);
    await ada.v2.create("personal");
    await ada.v2.json("/v2/account/e2ee", { state: "on" });

    addTask(phone, "t2", "After", 2);
    expect(await code(syncOnce(phone))).toBe("e2ee_on");
    const bytes = new Uint8Array([1, 2, 3]);
    const sha = new Bun.CryptoHasher("sha256").update(bytes).digest("hex");
    const upload = await fetch(`${server.baseUrl}/v1/blobs/${sha}`, {
      method: "PUT",
      headers: { authorization: `Bearer ${ada.v2.token}`, "content-type": "application/pdf" },
      body: new Blob([bytes]),
    });
    expect(upload.status).toBe(403);
    expect((await upload.json()).error).toBe("e2ee_on");
    expect(await code(ada.api.share("t1", "bob@example.com", "viewer").then(() => null))).toBe(
      "e2ee_on",
    );
    // What was stored stays readable, to every device.
    const other = device(server.client());
    await other.api.signIn("ada", PASSWORD, DESKTOP);
    await other.engine.enable();
    const pull = await other.api.syncTransport().pull({ cursors: await other.engine.cursors() });
    await other.engine.apply(pull.datasets);
    expect(titleOf(other, "t1")).toBe("Before");
    expect(titleOf(other, "t2")).toBeNull();
  });

  it("stays closed when the server's own switch is off, and the switch can't open it", async () => {
    server = await startServer({ E2EE: "true" });
    const ada = await person(server, "ada");
    await ada.v2.create("personal");
    await ada.v2.json("/v2/account/e2ee", { state: "on" });
    await server.stop();
    server = await startServer({ E2EE: "false" }, { reset: false });
    const phone = device(server.client());
    await phone.api.signIn("ada", PASSWORD, DESKTOP);
    await phone.engine.enable();
    addTask(phone, "t1", "Sneaky");
    expect(await code(syncOnce(phone))).toBe("e2ee_on");
    const again = new V2Device(server, ada.v2.token, ada.user.id);
    expect((await again.request("/v2/account/e2ee", { state: "on" })).status).toBe(404);
    // Said even then, so a device can tell a server that forgot from one that never knew.
    expect((await again.hello()).account).toEqual({ e2ee: "on" });
  });

  it("keeps other people from writing plaintext into what it shared", async () => {
    server = await startServer({ E2EE: "true" });
    const ada = await person(server, "ada");
    const ben = await person(server, "ben");
    const adaDevice = device(ada.api);
    const benDevice = device(ben.api);
    await adaDevice.engine.enable();
    await benDevice.engine.enable();
    addPage(adaDevice, "p1", "Trip plan", ["Book flights"]);
    await syncOnce(adaDevice);
    const { share } = await ada.api.share("p1", "ben", "editor");
    await ben.api.acceptShare(share.id);
    await syncOnce(benDevice);
    expect(titleOf(benDevice, "p1")).toBe("Trip plan");

    await ada.v2.create("personal");
    await ada.v2.json("/v2/account/e2ee", { state: "on" });
    benDevice.driver.exec("UPDATE entities SET title = 'Ben was here' WHERE id = 'p1'");
    await syncOnce(benDevice);
    await syncOnce(adaDevice);
    expect(titleOf(adaDevice, "p1")).toBe("Trip plan");
  });
});
