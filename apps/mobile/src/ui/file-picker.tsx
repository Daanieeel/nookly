import type { ByteSource } from "../anki/zip.ts";
import { File } from "expo-file-system";
import { createContext, useContext } from "react";
import { fileSource } from "../anki/phone.ts";

/// A file the person picked: its name, and its contents as text or, for a package that can
/// be large, read from any offset.
export interface PickedFile {
  name: string;
  text(): Promise<string>;
  source(): ByteSource;
}

/// How the person picks a file (a Nookly file, an Anki package): the phone's own picker, or
/// a test's. Resolves to the file, or null when they back out.
export interface FilePicker {
  pick(mimeTypes: string[]): Promise<PickedFile | null>;
}

export const systemFilePicker: FilePicker = {
  pick: async (mimeTypes) => {
    const picked = await File.pickFileAsync({ mimeTypes });
    if (picked.canceled) return null;
    const file = picked.result;
    return { name: file.name, text: () => file.text(), source: () => fileSource(file) };
  },
};

const FilePickerContext = createContext<FilePicker>(systemFilePicker);
export const FilePickerProvider = FilePickerContext.Provider;
export const useFilePicker = () => useContext(FilePickerContext);
