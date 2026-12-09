import { afterEach, describe, expect, it } from "bun:test";
import { randomBytes } from "node:crypto";
import { encodeCbor } from "../src/v2/cbor.ts";
import { CLASS, LOG_OP, OP, ROLE, encodeCell, encodeClock } from "../src/v2/envelope.ts";
import { uuidBytes } from "../src/v2/service.ts";
import { HOOK_TIMEOUT, type TestServer, startServer } from "./helpers.ts";
import { type V2Device, v2Account } from "./v2-helpers.ts";

let server: TestServer | null = null;
afterEach(async () => {
  await server?.stop();
  server = null;
}, HOOK_TIMEOUT);

async function start(env: Record<string, string> = {}) {
  server = await startServer({ E2EE: "true", ...env });
  return server;
}

/// A Space of `owner` with one member of each other role.
async function space(s: TestServer) {
  const owner = await v2Account(s, "olivia");
  const editor = await v2Account(s, "eddie");
  const commenter = await v2Account(s, "cora");
  const viewer = await v2Account(s, "vic");
  const id = await owner.create("space");
  await owner.add(id, editor, "editor");
  await owner.add(id, commenter, "commenter");
  await owner.add(id, viewer, "viewer");
  return { id, owner, editor, commenter, viewer };
}

const logSeqOf = async (d: V2Device, id: string) =>
  (await d.hello()).datasets.find((x) => x.dataset === id)?.logSeq ?? 0;

describe("the e2ee switch", () => {
  it("is off by default: hello says so and the rest of /v2 is not there", async () => {
    server = await startServer({ E2EE: "false" });
    const ada = await v2Account(server, "ada");
    const hello = await ada.hello();
    expect(hello.capabilities).toEqual({});
    expect(hello.datasets).toBeUndefined();
    for (const path of ["/v2/sync/push", "/v2/sync/pull", "/v2/datasets/create"]) {
      const response = await ada.request(path, {});
      expect(response.status).toBe(404);
      expect((await response.json()).error).toBe("not_found");
    }
  });

  it("says e2ee and the server generation when on", async () => {
    const s = await start({ SERVER_GENERATION: "restore-2" });
    const hello = await (await v2Account(s, "ada")).hello();
    expect(hello.capabilities).toEqual({ e2ee: 1 });
    expect(hello.generation).toBe("restore-2");
    expect(hello.datasets).toEqual([]);
  });

  it("needs a session", async () => {
    const s = await start();
    const response = await fetch(`${s.baseUrl}/v2/sync/hello`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(response.status).toBeGreaterThanOrEqual(401);
  });
});

describe("datasets", () => {
  it("creates one with its first log entry, and only one personal dataset per account", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const id = await ada.create("personal");
    const [state] = (await ada.hello()).datasets;
    expect(state).toMatchObject({ dataset: id, role: "owner", epoch: 0, seq: 0, logSeq: 0 });
    await expect(ada.create("personal")).rejects.toThrow("409");
  });

  it("refuses a first entry that doesn't make the creator its owner", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const bob = await v2Account(s, "bob");
    const { logEntry } = await import("./v2-helpers.ts");
    const id = crypto.randomUUID();
    const entry = logEntry({
      dataset: uuidBytes(id),
      seq: 1,
      prevHash: new Uint8Array(32),
      op: LOG_OP.add,
      subject: uuidBytes(bob.userId),
      role: ROLE.owner,
    });
    const response = await ada.request("/v2/datasets/create", {
      dataset: id,
      kind: "space",
      entry: Buffer.from(entry).toString("base64"),
    });
    expect(response.status).toBe(400);
  });
});

