import { describe, expect, it } from "bun:test";
import { z } from "zod";
import {
  CLASS,
  EnvelopeError,
  LOG_OP,
  OP,
  decodeCell,
  decodeLogEntry,
} from "../src/v2/envelope.ts";
import raw from "./fixtures/crypto-vectors.json";

/// The vectors of the `nookly-crypto` crate (`test/fixtures/crypto-vectors.json`), read with
/// the server's own decoder: what the crate writes, the server reads, and the server opens
/// nothing of it. The crypto negatives (wrong signature, swapped ids, truncated ciphertext)
/// are for clients, so the server takes them; only the ones that break the header or the
/// format are refused here.

const vectors = z
  .object({
    fixture: z.object({ dataset: z.string(), account: z.string() }),
    positive: z.array(z.object({ name: z.string(), envelope: z.string() })),
    negative: z.array(z.object({ name: z.string(), envelope: z.string() })),
    log: z.array(
      z.object({ seq: z.number(), signed: z.string(), hash: z.string(), log_hash: z.string() }),
    ),
  })
  .parse(raw);

const bytes = (hex: string) => Uint8Array.from(Buffer.from(hex, "hex"));
const hex = (b: Uint8Array) => Buffer.from(b).toString("hex");
const byName = (list: { name: string; envelope: string }[], name: string) => {
  const found = list.find((v) => v.name === name);
  if (!found) throw new Error(`no vector ${name}`);
  return decodeCell(bytes(found.envelope));
};

describe("cells of the crate", () => {
  it("reads every positive vector, for the dataset they were made for", () => {
    for (const v of vectors.positive) {
      const cell = decodeCell(bytes(v.envelope));
      expect(hex(cell.dataset), v.name).toBe(vectors.fixture.dataset);
      expect(cell.v, v.name).toBe(1);
    }
  });

  it("tells ops and classes apart as the crate writes them", () => {
    const set = vectors.positive;
    expect(byName(set, "upsert").op).toBe(OP.upsert);
    const tombstone = byName(set, "tombstone");
    expect([tombstone.op, tombstone.fid.length]).toEqual([OP.tombstone, 0]);
    expect(byName(set, "space-row").scopeId.length).toBe(0);
    expect(byName(set, "rekey").prevCtHash?.length).toBe(32);
    expect(byName(set, "self-row").class).toBe(CLASS.self);
    expect(hex(byName(set, "self-row").scopeId)).toBe(vectors.fixture.account);
    const update = byName(set, "yjs-update");
    expect([update.op, update.fid.length, update.class]).toEqual([OP.yjsUpdate, 0, CLASS.content]);
    expect(byName(set, "snapshot").op).toBe(OP.snapshot);
    expect(byName(set, "upsert").kd.length).toBeGreaterThan(0);
    expect(byName(set, "legacy-clock-device").clock.bytes.length).toBe(28);
  });

  const formatBreakers = [
    "unknown-version",
    "unknown-suite",
    // Both carry v 2: the server reads format 1 only.
    "above-log-limit",
    "unknown-within-log-limit",
    "unknown-class",
    "unknown-header-field",
    "non-canonical-header",
    "tombstone-with-fid",
    "rekey-without-prev-hash",
  ];
  for (const v of vectors.negative) {
    const refused = formatBreakers.includes(v.name);
    it(`${refused ? "refuses" : "takes"} the negative vector ${v.name}`, () => {
      const read = () => decodeCell(bytes(v.envelope));
      if (refused) expect(read).toThrow(EnvelopeError);
      else expect(read).not.toThrow();
    });
  }
});

describe("log entries of the crate", () => {
  it("reads the chain, and hashes every entry as the crate does", () => {
    expect(vectors.log.length).toBeGreaterThanOrEqual(3);
    let previous: Uint8Array = new Uint8Array(32);
    for (const [i, v] of vectors.log.entries()) {
      const entry = decodeLogEntry(bytes(v.signed));
      expect(entry.seq).toBe(i);
      expect(hex(entry.hash)).toBe(v.hash);
      expect(hex(entry.hash.slice(0, 16))).toBe(v.log_hash);
      expect(hex(entry.prevHash)).toBe(hex(previous));
      expect(hex(entry.dataset)).toBe(vectors.fixture.dataset);
      previous = entry.hash;
    }
  });

  it("starts with the creator, as op create at seq 0", () => {
    const first = decodeLogEntry(bytes(vectors.log[0].signed));
    expect(first.op).toBe(LOG_OP.create);
    expect(hex(first.subject ?? new Uint8Array())).toBe(vectors.fixture.account);
    expect(first.epoch).toBe(0);
  });
});
