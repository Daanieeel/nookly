import { describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { type CborValue, decodeCbor, encodeCbor } from "../src/v2/cbor.ts";
import {
  CLASS,
  type CellInput,
  EnvelopeError,
  LOG_OP,
  MAX_CT_BYTES,
  MAX_LOG_ENTRY_BYTES,
  OP,
  ROLE,
  decodeCell,
  decodeLogEntry,
  encodeCell,
  encodeClock,
  encodeLogEntry,
} from "../src/v2/envelope.ts";

const bytes = (n: number, fill: number) => new Uint8Array(n).fill(fill);

const base = (): CellInput => ({
  dataset: bytes(16, 1),
  scopeId: bytes(16, 2),
  class: CLASS.content,
  op: OP.upsert,
  rid: bytes(16, 3),
  fid: bytes(16, 4),
  epoch: 0,
  kd: Uint8Array.of(0),
  clock: encodeClock(1_790_000_000_000, 7, bytes(16, 5)),
  logSeq: 1,
  logHash: bytes(16, 6),
  deviceId: bytes(16, 5),
  nonce: bytes(24, 8),
  ct: bytes(40, 9),
  sig: bytes(64, 10),
});

type Fields = Map<number | string, CborValue>;
function asFields(value: CborValue): Fields {
  if (!(value instanceof Map)) throw new Error("not a map");
  return value;
}

/// Rebuilds a valid envelope with one AAD key changed, so each refusal is about that key.
function withAad(change: (aad: Fields) => void): Uint8Array {
  const outer = decodeCbor(encodeCell(base()));
  if (!Array.isArray(outer) || !(outer[0] instanceof Uint8Array)) throw new Error("no aad");
  const aad = asFields(decodeCbor(outer[0]));
  change(aad);
  return encodeCbor([encodeCbor(aad), ...outer.slice(1)]);
}

/// The header keys of the crate's envelope.
const K = {
  v: 1,
  suite: 2,
  dataset: 3,
  scope: 4,
  class: 5,
  op: 6,
  rid: 7,
  fid: 8,
  epoch: 9,
  kd: 10,
  clock: 11,
  logHash: 14,
  device: 15,
} as const;

describe("cell envelope", () => {
  it("reads every header field the server needs, and never the ciphertext", () => {
    const input = base();
    const cell = decodeCell(encodeCell(input));
    expect(cell.v).toBe(1);
    expect(cell.suite).toBe(1);
    expect(cell.dataset).toEqual(input.dataset);
    expect(cell.scopeId).toEqual(input.scopeId);
    expect(cell.class).toBe(CLASS.content);
    expect(cell.op).toBe(OP.upsert);
    expect(cell.rid).toEqual(input.rid);
    expect(cell.fid).toEqual(input.fid);
    expect(cell.epoch).toBe(0);
    expect(cell.kd).toEqual(Uint8Array.of(0));
    expect(cell.clock.millis).toBe(1_790_000_000_000);
    expect(cell.clock.counter).toBe(7);
    expect(cell.clock.device).toEqual(bytes(16, 5));
    expect(cell.logSeq).toBe(1);
    expect(cell.deviceId).toEqual(bytes(16, 5));
    expect(cell.ctLength).toBe(40);
    expect(cell.ctHash).toEqual(new Uint8Array(createHash("sha256").update(input.ct).digest()));
    expect(Object.keys(cell)).not.toContain("ct");
  });

  it("orders clocks by time, then counter, then device, byte by byte", () => {
    const device = bytes(16, 1);
    const a = encodeClock(1000, 5, device);
    const b = encodeClock(1001, 0, device);
    const c = encodeClock(1001, 1, device);
    expect(Buffer.compare(a, b)).toBe(-1);
    expect(Buffer.compare(b, c)).toBe(-1);
  });

  it("reads a tombstone, which has no field but carries its row's table and key", () => {
    const cell = decodeCell(
      encodeCell({ ...base(), op: OP.tombstone, class: CLASS.structure, fid: new Uint8Array() }),
    );
    expect(cell.op).toBe(OP.tombstone);
    expect(cell.fid.length).toBe(0);
  });

  it("reads a rekey, which names the ciphertext it replaces", () => {
    const cell = decodeCell(
      encodeCell({ ...base(), op: OP.rekey, class: CLASS.content, prevCtHash: bytes(32, 1) }),
    );
    expect(cell.prevCtHash).toEqual(bytes(32, 1));
  });

  it("reads a page update (op 4) up to 512 KiB, and a snapshot (op 5) without a field", () => {
    const page = { ...base(), fid: new Uint8Array() };
    const update = decodeCell(encodeCell({ ...page, op: OP.yjsUpdate, ct: bytes(512 * 1024, 1) }));
    expect(update.op).toBe(OP.yjsUpdate);
    expect(() =>
      decodeCell(encodeCell({ ...page, op: OP.yjsUpdate, ct: bytes(512 * 1024 + 1, 1) })),
    ).toThrow(EnvelopeError);
    const snapshot = decodeCell(encodeCell({ ...page, op: OP.snapshot }));
    expect(snapshot.op).toBe(OP.snapshot);
    expect(snapshot.fid.length).toBe(0);
  });

  const refused = {
    garbage: () => Uint8Array.of(1, 2, 3),
    "an unknown version": () => withAad((a) => a.set(K.v, 2)),
    "an unknown suite": () => withAad((a) => a.set(K.suite, 9)),
    "a short dataset id": () => withAad((a) => a.set(K.dataset, bytes(15, 1))),
    "an unknown class": () => withAad((a) => a.set(K.class, 99)),
    "an unknown op": () => withAad((a) => a.set(K.op, 9)),
    "an 8 byte log hash": () => withAad((a) => a.set(K.logHash, bytes(8, 1))),
    "a 32 byte rid": () => withAad((a) => a.set(K.rid, bytes(32, 1))),
    "a scope of the wrong size": () => withAad((a) => a.set(K.scope, bytes(8, 1))),
    "an epoch past u32": () => withAad((a) => a.set(K.epoch, 2 ** 32)),
    "a key domain of 18 bytes": () => withAad((a) => a.set(K.kd, bytes(18, 1))),
    "a key domain with an unknown tag": () => withAad((a) => a.set(K.kd, Uint8Array.of(7))),
    "a text clock": () => withAad((a) => a.set(K.clock, "1790000000000-000001-abc")),
    "a missing device": () => withAad((a) => a.delete(K.device)),
    "an unknown header field": () => withAad((a) => a.set(99, 1)),
    "an upsert without a field": () => encodeCell({ ...base(), fid: new Uint8Array() }),
    "an upsert without ciphertext": () => encodeCell({ ...base(), ct: new Uint8Array() }),
    "a tombstone with a field": () => encodeCell({ ...base(), op: OP.tombstone }),
    "a tombstone without its row's key": () =>
      encodeCell({ ...base(), op: OP.tombstone, fid: new Uint8Array(), ct: new Uint8Array() }),
    "a rekey without the hash it replaces": () => encodeCell({ ...base(), op: OP.rekey }),
    "ciphertext over 1 MiB": () => encodeCell({ ...base(), ct: bytes(MAX_CT_BYTES + 1, 1) }),
    "a short nonce": () => encodeCell({ ...base(), nonce: bytes(12, 1) }),
    "a short signature": () => encodeCell({ ...base(), sig: bytes(32, 1) }),
    "an envelope that is a map": () => encodeCbor(new Map([[1, bytes(3, 1)]])),
    "an envelope of three parts": () => encodeCbor([bytes(3, 1), bytes(24, 1), bytes(40, 1)]),
    "a page update with a field": () => encodeCell({ ...base(), op: OP.yjsUpdate }),
    "a page update without its page": () =>
      encodeCell({ ...base(), op: OP.yjsUpdate, fid: new Uint8Array(), scopeId: new Uint8Array() }),
    "a page update that is not content": () =>
      encodeCell({
        ...base(),
        op: OP.snapshot,
        fid: new Uint8Array(),
        class: CLASS.structure,
      }),
    "a page update with a base clock": () =>
      encodeCell({
        ...base(),
        op: OP.yjsUpdate,
        fid: new Uint8Array(),
        baseClock: encodeClock(1, 0, bytes(16, 5)),
      }),
  } satisfies Record<string, () => Uint8Array>;
  for (const [what, make] of Object.entries(refused)) {
    it(`refuses ${what}`, () => {
      expect(() => decodeCell(make())).toThrow(EnvelopeError);
    });
  }
});

describe("membership log entry", () => {
  const entry = {
    dataset: bytes(16, 1),
    seq: 1,
    prevHash: bytes(32, 0),
    op: LOG_OP.add,
    subject: bytes(16, 2),
    role: ROLE.owner,
    epoch: 0,
    signers: [bytes(16, 3)],
    sigs: [bytes(64, 4)],
  };

  it("reads what the server checks and keeps the rest as it came", () => {
    const raw = encodeLogEntry({ ...entry, body: bytes(16, 9) });
    const read = decodeLogEntry(raw);
    expect(read.seq).toBe(1);
    expect(read.prevHash).toEqual(bytes(32, 0));
    expect(read.op).toBe(LOG_OP.add);
    expect(read.subject).toEqual(bytes(16, 2));
    expect(read.role).toBe(ROLE.owner);
    expect(read.epoch).toBe(0);
    expect(read.signers).toBe(1);
    // The entry's hash is over its body, under a label of its own.
    const outer = decodeCbor(raw);
    if (!Array.isArray(outer) || !(outer[0] instanceof Uint8Array)) throw new Error("no body");
    const label = new TextEncoder().encode("nookly/log-entry/v1");
    const expected = createHash("sha256").update(label).update(outer[0]);
    expect(read.hash).toEqual(new Uint8Array(expected.digest()));
  });

  it("refuses an entry over 4 KiB", () => {
    const raw = encodeLogEntry({ ...entry, body: bytes(MAX_LOG_ENTRY_BYTES, 9) });
    expect(() => decodeLogEntry(raw)).toThrow(EnvelopeError);
  });

  it("refuses an unknown op or role", () => {
    expect(() => decodeLogEntry(encodeLogEntry({ ...entry, op: 42 }))).toThrow(EnvelopeError);
    expect(() => decodeLogEntry(encodeLogEntry({ ...entry, role: 42 }))).toThrow(EnvelopeError);
  });
});
