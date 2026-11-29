import { type FileTextState, type ReadKind, readKindOf } from "../file-text.ts";
import type { SqlStatement } from "../sync/sql.ts";
import { type LocalDb, first, iso, optStr, rows, str, write } from "./db.ts";

/// The text of Files on a phone: which Files it reads itself, where each one is, and
/// the text search uses. The same rules as the desktop's `db/file_texts.rs`, which the
/// phone only differs from in one way: it never reads a File that any device already
/// read.

/// The platform a result made on an iPhone or iPad carries.
export const PHONE_PLATFORM = "ios";

/// Raised whenever reading gets better on the phone.
export const PHONE_ENGINE = 1;

const MAX_ATTEMPTS = 3;

/// How good a platform's reading is; the higher wins.
const rank = (platform: string) => (platform === "macos" ? 3 : platform === "ios" ? 2 : 1);

/// What this device can read itself.
export type CanRead = (kind: ReadKind) => boolean;

export type ReadFailure = "locked" | "damaged" | "timeout" | "crashed" | "unavailable" | "missing";

export type ReadOutcome =
  | { status: "text"; text: string }
  | { status: "empty" }
  | { status: "failed"; reason: ReadFailure };

const MAY_PASS: ReadonlySet<ReadFailure> = new Set([
  "timeout",
  "crashed",
  "unavailable",
  "missing",
]);

interface ReadRow {
  path: string;
  source: string | null;
  state: string;
  reason: string | null;
  attempts: number;
  engine: number;
  forced: boolean;
}

interface ResultRow {
  platform: string;
  source: string;
  status: string;
  engine: number;
  path: string | null;
}

interface TextFile {
  id: string;
  name: string;
  localPath: string | null;
  blob: string | null;
  url: string | null;
  searchable: boolean;
  read: ReadRow | null;
  results: ResultRow[];
}

/// Every live File (or the ones in `ids`) with what is known about its text, newest first.
async function textFiles(db: LocalDb, ids?: string[]): Promise<TextFile[]> {
  if (ids?.length === 0) return [];
  const among = ids ? ` AND e.id IN (${ids.map(() => "?").join(", ")})` : "";
  const files = await rows(
    db,
    `SELECT e.id, e.title, f.original_filename, f.local_path, f.blob, f.url,
       EXISTS (SELECT 1 FROM file_search s WHERE s.entity_id = e.id AND s.content <> '') AS searchable,
       r.path AS read_path, r.source_blob, r.state, r.reason, r.attempts, r.engine_version, r.forced
     FROM entities e JOIN files f ON f.entity_id = e.id
     LEFT JOIN file_reads r ON r.entity_id = e.id
     WHERE e.deleted_at IS NULL${among} ORDER BY e.created_at DESC`,
    ...(ids ?? []),
  );
  const results = await rows(
    db,
    `SELECT entity_id, platform, source_blob, status, engine_version, path FROM file_texts${
      ids ? ` WHERE entity_id IN (${ids.map(() => "?").join(", ")})` : ""
    }`,
    ...(ids ?? []),
  );
  const byFile = new Map<string, ResultRow[]>();
  for (const r of results) {
    const list = byFile.get(str(r.entity_id)) ?? [];
    list.push({
      platform: str(r.platform),
      source: str(r.source_blob),
      status: str(r.status),
      engine: Number(r.engine_version),
      path: optStr(r.path),
    });
    byFile.set(str(r.entity_id), list);
  }
  return files.map((f) => ({
    id: str(f.id),
    name: optStr(f.original_filename) ?? str(f.title),
    localPath: optStr(f.local_path),
    blob: optStr(f.blob),
    url: optStr(f.url),
    searchable: Number(f.searchable) === 1,
    read:
      f.state === null
        ? null
        : {
            path: str(f.read_path),
            source: optStr(f.source_blob),
            state: str(f.state),
            reason: optStr(f.reason),
            attempts: Number(f.attempts),
            engine: Number(f.engine_version),
            forced: Number(f.forced) === 1,
          },
    results: byFile.get(str(f.id)) ?? [],
  }));
}

/// The row about reading the contents the File has now, if there is one.
const readOf = (file: TextFile) => (file.read?.path === file.localPath ? file.read : null);

