/// Deterministic CBOR (RFC 8949 4.2.1), the subset the v2 sync uses: unsigned integers,
/// byte strings, text, arrays, maps, `true`, `false` and `null`. The decoder refuses every
/// other form (negative numbers, floats, tags, indefinite lengths, numbers or lengths not in
/// their shortest form, unsorted or repeated map keys), so one value has exactly one
/// encoding and a signature over it can be checked against the bytes as sent.

export type CborValue =
  | number
  | Uint8Array
  | string
  | boolean
  | null
  | CborValue[]
  | Map<number | string, CborValue>;

export class CborError extends Error {}

export const isCborNumber = (value: CborValue | undefined): value is number =>
  typeof value === "number";
export const isCborText = (value: CborValue | undefined): value is string =>
  typeof value === "string";

const MAX_DEPTH = 16;

function head(major: number, value: number): Uint8Array {
  if (!Number.isSafeInteger(value) || value < 0) throw new CborError("not an unsigned integer");
  if (value < 24) return Uint8Array.of((major << 5) | value);
  if (value < 0x100) return Uint8Array.of((major << 5) | 24, value);
  if (value < 0x10000) return Uint8Array.of((major << 5) | 25, value >> 8, value & 0xff);
  if (value < 0x100000000) {
    const out = new Uint8Array(5);
    out[0] = (major << 5) | 26;
    new DataView(out.buffer).setUint32(1, value);
    return out;
  }
  const out = new Uint8Array(9);
  out[0] = (major << 5) | 27;
  new DataView(out.buffer).setBigUint64(1, BigInt(value));
  return out;
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return a.length - b.length;
}

function concat(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

function encodeInto(value: CborValue, parts: Uint8Array[]) {
  if (isCborNumber(value)) parts.push(head(0, value));
  else if (value instanceof Uint8Array) parts.push(head(2, value.length), value);
  else if (isCborText(value)) {
    const bytes = new TextEncoder().encode(value);
    parts.push(head(3, bytes.length), bytes);
  } else if (Array.isArray(value)) {
    parts.push(head(4, value.length));
    for (const item of value) encodeInto(item, parts);
  } else if (value instanceof Map) {
    const entries = [...value].map(([k, v]) => [encodeCbor(k), encodeCbor(v)] as const);
    entries.sort((a, b) => compareBytes(a[0], b[0]));
    parts.push(head(5, entries.length));
    for (const [k, v] of entries) parts.push(k, v);
  } else if (value === false) parts.push(Uint8Array.of(0xf4));
  else if (value === true) parts.push(Uint8Array.of(0xf5));
  else if (value === null) parts.push(Uint8Array.of(0xf6));
  else throw new CborError("a value CBOR here can't hold");
}

export function encodeCbor(value: CborValue): Uint8Array {
  const parts: Uint8Array[] = [];
  encodeInto(value, parts);
  return concat(parts);
}

class Reader {
  at = 0;
  constructor(readonly bytes: Uint8Array) {}

  take(n: number): Uint8Array {
    if (n > this.bytes.length - this.at) throw new CborError("truncated");
    const out = this.bytes.subarray(this.at, this.at + n);
    this.at += n;
    return out;
  }

  /// The argument of an item's head, refused when not in its shortest form.
  argument(info: number): number {
    if (info < 24) return info;
    const view = (n: number) => {
      const b = this.take(n);
      return new DataView(b.buffer, b.byteOffset, n);
    };
    let value: number;
    if (info === 24) value = view(1).getUint8(0);
    else if (info === 25) value = view(2).getUint16(0);
    else if (info === 26) value = view(4).getUint32(0);
    else if (info === 27) {
      const big = view(8).getBigUint64(0);
      if (big > BigInt(Number.MAX_SAFE_INTEGER)) throw new CborError("number too large");
      value = Number(big);
    } else throw new CborError("indefinite length or reserved form");
    const shortest = info === 24 ? 24 : info === 25 ? 0x100 : info === 26 ? 0x10000 : 0x100000000;
    if (value < shortest) throw new CborError("not in its shortest form");
    return value;
  }

  item(depth: number): CborValue {
    if (depth > MAX_DEPTH) throw new CborError("nested too deep");
    const [first] = this.take(1);
    const major = first >> 5;
    const info = first & 0x1f;
    if (major === 7) {
      if (first === 0xf4) return false;
      if (first === 0xf5) return true;
      if (first === 0xf6) return null;
      throw new CborError("float or simple value");
    }
    const arg = this.argument(info);
    switch (major) {
      case 0:
        return arg;
      case 2:
        return this.take(arg).slice();
      case 3:
        try {
          return new TextDecoder("utf-8", { fatal: true }).decode(this.take(arg));
        } catch (error) {
          if (error instanceof CborError) throw error;
          throw new CborError("text is not UTF-8");
        }
      case 4: {
        if (arg > this.bytes.length - this.at) throw new CborError("truncated");
        const out: CborValue[] = [];
        for (let i = 0; i < arg; i++) out.push(this.item(depth + 1));
        return out;
      }
      case 5: {
        if (arg > this.bytes.length - this.at) throw new CborError("truncated");
        const out = new Map<number | string, CborValue>();
        let previous: Uint8Array | null = null;
        for (let i = 0; i < arg; i++) {
          const start = this.at;
          const key = this.item(depth + 1);
          if (!isCborNumber(key) && !isCborText(key)) {
            throw new CborError("map key is not a number or text");
          }
          const raw = this.bytes.subarray(start, this.at);
          if (previous && compareBytes(previous, raw) >= 0) {
            throw new CborError("map keys unsorted or repeated");
          }
          previous = raw;
          out.set(key, this.item(depth + 1));
        }
        return out;
      }
      default:
        throw new CborError("negative number or tag");
    }
  }
}

/// Decodes exactly one item; anything left after it is refused.
export function decodeCbor(bytes: Uint8Array): CborValue {
  const reader = new Reader(bytes);
  const value = reader.item(0);
  if (reader.at !== bytes.length) throw new CborError("bytes after the item");
  return value;
}
