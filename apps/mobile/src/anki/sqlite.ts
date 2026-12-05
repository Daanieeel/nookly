/// What the Anki code needs of SQLite: to read the database inside a package, and to make
/// one for an export. The phone's is `expo-sqlite` (`engine.ts`); the tests use Node's.

export type Cell = string | number | Uint8Array | null;
export type DbRow = Record<string, Cell>;

export interface ReadDb {
  all(sql: string): Promise<DbRow[]>;
  close(): Promise<void>;
}

export interface WriteDb {
  exec(sql: string): Promise<void>;
  /// A statement to run again and again with different values.
  prepare(sql: string): Promise<(values: Cell[]) => Promise<void>>;
  /// The finished database as bytes. It is closed afterwards.
  finish(): Promise<Uint8Array>;
}

export interface AnkiSqlite {
  /// Opens a database from its bytes.
  read(bytes: Uint8Array): Promise<ReadDb>;
  /// A new empty database.
  create(): Promise<WriteDb>;
}

export const text = (cell: Cell | undefined): string =>
  cell === null || cell === undefined || cell instanceof Uint8Array ? "" : String(cell);
export const int = (cell: Cell | undefined): number =>
  cell === null || cell === undefined || cell instanceof Uint8Array ? 0 : Number(cell);
