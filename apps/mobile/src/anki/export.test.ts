import {
  type LocalDb,
  createCard,
  createDeck,
  createPage,
  createSpace,
  deleteCard,
  listCards,
} from "@nookly/shared/data";
import { NodeSqliteDriver } from "@nookly/shared/testing";
import { createHash } from "node:crypto";
import { z } from "zod";
import { type ExportFile, type ExportFiles, exportApkg } from "./export.ts";
import { importApkg } from "./import.ts";
import { nodeEngine } from "./test-sqlite.ts";
import { type ByteSink, memorySource, readEntry, readZip } from "./zip.ts";

const bytes = (s: string) => new TextEncoder().encode(s);

let ids = 0;
async function setup() {
  const driver = new NodeSqliteDriver();
  const db: LocalDb = {
    driver,
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
    now: () => new Date(),
  };
  const space = await createSpace(db, "Work", "#0070f3");
  const other = await createSpace(db, "Home", "#111111");
  return { db, driver, space, other };
}

/// The Files of a test, by id.
function filesOf(held: Record<string, { name: string; data: Uint8Array } | null>): ExportFiles {
  return {
    find: async (id): Promise<ExportFile | null> => {
      const file = held[id];
      if (!file) return null;
      return {
        name: file.name,
        chunks: async function* () {
          // In two pieces, as a file read from the phone arrives.
          yield file.data.subarray(0, 1);
          yield file.data.subarray(1);
        },
      };
    },
  };
}

class Collected implements ByteSink {
  private readonly parts: Uint8Array[] = [];
  async write(chunk: Uint8Array) {
    this.parts.push(chunk);
  }
  get bytes() {
    return Uint8Array.from(this.parts.flatMap((p) => [...p]));
  }
}

const none = filesOf({});
const mention = (id: string, name: string) => `[${name}](mention:${id})`;
const block = (type: string, content: string) => ({ type, content });

/// What a package written by the export holds: the collection's tables and the media.
async function open(zip: Uint8Array) {
  const source = memorySource(zip);
  const entries = await readZip(source);
  const read = async (name: string) => {
    const entry = entries.get(name);
    if (!entry) throw new Error(`${name} is missing`);
    return readEntry(source, entry, 10_000_000);
  };
  const database = await nodeEngine.read(await read("collection.anki2"));
  const media = z
    .record(z.string(), z.string())
    .parse(JSON.parse(new TextDecoder().decode(await read("media"))));
  return { database, media, read };
}

