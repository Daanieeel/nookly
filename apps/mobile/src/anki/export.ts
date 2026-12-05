import { type CardBlock, type LocalDb, getEntity, listCards } from "@nookly/shared/data";
import { decodeEntities, escapeHtml, inlineHtml } from "./html.ts";
import { AnkiError } from "./package.ts";
import { ANKI_SCHEMA } from "./schema.ts";
import { sha1 } from "./sha1.ts";
import type { AnkiSqlite } from "./sqlite.ts";
import { type ByteSink, type NewEntry, writeZip } from "./zip.ts";

/// A File as an export reads it: the name it goes by in the package, and its bytes in pieces.
export interface ExportFile {
  name: string;
  chunks(): AsyncIterable<Uint8Array>;
}

/// Where the Files a card shows are on this phone.
export interface ExportFiles {
  /// The File with this id, or null when it cannot travel (its contents are not on this
  /// phone).
  find(id: string): Promise<ExportFile | null>;
}

export interface ExportResult {
  cards: number;
  /// The Files that could not go in, whose blocks became a paragraph with the name.
  left: string[];
}

const FILE_MENTION = /^\[([^\]]*)\]\(mention:([a-zA-Z0-9-]+)\)$/;
const isWeb = (src: string) => src.startsWith("http://") || src.startsWith("https://");
const attr = (text: string) => escapeHtml(text).replaceAll('"', "&quot;");

/// The Files the cards show, named the way the package will hold them.
class ExportMedia {
  /// File id to the name in the package, null for one that cannot travel.
  private readonly names = new Map<string, string | null>();
  private readonly taken = new Set<string>();
  /// Name and the File, in the order the package numbers them.
  readonly list: { name: string; file: ExportFile }[] = [];
  readonly left: string[] = [];

  constructor(private readonly files: ExportFiles) {}

  async nameFor(id: string): Promise<string | null> {
    const known = this.names.get(id);
    if (known !== undefined) return known;
    const file = await this.files.find(id);
    const name = file ? this.unique(file.name) : null;
    if (file && name) this.list.push({ name, file });
    this.names.set(id, name);
    return name;
  }

  /// `base`, or `base-2.ext` and so on when two Files share a name.
  private unique(base: string): string {
    const dot = base.lastIndexOf(".");
    const stem = dot > 0 ? base.slice(0, dot) : base;
    const extension = dot > 0 ? base.slice(dot) : "";
    let name = base;
    for (let n = 2; this.taken.has(name.toLowerCase()); n++) name = `${stem}-${n}${extension}`;
    this.taken.add(name.toLowerCase());
    return name;
  }

  leave(label: string) {
    const shown = label.trim() === "" ? "a file" : label;
    if (!this.left.includes(shown)) this.left.push(shown);
  }
}

/// A block that shows a File, as the HTML of an Anki field.
async function mediaHtml(block: CardBlock, media: ExportMedia): Promise<string> {
  const content = block.content.trim();
  if (isWeb(content)) {
    return block.type === "image"
      ? `<div><img src="${attr(content)}"></div>`
      : `<div><a href="${attr(content)}">${attr(content)}</a></div>`;
  }
  const found = FILE_MENTION.exec(content);
  if (!found) return `<div>${inlineHtml(content)}</div>`;
  const label = found[1] ?? "";
  // A file that is not a picture or a sound has no place on a card.
  if (block.type === "file") return `<div>${escapeHtml(label)}</div>`;
  const name = await media.nameFor(found[2] ?? "");
  if (name === null) {
    media.leave(label);
    return `<div>${escapeHtml(label)}</div>`;
  }
  return block.type === "image"
    ? `<div><img src="${attr(name)}"></div>`
    : `<div>[sound:${name}]</div>`;
}

function listHtml(tag: string, content: string): string {
  const items = content
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => `<li>${inlineHtml(line.trim())}</li>`)
    .join("");
  return `<${tag}>${items}</${tag}>`;
}

