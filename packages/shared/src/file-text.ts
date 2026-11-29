/// Where a File's search text is, and how every screen says so. The desktop and the phone
/// draw the same states with the same words, icons and weight.

/// How a File with text in it is read.
export type ReadKind = "pdf" | "image" | "office" | "text";

/// Office documents, old and new, from Microsoft Office and LibreOffice. These lists
/// mirror the desktop's (`extract/kind.rs`), which also looks inside files it can't tell
/// by name.
const OFFICE = "docx docm dotx doc pptx pptm ppsx ppt pps xlsx xlsm xlsb xls odt ods odp rtf".split(
  " ",
);
const IMAGE = "png jpg jpeg heic heif gif webp tif tiff bmp avif".split(" ");
const TEXT =
  "txt md csv log js mjs cjs jsx ts tsx py rs go java c h cpp hpp cs php rb json html htm css sql toml yaml yml ini sh bash zsh svg".split(
    " ",
  );

/// How the File with this name is read, or null when there is nothing to read in it.
export function readKindOf(filename: string): ReadKind | null {
  const dot = filename.lastIndexOf(".");
  const extension = dot > 0 ? filename.slice(dot + 1).toLowerCase() : "";
  if (extension === "pdf") return "pdf";
  if (OFFICE.includes(extension)) return "office";
  if (IMAGE.includes(extension)) return "image";
  return TEXT.includes(extension) ? "text" : null;
}

/// What a device knows about its own reading of a File.
export type TextState = "waiting" | "reading" | "searchable" | "noText" | "locked" | "failed";

/// The same, plus what only a phone can say: it takes a computer to read this File.
export type FileTextState = TextState | "needsComputer";

export type FileTextIconName = "clock" | "reading" | "computer" | "computerOff" | "lock" | "alert";

/// How much it asks of the person: nothing, an action when they like, or a look now.
export type FileTextTone = "muted" | "caution" | "warning";

export interface FileTextStatus {
  /// The words on the File's own page.
  label: string;
  /// The icon beside the File in lists, or null when there is nothing to point out.
  icon: FileTextIconName | null;
  tone: FileTextTone;
}

const STATUSES = {
  waiting: { label: "Waiting", icon: "clock", tone: "muted" },
  reading: { label: "Reading text", icon: "reading", tone: "muted" },
  searchable: { label: "Searchable", icon: null, tone: "muted" },
  noText: { label: "No text found", icon: null, tone: "muted" },
  locked: { label: "Needs a password", icon: "lock", tone: "caution" },
  failed: { label: "Could not read this file", icon: "alert", tone: "warning" },
} satisfies Record<TextState, FileTextStatus>;

const NEEDS_COMPUTER: FileTextStatus = {
  label: "Open Nookly on your computer to make this file searchable.",
  icon: "computer",
  tone: "muted",
};

const NEEDS_COMPUTER_AND_SYNC: FileTextStatus = {
  label: "Turn on sync and open Nookly on your computer to make this file searchable.",
  icon: "computerOff",
  tone: "caution",
};

/// `syncOn` matters only for a File that takes a computer.
export function fileTextStatus(state: FileTextState, syncOn = true): FileTextStatus {
  if (state !== "needsComputer") return STATUSES[state];
  return syncOn ? NEEDS_COMPUTER : NEEDS_COMPUTER_AND_SYNC;
}
