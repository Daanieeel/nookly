import { afterEach, describe, expect, it } from "bun:test";
import { HOOK_TIMEOUT, PASSWORD, type TestServer, startServer } from "./helpers.ts";
import { v2Account } from "./v2-helpers.ts";
import { LOG_OP, ROLE } from "../src/v2/envelope.ts";
import { uuidBytes } from "../src/v2/service.ts";

/// What deleting an account does to the encrypted datasets it is in (FINDINGS 24, T7): the
/// server ends the account's access and says so, it never signs a removal of its own.

let server: TestServer | null = null;
afterEach(async () => {
  await server?.stop();
  server = null;
}, HOOK_TIMEOUT);

const start = async () => {
  server = await startServer({ E2EE: "true" });
  return server;
};

const failure = async (promise: PromiseLike<unknown>) => {
  try {
    await promise;
    return null;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
};

describe("deleting an account", () => {
  it("can't remove a user that carries a dataset: nothing cascades into Space data", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    await ada.create("space");
    expect(await failure(s.sql`DELETE FROM users WHERE id = ${ada.userId}`)).toContain(
      "violates foreign key",
    );
    const [{ count }] = await s.sql<
      { count: number }[]
    >`SELECT count(*)::int AS count FROM datasets`;
    expect(count).toBe(1);
  });

  it("takes the datasets only that account was in along with it", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const id = await ada.create("space");
    await ada.pushOne(ada.cell(id));
    await ada.create("personal");
    await ada.json("/v2/account/e2ee", { state: "on" });
    const api = s.client();
    await api.signIn("ada", PASSWORD, { name: "Mac", platform: "macos" });
    await api.deleteAccount(PASSWORD);
    for (const table of [
      "datasets",
      "records_v2",
      "membership_log",
      "chain_v2",
      "account_e2ee_on",
    ]) {
      const [{ count }] = await s.sql.unsafe<{ count: number }[]>(
        `SELECT count(*)::int AS count FROM ${table}`,
      );
      expect(count, table).toBe(0);
    }
  });

  it("is refused for the last owner of a Space others are in, and nothing is lost", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const bob = await v2Account(s, "bob");
    const id = await ada.create("space");
    await ada.add(id, bob, "editor");
    const api = s.client();
    await api.signIn("ada", PASSWORD, { name: "Mac", platform: "macos" });
    expect(await failure(api.deleteAccount(PASSWORD))).toContain("last owner of a Space");
    expect((await ada.hello()).datasets).toHaveLength(1);
  });

  it("ends the access of a member who goes, keeps their writes, and leaves the removal to an owner", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const bob = await v2Account(s, "bob");
    const id = await ada.create("space");
    await ada.add(id, bob, "owner");
    await ada.pushOne(ada.cell(id, { logSeq: 2 }));
    const api = s.client();
    await api.signIn("ada", PASSWORD, { name: "Mac", platform: "macos" });
    await api.deleteAccount(PASSWORD);

    const [dataset] = (await bob.hello()).datasets;
    expect(dataset.notices.map((n) => n.kind)).toEqual(["account-deleted"]);
    expect(dataset.seq).toBe(1);
    // The server wrote no log entry about it: an owner's device signs that.
    const log = await bob.json<{ entries: { seq: number }[] }>("/v2/datasets/log/read", {
      dataset: id,
      after: 0,
    });
    expect(log.entries.map((e) => e.seq)).toEqual([1, 2]);
    const [{ quota }] = await s.sql<{ quota: string }[]>`
      SELECT quota_account_id AS quota FROM datasets WHERE id = ${id}`;
    expect(quota).toBe(bob.userId);
    const removal = await bob.appendRaw(id, {
      op: LOG_OP.remove,
      subject: uuidBytes(ada.userId),
      role: ROLE.viewer,
    });
    expect(removal.status).toBe(200);
  });
});
