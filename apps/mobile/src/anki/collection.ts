import { z } from "zod";
import { type Piece, parseField } from "./html.ts";
import { bad } from "./package.ts";
import { isClozeConfig } from "./proto.ts";
import { type ReadDb, int, text } from "./sqlite.ts";

/// A note read from the collection: its two sides, and the deck its card is in.
export interface Note {
  front: Piece[];
  back: Piece[];
  deck: string;
}

/// What a collection holds, as far as Nookly reads it.
export interface Collection {
  notes: Note[];
  /// Cloze deletions, which Nookly has no card for.
  cloze: number;
  /// Notes with fewer than two fields, or with both empty.
  incomplete: number;
}

const FIELD_SEPARATOR = "\u001f";

async function hasTable(db: ReadDb, name: string): Promise<boolean> {
  const found = await db.all("SELECT name FROM sqlite_master WHERE type = 'table'");
  return found.some((row) => text(row.name) === name);
}

/// A JSON column of the oldest layout, as an object of objects (keyed by id).
async function legacyObjects(db: ReadDb, column: "models" | "decks") {
  const [row] = await db.all(`SELECT ${column} FROM col`);
  if (!row) throw bad("its collection is empty");
  let json: unknown;
  try {
    json = JSON.parse(text(row[column]));
  } catch {
    return {};
  }
  const parsed = z
    .record(
      z.string(),
      z.object({ type: z.number().optional(), name: z.string().optional() }).loose(),
    )
    .safeParse(json);
  return parsed.success ? parsed.data : {};
}

/// The ids of the note types that are cloze deletions.
async function clozeModels(db: ReadDb): Promise<Set<number>> {
  const found = new Set<number>();
  if (await hasTable(db, "notetypes")) {
    // The newest layout: the kind is the first field of the note type's config.
    for (const row of await db.all("SELECT id, config FROM notetypes")) {
      if (row.config instanceof Uint8Array && isClozeConfig(row.config)) found.add(int(row.id));
    }
    return found;
  }
  for (const [id, model] of Object.entries(await legacyObjects(db, "models"))) {
    if (model.type === 1) found.add(Number(id));
  }
  return found;
}

/// The names of the decks by id.
async function deckNames(db: ReadDb): Promise<Map<number, string>> {
  const names = new Map<number, string>();
  if (await hasTable(db, "decks")) {
    for (const row of await db.all("SELECT id, name FROM decks")) {
      // The newest layout separates a deck from its parent with a control character.
      names.set(int(row.id), text(row.name).replaceAll(FIELD_SEPARATOR, "::"));
    }
    return names;
  }
  for (const [id, deck] of Object.entries(await legacyObjects(db, "decks"))) {
    if (deck.name !== undefined) names.set(Number(id), deck.name);
  }
  return names;
}

export async function readCollection(db: ReadDb): Promise<Collection> {
  const cloze = await clozeModels(db);
  const names = await deckNames(db);
  // The deck of a note is the one its first card is in (the original one, for a card that
  // sits in a filtered deck right now).
  const deckOf = new Map<number, number>();
  const cards = await db.all(
    "SELECT nid, CASE WHEN odid != 0 THEN odid ELSE did END AS deck FROM cards ORDER BY id",
  );
  for (const row of cards) {
    const note = int(row.nid);
    if (!deckOf.has(note)) deckOf.set(note, int(row.deck));
  }
  const collection: Collection = { notes: [], cloze: 0, incomplete: 0 };
  for (const row of await db.all("SELECT id, mid, flds FROM notes ORDER BY id")) {
    if (cloze.has(int(row.mid))) {
      collection.cloze += 1;
      continue;
    }
    const [front, back] = text(row.flds).split(FIELD_SEPARATOR);
    if (front === undefined || back === undefined) {
      collection.incomplete += 1;
      continue;
    }
    const sides = { front: parseField(front), back: parseField(back) };
    if (sides.front.length === 0 && sides.back.length === 0) {
      collection.incomplete += 1;
      continue;
    }
    const deck = deckOf.get(int(row.id));
    collection.notes.push({
      ...sides,
      deck: (deck === undefined ? undefined : names.get(deck)) ?? "",
    });
  }
  return collection;
}

/// The top level of a deck's name: `Biology::Cells` is filed under `Biology`.
export const topDeck = (name: string) => (name.split("::")[0] ?? "").trim();