describe("exporting an Anki package", () => {
  it("is a package Anki opens, with the cards as new notes", async () => {
    const { db, space } = await setup();
    const deck = await createDeck(db, space, "Biology & more");
    await createCard(db, deck, "What is **hello**?", "a $x<y$ with `code` and\na second line");
    await createCard(
      db,
      deck,
      {
        blocks: [block("paragraph", "Name this"), block("image", mention("cell", "cell.png"))],
      },
      {
        blocks: [
          block("heading2", "Answer"),
          block("bulleted_list", "one\n**two**"),
          block("code", "a < b"),
        ],
      },
    );
    const trashed = await createCard(db, deck, "gone", "gone");
    await deleteCard(db, trashed);
    const png = Uint8Array.from([137, 80, 78, 71, 1, 2, 3]);
    const sink = new Collected();
    const result = await exportApkg(
      db,
      deck,
      nodeEngine,
      filesOf({ cell: { name: "cell.png", data: png } }),
      sink,
    );
    expect(result).toEqual({ cards: 2, left: [] });

    const { database, media, read } = await open(sink.bytes);
    // The shape Anki's own importer checks.
    const [col] = await database.all("SELECT ver, models, decks FROM col");
    expect(col?.ver).toBe(11);
    const model = z
      .object({ flds: z.array(z.unknown()), tmpls: z.array(z.object({ qfmt: z.string() })) })
      .parse(Object.values(JSON.parse(String(col?.models)))[0]);
    expect(model.flds).toHaveLength(2);
    expect(model.tmpls[0]?.qfmt).toBe("{{Front}}");
    const names = z
      .array(z.object({ name: z.string() }))
      .parse(Object.values(JSON.parse(String(col?.decks))))
      .map((d) => d.name);
    expect(names).toContain("Biology & more");
    expect(names).toContain("Default");
    expect(await database.all("SELECT id FROM notes")).toHaveLength(2);
    expect(
      await database.all("SELECT id FROM cards WHERE type = 0 AND queue = 0 AND reps = 0"),
    ).toHaveLength(2);

    const notes = await database.all("SELECT flds, sfld, csum, guid FROM notes ORDER BY id");
    const first = String(notes[0]?.flds).split("\u001f");
    expect(first[0]).toBe("What is <b>hello</b>?");
    expect(first[1]).toBe("a \\(x&lt;y\\) with <code>code</code> and<br>a second line");
    expect(notes[0]?.sfld).toBe("What is hello?");
    expect(String(notes[0]?.guid).startsWith("nookly-")).toBe(true);
    // The checksum Anki finds duplicates by: the start of the SHA-1 of the plain text.
    const sum = createHash("sha1").update("What is hello?").digest().readUInt32BE(0);
    expect(notes[0]?.csum).toBe(sum);

    const second = String(notes[1]?.flds).split("\u001f");
    expect(second[0]).toBe('<div>Name this</div><div><img src="cell.png"></div>');
    expect(second[1]).toBe(
      "<h2>Answer</h2><ul><li>one</li><li><b>two</b></li></ul><pre><code>a &lt; b</code></pre>",
    );
    // The picture is in the package under the name the note uses.
    expect(media).toEqual({ "0": "cell.png" });
    expect(await read("0")).toEqual(png);
    await database.close();
  });

  it("survives the trip through Anki's format", async () => {
    const { db, driver, space, other } = await setup();
    const deck = await createDeck(db, space, "Round trip");
    await createCard(db, deck, "Force", "mass $\\times$ acceleration");
    await createCard(
      db,
      deck,
      {
        blocks: [
          block("paragraph", "Name this"),
          block("image", mention("cell", "cell.png")),
          block("audio", mention("ding", "ding.mp3")),
        ],
      },
      { blocks: [block("paragraph", "A **cell**"), block("numbered_list", "one\ntwo")] },
    );
    await createCard(db, deck, "Same picture", {
      blocks: [block("image", mention("cell", "cell.png"))],
    });
    const png = Uint8Array.from([137, 80, 78, 71, 9, 9, 9]);
    const sink = new Collected();
    await exportApkg(
      db,
      deck,
      nodeEngine,
      filesOf({
        cell: { name: "cell.png", data: png },
        ding: { name: "ding.mp3", data: bytes("mp3") },
      }),
      sink,
    );
    const { media, database } = await open(sink.bytes);
    await database.close();
    expect(Object.keys(media)).toHaveLength(2);

    const kept = new Map<string, Uint8Array>();
    const place = {
      put: async (name: string, data: Uint8Array) => {
        kept.set(name, data);
        return { path: `file:///${name}`, created: true };
      },
      remove: async () => {},
    };
    const files = Number(driver.rows("SELECT COUNT(*) AS n FROM files")[0]?.n);
    const imported = await importApkg(
      db,
      other,
      memorySource(sink.bytes),
      "t.apkg",
      nodeEngine,
      place,
    );
    expect(Number(driver.rows("SELECT COUNT(*) AS n FROM files")[0]?.n)).toBe(files + 2);
    expect(kept.get("cell.png")).toEqual(png);
    const cards = await listCards(db, imported);
    expect([cards[0]?.front, cards[0]?.back]).toEqual(["Force", "mass $\\times$ acceleration"]);
    expect(cards[1]?.frontBlocks?.map((b) => b.type)).toEqual(["paragraph", "image", "audio"]);
    expect(cards[1]?.backBlocks?.map((b) => [b.type, b.content])).toEqual([
      ["paragraph", "A **cell**"],
      ["numbered_list", "one\ntwo"],
    ]);
    // The same picture on a later card is the same new File.
    const imageId = /mention:([\w-]+)/.exec(cards[1]?.frontBlocks?.[1]?.content ?? "")?.[1] ?? "";
    expect(cards[2]?.backBlocks?.[0]?.content).toContain(imageId);
    // The original deck is untouched.
    expect(await listCards(db, deck)).toHaveLength(3);
  });

  it("names the Files that cannot travel, and keeps Files with one name apart", async () => {
    const { db, space } = await setup();
    const deck = await createDeck(db, space, "D");
    await createCard(
      db,
      deck,
      {
        blocks: [
          block("image", mention("one", "image.png")),
          block("image", mention("two", "image.png")),
        ],
      },
      {
        blocks: [
          block("image", mention("gone", "gone.png")),
          block("image", "https://example.com/web.png"),
          block("file", "[report.pdf](mention:whatever)"),
          block("image", "/Users/me/holiday.png"),
        ],
      },
    );
    const sink = new Collected();
    const result = await exportApkg(
      db,
      deck,
      nodeEngine,
      filesOf({
        one: { name: "image.png", data: bytes("one") },
        two: { name: "image.png", data: bytes("two") },
        gone: null,
      }),
      sink,
    );
    expect(result.left).toEqual(["gone.png"]);
    const { media, database } = await open(sink.bytes);
    expect(Object.values(media)).toEqual(["image.png", "image-2.png"]);
    const [note] = await database.all("SELECT flds FROM notes");
    const back = String(note?.flds).split("\u001f")[1] ?? "";
    expect(back).toContain("<div>gone.png</div>");
    expect(back).toContain('<img src="https://example.com/web.png">');
    expect(back).toContain("<div>report.pdf</div>");
    expect(back).toContain("/Users/me/holiday.png");
    await database.close();
  });

  it("exports only a deck, and writes nothing when it cannot", async () => {
    const { db, space } = await setup();
    const note = await createPage(db, space, "note", "N");
    const sink = new Collected();
    await expect(exportApkg(db, note, nodeEngine, none, sink)).rejects.toThrow(
      "Only a deck can be saved as an Anki deck.",
    );
    await expect(exportApkg(db, "missing", nodeEngine, none, sink)).rejects.toThrow("isn't here");
    expect(sink.bytes).toHaveLength(0);

    // An empty deck is a package with no notes.
    const deck = await createDeck(db, space, "Empty");
    await exportApkg(db, deck, nodeEngine, none, sink);
    const { media, database } = await open(sink.bytes);
    expect([
      (await database.all("SELECT id FROM notes")).length,
      Object.keys(media).length,
    ]).toEqual([0, 0]);
    await database.close();
  });
});
