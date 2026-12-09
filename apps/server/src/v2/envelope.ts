import { createHash } from "node:crypto";
import { CborError, type CborValue, decodeCbor, encodeCbor, isCborNumber } from "./cbor.ts";

/// The one place the server reads the encrypted sync formats: the cell envelope (v1, see
/// `collab-e2ee-plan/02-crypto-keys-envelope.md`) and the membership log entry. Everything
/// the server checks comes from the plaintext header (the AAD); the ciphertext is only
/// measured and hashed, never opened, and the server holds no key that could open it.
///
/// The byte layout here is a draft until `docs/development/envelope-v1.md` freezes it:
/// integer map keys, 16 byte `rid` and `fid`, a 28 byte binary clock and a binary key
/// domain (P1 spike 5, FINDINGS 20). Aligning with the spec changes this file and its test
/// only. The encoders exist for the tests and as the reference for the clients.

export class EnvelopeError extends Error {}

/// Coarse classes of a change. The server checks roles against them (`rules.ts`).
export const CLASS = {
  content: 1,
  structure: 2,
  comment: 3,
  space: 4,
  admin: 5,
  overlay: 6,
  self: 7,
} as const;
export type CellClass = (typeof CLASS)[keyof typeof CLASS];

/// Yjs updates (4) and snapshots (5) share the envelope (FINDINGS T19); the server reads
/// them but takes them only once the page relay exists (P4).
export const OP = { upsert: 1, tombstone: 2, rekey: 3, yjsUpdate: 4, snapshot: 5 } as const;
export type CellOp = (typeof OP)[keyof typeof OP];

/// Row families (FINDINGS T1): a row (`rid`) holds cells of one family only.
export const FAMILY = { item: 1, comment: 2, self: 3, overlay: 4 } as const;
export const familyOf = (cls: CellClass): number =>
  cls === CLASS.comment
    ? FAMILY.comment
    : cls === CLASS.self
      ? FAMILY.self
      : cls === CLASS.overlay
        ? FAMILY.overlay
        : FAMILY.item;

export const ROLE = { owner: 1, editor: 2, commenter: 3, viewer: 4 } as const;
export type RoleCode = (typeof ROLE)[keyof typeof ROLE];

export const LOG_OP = {
  add: 1,
  remove: 2,
  role: 3,
  transfer: 4,
  rotate: 5,
  leave: 6,
  delete: 7,
  restore: 8,
} as const;
export type LogOp = (typeof LOG_OP)[keyof typeof LOG_OP];

export const ENVELOPE_VERSION = 1;
export const SUITE = 1;
export const MAX_CT_BYTES = 1024 * 1024;
export const MAX_YJS_CT_BYTES = 512 * 1024;
/// A tombstone carries its row's table and key, encrypted (FINDINGS 1), nothing more.
export const MAX_TOMBSTONE_CT_BYTES = 4 * 1024;
/// The largest envelope: the ciphertext plus a header that never comes near 2 KiB.
export const MAX_ENVELOPE_BYTES = MAX_CT_BYTES + 2 * 1024;
export const MAX_LOG_ENTRY_BYTES = 4 * 1024;
export const CLOCK_BYTES = 28;

const ID = 16;
const NONCE = 24;
const SIG = 64;
/// FINDINGS T13: 16 bytes, so the birthday bound is 2^64.
const LOG_HASH = 16;
const HASH = 32;

/// AAD keys of a cell. Anything else in the AAD is refused: a newer format has a new `v`.
const A = {
  v: 0,
  suite: 1,
  dataset: 2,
  scopeId: 3,
  class: 4,
  op: 5,
  rid: 6,
  fid: 7,
  epoch: 8,
  kd: 9,
  clock: 10,
  baseClock: 11,
  logSeq: 12,
  logHash: 13,
  deviceId: 14,
  prevCtHash: 15,
} as const;
const AAD_KEYS = new Set<number | string>(Object.values(A));
/// Keys of the outer envelope.
const E = { aad: 1, nonce: 2, ct: 3, sig: 4 } as const;
const ENVELOPE_KEYS = new Set<number | string>(Object.values(E));

