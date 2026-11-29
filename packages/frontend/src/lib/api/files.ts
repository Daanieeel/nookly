import { invoke } from "@tauri-apps/api/core";
import type { FileEntity } from "./types";

export function importFile(spaceId: string, sourcePath: string): Promise<FileEntity> {
  return invoke("import_file", { spaceId, sourcePath });
}

/// What the importer chose before the File exists; all of it lands or none of it does.
export interface ImportDetails {
  /// Where the File came from, as a key the source chose (`moodle:<address>`).
  origin?: string;
  /// The File's name in Nookly; the file's own name when empty.
  title?: string;
  labelIds?: string[];
  /// Labels to create first; one the Space already has by that name is reused.
  newLabels?: { name: string; color: string }[];
  /// Entities (a Course) to attach the File to.
  attachTo?: string[];
}

/// `importFile` with a name, Labels and attachments chosen first.
export function importFileWithDetails(
  spaceId: string,
  sourcePath: string,
  details: ImportDetails,
): Promise<FileEntity> {
  return invoke("import_file_with_details", { spaceId, sourcePath, details });
}

/// What a link turned into: a stored File, or a webpage to save as a Bookmark.
export type LinkImport = { kind: "file"; file: FileEntity } | { kind: "webpage" };

/// Downloads the file behind a link (share links included) into storage.
export function importFileFromUrl(spaceId: string, url: string): Promise<LinkImport> {
  return invoke("import_file_from_url", { spaceId, url });
}

/// Downloads the file behind a link-only File, from before links were stored.
export function downloadLinkedFile(entityId: string): Promise<LinkImport> {
  return invoke("download_linked_file", { entityId });
}

export function getFile(entityId: string): Promise<FileEntity> {
  return invoke("get_file", { entityId });
}

export function listFiles(spaceId: string): Promise<FileEntity[]> {
  return invoke("list_files", { spaceId });
}

/// Asks for every File in this Space without search text to be read again, and says how
/// many. Reading happens in the background.
export function reindexMissingFiles(spaceId: string): Promise<number> {
  return invoke("reindex_missing_files", { spaceId });
}

/// Asks for one File's text to be read again.
export function retryFileText(entityId: string): Promise<FileEntity> {
  return invoke("retry_file_text", { entityId });
}

/// Reads a locked File with the password it was just opened with, so search finds it.
export function unlockFileText(entityId: string, password: string): Promise<void> {
  return invoke("unlock_file_text", { entityId, password });
}

/// Whether an Office File asks for a password.
export function fileHasPassword(entityId: string): Promise<boolean> {
  return invoke("file_has_password", { entityId });
}

/// A locked Office File opened with its password: the document itself when the app draws
/// it, a PDF of it otherwise. It also becomes searchable.
export function openLockedFile(entityId: string, password: string): Promise<ArrayBuffer> {
  return invoke("open_locked_file", { entityId, password });
}

/// Copies an imported file out of Nookly's storage to `destination`.
export function exportFile(entityId: string, destination: string): Promise<void> {
  return invoke("export_file", { entityId, destination });
}

/// Swaps the stored copy for a newer version; same File, labels and relationships.
export function replaceFile(entityId: string, sourcePath: string): Promise<FileEntity> {
  return invoke("replace_file", { entityId, sourcePath });
}

/// Corrects a File's Added date; it otherwise defaults to the day it was
/// imported or downloaded.
export function setFileAddedAt(entityId: string, addedAt: string): Promise<FileEntity> {
  return invoke("set_file_added_at", { entityId, addedAt });
}

/// Adds a file from disk by reference, leaving it where it is.
export function referenceFile(spaceId: string, path: string): Promise<FileEntity> {
  return invoke("reference_file", { spaceId, path });
}

/// Copies a referenced file into Nookly's own storage.
export function copyFileIntoStorage(entityId: string): Promise<FileEntity> {
  return invoke("copy_file_into_storage", { entityId });
}

/// Tells Nookly where a referenced file is on this device: the same file picked again after
/// it moved, or on a device it was not added on. Only this device's path changes.
export function locateFile(entityId: string, path: string): Promise<FileEntity> {
  return invoke("locate_file", { entityId, path });
}

/// Opens the file (stored copy or referenced original) in its default app.
export function openFile(entityId: string): Promise<void> {
  return invoke("open_file", { entityId });
}

/// Shows the file in Finder or the platform's file manager.
export function revealFile(entityId: string): Promise<void> {
  return invoke("reveal_file", { entityId });
}

export interface OpenWithApp {
  name: string;
  path: string;
  isDefault: boolean;
  /// PNG data URL, when the platform provides one.
  icon: string | null;
}

/// Apps the system says can open this file, its default app first. Empty where
/// the platform can't be asked (only macOS so far).
export function listOpenWithApps(entityId: string): Promise<OpenWithApp[]> {
  return invoke("list_open_with_apps", { entityId });
}

/// Opens the file with a specific app, by name or path.
export function openFileWith(entityId: string, appPath: string): Promise<void> {
  return invoke("open_file_with", { entityId, appPath });
}

/// Stores bytes with no path on disk (a paste) as a File. The bytes go as the raw
/// request body, so a large file is not blown up into a JSON number array.
export function importFileFromBytes(
  spaceId: string,
  filename: string,
  bytes: Uint8Array,
): Promise<FileEntity> {
  return invoke("import_file_from_bytes", bytes, {
    headers: {
      "x-space-id": spaceId,
      "x-filename": encodeURIComponent(filename),
    },
  });
}
