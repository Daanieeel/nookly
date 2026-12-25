import { afterEach, describe, expect, it } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { CLASS, OP, encodeCell } from "../src/v2/envelope.ts";
import { HOOK_TIMEOUT, type TestServer, startServer } from "./helpers.ts";
import { v2Account } from "./v2-helpers.ts";

/// The server stores envelopes and answers for them; it neither logs a field of one nor
/// opens one (`collab-e2ee-plan/02-crypto-keys-envelope.md`, "Crypto agility and misc").

let server: TestServer | null = null;
afterEach(async () => {
  await server?.stop();
  server = null;
}, HOOK_TIMEOUT);

const forms = (bytes: Uint8Array) => [
  Buffer.from(bytes).toString("hex"),
  Buffer.from(bytes).toString("base64"),
  Buffer.from(bytes).toString("base64url"),
];

describe("logs", () => {
  it("never hold a field of an envelope, whatever the log level or the outcome", async () => {
    server = await startServer({ E2EE: "true", LOG_LEVEL: "debug" });
    const ada = await v2Account(server, "ada");
    const bob = await v2Account(server, "bob");
    const id = await ada.create("space");
    await ada.add(id, bob, "viewer");
    const good = ada.cell(id, { class: CLASS.content });
    const refused = bob.cell(id, { class: CLASS.content });
    const skewed = ada.cell(id, { clock: encodeClockAhead(ada.deviceId) });
    const broken = encodeCell(ada.cell(id)).slice(0, 40);
    await ada.push([good, skewed, broken]);
    await bob.push([refused]);
    await ada.pull({ [id]: 0 });
    await ada.hello();
    await bob.appendRaw(id, { op: 1, role: 1 });
    await ada.request("/v2/datasets/release", { dataset: id, rid: "00".repeat(16) });

    const secrets = [good, skewed, refused].flatMap((cell) => [
      cell.rid,
      cell.fid,
      cell.nonce,
      cell.ct,
      cell.sig,
      cell.scopeId,
      cell.clock,
      cell.deviceId,
      cell.dataset,
    ]);
    const text = server.logs.join("\n");
    expect(text).toContain("/v2/sync/push");
    for (const secret of secrets) {
      for (const form of forms(secret)) expect(text.includes(form), form).toBe(false);
    }
    expect(text).not.toContain(id);
  });
});

function encodeClockAhead(device: Uint8Array) {
  const clock = new Uint8Array(28);
  new DataView(clock.buffer).setBigUint64(0, BigInt(Date.now() + 3 * 24 * 3_600_000));
  clock.set(device, 12);
  return clock;
}

describe("what the server reads", () => {
  it("stores an envelope byte for byte and never touches its ciphertext", async () => {
    server = await startServer({ E2EE: "true" });
    const ada = await v2Account(server, "ada");
    const id = await ada.create("space");
    // A ciphertext that is nothing at all: if the server tried to open it, this would fail.
    const cell = ada.cell(id, { ct: new TextEncoder().encode("this is not a ciphertext") });
    expect((await ada.pushOne(cell)).status).toBe("applied");
    const [row] = await server.sql<{ envelope: Uint8Array }[]>`SELECT envelope FROM records_v2`;
    expect(Buffer.compare(row.envelope, encodeCell(cell))).toBe(0);
    const [pulled] = (await ada.pull({ [id]: 0 })).datasets;
    expect(Buffer.compare(pulled.records[0].envelope, encodeCell(cell))).toBe(0);
    // `CLASS` and `OP` are plaintext on purpose; the rest of what the server keeps is ids.
    const columns = await server.sql<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns WHERE table_name = 'records_v2'`;
    expect(columns.map((c) => c.column_name).sort()).toEqual(
      [
        "author_account",
        "bound_class",
        "clock",
        "ct_hash",
        "dataset_id",
        "envelope",
        "epoch",
        "fid",
        "op",
        "received_at",
        "rid",
        "scope_id",
        "seq",
      ].sort(),
    );
    expect([CLASS.content, OP.upsert]).toEqual([1, 1]);
  });

  it("has no code that opens a ciphertext or a signature", () => {
    const dir = join(import.meta.dir, "..", "src", "v2");
    for (const file of readdirSync(dir)) {
      const source = readFileSync(join(dir, file), "utf8");
      expect(source, file).not.toMatch(
        /createDecipher|createVerify|crypto\.subtle|sodium|chacha|xchacha|ed25519|verify\(|decrypt/i,
      );
    }
  });
});
