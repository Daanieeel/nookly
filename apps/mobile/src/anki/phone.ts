import { type LocalDb, getFile } from "@nookly/shared/data";
import { File, FileMode } from "expo-file-system";
import { livePath } from "../data/reroot.ts";
import { safeName, storeBytes } from "../data/files.ts";
import { expoEngine } from "./engine.ts";
import type { ExportFiles } from "./export.ts";
import type { MediaPlace } from "./import.ts";
import type { AnkiSqlite } from "./sqlite.ts";
import type { ByteSink, ByteSource } from "./zip.ts";

/// How much of a file is read at once when it is copied into a package.
const PIECE = 512 * 1024;

/// A file read from any offset. A handle is opened for each read, so none is ever left open
/// however a screen is left.
export function fileSource(file: File): ByteSource {
  return {
    size: file.size ?? 0,
    async read(offset, length) {
      const handle = file.open(FileMode.ReadOnly);
      try {
        handle.offset = offset;
        const out = new Uint8Array(length);
        let got = 0;
        while (got < length) {
          const part = await handle.readBytes(length - got);
          if (part.length === 0) break;
          out.set(part, got);
          got += part.length;
        }
        return got === length ? out : out.subarray(0, got);
      } finally {
        handle.close();
      }
    },
  };
}

/// A file written a piece at a time, from its start.
export function fileSink(file: File): ByteSink & { close(): void } {
  file.create({ overwrite: true });
  const handle = file.open(FileMode.WriteOnly);
  return {
    write: (chunk) => handle.writeBytes(chunk),
    close: () => handle.close(),
  };
}

/// What the Anki code uses of the phone.
export interface AnkiPlatform {
  sqlite: AnkiSqlite;
  place: MediaPlace;
}

export const phoneAnki: AnkiPlatform = {
  sqlite: expoEngine,
  place: {
    put: async (name, bytes) => {
      const stored = await storeBytes(name, new Uint8Array(bytes));
      return { path: stored.uri, created: stored.created };
    },
    remove: async (path) => {
      const file = new File(path);
      if (file.exists) file.delete();
    },
  },
};

/// The Files of this phone, for an export: one whose contents are not here (not downloaded
/// yet, or never on this phone) cannot go in.
export function phoneExportFiles(db: LocalDb): ExportFiles {
  return {
    async find(id) {
      const record = await getFile(db, id);
      const path = record?.localPath;
      if (!record || !path) return null;
      const file = new File(livePath(path));
      if (!file.exists) return null;
      const name = safeName(record.originalFilename ?? record.entity.title);
      return {
        name,
        async *chunks() {
          const source = fileSource(file);
          for (let at = 0; at < source.size; at += PIECE) {
            yield await source.read(at, Math.min(PIECE, source.size - at));
          }
        },
      };
    },
  };
}
