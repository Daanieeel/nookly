import { createHash } from "node:crypto";
import { CborError, type CborValue, decodeCbor, encodeCbor, isCborNumber } from "./cbor.ts";

/// The one place the server reads the encrypted sync formats: the cell envelope (v1, see
/// `collab-e2ee-plan/02-crypto-keys-envelope.md`) and the membership log entry. Everything
/// the server checks comes from the plaintext header (the AAD); the ciphertext is only
/// measured and hashed, never opened, and the server holds no key that could open it.
///
/// The byte layout follows the `nookly-crypto` crate (`docs/development/envelope-v1.md`): a
/// cell is the CBOR array `[aad, nonce, ct, sig]` with integer header keys, 16 byte `rid`
/// and `fid`, a 28 byte binary clock and a binary key domain (FINDINGS 20); a log entry is
/// `[body, sigs]`. `test/fixtures/crypto-vectors.json` holds the crate's own vectors, which
/// `test/v2-vectors.test.ts` reads with this module. Changing the layout changes this file
/// and its tests only. The encoders exist for the tests.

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
  rules: 9,
  cancel: 10,
  create: 11,
} as const;
type LogOp = (typeof LOG_OP)[keyof typeof LOG_OP];

const ENVELOPE_VERSION = 1;
const SUITE = 1;
export const MAX_CT_BYTES = 1024 * 1024;
const MAX_YJS_CT_BYTES = 512 * 1024;
/// A tombstone carries its row's table and key, encrypted (FINDINGS 1), nothing more.
const MAX_TOMBSTONE_CT_BYTES = 4 * 1024;
/// The largest envelope: the ciphertext plus a header that never comes near 2 KiB.
const MAX_ENVELOPE_BYTES = MAX_CT_BYTES + 2 * 1024;
export const MAX_LOG_ENTRY_BYTES = 4 * 1024;
const CLOCK_BYTES = 28;

const ID = 16;
const NONCE = 24;
const SIG = 64;
/// FINDINGS T13: 16 bytes, so the birthday bound is 2^64.
const LOG_HASH = 16;
const HASH = 32;

/// AAD keys of a cell. Anything else in the AAD is refused: a newer format has a new `v`.
const A = {
  v: 1,
  suite: 2,
  dataset: 3,
  scopeId: 4,
  class: 5,
  op: 6,
  rid: 7,
  fid: 8,
  epoch: 9,
  kd: 10,
  clock: 11,
  baseClock: 12,
  logSeq: 13,
  logHash: 14,
  deviceId: 15,
  prevCtHash: 16,
} as const;
const AAD_KEYS = new Set<number | string>(Object.values(A));

/// Keys of a log entry's signed body; the entry is `[body, sigs]`.
const L = {
  v: 1,
  suite: 2,
  dataset: 3,
  seq: 4,
  prevHash: 5,
  op: 6,
  subject: 7,
  epoch: 8,
  role: 9,
  signers: 10,
  body: 11,
  time: 12,
} as const;
const LOG_KEYS = new Set<number | string>(Object.values(L));
const LOG_HASH_LABEL = new TextEncoder().encode("nookly/log-entry/v1");

