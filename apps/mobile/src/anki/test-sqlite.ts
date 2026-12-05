import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AnkiSqlite, Cell, DbRow } from "./sqlite.ts";

/// Node's SQLite as the Anki code's engine, for tests. A database goes through a file, as
/// Node cannot open one from bytes.
export const nodeEngine: AnkiSqlite = {
  async read(bytes) {
    const dir = mkdtempSync(join(tmpdir(), "nookly-anki-"));
    const path = join(dir, "collection.sqlite");
    writeFileSync(path, bytes);
    const db = new DatabaseSync(path, { readOnly: true });
    return {
      // SAFETY: a row of a SQLite query holds only the cells `Cell` lists.
      all: async (sql) => db.prepare(sql).all() as DbRow[],
      close: async () => {
        db.close();
        rmSync(dir, { recursive: true, force: true });
      },
    };
  },
  async create() {
    const dir = mkdtempSync(join(tmpdir(), "nookly-anki-"));
    const path = join(dir, "export.sqlite");
    const db = new DatabaseSync(path);
    return {
      exec: async (sql) => void db.exec(sql),
      prepare: async (sql) => {
        const statement = db.prepare(sql);
        return async (values: Cell[]) => void statement.run(...values);
      },
      finish: async () => {
        db.close();
        const bytes = new Uint8Array(readFileSync(path));
        rmSync(dir, { recursive: true, force: true });
        return bytes;
      },
    };
  },
};

/// Builds a database the way a test needs it, and returns its bytes.
export async function buildDatabase(build: (db: DatabaseSync) => void): Promise<Uint8Array> {
  const dir = mkdtempSync(join(tmpdir(), "nookly-anki-"));
  const path = join(dir, "built.sqlite");
  const db = new DatabaseSync(path);
  build(db);
  db.close();
  const bytes = new Uint8Array(readFileSync(path));
  rmSync(dir, { recursive: true, force: true });
  return bytes;
}
