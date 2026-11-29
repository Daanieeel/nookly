import { type ComponentType, createContext, useContext } from "react";
import {
  FileView,
  type FileViewProps,
  fileHasPassword,
  fileThumbnail,
  fileViewerAvailable,
} from "../../modules/nookly-file-viewer/src/index.tsx";
import { fileUnlocks } from "../../modules/nookly-ocr/src/index.ts";

/// How the phone shows a file itself: the system's viewers (PDFKit, Quick Look) through
/// `modules/nookly-file-viewer`, or a test's stand in.
export interface FileViewer {
  /// False in a build without the native viewer (Expo Go, tests): files go to other apps.
  available: boolean;
  View: ComponentType<FileViewProps>;
  /// A picture of the file's first page or frame, or null.
  thumbnail(uri: string, name: string, size: number): Promise<string | null>;
  /// Whether a PDF or Office file asks for a password.
  hasPassword(uri: string, name: string): Promise<boolean>;
  /// Whether `password` opens a locked PDF.
  unlocks(uri: string, password: string): Promise<boolean>;
}

export const systemFileViewer: FileViewer = {
  available: fileViewerAvailable,
  View: FileView,
  thumbnail: fileThumbnail,
  hasPassword: fileHasPassword,
  unlocks: fileUnlocks,
};

const FileViewerContext = createContext<FileViewer>(systemFileViewer);
export const FileViewerProvider = FileViewerContext.Provider;
export const useFileViewer = () => useContext(FileViewerContext);
