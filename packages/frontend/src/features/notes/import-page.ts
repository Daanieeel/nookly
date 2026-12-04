/// The files an import reads. The picker, the drop zone and the list of accepted formats all
/// come from these, so what the dialog says is what the importer takes.
export const NOOKLY_FILE_FILTER = { name: "Nookly file", extensions: ["json"] };
/// A deck from Anki. It is read from its path, so it can be picked but not dropped or pasted.
export const ANKI_FILE_FILTER = { name: "Anki deck", extensions: ["apkg"] };

/// What the file picker lists: both kinds of file at once.
export const IMPORT_FILE_FILTER = {
  name: "Nookly and Anki files",
  extensions: [...NOOKLY_FILE_FILTER.extensions, ...ANKI_FILE_FILTER.extensions],
};

function formatOf(filter: { name: string; extensions: string[] }): string {
  return `${filter.name} (${filter.extensions.map((e) => `.${e}`).join(", ")})`;
}

/// The accepted formats as the dialog lists them: `Nookly file (.json), Anki deck (.apkg)`.
export function acceptedFormats(): string {
  return [NOOKLY_FILE_FILTER, ANKI_FILE_FILTER].map(formatOf).join(", ");
}

/// Why an import failed, in the backend's own words when it gave any (a rejected command
/// carries the backend error, which has a `message`).
export function importFailureReason(error: { message?: string }): string {
  return error.message || "Couldn't import the page.";
}
