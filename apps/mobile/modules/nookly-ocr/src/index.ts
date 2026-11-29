import type { ReadOutcome } from "@nookly/shared/data";
import { requireOptionalNativeModule } from "expo";

interface NativeOcr {
  read(uri: string, kind: string, password: string | null): Promise<ReadOutcome>;
  unlocks(uri: string, password: string): Promise<boolean>;
}

// Only iPhone and iPad have it; a build without it (Android, Expo Go, tests) reads
// nothing, and shows what a computer read.
const native = requireOptionalNativeModule<NativeOcr>("NooklyOcr");

/// Whether this device can read files itself.
export const ocrAvailable = native !== null;

/// The words of a stored file (a `file://` URI), opened with `password` if it has one.
export async function readFileText(
  uri: string,
  kind: string,
  password?: string,
): Promise<ReadOutcome> {
  return native
    ? native.read(uri, kind, password ?? null)
    : { status: "failed", reason: "unavailable" };
}

/// Whether `password` opens a locked PDF.
export async function fileUnlocks(uri: string, password: string): Promise<boolean> {
  return native ? native.unlocks(uri, password) : false;
}