/// Keys of a log entry's signed body. Keys from 16 on are the clients' own (key check
/// values, member lists, grants); the server keeps them as they came.
const L = {
  v: 0,
  suite: 1,
  dataset: 2,
  seq: 3,
  prevHash: 4,
  op: 5,
  subject: 6,
  role: 7,
  epoch: 8,
  signer: 9,
} as const;
const LOG_KEYS = new Set<number | string>(Object.values(L));
const LOG_EXTRA_FROM = 16;

export interface Clock {
  millis: number;
  counter: number;
  device: Uint8Array;
  /// The 28 bytes as sent: comparing them byte by byte orders clocks.
  bytes: Uint8Array;
}

/// What the server reads of a cell. The ciphertext itself is not part of it.
export interface Cell {
  v: number;
  suite: number;
  dataset: Uint8Array;
  /// Empty for rows of the Space itself.
  scopeId: Uint8Array;
  class: CellClass;
  op: CellOp;
  rid: Uint8Array;
  /// Empty for a tombstone.
  fid: Uint8Array;
  epoch: number;
  kd: Uint8Array;
  clock: Clock;
  logSeq: number;
  deviceId: Uint8Array;
  /// Only on a rekey: SHA-256 of the ciphertext it replaces.
  prevCtHash: Uint8Array | null;
  ctLength: number;
  ctHash: Uint8Array;
  /// The whole envelope as sent, stored and handed out unchanged.
  bytes: Uint8Array;
}

export interface CellInput {
  v?: number;
  suite?: number;
  dataset: Uint8Array;
  scopeId: Uint8Array;
  class: number;
  op: number;
  rid: Uint8Array;
  fid: Uint8Array;
  epoch: number;
  kd: Uint8Array;
  clock: Uint8Array;
  baseClock?: Uint8Array;
  logSeq: number;
  logHash: Uint8Array;
  deviceId: Uint8Array;
  prevCtHash?: Uint8Array;
  nonce: Uint8Array;
  ct: Uint8Array;
  sig: Uint8Array;
}

export const sha256 = (data: Uint8Array) =>
  new Uint8Array(createHash("sha256").update(data).digest());

const fail = (what: string): never => {
  throw new EnvelopeError(what);
};

function asMap(value: CborValue, what: string): Map<number | string, CborValue> {
  return value instanceof Map ? value : fail(`${what} is not a map`);
}

function decode(bytes: Uint8Array, what: string): Map<number | string, CborValue> {
  try {
    return asMap(decodeCbor(bytes), what);
  } catch (error) {
    if (error instanceof CborError) throw new EnvelopeError(`${what}: ${error.message}`);
    throw error;
  }
}

function bin(map: Map<number | string, CborValue>, key: number, sizes: number[], what: string) {
  const value = map.get(key);
  if (!(value instanceof Uint8Array)) return fail(`${what} missing`);
  if (!sizes.includes(value.length)) return fail(`${what} has the wrong size`);
  return value;
}

function uint(map: Map<number | string, CborValue>, key: number, max: number, what: string) {
  const value = map.get(key);
  if (!isCborNumber(value)) return fail(`${what} missing`);
  if (value > max) return fail(`${what} too large`);
  return value;
}

const U32 = 0xffffffff;
const oneOf = <T extends number>(value: number, codes: Record<string, T>, what: string): T => {
  const known = Object.values(codes).find((code) => code === value);
  return known === undefined ? fail(`unknown ${what}`) : known;
};

function readClock(bytes: Uint8Array): Clock {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  const millis = view.getBigUint64(0);
  if (millis > BigInt(Number.MAX_SAFE_INTEGER)) fail("clock out of range");
  return {
    millis: Number(millis),
    counter: view.getUint32(8),
    device: bytes.slice(12, 28),
    bytes,
  };
}

/// A binary clock: milliseconds (u64), counter (u32) and device (16 bytes), big endian, so
/// the bytes sort like the clocks.
export function encodeClock(millis: number, counter: number, device: Uint8Array): Uint8Array {
  const out = new Uint8Array(CLOCK_BYTES);
  const view = new DataView(out.buffer);
  view.setBigUint64(0, BigInt(millis));
  view.setUint32(8, counter);
  out.set(device, 12);
  return out;
}