describe("push and pull", () => {
  it("stores envelopes as they came and hands them out with the server stamp", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const id = await ada.create("personal");
    const cell = ada.cell(id);
    const { encodeCell } = await import("../src/v2/envelope.ts");
    const sent = encodeCell(cell);
    expect(await ada.pushOne(sent)).toEqual({ status: "applied", seq: 1 });
    const pulled = await ada.pull({ [id]: 0 });
    expect(pulled.datasets).toHaveLength(1);
    const [record] = pulled.datasets[0].records;
    expect(record.seq).toBe(1);
    expect(record.author).toBe(ada.userId);
    expect(Buffer.compare(record.envelope, sent)).toBe(0);
    expect(pulled.datasets[0].cursor).toBe(1);
    // Nothing new: the dataset isn't answered at all.
    expect((await ada.pull({ [id]: 1 })).datasets).toEqual([]);
  });

  it("is idempotent, keeps the newest per cell, and keeps what lost or was replaced", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const id = await ada.create("personal");
    const now = Date.now();
    const at = (ms: number, ct: number) =>
      ada.cell(id, {
        rid: new Uint8Array(16).fill(1),
        fid: new Uint8Array(16).fill(2),
        clock: encodeClock(ms, 0, ada.deviceId),
        ct: new Uint8Array(32).fill(ct),
      });
    const first = at(now, 1);
    expect(await ada.pushOne(first)).toEqual({ status: "applied", seq: 1 });
    expect(await ada.pushOne(first)).toEqual({ status: "duplicate", seq: 1 });
    expect(await ada.pushOne(at(now - 1000, 3))).toEqual({ status: "superseded", seq: 1 });
    expect(await ada.pushOne(at(now, 4))).toEqual({ status: "rejected", reason: "clock-reuse" });
    expect(await ada.pushOne(at(now + 1000, 5))).toEqual({ status: "applied", seq: 2 });
    const history = await s.sql`SELECT reason FROM records_v2_history ORDER BY id`;
    expect(history.map((r) => r.reason)).toEqual(["older", "replaced"]);
    const pulled = await ada.pull({ [id]: 0 });
    expect(pulled.datasets[0].records.map((r) => r.seq)).toEqual([2]);
  });

  it("rekeys a cell only at the same clock, over the ciphertext it names", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const id = await ada.create("space");
    const { sha256 } = await import("../src/v2/envelope.ts");
    const cell = ada.cell(id);
    await ada.pushOne(cell);
    const rekey = { ...cell, op: OP.rekey, ct: new Uint8Array(48).fill(7) };
    expect(await ada.pushOne({ ...rekey, prevCtHash: new Uint8Array(32) })).toEqual({
      status: "rejected",
      reason: "rekey-mismatch",
    });
    expect(await ada.pushOne({ ...rekey, prevCtHash: sha256(cell.ct) })).toEqual({
      status: "applied",
      seq: 2,
    });
    const [kept] = await s.sql`SELECT reason FROM records_v2_history`;
    expect(kept.reason).toBe("rekeyed");
  });

  it("refuses a change for a dataset the account is not in, and a broken envelope", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const eve = await v2Account(s, "eve");
    const id = await ada.create("space");
    const results = await eve.push([eve.cell(id), Uint8Array.of(1, 2, 3)]);
    expect(results.results).toEqual([
      { status: "rejected", reason: "not-a-member" },
      { status: "rejected", reason: "invalid" },
    ]);
    const pulled = await eve.pull({ [id]: 0 });
    expect(pulled.removed).toEqual([{ dataset: id, reason: "not-a-member" }]);
  });

  it("holds pushes to the limits: 500 changes, 8 MiB, a readable body", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const id = await ada.create("space");
    const many = Array.from({ length: 501 }, () => ada.cell(id));
    await expect(ada.push(many)).rejects.toThrow("413");
    const big = Array.from({ length: 9 }, () => ada.cell(id, { ct: new Uint8Array(1024 * 1024) }));
    await expect(ada.push(big)).rejects.toThrow("413");
    const garbage = await ada.requestCbor("/v2/sync/push", Uint8Array.of(0xff));
    expect(garbage.status).toBe(400);
    const notAList = await ada.requestCbor("/v2/sync/push", encodeCbor(1));
    expect(notAList.status).toBe(400);
  });

  it("pages pulls at 500 cells, and answers at most 20 datasets", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const id = await ada.create("space");
    await ada.push(Array.from({ length: 500 }, () => ada.cell(id)));
    await ada.push(Array.from({ length: 20 }, () => ada.cell(id)));
    const first = await ada.pull({ [id]: 0 });
    expect(first.datasets[0].records).toHaveLength(500);
    expect(first.datasets[0].hasMore).toBe(true);
    const second = await ada.pull({ [id]: first.datasets[0].cursor });
    expect(second.datasets[0].records).toHaveLength(20);
    expect(second.datasets[0].hasMore).toBe(false);
    const cursors = Object.fromEntries(Array.from({ length: 21 }, () => [crypto.randomUUID(), 0]));
    expect((await ada.request("/v2/sync/pull", { cursors })).status).toBe(422);
  });

  it("counts the ciphertext a dataset holds, and what each author wrote", async () => {
    const s = await start();
    const { id, owner, editor } = await space(s);
    const a = owner.cell(id);
    const b = editor.cell(id);
    await owner.pushOne(a);
    await editor.pushOne(b);
    const [state] = (await owner.hello()).datasets;
    const { encodeCell } = await import("../src/v2/envelope.ts");
    expect(state.bytes).toBe(encodeCell(a).length + encodeCell(b).length);
    // The ciphertext an account carries is the sum over the datasets it pays for.
    expect((await owner.hello()).usage.bytes).toBe(state.bytes);
    expect((await editor.hello()).usage.bytes).toBe(0);
    const usage =
      await s.sql`SELECT account_id, changes FROM dataset_author_usage ORDER BY changes`;
    expect(usage.map((u) => u.account_id).sort()).toEqual([owner.userId, editor.userId].sort());
  });
});

