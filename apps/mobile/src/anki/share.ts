import { type LocalDb, getEntity } from "@nookly/shared/data";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { type ExportFiles, type ExportResult, exportApkg } from "./export.ts";
import { fileSink, phoneAnki, phoneExportFiles } from "./phone.ts";
import type { AnkiSqlite } from "./sqlite.ts";
import type { ByteSink } from "./zip.ts";

/// What saving a package uses of the phone, replaced in a test.
export interface ShareDeps {
  sqlite: AnkiSqlite;
  files: (db: LocalDb) => ExportFiles;
  sharing: Pick<typeof Sharing, "isAvailableAsync" | "shareAsync">;
  /// Opens where the package is written, from its start.
  sink: (file: File) => ByteSink & { close(): void };
}

const phone: ShareDeps = {
  sqlite: phoneAnki.sqlite,
  files: phoneExportFiles,
  sharing: Sharing,
  sink: fileSink,
};

/// A deck as an Anki package, handed to the share sheet once it is written whole. It is
/// written next to its final name and moved over it, so a failure never leaves half a file.
export async function saveAnkiPackage(
  db: LocalDb,
  deckId: string,
  deps: ShareDeps = phone,
): Promise<ExportResult & { filename: string }> {
  const deck = await getEntity(db, deckId);
  const safe = (deck?.title ?? "").replace(/[\\/:*?"<>|]/g, "").trim() || "Untitled";
  const filename = `${safe}.apkg`;
  const partial = new File(Paths.cache, `${filename}.part`);
  const sink = deps.sink(partial);
  let result: ExportResult;
  try {
    result = await exportApkg(db, deckId, deps.sqlite, deps.files(db), sink);
  } catch (error) {
    sink.close();
    if (partial.exists) partial.delete();
    throw error;
  }
  sink.close();
  const file = new File(Paths.cache, filename);
  if (file.exists) file.delete();
  partial.move(file);
  if (await deps.sharing.isAvailableAsync()) {
    await deps.sharing.shareAsync(file.uri, {
      mimeType: "application/octet-stream",
      dialogTitle: filename,
    });
  }
  return { ...result, filename };
}