/// Reads a cell envelope, refusing anything outside the format or its size limits.
export function decodeCell(bytes: Uint8Array): Cell {
  if (bytes.length > MAX_ENVELOPE_BYTES) fail("envelope too large");
  const outer = decode(bytes, "envelope");
  for (const key of outer.keys()) {
    if (!ENVELOPE_KEYS.has(key)) fail("unknown envelope field");
  }
  const aadBytes = outer.get(E.aad);
  if (!(aadBytes instanceof Uint8Array)) return fail("aad missing");
  bin(outer, E.nonce, [NONCE], "nonce");
  bin(outer, E.sig, [SIG], "signature");
  const ct = outer.get(E.ct);
  if (!(ct instanceof Uint8Array)) return fail("ciphertext missing");

  const aad = decode(aadBytes, "aad");
  for (const key of aad.keys()) if (!AAD_KEYS.has(key)) fail("unknown header field");
  const v = uint(aad, A.v, 255, "version");
  if (v !== ENVELOPE_VERSION) fail("unknown version");
  const suite = uint(aad, A.suite, 255, "suite");
  if (suite !== SUITE) fail("unknown suite");
  const op = oneOf(uint(aad, A.op, 255, "op"), OP, "op");
  const cellClass = oneOf(uint(aad, A.class, 255, "class"), CLASS, "class");
  const fid = bin(aad, A.fid, [0, ID], "fid");
  const kd = bin(aad, A.kd, [1, ID + 1], "key domain");
  if (kd.length === 1 ? kd[0] !== 0 : kd[0] !== 1 && kd[0] !== 2) fail("unknown key domain");
  if (aad.has(A.baseClock)) bin(aad, A.baseClock, [CLOCK_BYTES], "base clock");
  bin(aad, A.logHash, [LOG_HASH], "log hash");

  if (op === OP.tombstone) {
    if (fid.length !== 0) fail("a tombstone has no field");
    if (ct.length === 0 || ct.length > MAX_TOMBSTONE_CT_BYTES) fail("tombstone without its key");
  } else if (op === OP.yjsUpdate) {
    if (ct.length === 0 || ct.length > MAX_YJS_CT_BYTES) fail("update missing or too large");
  } else {
    if (op !== OP.snapshot && fid.length !== ID) fail("field missing");
    if (ct.length === 0 || ct.length > MAX_CT_BYTES) fail("ciphertext missing or too large");
  }
  const prevCtHash = op === OP.rekey ? bin(aad, A.prevCtHash, [HASH], "replaced hash") : null;
  if (op !== OP.rekey && aad.has(A.prevCtHash)) fail("replaced hash outside a rekey");

  return {
    v,
    suite,
    dataset: bin(aad, A.dataset, [ID], "dataset"),
    scopeId: bin(aad, A.scopeId, [0, ID], "scope"),
    class: cellClass,
    op,
    rid: bin(aad, A.rid, [ID], "rid"),
    fid,
    epoch: uint(aad, A.epoch, U32, "epoch"),
    kd,
    clock: readClock(bin(aad, A.clock, [CLOCK_BYTES], "clock")),
    logSeq: uint(aad, A.logSeq, Number.MAX_SAFE_INTEGER, "log seq"),
    deviceId: bin(aad, A.deviceId, [ID], "device"),
    prevCtHash,
    ctLength: ct.length,
    ctHash: sha256(ct),
    bytes,
  };
}