describe("roles", () => {
  it("lets each role write only its classes", async () => {
    const s = await start();
    const { id, owner, editor, commenter, viewer } = await space(s);
    const logSeq = await logSeqOf(owner, id);
    const at = (d: V2Device, cls: number, op: number = OP.upsert) =>
      d.pushOne(
        d.cell(id, {
          class: cls,
          op,
          logSeq,
          scopeId: cls === CLASS.self ? uuidBytes(d.userId) : new Uint8Array(16).fill(1),
          fid: op === OP.tombstone ? new Uint8Array() : randomBytes(16),
        }),
      );
    expect((await at(viewer, CLASS.content)).reason).toBe("forbidden");
    expect((await at(viewer, CLASS.self)).status).toBe("applied");
    expect((await at(commenter, CLASS.comment)).status).toBe("applied");
    expect((await at(commenter, CLASS.content)).reason).toBe("forbidden");
    expect((await at(editor, CLASS.content)).status).toBe("applied");
    expect((await at(editor, CLASS.admin)).reason).toBe("forbidden");
    expect((await at(owner, CLASS.admin)).status).toBe("applied");
    expect((await at(owner, CLASS.overlay)).reason).toBe("forbidden");
  });

  it("lets an editor tombstone only rows that are all structure", async () => {
    const s = await start();
    const { id, owner, editor } = await space(s);
    const logSeq = await logSeqOf(owner, id);
    const relation = editor.cell(id, { class: CLASS.structure, logSeq });
    const note = editor.cell(id, { class: CLASS.content, logSeq });
    await editor.push([relation, note]);
    const tombstone = (rid: Uint8Array) =>
      editor.cell(id, {
        rid,
        class: CLASS.structure,
        op: OP.tombstone,
        fid: new Uint8Array(),
        logSeq,
      });
    expect((await editor.pushOne(tombstone(note.rid))).reason).toBe("forbidden");
    expect((await editor.pushOne(tombstone(relation.rid))).status).toBe("applied");
    // An unknown row has nothing to delete.
    expect((await editor.pushOne(tombstone(new Uint8Array(16).fill(5)))).reason).toBe("forbidden");
    // The owner purges anything.
    const purge = owner.cell(id, {
      rid: note.rid,
      class: CLASS.admin,
      op: OP.tombstone,
      fid: new Uint8Array(),
      logSeq,
    });
    expect((await owner.pushOne(purge)).status).toBe("applied");
  });
});

