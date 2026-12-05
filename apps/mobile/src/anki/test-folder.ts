import type { MediaPlace } from "./import.ts";

/// A phone's file folder, in memory.
export class Folder implements MediaPlace {
  readonly files = new Map<string, Uint8Array>();
  failOn: string | null = null;
  async put(name: string, data: Uint8Array) {
    if (name === this.failOn) throw new Error("The disk is full.");
    const path = `file:///files/${name}`;
    const created = !this.files.has(path);
    this.files.set(path, data);
    return { path, created };
  }
  async remove(path: string) {
    this.files.delete(path);
  }
}
