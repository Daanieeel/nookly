import { describe, expect, it } from "bun:test";
import { CborError, type CborValue, decodeCbor, encodeCbor } from "../src/v2/cbor.ts";

const hex = (s: string) => Uint8Array.from(Buffer.from(s.replace(/\s/g, ""), "hex"));
const toHex = (b: Uint8Array) => Buffer.from(b).toString("hex");

// Deterministic CBOR (RFC 8949 4.2.1): the shortest form of every number and length, map
// keys sorted by their encoded bytes, no indefinite lengths, no floats or tags.
describe("deterministic CBOR", () => {
  it("encodes numbers and lengths in their shortest form", () => {
    expect(toHex(encodeCbor(0))).toBe("00");
    expect(toHex(encodeCbor(23))).toBe("17");
    expect(toHex(encodeCbor(24))).toBe("1818");
    expect(toHex(encodeCbor(255))).toBe("18ff");
    expect(toHex(encodeCbor(256))).toBe("190100");
    expect(toHex(encodeCbor(65536))).toBe("1a00010000");
    expect(toHex(encodeCbor(2 ** 32))).toBe("1b0000000100000000");
    expect(toHex(encodeCbor(new Uint8Array([1, 2])))).toBe("420102");
    expect(toHex(encodeCbor("a"))).toBe("6161");
    expect(toHex(encodeCbor([1, true, false, null]))).toBe("8401f5f4f6");
  });

  it("sorts map keys by their encoded bytes", () => {
    const map = new Map<number | string, number>([
      [10, 1],
      [1, 2],
      ["b", 3],
      ["a", 4],
    ]);
    // 01 < 0a < 61 61 ("a") < 61 62 ("b")
    expect(toHex(encodeCbor(map))).toBe("a4 0102 0a01 616104 616203".replace(/\s/g, ""));
  });

  it("round trips", () => {
    const value = new Map<number | string, CborValue>([
      [0, 1],
      [1, new Uint8Array(16).fill(7)],
      [2, [1, 2, new Map([["x", "y"]])]],
      [3, 2 ** 40],
    ]);
    expect(decodeCbor(encodeCbor(value))).toEqual(value);
  });

  it("refuses anything that is not in its deterministic form", () => {
    const refused = {
      "a number not in its shortest form": "1817",
      "a length not in its shortest form": "5801 00",
      "an indefinite length": "5f 41 00 ff",
      "a float": "f9 3c00",
      "a tag": "c1 00",
      "negative numbers": "20",
      "unsorted map keys": "a2 0a01 0102",
      "a duplicate map key": "a2 0101 0102",
      "bytes after the item": "00 00",
      "a truncated item": "42 01",
      "text that is not UTF-8": "61 ff",
      "a number past what JavaScript holds exactly": "1b 0020000000000000",
    };
    for (const [what, bytes] of Object.entries(refused)) {
      expect(() => decodeCbor(hex(bytes)), what).toThrow(CborError);
    }
  });

  it("refuses nesting deeper than it needs", () => {
    const deep = new Uint8Array(100).fill(0x81);
    expect(() => decodeCbor(Uint8Array.from([...deep, 0]))).toThrow(CborError);
  });
});
