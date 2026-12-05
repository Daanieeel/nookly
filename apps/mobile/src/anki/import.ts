import {
  type CardFace,
  type ImportPreview,
  type LocalDb,
  addFileStatements,
  createCardStatement,
  createDeckStatements,
  write,
} from "@nookly/shared/data";
import type { SqlStatement } from "@nookly/shared/sync";
import { type Collection, type Note, readCollection, topDeck } from "./collection.ts";
import { type Piece, percentDecode } from "./html.ts";
import { AnkiError, AnkiPackage, MAX_MEDIA_BYTES } from "./package.ts";
import type { AnkiSqlite } from "./sqlite.ts";
import type { ByteSource } from "./zip.ts";

/// Cards the import preview lists; the count is always the real one.
const PREVIEW_ITEMS = 500;

const isWeb = (src: string) => src.startsWith("http://") || src.startsWith("https://");

const fileNameOf = (src: string) => percentDecode(src.split("/").pop() ?? src);

const isVideo = (name: string) => /\.(mp4|webm|mov|mkv|avi|m4v)$/i.test(name);

const plural = (count: number, one: string, many: string) =>
  count === 1 ? `1 ${one}` : `${count} ${many}`;

/// A loaded package: its notes, and the media list.
interface Loaded {
  collection: Collection;
  media: Map<string, string>;
}

async function load(pack: AnkiPackage, sqlite: AnkiSqlite): Promise<Loaded> {
  return {
    collection: await pack.withCollection(sqlite, readCollection),
    media: await pack.media(),
  };
}

/// The entry of the package a picture or sound's `src` names, if it holds one.
function mediaEntry(media: Map<string, string>, src: string) {
  for (const name of [src, percentDecode(src)]) {
    const entry = media.get(name);
    if (entry !== undefined) return { name, entry };
  }
  return null;
}

const piecesOf = (note: Note) => [...note.front, ...note.back];

function nothingToImport(collection: Collection): AnkiError {
  const why = [
    ...(collection.cloze > 0 ? [plural(collection.cloze, "cloze note", "cloze notes")] : []),
    ...(collection.incomplete > 0
      ? [plural(collection.incomplete, "empty note", "empty notes")]
      : []),
  ];
  return new AnkiError(
    why.length === 0
      ? "This Anki file has no cards."
      : `This Anki file has no cards Nookly can import (${why.join(", ")}). Nookly reads notes with a front and a back.`,
  );
}

/// What a deck is called: the first note's deck, or the file's name when that is the empty
/// `Default` deck every collection has.
function titleOf(collection: Collection, fileName: string): string {
  const first = collection.notes[0];
  const named = first ? topDeck(first.deck) : "";
  if (named !== "" && named.toLowerCase() !== "default") return named;
  const stem = fileName.replace(/\.[^.]*$/, "").trim();
  return stem === "" ? "Anki deck" : stem;
}

/// What a side reads as in the import check.
function previewText(pieces: Piece[]): string {
  return pieces
    .map((piece) => {
      switch (piece.kind) {
        case "text":
          return piece.text;
        case "image":
          return `Image: ${fileNameOf(piece.src)}`;
        case "sound":
          return `Sound: ${fileNameOf(piece.src)}`;
        default:
          return piece.items.join("\n");
      }
    })
    .join("\n");
}

const firstLine = (content: string): string => {
  const line =
    content
      .split("\n")
      .map((l) => l.trim())
      .find(Boolean) ?? "";
  return line.length > 80 ? `${line.slice(0, 80)}...` : line;
};

/// The pictures and sounds of the notes: the files the package holds, and the names it does
/// not.
function mediaUsed(loaded: Loaded) {
  const files = new Set<string>();
  const missing = new Set<string>();
  for (const piece of loaded.collection.notes.flatMap(piecesOf)) {
    if ((piece.kind !== "image" && piece.kind !== "sound") || isWeb(piece.src)) continue;
    const found = mediaEntry(loaded.media, piece.src);
    if (found) files.add(found.name);
    else missing.add(piece.src);
  }
  return { files, missing };
}

/// What importing a package would make, for the check before it.
export async function previewApkg(
  source: ByteSource,
  fileName: string,
  sqlite: AnkiSqlite,
): Promise<ImportPreview> {
  const loaded = await load(await AnkiPackage.open(source), sqlite);
  const { collection } = loaded;
  if (collection.notes.length === 0) throw nothingToImport(collection);
  const { files, missing } = mediaUsed(loaded);
  const facts = ["Cards arrive as new, with no review history"];
  if (files.size === 1) facts.push("1 media file arrives as a new File");
  else if (files.size > 1) facts.push(`${files.size} media files arrive as new Files`);
  if (missing.size > 0) {
    facts.push(
      `${plural(missing.size, "picture or sound is", "pictures and sounds are")} missing from the file, so ${missing.size === 1 ? "it becomes" : "they become"} text`,
    );
  }
  if (collection.cloze > 0) {
    facts.push(`${plural(collection.cloze, "cloze note is", "cloze notes are")} not imported`);
  }
  if (collection.incomplete > 0) {
    facts.push(`${plural(collection.incomplete, "empty note is", "empty notes are")} not imported`);
  }
  const decks = new Set(collection.notes.map((n) => topDeck(n.deck)));
  if (decks.size > 1) facts.push(`Cards of ${decks.size} Anki decks arrive in one deck`);
  return {
    format: "apkg",
    kind: "deck",
    title: titleOf(collection, fileName),
    facts,
    count: collection.notes.length,
    countLabel: "card",
    items: collection.notes.slice(0, PREVIEW_ITEMS).map((n) => {
      const front = previewText(n.front);
      return {
        label: "Card",
        text: firstLine(front.trim() === "" ? previewText(n.back) : front),
        converted: false,
      };
    }),
    converted: 0,
    parentType: null,
  };
}

