import { z } from "zod";
import { type Piece, parseField } from "./html.ts";
import { bad } from "./package.ts";
import { isClozeConfig, protoFields } from "./proto.ts";
import { type ReadDb, int, text } from "./sqlite.ts";
import { renderTemplate } from "./template.ts";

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
      z
        .object({
          type: z.number().optional(),
          name: z.string().optional(),
          flds: z
            .array(z.object({ name: z.string(), ord: z.number().optional() }).loose())
            .optional(),
          tmpls: z
            .array(
              z
                .object({
                  ord: z.number().optional(),
                  qfmt: z.string().optional(),
                  afmt: z.string().optional(),
                })
                .loose(),
            )
            .optional(),
        })
        .loose(),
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

/// What a note type shows: the names of its fields and its first template.
interface NoteType {
  fields: string[];
  question: string;
  answer: string;
}

const byOrder = <T extends { ord?: number | undefined }>(items: T[] = []) =>
  [...items].sort((a, b) => (a.ord ?? 0) - (b.ord ?? 0));

/// The note types by id. Those whose fields or template cannot be read are left out.
async function noteTypes(db: ReadDb): Promise<Map<number, NoteType>> {
  const found = new Map<number, NoteType>();
  const entry = (id: number) => {
    const known = found.get(id) ?? { fields: [], question: "", answer: "" };
    found.set(id, known);
    return known;
  };
  if (await hasTable(db, "notetypes")) {
    // The newest layout: fields and templates are tables of their own.
    if (await hasTable(db, "fields")) {
      for (const row of await db.all("SELECT ntid, name FROM fields ORDER BY ntid, ord")) {
        entry(int(row.ntid)).fields.push(text(row.name));
      }
    }
    if (await hasTable(db, "templates")) {
      const seen = new Set<number>();
      for (const row of await db.all("SELECT ntid, config FROM templates ORDER BY ntid, ord")) {
        const id = int(row.ntid);
        if (seen.has(id) || !(row.config instanceof Uint8Array)) continue;
        seen.add(id);
        const note = entry(id);
        const decoder = new TextDecoder();
        for (const { field, wire } of protoFields(row.config)) {
          if (wire.kind !== "bytes") continue;
          if (field === 1) note.question = decoder.decode(wire.bytes);
          else if (field === 2) note.answer = decoder.decode(wire.bytes);
        }
      }
    }
  } else {
    for (const [id, model] of Object.entries(await legacyObjects(db, "models"))) {
      const [template] = byOrder(model.tmpls);
      found.set(Number(id), {
        fields: byOrder(model.flds).map((f) => f.name),
        question: template?.qfmt ?? "",
        answer: template?.afmt ?? "",
      });
    }
  }
  for (const [id, note] of found) {
    if (note.fields.length === 0 || note.question.trim() === "") found.delete(id);
  }
  return found;
}

/// The two sides of a note: what its note type's first template shows, or its first two fields
/// when the note type has none Nookly can read or the template shows nothing.
function sidesOf(
  noteType: NoteType | undefined,
  fields: [string, string, ...string[]],
): Pick<Note, "front" | "back"> {
  if (noteType) {
    const values = new Map(noteType.fields.map((name, index) => [name, fields[index] ?? ""]));
    const front = parseField(renderTemplate(noteType.question, values, ""));
    // The answer repeats the question as `{{FrontSide}}`; the back is what it adds.
    const back = parseField(renderTemplate(noteType.answer, values, ""));
    if (front.length > 0 || back.length > 0) return { front, back };
  }
  return { front: parseField(fields[0]), back: parseField(fields[1]) };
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
  const types = await noteTypes(db);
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
    const [front, back, ...more] = text(row.flds).split(FIELD_SEPARATOR);
    if (front === undefined || back === undefined) {
      collection.incomplete += 1;
      continue;
    }
    const sides = sidesOf(types.get(int(row.mid)), [front, back, ...more]);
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
