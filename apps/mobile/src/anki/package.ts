import { z } from "zod";
import { mediaOfProto } from "./proto.ts";
import type { AnkiSqlite, ReadDb } from "./sqlite.ts";
import { type ByteSource, type ZipEntry, ZipError, readEntry, readZip } from "./zip.ts";
import { unzstd } from "./zstd.ts";

/// The largest package an import opens.
export const MAX_PACKAGE_BYTES = 1024 * 1024 * 1024;
/// The most a collection, a media list or one media file may grow to when decompressed. A
/// phone has far less memory than a computer, so these are lower than the desktop's.
const MAX_COLLECTION_BYTES = 256 * 1024 * 1024;
const MAX_MEDIA_LIST_BYTES = 64 * 1024 * 1024;
export const MAX_MEDIA_BYTES = 96 * 1024 * 1024;

/// A package that cannot be read: the message is for the person.
export class AnkiError extends Error {}

export const bad = (detail: string) => new AnkiError(`This Anki file is not valid (${detail}).`);

const COLLECTIONS = [
  { name: "collection.anki21b", modern: true },
  { name: "collection.anki21", modern: false },
  { name: "collection.anki2", modern: false },
];

/// An Anki package (`.apkg`): a zip holding the collection (a SQLite database), the list of
/// media and the media themselves. Anki has written it two ways: the oldest layout is plain,
/// the newest compresses every entry with zstd and lists media as a protocol buffer.
export class AnkiPackage {
  private constructor(
    private readonly source: ByteSource,
    private readonly entries: Map<string, ZipEntry>,
    private readonly collectionName: string,
    private readonly modern: boolean,
  ) {}

  static async open(source: ByteSource): Promise<AnkiPackage> {
    if (source.size > MAX_PACKAGE_BYTES) {
      throw new AnkiError(
        `This file is too large to import (the limit is ${MAX_PACKAGE_BYTES / (1024 * 1024)} MB).`,
      );
    }
    let entries: Map<string, ZipEntry>;
    try {
      entries = await readZip(source);
    } catch (error) {
      if (error instanceof ZipError) {
        throw new AnkiError("This is not an Anki deck file (it is not a package).");
      }
      throw error;
    }
    const found = COLLECTIONS.find((c) => entries.has(c.name));
    if (!found) throw new AnkiError("This is not an Anki deck file (it holds no collection).");
    return new AnkiPackage(source, entries, found.name, found.modern);
  }

  /// An entry of the package, decompressed when the layout says it is.
  async read(name: string, limit: number): Promise<Uint8Array> {
    const entry = this.entries.get(name);
    if (!entry) throw bad(`${name} is missing`);
    try {
      const stored = await readEntry(this.source, entry, limit);
      return this.modern ? unzstd(stored, limit) : stored;
    } catch (error) {
      if (error instanceof AnkiError) throw error;
      if (error instanceof ZipError) throw bad(error.message);
      if (error instanceof RangeError) throw bad(`${name} is too large`);
      throw bad(`${name} cannot be read`);
    }
  }

  /// Opens the collection and runs `use` on it.
  async withCollection<T>(sqlite: AnkiSqlite, use: (db: ReadDb) => Promise<T>): Promise<T> {
    const bytes = await this.read(this.collectionName, MAX_COLLECTION_BYTES);
    let db: ReadDb;
    try {
      db = await sqlite.read(bytes);
    } catch {
      throw bad("its collection cannot be opened");
    }
    try {
      return await use(db);
    } catch (error) {
      if (error instanceof AnkiError) throw error;
      throw bad("its collection cannot be read");
    } finally {
      await db.close();
    }
  }

  /// The media of the package: each name as notes write it, with the zip entry that holds it.
  async media(): Promise<Map<string, string>> {
    if (!this.entries.has("media")) return new Map();
    const bytes = await this.read("media", MAX_MEDIA_LIST_BYTES);
    if (this.modern) return new Map(mediaOfProto(bytes));
    let list: unknown;
    try {
      list = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      throw bad("its media list cannot be read");
    }
    const parsed = z.record(z.string(), z.string()).safeParse(list);
    // A list of something else holds no media this reads.
    return new Map(
      parsed.success ? Object.entries(parsed.data).map(([entry, name]) => [name, entry]) : [],
    );
  }
}