/// Where the media of an import are kept on this phone.
export interface MediaPlace {
  /// Keeps a file's bytes under its name, and says where it is. `created` is false when the
  /// phone already held the same file.
  put(name: string, bytes: Uint8Array): Promise<{ path: string; created: boolean }>;
  /// Takes back a file `put` created.
  remove(path: string): Promise<void>;
}

export interface ImportProgress {
  done: number;
  total: number;
}

/// Builds the sides of cards, keeping each picture or sound as a new File once.
class Faces {
  readonly statements: SqlStatement[] = [];
  readonly created: string[] = [];
  private readonly stored = new Map<string, { id: string; name: string }>();
  done = 0;

  constructor(
    private readonly db: LocalDb,
    private readonly spaceId: string,
    private readonly pack: AnkiPackage,
    private readonly media: Map<string, string>,
    private readonly place: MediaPlace,
    private readonly total: number,
    private readonly onProgress: (progress: ImportProgress) => void,
  ) {}

  private async file(name: string, entry: string) {
    const known = this.stored.get(name);
    if (known) return known;
    const bytes = await this.pack.read(entry, MAX_MEDIA_BYTES);
    const clean = fileNameOf(name) || "file";
    const put = await this.place.put(clean, bytes);
    if (put.created) this.created.push(put.path);
    const added = addFileStatements(this.db, this.spaceId, clean, put.path);
    this.statements.push(...added.statements);
    const made = { id: added.id, name: clean };
    this.stored.set(name, made);
    this.done += 1;
    this.onProgress({ done: this.done, total: this.total });
    return made;
  }

  /// The block that shows the picture or sound `src` names: the new File, the address on the
  /// web, or the name as a paragraph when the package does not hold it.
  private async show(type: string, src: string) {
    if (isWeb(src)) return { type, content: src };
    const found = mediaEntry(this.media, src);
    if (!found) return { type: "paragraph", content: fileNameOf(src) };
    const made = await this.file(found.name, found.entry);
    return { type, content: `[${made.name}](mention:${made.id})` };
  }

  async face(pieces: Piece[]): Promise<CardFace> {
    const [only] = pieces;
    if (!only) return { text: "" };
    if (pieces.length === 1 && only.kind === "text") return { text: only.text };
    const blocks = [];
    for (const piece of pieces) {
      switch (piece.kind) {
        case "text":
          blocks.push({ type: "paragraph", content: piece.text });
          break;
        case "bullets":
          blocks.push({ type: "bulleted_list", content: piece.items.join("\n") });
          break;
        case "numbered":
          blocks.push({ type: "numbered_list", content: piece.items.join("\n") });
          break;
        case "image":
          blocks.push(await this.show("image", piece.src));
          break;
        case "sound":
          blocks.push(await this.show(isVideo(piece.src) ? "video" : "audio", piece.src));
          break;
      }
    }
    return { blocks };
  }
}

/// Makes a new Deck in `spaceId` from the notes of a package, as new cards, and returns its
/// id. All of it lands together: if anything fails, the files kept are taken back and nothing
/// else is left behind.
export async function importApkg(
  db: LocalDb,
  spaceId: string,
  source: ByteSource,
  fileName: string,
  sqlite: AnkiSqlite,
  place: MediaPlace,
  onProgress: (progress: ImportProgress) => void = () => {},
): Promise<string> {
  const pack = await AnkiPackage.open(source);
  const loaded = await load(pack, sqlite);
  const { collection } = loaded;
  if (collection.notes.length === 0) throw nothingToImport(collection);
  const deck = createDeckStatements(db, spaceId, titleOf(collection, fileName));
  const faces = new Faces(
    db,
    spaceId,
    pack,
    loaded.media,
    place,
    mediaUsed(loaded).files.size,
    onProgress,
  );
  try {
    const cards: SqlStatement[] = [];
    // Each card a millisecond after the one before, so they keep their order.
    const start = db.now().getTime();
    for (const [index, note] of collection.notes.entries()) {
      const front = await faces.face(note.front);
      const back = await faces.face(note.back);
      const at = new Date(start + index).toISOString();
      cards.push(createCardStatement(db, deck.id, front, back, at).statement);
    }
    await write(db, [...deck.statements, ...faces.statements, ...cards]);
  } catch (error) {
    for (const path of faces.created) await place.remove(path).catch(() => {});
    throw error;
  }
  return deck.id;
}