// FINDINGS 1: a member with write access must not be able to replace any cell.
describe("cell bindings", () => {
  it("keeps the class a cell was first written with", async () => {
    const s = await start();
    const { id, owner, editor, viewer } = await space(s);
    const logSeq = await logSeqOf(owner, id);
    const title = editor.cell(id, { class: CLASS.content, logSeq });
    await editor.pushOne(title);
    // A viewer may write `self`. Under the same ids it is a row of its own, kept under the
    // viewer's account: it can't replace someone's title, and receivers set it aside.
    const hostile = viewer.cell(id, {
      rid: title.rid,
      fid: title.fid,
      class: CLASS.self,
      scopeId: uuidBytes(viewer.userId),
      clock: encodeClock(Date.now() + 1000, 0, viewer.deviceId),
      logSeq,
    });
    expect((await viewer.pushOne(hostile)).status).toBe("applied");
    const pulled = await owner.pull({ [id]: 0 });
    const kept = pulled.datasets[0].records.find((r) => r.author === editor.userId);
    expect(Buffer.compare(kept?.envelope ?? new Uint8Array(), encodeCell(title))).toBe(0);
    // Another class on the title's own row is refused.
    const again = viewer.cell(id, {
      rid: title.rid,
      fid: title.fid,
      class: CLASS.comment,
      clock: encodeClock(Date.now() + 2000, 0, viewer.deviceId),
      logSeq,
    });
    expect((await viewer.pushOne(again)).reason).toBe("forbidden");
    const editorAgain = editor.cell(id, {
      rid: title.rid,
      fid: title.fid,
      class: CLASS.comment,
      clock: encodeClock(Date.now() + 2000, 0, editor.deviceId),
      logSeq,
    });
    expect((await editor.pushOne(editorAgain)).reason).toBe("class-mismatch");
  });

  it("keeps a row in the family it was first written in, on every field", async () => {
    const s = await start();
    const { id, owner, editor, commenter } = await space(s);
    const logSeq = await logSeqOf(owner, id);
    const comment = commenter.cell(id, { class: CLASS.comment, logSeq });
    await commenter.pushOne(comment);
    // Another field of the comment's row, written as content by an editor.
    const sneaky = editor.cell(id, { rid: comment.rid, class: CLASS.content, logSeq });
    expect((await editor.pushOne(sneaky)).reason).toBe("class-mismatch");
    // Items mix content, structure, space and admin cells in one row.
    const item = editor.cell(id, { class: CLASS.content, logSeq });
    await editor.pushOne(item);
    const moved = editor.cell(id, { rid: item.rid, class: CLASS.structure, logSeq });
    expect((await editor.pushOne(moved)).status).toBe("applied");
  });

  it("takes a profile row only from the account it is about", async () => {
    const s = await start();
    const { id, owner, viewer } = await space(s);
    const logSeq = await logSeqOf(owner, id);
    const mine = viewer.cell(id, { class: CLASS.self, scopeId: uuidBytes(viewer.userId), logSeq });
    expect((await viewer.pushOne(mine)).status).toBe("applied");
    const theirs = viewer.cell(id, { class: CLASS.self, scopeId: uuidBytes(owner.userId), logSeq });
    expect((await viewer.pushOne(theirs)).reason).toBe("forbidden");
  });

  it("lets nobody pre-empt a profile row by writing its row id first (T1)", async () => {
    const s = await start();
    const { id, owner, editor, viewer } = await space(s);
    const logSeq = await logSeqOf(owner, id);
    // Members all know the row ids, so the editor can write the viewer's profile row id
    // first, as itself and in another class.
    const rid = new Uint8Array(16).fill(77);
    const fid = new Uint8Array(16).fill(78);
    const pre = editor.cell(id, {
      class: CLASS.self,
      scopeId: uuidBytes(editor.userId),
      rid,
      fid,
      logSeq,
    });
    const squat = editor.cell(id, { class: CLASS.content, rid, fid, logSeq });
    expect((await editor.pushOne(pre)).status).toBe("applied");
    expect((await editor.pushOne(squat)).status).toBe("applied");
    // The viewer's own profile row is still theirs to write, and nothing replaced it.
    const mine = viewer.cell(id, {
      class: CLASS.self,
      scopeId: uuidBytes(viewer.userId),
      rid,
      fid,
      logSeq,
    });
    expect((await viewer.pushOne(mine)).status).toBe("applied");
    const again = viewer.cell(id, {
      class: CLASS.self,
      scopeId: uuidBytes(viewer.userId),
      rid,
      fid,
      logSeq,
    });
    expect((await viewer.pushOne(again)).status).toBe("applied");
    const [pulled] = (await owner.pull({ [id]: 0 })).datasets;
    const authors = pulled.records.map((r) => r.author).sort();
    expect(authors).toEqual([editor.userId, editor.userId, viewer.userId].sort());
    // The owner's own row of the same id is a third, separate one.
    const theirs = owner.cell(id, {
      class: CLASS.self,
      scopeId: uuidBytes(owner.userId),
      rid,
      fid,
      logSeq,
    });
    expect((await owner.pushOne(theirs)).status).toBe("applied");
  });

  it("takes no page updates or snapshots until the page relay exists", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const id = await ada.create("space");
    expect(
      (await ada.pushOne(ada.cell(id, { op: OP.yjsUpdate, fid: new Uint8Array() }))).reason,
    ).toBe("unsupported");
  });

  it("keeps a comment its author's, except for owners", async () => {
    const s = await start();
    const { id, owner, editor, commenter } = await space(s);
    const logSeq = await logSeqOf(owner, id);
    const comment = commenter.cell(id, { class: CLASS.comment, logSeq });
    await commenter.pushOne(comment);
    const later = (d: V2Device, n: number) =>
      d.cell(id, {
        rid: comment.rid,
        fid: comment.fid,
        class: CLASS.comment,
        clock: encodeClock(Date.now() + n, 0, d.deviceId),
        logSeq,
      });
    expect((await editor.pushOne(later(editor, 1000))).reason).toBe("not-author");
    expect((await commenter.pushOne(later(commenter, 2000))).status).toBe("applied");
    expect((await owner.pushOne(later(owner, 3000))).status).toBe("applied");
  });

  it("lets an owner release a binding", async () => {
    const s = await start();
    const { id, owner, commenter } = await space(s);
    const logSeq = await logSeqOf(owner, id);
    // A commenter claimed a row id first, as a comment.
    const claimed = commenter.cell(id, { class: CLASS.comment, logSeq });
    await commenter.pushOne(claimed);
    const real = owner.cell(id, {
      rid: claimed.rid,
      fid: claimed.fid,
      class: CLASS.content,
      clock: encodeClock(Date.now() + 1000, 0, owner.deviceId),
      logSeq,
    });
    expect((await owner.pushOne(real)).reason).toBe("class-mismatch");
    const rid = Buffer.from(claimed.rid).toString("hex");
    expect((await commenter.request("/v2/datasets/release", { dataset: id, rid })).status).toBe(
      403,
    );
    expect((await owner.request("/v2/datasets/release", { dataset: id, rid })).status).toBe(204);
    expect((await owner.pushOne(real)).status).toBe("applied");
  });
});