/// The hash of the contents the File has now: what this device read at the path the File
/// still has, else what the account holds.
const currentSource = (file: TextFile) => readOf(file)?.source ?? file.blob;

function stateOf(file: TextFile, canRead: CanRead): FileTextState | null {
  if (file.searchable) return "searchable";
  const kind = readKindOf(file.name);
  // Nothing to read: audio, video and the like, or only a link.
  if (!kind || (!file.localPath && !file.blob && file.url)) return null;
  const current = currentSource(file);
  const found = file.results.filter((r) => r.source === current);
  // Text that has not been downloaded yet is on its way.
  if (found.some((r) => r.status === "text")) return "waiting";
  const read = readOf(file);
  if (!read && found.some((r) => r.status === "empty")) return "noText";
  if (!canRead(kind)) return found.length > 0 ? "noText" : "needsComputer";
  if (!file.localPath) return file.blob ? "waiting" : "needsComputer";
  switch (read?.state) {
    case "reading":
      return "reading";
    case "failed":
      return read.reason === "locked" ? "locked" : "failed";
    case "done":
      return read.reason === "unsupported" ? "needsComputer" : "noText";
    default:
      return "waiting";
  }
}

/// Where each File's text is, by File id. Null for a File with nothing to read.
export async function fileTextStates(
  db: LocalDb,
  canRead: CanRead,
  ids?: string[],
): Promise<Map<string, FileTextState | null>> {
  return new Map((await textFiles(db, ids)).map((f) => [f.id, stateOf(f, canRead)]));
}

export interface ReadJob {
  entityId: string;
  path: string;
  name: string;
  kind: ReadKind;
}

const jobOf = (file: TextFile, kind: ReadKind): ReadJob | null =>
  file.localPath ? { entityId: file.id, path: file.localPath, name: file.name, kind } : null;

function needsWork(file: TextFile): boolean {
  const read = readOf(file);
  if (!read || read.forced) return true;
  if (read.state === "done" || read.state === "failed") return read.engine < PHONE_ENGINE;
  return read.state !== "reading";
}

/// The Files this device still has to look at: the ones asked for first, then the newest.
export async function pendingReads(db: LocalDb, canRead: CanRead): Promise<ReadJob[]> {
  const waiting = (await textFiles(db)).flatMap((file) => {
    const kind = readKindOf(file.name);
    if (!kind || !canRead(kind) || !needsWork(file)) return [];
    const job = jobOf(file, kind);
    return job
      ? [{ job, forced: readOf(file)?.forced ?? false, attempts: readOf(file)?.attempts ?? 0 }]
      : [];
  });
  // Stable, so the newest stay first within each group.
  waiting.sort((a, b) => Number(b.forced) - Number(a.forced) || a.attempts - b.attempts);
  return waiting.map((w) => w.job);
}

function setRead(
  db: LocalDb,
  job: ReadJob,
  read: Pick<ReadRow, "source" | "state" | "reason" | "attempts" | "forced">,
): SqlStatement {
  return {
    sql: `INSERT INTO file_reads (entity_id, path, source_blob, state, reason, attempts, engine_version, forced, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (entity_id) DO UPDATE SET path = excluded.path, source_blob = excluded.source_blob,
        state = excluded.state, reason = excluded.reason, attempts = excluded.attempts,
        engine_version = excluded.engine_version, forced = excluded.forced, updated_at = excluded.updated_at`,
    params: [
      job.entityId,
      job.path,
      read.source,
      read.state,
      read.reason,
      read.attempts,
      PHONE_ENGINE,
      read.forced ? 1 : 0,
      iso(db),
    ],
  };
}

/// Whether contents need no reading here: any device read them, and if it was this kind
/// of device, with a reader at least as new.
const isSatisfied = (results: ResultRow[], source: string) =>
  results.some(
    (r) => r.source === source && (r.platform !== PHONE_PLATFORM || r.engine >= PHONE_ENGINE),
  );

export interface Reading {
  job: ReadJob;
  source: string;
  attempts: number;
}

