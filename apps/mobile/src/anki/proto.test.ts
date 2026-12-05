import { isClozeConfig, mediaOfProto, protoFields } from "./proto.ts";

const text = (s: string) => new TextEncoder().encode(s);
/// A length delimited field: its tag, length and bytes.
const bytesField = (field: number, bytes: Uint8Array) => [(field << 3) | 2, bytes.length, ...bytes];

describe("protobuf", () => {
  it("reads varints, byte strings and skips fixed width fields", () => {
    const message = Uint8Array.from([
      // field 1 varint 300
      0x08, 0xac, 0x02,
      // field 2 bytes "hi"
      0x12, 2, 0x68, 0x69,
      // a fixed32 and a fixed64, skipped
      0x2d, 1, 2, 3, 4, 0x19, 1, 2, 3, 4, 5, 6, 7, 8,
      // field 4 varint 7
      0x20, 0x07,
    ]);
    expect(protoFields(message)).toEqual([
      { field: 1, wire: { kind: "varint", value: 300 } },
      { field: 2, wire: { kind: "bytes", bytes: text("hi") } },
      { field: 4, wire: { kind: "varint", value: 7 } },
    ]);
  });

  it("stops at a field that does not fit instead of reading past the end", () => {
    expect(protoFields(Uint8Array.from([0x0a, 9, 1, 2]))).toEqual([]);
    expect(protoFields(Uint8Array.from([0x08, 0x80]))).toEqual([]);
    expect(protoFields(Uint8Array.from([0x0b]))).toEqual([]);
  });

  it("reads a number beyond 32 bits", () => {
    // 2^40 as a varint.
    const bytes = Uint8Array.from([0x08, 0x80, 0x80, 0x80, 0x80, 0x80, 0x20]);
    expect(protoFields(bytes)).toEqual([{ field: 1, wire: { kind: "varint", value: 2 ** 40 } }]);
  });

  it("lists the media of a package, numbered by position unless an entry says otherwise", () => {
    const entry = (name: string, number?: number) =>
      bytesField(
        1,
        Uint8Array.from([...bytesField(1, text(name)), ...(number ? [0xf8, 0x0f, number] : [])]),
      );
    const message = Uint8Array.from([...entry("a.png"), ...entry("b é.mp3", 9), ...entry("c.jpg")]);
    expect(mediaOfProto(message)).toEqual([
      ["a.png", "0"],
      ["b é.mp3", "9"],
      ["c.jpg", "2"],
    ]);
  });

  it("knows a cloze note type from its config", () => {
    expect(isClozeConfig(Uint8Array.from([0x08, 0x01, 0x10, 0x05]))).toBe(true);
    expect(isClozeConfig(Uint8Array.from([0x08, 0x00]))).toBe(false);
    expect(isClozeConfig(new Uint8Array())).toBe(false);
  });
});