describe("epochs, clocks and the log", () => {
  it("rotates by compare and swap, and takes older epochs for 30 days", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const id = await ada.create("space");
    const wrong = await ada.appendRaw(id, { op: LOG_OP.rotate, epoch: 2 });
    expect(wrong.status).toBe(409);
    expect((await wrong.json()).error).toBe("stale-epoch");
    expect((await ada.appendRaw(id, { op: LOG_OP.rotate, epoch: 1 })).status).toBe(200);
    expect((await ada.hello()).datasets[0].epoch).toBe(1);
    const logSeq = 1;
    expect((await ada.pushOne(ada.cell(id, { epoch: 0, logSeq }))).status).toBe("applied");
    expect((await ada.pushOne(ada.cell(id, { epoch: 2, logSeq }))).reason).toBe("unknown-epoch");
    await s.sql`UPDATE dataset_epochs SET started_at = now() - interval '31 days' WHERE epoch = 1`;
    expect((await ada.pushOne(ada.cell(id, { epoch: 0, logSeq }))).reason).toBe("stale-epoch");
    expect((await ada.pushOne(ada.cell(id, { epoch: 1, logSeq }))).status).toBe("applied");
  });

  it("refuses a clock far ahead: a day alone, 15 minutes in a shared dataset", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const bob = await v2Account(s, "bob");
    const alone = await ada.create("space");
    const shared = await ada.create("space");
    await ada.add(shared, bob, "editor");
    const ahead = (id: string, ms: number, logSeq: number) =>
      ada.cell(id, { clock: encodeClock(Date.now() + ms, 0, ada.deviceId), logSeq });
    expect((await ada.pushOne(ahead(alone, 20 * 60_000, 0))).status).toBe("applied");
    expect((await ada.pushOne(ahead(alone, 25 * 3_600_000, 0))).reason).toBe("clock-skew");
    const refused = await ada.push([ahead(shared, 20 * 60_000, 1)]);
    expect(refused.results[0].reason).toBe("clock-skew");
    expect(refused.serverTime).toBeGreaterThan(0);
  });

  it("refuses a change that names a log entry the server never had", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const id = await ada.create("space");
    expect((await ada.pushOne(ada.cell(id, { logSeq: 1 }))).reason).toBe("unknown-log");
  });

  it("appends log entries only at the head, and only owners change members", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const bob = await v2Account(s, "bob");
    const cid = await v2Account(s, "cid");
    const id = await ada.create("space");
    await ada.add(id, bob, "editor");
    const { logEntry } = await import("./v2-helpers.ts");
    const stale = logEntry({
      dataset: uuidBytes(id),
      seq: 1,
      prevHash: new Uint8Array(32),
      op: LOG_OP.add,
      subject: uuidBytes(cid.userId),
      role: ROLE.viewer,
    });
    const moved = await ada.request("/v2/datasets/log/append", {
      dataset: id,
      entry: Buffer.from(stale).toString("base64"),
    });
    expect(moved.status).toBe(409);
    const byEditor = await bob.appendRaw(id, {
      op: LOG_OP.add,
      subject: uuidBytes(cid.userId),
      role: ROLE.viewer,
    });
    expect(byEditor.status).toBe(403);
    const log = await ada.json<{ entries: { seq: number; entry: string }[] }>(
      "/v2/datasets/log/read",
      { dataset: id, from: 0 },
    );
    expect(log.entries.map((e) => e.seq)).toEqual([0, 1]);
    // The log only grows: even a direct write can't change an entry.
    const rewrite = await Promise.resolve(s.sql`UPDATE membership_log SET op = 9`).then(
      () => null,
      (error: Error) => error,
    );
    expect(rewrite?.message).toContain("append only");
  });

  it("won't let anyone take owner rights from another owner yet, or leave a Space ownerless", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const bob = await v2Account(s, "bob");
    const id = await ada.create("space");
    await ada.add(id, bob, "owner");
    const demote = await ada.appendRaw(id, {
      op: LOG_OP.role,
      subject: uuidBytes(bob.userId),
      role: ROLE.editor,
    });
    expect(demote.status).toBe(403);
    const remove = await ada.appendRaw(id, { op: LOG_OP.remove, subject: uuidBytes(bob.userId) });
    expect(remove.status).toBe(403);
    expect((await bob.appendRaw(id, { op: LOG_OP.leave })).status).toBe(200);
    expect((await ada.appendRaw(id, { op: LOG_OP.leave })).status).toBe(409);
  });
});