/// Looks at a job before reading. Null when there is nothing to read. Otherwise the
/// attempt is noted first, so a File that ends the app is not tried for ever. `source`
/// is the hash of the file.
export async function beginRead(
  db: LocalDb,
  job: ReadJob,
  source: string,
): Promise<Reading | null> {
  const [file] = await textFiles(db, [job.entityId]);
  if (!file || file.localPath !== job.path) return null;
  const read = readOf(file);
  const forced = read?.forced ?? false;
  const same = read?.source === source ? read : null;
  const attempts = same && same.engine >= PHONE_ENGINE && !forced ? same.attempts : 0;
  if (!forced && isSatisfied(file.results, source)) {
    await write(db, [
      setRead(db, job, { source, state: "done", reason: null, attempts: 0, forced: false }),
    ]);
    return null;
  }
  if (attempts >= MAX_ATTEMPTS) {
    await write(db, [
      setRead(db, job, {
        source,
        state: "failed",
        reason: same?.reason ?? "crashed",
        attempts,
        forced: false,
      }),
    ]);
    return null;
  }
  await write(db, [
    setRead(db, job, { source, state: "reading", reason: null, attempts: attempts + 1, forced }),
  ]);
  return { job, source, attempts: attempts + 1 };
}

/// What reading one File takes, when this device can read it and has its bytes.
export async function readJobOf(
  db: LocalDb,
  canRead: CanRead,
  entityId: string,
): Promise<ReadJob | null> {
  const [file] = await textFiles(db, [entityId]);
  const kind = file && readKindOf(file.name);
  return file && kind && canRead(kind) ? jobOf(file, kind) : null;
}

/// [`beginRead`] for a File about to be read with its password. Only that can read it, so
/// no earlier failure stands in the way. Null when these contents have their result, or
/// are being read.
export async function beginUnlock(
  db: LocalDb,
  job: ReadJob,
  source: string,
): Promise<Reading | null> {
  const [file] = await textFiles(db, [job.entityId]);
  if (!file || file.localPath !== job.path) return null;
  const read = readOf(file);
  const reading = read?.state === "reading" && read.source === source;
  if (reading || isSatisfied(file.results, source)) return null;
  await write(db, [
    setRead(db, job, { source, state: "reading", reason: null, attempts: 1, forced: false }),
  ]);
  return { job, source, attempts: 1 };
}

/// Where the phone keeps the words of a result.
export interface TextStore {
  /// Writes the text as a compressed file and says where it is.
  write(text: string): Promise<string>;
  /// The text of a result file, or null when it can't be read.
  read(path: string): Promise<string | null>;
}

/// This device's result. A result of a newer reader stays, and a result without text
/// never replaces one with text for the same contents.
async function resultStatement(
  db: LocalDb,
  store: TextStore,
  reading: Reading,
  text: string | null,
): Promise<SqlStatement | null> {
  const { job, source } = reading;
  const old = await first(
    db,
    "SELECT source_blob, status, engine_version FROM file_texts WHERE id = ?",
    `${job.entityId}:${PHONE_PLATFORM}`,
  );
  if (old && str(old.source_blob) === source) {
    if (Number(old.engine_version) > PHONE_ENGINE) return null;
    if (text === null && str(old.status) === "text") return null;
  }
  const path = text === null ? null : await store.write(text);
  return {
    sql: `INSERT INTO file_texts (id, entity_id, platform, source_blob, status, engine_version, blob, path, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)
      ON CONFLICT (id) DO UPDATE SET source_blob = excluded.source_blob, status = excluded.status,
        engine_version = excluded.engine_version,
        blob = CASE WHEN file_texts.path IS excluded.path THEN file_texts.blob END,
        path = excluded.path, updated_at = excluded.updated_at`,
    params: [
      `${job.entityId}:${PHONE_PLATFORM}`,
      job.entityId,
      PHONE_PLATFORM,
      source,
      text === null ? "empty" : "text",
      PHONE_ENGINE,
      path,
      iso(db),
    ],
  };
}

