import { deserializeDatabaseAsync, openDatabaseAsync } from "expo-sqlite";
import type { AnkiSqlite, Cell, DbRow } from "./sqlite.ts";

/// The phone's SQLite, in memory: a package's collection is opened from its bytes without
/// being written anywhere, and an export is built the same way and read out whole.
export const expoEngine: AnkiSqlite = {
  async read(bytes) {
    const db = await deserializeDatabaseAsync(bytes);
    return {
      all: (sql) => db.getAllAsync<DbRow>(sql),
      close: () => db.closeAsync(),
    };
  },
  async create() {
    const db = await openDatabaseAsync(":memory:");
    return {
      exec: (sql) => db.execAsync(sql),
      async prepare(sql) {
        const statement = await db.prepareAsync(sql);
        return async (values: Cell[]) => {
          await (await statement.executeAsync(values)).resetAsync();
        };
      },
      async finish() {
        const bytes = await db.serializeAsync();
        await db.closeAsync();
        return bytes;
      },
    };
  },
};
