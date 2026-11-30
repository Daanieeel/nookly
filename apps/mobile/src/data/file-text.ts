import {
  type LocalDb,
  type TextStore,
  forgetFileText,
  refreshFileSearch,
} from "@nookly/shared/data";
import { Directory, File, Paths } from "expo-file-system";
import { gunzipSync, gzipSync, strFromU8, strToU8 } from "fflate";
import { fileUnlocks, ocrAvailable, readFileText } from "../../modules/nookly-ocr/src/index.ts";
import type { TextEngine } from "./file-reader.ts";
import { type Arrival, FILES_FOLDER, sha256Of } from "./files.ts";
import { livePath } from "./reroot.ts";

/// The words of files as this phone keeps them: compressed, beside the files themselves,
/// so file sync sends them and a sign out that clears the phone removes them.
export const phoneTextStore: TextStore = {
  async write(text) {
    const folder = new Directory(Paths.document, FILES_FOLDER);
    folder.create({ intermediates: true, idempotent: true });
    const bytes = gzipSync(strToU8(text), { mtime: 0 });
    const partial = new File(folder, `.text-${Date.now()}.partial`);
    if (partial.exists) partial.delete();
    partial.create();
    partial.writeSync(bytes);
    const name = (await sha256Of(partial)).slice(0, 24);
    const stored = new File(folder, `${name}.txt.gz`);
    if (stored.exists) partial.delete();
    else await partial.move(stored);
    return stored.uri;
  },
  async read(path) {
    const file = new File(livePath(path));
    if (!file.exists) return null;
    try {
      return strFromU8(gunzipSync(await file.bytes()));
    } catch {
      return null;
    }
  },
};

/// This device's own reading: PDFKit and Vision on iPhone and iPad. Office documents
/// take a computer.
export const phoneTextEngine: TextEngine = {
  canRead: (kind) => ocrAvailable && kind !== "office",
  async hash(path) {
    const file = new File(livePath(path));
    return file.exists ? sha256Of(file) : null;
  },
  unlocks: (path, password) => fileUnlocks(livePath(path), password),
  read: (job, password) => readFileText(livePath(job.path), job.kind, password),
};

/// A download landed. Text goes into search; new contents of a file lose the words of the
/// old ones and are read.
export async function fileArrived(db: LocalDb, arrival: Arrival, wake: () => void) {
  if (arrival.table === "file_texts") {
    const [row] = await db.driver.query("SELECT entity_id FROM file_texts WHERE id = ?", [
      arrival.pk,
    ]);
    if (row) await refreshFileSearch(db, phoneTextStore, String(row.entity_id));
    return;
  }
  if (arrival.table !== "files") return;
  if (arrival.previous && arrival.previous !== arrival.path) {
    await forgetFileText(db, arrival.pk);
  }
  await refreshFileSearch(db, phoneTextStore, arrival.pk);
  wake();
}