async function blockHtml(block: CardBlock, media: ExportMedia): Promise<string> {
  const { content, type } = block;
  if (["image", "video", "audio", "file"].includes(type)) return mediaHtml(block, media);
  if (type === "bulleted_list") return listHtml("ul", content);
  if (type === "numbered_list") return listHtml("ol", content);
  if (type === "code") return `<pre><code>${escapeHtml(content)}</code></pre>`;
  if (type === "quote") return `<blockquote>${inlineHtml(content)}</blockquote>`;
  if (type === "equation" || type === "math") return `<div>\\[${escapeHtml(content)}\\]</div>`;
  if (type === "divider") return "<hr>";
  if (type.startsWith("heading")) {
    const level = Math.min(6, Math.max(1, Number(type.slice(7)) || 2));
    return `<h${level}>${inlineHtml(content)}</h${level}>`;
  }
  if (content.trim() === "") return "";
  return `<div>${inlineHtml(content)}</div>`;
}

/// A side of a card as the HTML of an Anki field.
async function faceHtml(text: string, blocks: CardBlock[] | null, media: ExportMedia) {
  if (!blocks) return inlineHtml(text);
  let html = "";
  for (const block of blocks) html += await blockHtml(block, media);
  return html;
}

/// The text of a field with no HTML, which Anki sorts and checks duplicates by.
const plain = (html: string) => decodeEntities(html.replace(/<[^>]*>/g, ""));

/// Anki's checksum of a note's first field: the first four bytes of the SHA-1 of its text.
function checksum(first: string): number {
  const digest = sha1(new TextEncoder().encode(plain(first)));
  return new DataView(digest.buffer).getUint32(0);
}

/// The id of Nookly's note type. Fixed, so decks exported at different times share one type
/// in a person's Anki instead of adding a new one each time.
const MODEL_ID = 1_733_270_400_001;

const deckJson = (id: number, name: string, now: number) => ({
  id,
  name,
  mod: now,
  usn: -1,
  desc: "",
  dyn: 0,
  conf: 1,
  collapsed: false,
  browserCollapsed: false,
  extendNew: 0,
  extendRev: 50,
  lrnToday: [0, 0],
  newToday: [0, 0],
  revToday: [0, 0],
  timeToday: [0, 0],
});

const field = (name: string, ord: number) => ({
  name,
  ord,
  sticky: false,
  rtl: false,
  font: "Arial",
  size: 20,
  media: [],
});

const modelJson = (deckId: number, now: number) => ({
  [MODEL_ID]: {
    id: MODEL_ID,
    name: "Nookly Basic",
    type: 0,
    mod: now,
    usn: -1,
    sortf: 0,
    did: deckId,
    tags: [],
    vers: [],
    latexsvg: false,
    css: ".card {\n  font-family: arial;\n  font-size: 20px;\n  text-align: center;\n  color: black;\n  background-color: white;\n}\n",
    latexPre:
      "\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n",
    latexPost: "\\end{document}",
    req: [[0, "all", [0]]],
    flds: [field("Front", 0), field("Back", 1)],
    tmpls: [
      {
        name: "Card 1",
        ord: 0,
        did: null,
        bfont: "",
        bsize: 0,
        bqfmt: "",
        bafmt: "",
        qfmt: "{{Front}}",
        afmt: "{{FrontSide}}\n\n<hr id=answer>\n\n{{Back}}",
      },
    ],
  },
});

const CONFIG = {
  activeDecks: [1],
  curDeck: 1,
  newSpread: 0,
  collapseTime: 1200,
  timeLim: 0,
  estTimes: true,
  dueCounts: true,
  curModel: String(MODEL_ID),
  nextPos: 1,
  sortType: "noteFld",
  sortBackwards: false,
  addToCur: true,
};

const DECK_CONFIG = {
  1: {
    id: 1,
    mod: 0,
    name: "Default",
    usn: 0,
    maxTaken: 60,
    autoplay: true,
    timer: 0,
    replayq: true,
    dyn: false,
    new: { bury: false, delays: [1, 10], initFactor: 2500, ints: [1, 4, 7], order: 1, perDay: 20 },
    rev: { bury: false, ease4: 1.3, ivlFct: 1, maxIvl: 36500, perDay: 200, hardFactor: 1.2 },
    lapse: { delays: [10], leechAction: 1, leechFails: 8, minInt: 1, mult: 0 },
  },
};

