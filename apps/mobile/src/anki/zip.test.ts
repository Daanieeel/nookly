import { zipSync, deflateSync } from "fflate";
import { zstdCompressSync } from "node:zlib";
import { type ByteSink, type NewEntry, memorySource, readEntry, readZip, writeZip } from "./zip.ts";
import { unzstd } from "./zstd.ts";

const bytes = (s: string) => new TextEncoder().encode(s);

describe("reading a zip", () => {
  it("lists entries and reads stored and deflated ones", async () => {
    const zip = zipSync({
      "a.txt": [bytes("hello hello hello hello"), { level: 6 }],
      "b.bin": [Uint8Array.from([1, 2, 3]), { level: 0 }],
      "ü é.txt": bytes("names are utf-8"),
    });
    const source = memorySource(zip);
    const entries = await readZip(source);
    expect([...entries.keys()].sort()).toEqual(["a.txt", "b.bin", "ü é.txt"].sort());
    const read = async (name: string) => {
      const entry = entries.get(name);
      if (!entry) throw new Error(name);
      return new TextDecoder().decode(await readEntry(source, entry, 1000));
    };
    expect(await read("a.txt")).toBe("hello hello hello hello");
    expect(await read("ü é.txt")).toBe("names are utf-8");
    const stored = entries.get("b.bin");
    expect(stored && (await readEntry(source, stored, 10))).toEqual(Uint8Array.from([1, 2, 3]));
  });

  it("refuses what is not a zip, and an entry larger than the limit", async () => {
    await expect(readZip(memorySource(bytes("not a zip file at all")))).rejects.toThrow(
      "it is not a zip file",
    );
    await expect(readZip(memorySource(new Uint8Array()))).rejects.toThrow();
    const source = memorySource(zipSync({ "big.txt": bytes("x".repeat(500)) }));
    const entry = (await readZip(source)).get("big.txt");
    if (!entry) throw new Error("missing");
    await expect(readEntry(source, entry, 100)).rejects.toThrow("big.txt is too large");
  });

  it("does not let an entry grow past the size its directory states", async () => {
    // An entry that says it holds 10 bytes and deflates to 100000.
    const zip = zipSync({ "bomb.txt": bytes("0123456789") });
    const source = memorySource(zip);
    const entry = (await readZip(source)).get("bomb.txt");
    if (!entry) throw new Error("missing");
    const bomb = deflateSync(new Uint8Array(100_000));
    const lying = { ...entry, method: 8, compressed: bomb.length };
    const patched = new Uint8Array([...zip.subarray(0, 30 + entry.name.length), ...bomb]);
    await expect(readEntry(memorySource(patched), lying, 1000)).rejects.toThrow();
  });
});

describe("writing a zip", () => {
  async function written(entries: NewEntry[]): Promise<Uint8Array> {
    const parts: Uint8Array[] = [];
    const sink: ByteSink = { write: async (chunk) => void parts.push(chunk) };
    await writeZip(
      sink,
      (async function* () {
        yield* entries;
      })(),
    );
    return Uint8Array.from(parts.flatMap((p) => [...p]));
  }
  async function* pieces(...chunks: Uint8Array[]) {
    yield* chunks;
  }

  it("writes what it reads back", async () => {
    const zip = await written([
      { name: "collection.anki2", stored: false, chunks: pieces(bytes("sql"), bytes("ite")) },
      { name: "0", stored: true, chunks: pieces(Uint8Array.from([9, 8, 7])) },
      { name: "ü.txt", stored: false, chunks: pieces(bytes("x")) },
    ]);
    const source = memorySource(zip);
    const entries = await readZip(source);
    expect([...entries.keys()]).toEqual(["collection.anki2", "0", "ü.txt"]);
    const first = entries.get("collection.anki2");
    const second = entries.get("0");
    expect(first && new TextDecoder().decode(await readEntry(source, first, 100))).toBe("sqlite");
    expect(second && (await readEntry(source, second, 100))).toEqual(Uint8Array.from([9, 8, 7]));
    expect(second?.method).toBe(0);
  });

  it("writes a package with no entries", async () => {
    const zip = await written([]);
    expect([...(await readZip(memorySource(zip))).keys()]).toEqual([]);
  });
});

describe("zstd", () => {
  it("decompresses a frame", () => {
    const original = bytes("a card ".repeat(2000));
    expect(unzstd(zstdCompressSync(original), 1_000_000)).toEqual(original);
    expect(unzstd(zstdCompressSync(new Uint8Array()), 10)).toEqual(new Uint8Array());
  });

  it("stops a frame that grows past the limit", () => {
    const bomb = zstdCompressSync(new Uint8Array(5_000_000));
    expect(() => unzstd(bomb, 1_000_000)).toThrow("too large");
  });

  it("refuses data that is not zstd", () => {
    expect(() => unzstd(bytes("this is plain text, not zstd"), 1000)).toThrow();
  });
});