interface Clock {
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

/// A CBOR array of `count` byte strings.
function parts(bytes: Uint8Array, count: number, what: string): Uint8Array[] {
  let value: CborValue;
  try {
    value = decodeCbor(bytes);
  } catch (error) {
    if (error instanceof CborError) throw new EnvelopeError(`${what}: ${error.message}`);
    throw error;
  }
  if (!Array.isArray(value) || value.length !== count)
    return fail(`${what} is not a list of ${count}`);
  return value.map((part) =>
    part instanceof Uint8Array ? part : fail(`${what} holds a non byte string`),
  );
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
  const [aadBytes, nonce, ct, sig] = parts(bytes, 4, "envelope");
  if (nonce.length !== NONCE) fail("nonce has the wrong size");
  if (sig.length !== SIG) fail("signature has the wrong size");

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

  const scopeId = bin(aad, A.scopeId, [0, ID], "scope");
  if (op === OP.tombstone) {
    if (fid.length !== 0) fail("a tombstone has no field");
    if (ct.length === 0 || ct.length > MAX_TOMBSTONE_CT_BYTES) fail("tombstone without its key");
  } else if (op === OP.yjsUpdate || op === OP.snapshot) {
    // One document: no field, its entity as scope, plain content (FINDINGS T19).
    if (fid.length !== 0) fail("a page update has no field");
    if (scopeId.length === 0) fail("a page update names its page");
    if (cellClass !== CLASS.content) fail("a page update is content");
    if (aad.has(A.baseClock)) fail("a page update has no base clock");
    const most = op === OP.yjsUpdate ? MAX_YJS_CT_BYTES : MAX_CT_BYTES;
    if (ct.length === 0 || ct.length > most) fail("update missing or too large");
  } else {
    if (op === OP.upsert && fid.length !== ID) fail("field missing");
    if (ct.length === 0 || ct.length > MAX_CT_BYTES) fail("ciphertext missing or too large");
  }
  const prevCtHash = op === OP.rekey ? bin(aad, A.prevCtHash, [HASH], "replaced hash") : null;
  if (op !== OP.rekey && aad.has(A.prevCtHash)) fail("replaced hash outside a rekey");

  return {
    v,
    suite,
    dataset: bin(aad, A.dataset, [ID], "dataset"),
    scopeId,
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
  return encodeCbor([encodeCbor(aad), input.nonce, input.ct, input.sig]);
}

/// What the server reads of a membership log entry. The entry is signed by owner devices;
/// the server keeps it as it came and checks only its place in the chain and whether the
/// account that sent it may make that change. Whether the signatures hold is for every
/// member's device (the signed log is the version authority, FINDINGS T22).
export interface LogEntry {
  dataset: Uint8Array;
  /// The first entry of a dataset is 0.
  seq: number;
  prevHash: Uint8Array;
  op: LogOp;
  /// The account the entry is about (create, add, remove, role, transfer, leave).
  subject: Uint8Array | null;
  role: RoleCode | null;
  /// The epoch after this entry.
  epoch: number;
  signers: number;
  /// `SHA-256("nookly/log-entry/v1" | body)`: the next entry's `prevHash`.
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
  /// Device ids and their signatures, as many of each.
  signers?: Uint8Array[];
  sigs?: Uint8Array[];
  /// The op's own part of the body (a rotation's keys, a removal's reason).
  body?: CborValue;
  time?: number;
}

export function decodeLogEntry(bytes: Uint8Array): LogEntry {
  if (bytes.length > MAX_LOG_ENTRY_BYTES) fail("log entry too large");
  let outer: CborValue;
  try {
    outer = decodeCbor(bytes);
  } catch (error) {
    if (error instanceof CborError) throw new EnvelopeError(`log entry: ${error.message}`);
    throw error;
  }
  if (!Array.isArray(outer) || outer.length !== 2) return fail("log entry is not [body, sigs]");
  const [bodyBytes, sigs] = outer;
  if (!(bodyBytes instanceof Uint8Array)) return fail("log entry body missing");
  if (!Array.isArray(sigs) || sigs.length === 0 || sigs.length > 2) {
    return fail("signatures missing");
  }
  for (const sig of sigs)
    if (!(sig instanceof Uint8Array) || sig.length !== SIG) fail("bad signature");
  const body = decode(bodyBytes, "log entry body");
  for (const key of body.keys()) if (!LOG_KEYS.has(key)) fail("unknown log entry field");
  if (uint(body, L.v, 255, "version") !== ENVELOPE_VERSION) fail("unknown version");
  if (uint(body, L.suite, 255, "suite") !== SUITE) fail("unknown suite");
  const signers = body.get(L.signers);
  if (!Array.isArray(signers) || signers.length !== sigs.length) return fail("signers missing");
  const op = oneOf(uint(body, L.op, 255, "op"), LOG_OP, "log op");
  // A rotation names no account: its subject is empty.
  const named = body.has(L.subject) ? bin(body, L.subject, [0, ID], "subject") : null;
  const subject = named && named.length > 0 ? named : null;
  const role = body.has(L.role) ? oneOf(uint(body, L.role, 255, "role"), ROLE, "role") : null;
  return {
    dataset: bin(body, L.dataset, [ID], "dataset"),
    seq: uint(body, L.seq, Number.MAX_SAFE_INTEGER, "seq"),
    prevHash: bin(body, L.prevHash, [HASH], "previous hash"),
    op,
    subject,
    role,
    epoch: uint(body, L.epoch, U32, "epoch"),
    signers: signers.length,
    hash: logEntryHash(bodyBytes),
    bytes,
  };
}

function logEntryHash(body: Uint8Array): Uint8Array {
  const out = new Uint8Array(LOG_HASH_LABEL.length + body.length);
  out.set(LOG_HASH_LABEL);
  out.set(body, LOG_HASH_LABEL.length);
  return sha256(out);
}

export function encodeLogEntry(input: LogEntryInput): Uint8Array {
  const signers = input.signers ?? [new Uint8Array(ID).fill(9)];
  const body = new Map<number, CborValue>([
    [L.v, ENVELOPE_VERSION],
    [L.suite, SUITE],
    [L.dataset, input.dataset],
    [L.seq, input.seq],
    [L.prevHash, input.prevHash],
    [L.op, input.op],
    [L.epoch, input.epoch ?? 0],
    [L.signers, signers],
    [L.time, input.time ?? 0],
  ]);
  if (input.subject) body.set(L.subject, input.subject);
  if (input.role !== undefined) body.set(L.role, input.role);
  if (input.body !== undefined) body.set(L.body, input.body);
  const sigs = input.sigs ?? signers.map(() => new Uint8Array(SIG).fill(8));
  return encodeCbor([encodeCbor(body), sigs]);
}
