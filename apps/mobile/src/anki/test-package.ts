import { zipSync } from "fflate";
import { zstdCompressSync } from "node:zlib";
import { ANKI_SCHEMA } from "./schema.ts";
import { buildDatabase } from "./test-sqlite.ts";
import type { DatabaseSync } from "node:sqlite";

export const BASIC = 1001;
export const CLOZE = 1002;
export const ONE_FIELD = 1003;
export const DECK = 2001;
export const OTHER_DECK = 2002;
export const DEFAULT_DECK = 1;

/// A note of a test package: its note type, its fields and the deck its card is in.
export interface TestNote {
  model: number;
  fields: string[];
  deck: number;
}

export const basic = (front: string, back: string): TestNote => ({
  model: BASIC,
  fields: [front, back],
  deck: DECK,
});

/// `Legacy` is `collection.anki2` and a JSON list of media; `Newest` is `collection.anki21b`,
/// compressed with zstd, and a protocol buffer list of media.
export type Layout = "legacy" | "newest";

function insertNotes(db: DatabaseSync, notes: TestNote[]) {
  for (const [index, note] of notes.entries()) {
    const id = index + 1;
    db.prepare("INSERT INTO notes VALUES (?, ?, ?, 0, -1, '', ?, '', 0, 0, '')").run(
      id,
      `g${id}`,
      note.model,
      note.fields.join("\u001f"),
    );
    db.prepare(
      "INSERT INTO cards VALUES (?, ?, ?, 0, 0, -1, 0, 0, ?, 0, 0, 0, 0, 0, 0, 0, 0, '')",
    ).run(id, id, note.deck, id);
  }
}

function legacyCollection(db: DatabaseSync, notes: TestNote[]) {
  db.exec(ANKI_SCHEMA);
  const models = {
    [BASIC]: { name: "Basic", type: 0 },
    [CLOZE]: { name: "Cloze", type: 1 },
    [ONE_FIELD]: { name: "One", type: 0 },
  };
  const decks = {
    [DEFAULT_DECK]: { name: "Default" },
    [DECK]: { name: "Biology::Cells" },
    [OTHER_DECK]: { name: "Chemistry" },
  };
  db.prepare("INSERT INTO col VALUES (1, 0, 0, 0, 11, 0, 0, 0, '{}', ?, ?, '{}', '{}')").run(
    JSON.stringify(models),
    JSON.stringify(decks),
  );
  insertNotes(db, notes);
}

function newestCollection(db: DatabaseSync, notes: TestNote[]) {
  db.exec(ANKI_SCHEMA);
  db.exec(`CREATE TABLE notetypes (id integer primary key, name text not null,
    mtime_secs integer not null, usn integer not null, config blob not null);
    CREATE TABLE decks (id integer primary key, name text not null);`);
  // The kind of a note type is the first field of its config: 1 is cloze.
  for (const [id, name, config] of [
    [BASIC, "Basic", [0x10, 0x02]],
    [CLOZE, "Cloze", [0x08, 0x01]],
    [ONE_FIELD, "One", []],
  ] as const) {
    db.prepare("INSERT INTO notetypes VALUES (?, ?, 0, 0, ?)").run(
      id,
      name,
      Uint8Array.from(config),
    );
  }
  for (const [id, name] of [
    [DEFAULT_DECK, "Default"],
    [DECK, "Biology\u001fCells"],
    [OTHER_DECK, "Chemistry"],
  ] as const) {
    db.prepare("INSERT INTO decks VALUES (?, ?)").run(id, name);
  }
  // The newest layout keeps no models in the `col` row.
  db.exec("INSERT INTO col VALUES (1, 0, 0, 0, 18, 0, 0, 0, '', '', '', '', '')");
  insertNotes(db, notes);
}

/// One entry of the protobuf list of media: its name.
function protoMedia(names: string[]): Uint8Array {
  const list: number[] = [];
  for (const name of names) {
    const bytes = [...new TextEncoder().encode(name)];
    // A size and a checksum the import ignores.
    const entry = [0x0a, bytes.length, ...bytes, 0x10, 0x01, 0x1a, 0x01, 0x00];
    list.push(0x0a, entry.length, ...entry);
  }
  return Uint8Array.from(list);
}

export type TestMedia = [name: string, bytes: Uint8Array][];

/// The bytes of a package holding `notes` and the media `(name, bytes)`.
export async function buildPackage(
  layout: Layout,
  notes: TestNote[],
  media: TestMedia = [],
): Promise<Uint8Array> {
  const collection = await buildDatabase((db) =>
    layout === "legacy" ? legacyCollection(db, notes) : newestCollection(db, notes),
  );
  const squash = (bytes: Uint8Array) =>
    layout === "legacy" ? bytes : new Uint8Array(zstdCompressSync(bytes));
  const list =
    layout === "legacy"
      ? new TextEncoder().encode(
          JSON.stringify(Object.fromEntries(media.map(([name], i) => [String(i), name]))),
        )
      : protoMedia(media.map(([name]) => name));
  const entries = [
    [layout === "legacy" ? "collection.anki2" : "collection.anki21b", squash(collection)],
    ["media", squash(list)],
    ...media.map(([, bytes], index) => [String(index), squash(bytes)] as const),
  ] as const;
  return zipSync(Object.fromEntries(entries), { level: 0 });
}