describe("restore detection", () => {
  it("tells a device whether the server still has what it saw", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const id = await ada.create("space");
    await ada.push([ada.cell(id), ada.cell(id)]);
    const pulled = await ada.pull({ [id]: 0 });
    const seen = { seq: pulled.datasets[0].cursor, hash: pulled.datasets[0].hash };
    const hello = await ada.hello({ [id]: seen });
    expect(hello.datasets[0].intact).toBe(true);
    expect(hello.datasets[0].hash).toBe(seen.hash);
    // The database came back from an older backup: the newest cell is gone.
    await s.sql`DELETE FROM chain_v2 WHERE seq = 2`;
    await s.sql`DELETE FROM records_v2 WHERE seq = 2`;
    await s.sql`UPDATE datasets SET sync_seq = 1`;
    expect((await ada.hello({ [id]: seen })).datasets[0].intact).toBe(false);
  });
});

describe("guests", () => {
  it("see and write only their granted items, and the Space's own admin rows", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const gus = await v2Account(s, "gus");
    const id = await ada.create("space");
    const granted = new Uint8Array(16).fill(3);
    const [grant] = await s.sql`
      INSERT INTO dataset_grants (dataset_id, account_id, role, kd, state)
      VALUES (${id}, ${gus.userId}, 'guest-editor', ${Buffer.from([1])}, 'active') RETURNING id`;
    await s.sql`INSERT INTO dataset_grant_scopes (grant_id, scope_id) VALUES (${grant.id}, ${Buffer.from(granted)})`;
    const visible = ada.cell(id, { scopeId: granted });
    const hidden = ada.cell(id, { scopeId: new Uint8Array(16).fill(4) });
    const spaceRow = ada.cell(id, { scopeId: new Uint8Array(), class: CLASS.admin });
    const label = ada.cell(id, { scopeId: new Uint8Array(), class: CLASS.space });
    await ada.push([visible, hidden, spaceRow, label]);
    const pulled = await gus.pull({ [id]: 0 });
    expect(pulled.datasets[0].records.map((r) => r.seq)).toEqual([1, 3]);
    expect(pulled.datasets[0].cursor).toBe(4);
    expect((await gus.pushOne(gus.cell(id, { scopeId: granted }))).status).toBe("applied");
    expect((await gus.pushOne(gus.cell(id, { scopeId: new Uint8Array(16).fill(4) }))).reason).toBe(
      "forbidden",
    );
  });
});