/// Stores what reading found. A File deleted or replaced meanwhile is left alone.
export async function finishRead(
  db: LocalDb,
  store: TextStore,
  reading: Reading,
  outcome: ReadOutcome,
): Promise<void> {
  const { job, source, attempts } = reading;
  const still = await first(
    db,
    "SELECT 1 FROM file_reads r JOIN files f ON f.entity_id = r.entity_id WHERE r.entity_id = ? AND r.path = ? AND f.local_path = ?",
    job.entityId,
    job.path,
    job.path,
  );
  if (!still) return;
  const done = { source, state: "done", reason: null, attempts: 0, forced: false };
  if (outcome.status === "failed") {
    const state = MAY_PASS.has(outcome.reason) && attempts < MAX_ATTEMPTS ? "queued" : "failed";
    await write(db, [
      setRead(db, job, { source, state, reason: outcome.reason, attempts, forced: false }),
    ]);
    return;
  }
  const text = outcome.status === "text" && outcome.text.trim() !== "" ? outcome.text : null;
  const result = await resultStatement(db, store, reading, text);
  await write(db, [...(result ? [result] : []), setRead(db, job, done)]);
  await refreshFileSearch(db, store, job.entityId);
}

/// Puts the best result's text into this phone's search. Does nothing when no result for
/// the current contents has text this phone holds: search text is never removed by that.
export async function refreshFileSearch(
  db: LocalDb,
  store: TextStore,
  entityId: string,
): Promise<boolean> {
  const [file] = await textFiles(db, [entityId]);
  if (!file) return false;
  const current = currentSource(file);
  const candidates = file.results
    .filter((r) => r.status === "text" && r.source === current)
    .sort((a, b) => rank(b.platform) - rank(a.platform) || b.engine - a.engine);
  for (const candidate of candidates) {
    if (!candidate.path) continue;
    const text = await store.read(candidate.path);
    if (text === null) continue;
    await write(db, [
      {
        sql: `INSERT INTO file_search (entity_id, source, content) VALUES (?, ?, ?)
          ON CONFLICT (entity_id) DO UPDATE SET source = excluded.source, content = excluded.content`,
        params: [entityId, current, text],
      },
    ]);
    return true;
  }
  return false;
}

/// The Files whose text holds what was typed, as the Files page searches them.
export async function filesContaining(db: LocalDb, query: string): Promise<Set<string>> {
  const text = query.trim();
  if (!text) return new Set();
  const like = `%${text.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_")}%`;
  const found = await rows(
    db,
    "SELECT entity_id FROM file_search WHERE content LIKE ? ESCAPE '\\'",
    like,
  );
  return new Set(found.map((r) => str(r.entity_id)));
}

/// A File's contents were replaced: the words of the old ones leave search.
export async function forgetFileText(db: LocalDb, entityId: string): Promise<void> {
  await write(db, [
    { sql: "DELETE FROM file_search WHERE entity_id = ?", params: [entityId] },
    { sql: "DELETE FROM file_reads WHERE entity_id = ?", params: [entityId] },
  ]);
}

/// Reads interrupted by the app ending go back in line. The attempt stays counted.
export async function requeueInterrupted(db: LocalDb): Promise<void> {
  await write(db, [
    {
      sql: "UPDATE file_reads SET state = 'queued', reason = 'crashed' WHERE state = 'reading'",
      params: [],
    },
  ]);
}

/// Asks for one File to be read again, whatever is known about it ("Try Again").
export async function requestRead(db: LocalDb, canRead: CanRead, entityId: string): Promise<void> {
  const job = await readJobOf(db, canRead, entityId);
  if (!job) return;
  await write(db, [
    setRead(db, job, { source: null, state: "queued", reason: null, attempts: 0, forced: true }),
  ]);
}

/// The batch "Reindex": asks for every File of a Space without search text that this
/// device can read. Returns how many.
export async function requestMissingReads(
  db: LocalDb,
  canRead: CanRead,
  spaceId: string,
): Promise<number> {
  const found = await rows(
    db,
    "SELECT e.id FROM entities e JOIN files f ON f.entity_id = e.id WHERE e.space_id = ? AND e.deleted_at IS NULL AND f.local_path IS NOT NULL",
    spaceId,
  );
  const missing = (
    await textFiles(
      db,
      found.map((f) => str(f.id)),
    )
  ).filter((file) => {
    const kind = readKindOf(file.name);
    return !file.searchable && kind !== null && canRead(kind);
  });
  for (const file of missing) await requestRead(db, canRead, file.id);
  return missing.length;
}