interface ExportedNote {
  /// What the note is known by, so importing the same card again updates it.
  guid: string;
  front: string;
  back: string;
}

/// The collection of a package with `notes` in a deck called `title`, as the bytes of the
/// SQLite database.
async function buildCollection(
  sqlite: AnkiSqlite,
  title: string,
  notes: ExportedNote[],
  nowMs: number,
): Promise<Uint8Array> {
  const db = await sqlite.create();
  await db.exec(ANKI_SCHEMA);
  const now = Math.floor(nowMs / 1000);
  // Anki ids are millisecond timestamps, so the notes count up from one.
  const deckId = nowMs;
  const decks = { 1: deckJson(1, "Default", now), [deckId]: deckJson(deckId, title, now) };
  const insertCol = await db.prepare(
    "INSERT INTO col VALUES (1, ?, ?, ?, 11, 0, 0, 0, ?, ?, ?, ?, '{}')",
  );
  await insertCol([
    now,
    nowMs,
    nowMs,
    JSON.stringify(CONFIG),
    JSON.stringify(modelJson(deckId, now)),
    JSON.stringify(decks),
    JSON.stringify(DECK_CONFIG),
  ]);
  const insertNote = await db.prepare(
    "INSERT INTO notes VALUES (?, ?, ?, ?, -1, ' ', ?, ?, ?, 0, '')",
  );
  const insertCard = await db.prepare(
    "INSERT INTO cards VALUES (?, ?, ?, 0, ?, -1, 0, 0, ?, 0, 0, 0, 0, 0, 0, 0, 0, '')",
  );
  await db.exec("BEGIN");
  for (const [index, note] of notes.entries()) {
    const id = nowMs + index + 1;
    const first = note.front.trim() === "" ? "(empty)" : note.front;
    await insertNote([
      id,
      note.guid,
      MODEL_ID,
      now,
      `${first}\u001f${note.back}`,
      plain(first),
      checksum(first),
    ]);
    await insertCard([id, id, deckId, now, index + 1]);
  }
  await db.exec("COMMIT");
  return db.finish();
}

async function* entries(
  collection: Uint8Array,
  media: ExportMedia["list"],
): AsyncGenerator<NewEntry> {
  const encoder = new TextEncoder();
  const one = async function* (bytes: Uint8Array) {
    yield bytes;
  };
  yield { name: "collection.anki2", stored: false, chunks: one(collection) };
  const list = Object.fromEntries(media.map(({ name }, index) => [String(index), name]));
  yield { name: "media", stored: false, chunks: one(encoder.encode(JSON.stringify(list))) };
  for (const [index, { file }] of media.entries()) {
    // Pictures and sounds are compressed already.
    yield { name: String(index), stored: true, chunks: file.chunks() };
  }
}

/// Writes a deck as an Anki package: its cards in order, without the ones in the trash, as
/// notes of a front and a back. Scheduling and review history stay behind, so the cards
/// arrive in Anki as new. Pictures and sounds go in the package. It writes the oldest
/// layout, which every version of Anki still opens.
export async function exportApkg(
  db: LocalDb,
  deckId: string,
  sqlite: AnkiSqlite,
  files: ExportFiles,
  sink: ByteSink,
): Promise<ExportResult> {
  const deck = await getEntity(db, deckId);
  if (!deck) throw new AnkiError("This deck isn't here anymore.");
  if (deck.type !== "index_card_deck") {
    throw new AnkiError("Only a deck can be saved as an Anki deck.");
  }
  const media = new ExportMedia(files);
  const notes: ExportedNote[] = [];
  const cards = await listCards(db, deckId);
  for (const card of cards) {
    notes.push({
      guid: `nookly-${card.id}`,
      front: await faceHtml(card.front, card.frontBlocks, media),
      back: await faceHtml(card.back, card.backBlocks, media),
    });
  }
  const title = deck.title.trim() === "" ? "Untitled" : deck.title.trim();
  const collection = await buildCollection(sqlite, title, notes, db.now().getTime());
  await writeZip(sink, entries(collection, media.list));
  return { cards: cards.length, left: media.left };
}