describe("budgets", () => {
  it("holds an author to a number of changes a minute per dataset", async () => {
    const s = await start({ V2_AUTHOR_CHANGES_PER_MINUTE: "3" });
    const ada = await v2Account(s, "ada");
    const id = await ada.create("space");
    const results = await ada.push(Array.from({ length: 4 }, () => ada.cell(id)));
    expect(results.results.map((r) => r.status)).toEqual([
      "applied",
      "applied",
      "applied",
      "rejected",
    ]);
    expect(results.results[3].reason).toBe("rate-limited");
  });

  it("holds an author to a number of bytes an hour per dataset", async () => {
    const s = await start({ V2_AUTHOR_BYTES_PER_HOUR: "2048" });
    const ada = await v2Account(s, "ada");
    const id = await ada.create("space");
    const big = () => ada.cell(id, { ct: new Uint8Array(500) });
    // Two of these fit the budget, a third does not.
    const size = encodeCell(big()).length;
    expect(size * 2).toBeLessThanOrEqual(2048);
    expect(size * 3).toBeGreaterThan(2048);
    const results = await ada.push([big(), big(), big()]);
    expect(results.results.map((r) => r.reason ?? r.status)).toEqual([
      "applied",
      "applied",
      "rate-limited",
    ]);
  });
});

describe("live notices", () => {
  it("tells every reader of a dataset that it changed", async () => {
    const s = await start();
    const ada = await v2Account(s, "ada");
    const bob = await v2Account(s, "bob");
    const id = await ada.create("space");
    await ada.add(id, bob, "viewer");
    const socket = new WebSocket(`${s.baseUrl.replace("http", "ws")}/v1/sync/ws`);
    const messages: string[] = [];
    await new Promise<void>((resolve) => {
      socket.addEventListener("message", (e) => {
        messages.push(String(e.data));
        if (String(e.data).includes("ready")) resolve();
      });
      socket.addEventListener("open", () =>
        socket.send(JSON.stringify({ type: "hello", token: bob.token })),
      );
    });
    await ada.pushOne(ada.cell(id, { logSeq: 1 }));
    const { until } = await import("./helpers.ts");
    await until(() => messages.some((m) => m.includes("dataset-changes")), "a notice");
    expect(JSON.parse(messages.find((m) => m.includes("dataset-changes")) ?? "")).toEqual({
      type: "dataset-changes",
      dataset: id,
    });
    socket.close();
  });
});