export function encodeCell(input: CellInput): Uint8Array {
  const aad = new Map<number, CborValue>([
    [A.v, input.v ?? ENVELOPE_VERSION],
    [A.suite, input.suite ?? SUITE],
    [A.dataset, input.dataset],
    [A.scopeId, input.scopeId],
    [A.class, input.class],
    [A.op, input.op],
    [A.rid, input.rid],
    [A.fid, input.fid],
    [A.epoch, input.epoch],
    [A.kd, input.kd],
    [A.clock, input.clock],
    [A.logSeq, input.logSeq],
    [A.logHash, input.logHash],
    [A.deviceId, input.deviceId],
  ]);
  if (input.baseClock) aad.set(A.baseClock, input.baseClock);
  if (input.prevCtHash) aad.set(A.prevCtHash, input.prevCtHash);
  return encodeCbor(
    new Map<number, CborValue>([
      [E.aad, encodeCbor(aad)],
      [E.nonce, input.nonce],
      [E.ct, input.ct],
      [E.sig, input.sig],
    ]),
  );
}

/// What the server reads of a membership log entry. The entry is signed by an owner
/// device; the server keeps it as it came and checks only its place in the chain and
/// whether the account that sent it may make that change.
export interface LogEntry {
  dataset: Uint8Array;
  seq: number;
  prevHash: Uint8Array;
  op: LogOp;
  /// The account the entry is about (add, remove, role, transfer).
  subject: Uint8Array | null;
  role: RoleCode | null;
  /// The new epoch of a rotation.
  epoch: number | null;
  /// SHA-256 of the whole entry: the next entry's `prevHash`.
  hash: Uint8Array;
  bytes: Uint8Array;
}

export interface LogEntryInput {
  dataset: Uint8Array;
  seq: number;
  prevHash: Uint8Array;
  op: number;
  subject?: Uint8Array;
  role?: number;
  epoch?: number;
  signer: Uint8Array;
  sig: Uint8Array;
}

export function decodeLogEntry(bytes: Uint8Array): LogEntry {
  if (bytes.length > MAX_LOG_ENTRY_BYTES) fail("log entry too large");
  const outer = decode(bytes, "log entry");
  const bodyBytes = outer.get(1);
  if (!(bodyBytes instanceof Uint8Array)) return fail("log entry body missing");
  bin(outer, 2, [SIG], "signature");
  if (outer.size !== 2) fail("unknown log entry field");
  const body = decode(bodyBytes, "log entry body");
  for (const key of body.keys()) {
    if (!LOG_KEYS.has(key) && !(isCborNumber(key) && key >= LOG_EXTRA_FROM)) {
      fail("unknown log entry field");
    }
  }
  if (uint(body, L.v, 255, "version") !== ENVELOPE_VERSION) fail("unknown version");
  if (uint(body, L.suite, 255, "suite") !== SUITE) fail("unknown suite");
  const signer = body.get(L.signer);
  if (!(signer instanceof Uint8Array) || signer.length === 0 || signer.length > 64) {
    fail("signer missing");
  }
  return {
    dataset: bin(body, L.dataset, [ID], "dataset"),
    seq: uint(body, L.seq, Number.MAX_SAFE_INTEGER, "seq"),
    prevHash: bin(body, L.prevHash, [HASH], "previous hash"),
    op: oneOf(uint(body, L.op, 255, "op"), LOG_OP, "log op"),
    subject: body.has(L.subject) ? bin(body, L.subject, [ID], "subject") : null,
    role: body.has(L.role) ? oneOf(uint(body, L.role, 255, "role"), ROLE, "role") : null,
    epoch: body.has(L.epoch) ? uint(body, L.epoch, U32, "epoch") : null,
    hash: sha256(bytes),
    bytes,
  };
}

export function encodeLogEntry(
  input: LogEntryInput,
  extra: Map<number, CborValue> = new Map(),
): Uint8Array {
  const body = new Map<number, CborValue>([
    [L.v, ENVELOPE_VERSION],
    [L.suite, SUITE],
    [L.dataset, input.dataset],
    [L.seq, input.seq],
    [L.prevHash, input.prevHash],
    [L.op, input.op],
    [L.signer, input.signer],
    ...extra,
  ]);
  if (input.subject) body.set(L.subject, input.subject);
  if (input.role !== undefined) body.set(L.role, input.role);
  if (input.epoch !== undefined) body.set(L.epoch, input.epoch);
  return encodeCbor(
    new Map<number, CborValue>([
      [1, encodeCbor(body)],
      [2, input.sig],
    ]),
  );
}
