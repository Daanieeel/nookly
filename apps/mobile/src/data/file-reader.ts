import {
  type CanRead,
  type LocalDb,
  type ReadJob,
  type ReadOutcome,
  type TextStore,
  beginRead,
  beginUnlock,
  finishRead,
  pendingReads,
  readJobOf,
  requeueInterrupted,
} from "@nookly/shared/data";

/// How this device reads a file: the iPhone's own frameworks, or a test's stand in.
export interface TextEngine {
  canRead: CanRead;
  /// The SHA-256 of a stored file; null when it is missing.
  hash(path: string): Promise<string | null>;
  /// Whether `password` opens a locked file.
  unlocks(path: string, password: string): Promise<boolean>;
  /// Reads a file, with its password if it has one.
  read(job: ReadJob, password?: string): Promise<ReadOutcome>;
}

export interface TextReader {
  canRead: CanRead;
  /// Looks for files to read now. Safe to call at any time.
  wake(): void;
  /// False when `password` does not open a locked file. Otherwise reading it starts, so
  /// search finds it. The password is not kept.
  unlock(entityId: string, password: string): Promise<boolean>;
}

/// A device that reads nothing itself, and shows what a computer read.
export const NO_TEXT_READER: TextReader = {
  canRead: () => false,
  wake: () => {},
  unlock: async () => false,
};

interface Options {
  db: LocalDb;
  engine: TextEngine;
  store: TextStore;
  /// Reading goes on only while the app is on screen.
  isActive: () => boolean;
  /// Where a file is has changed: views refresh, and sync sends the result.
  onChange: () => void;
  onError?: (error: Error) => void;
}

/// Reads waiting files one after another. A file asked for or added while it works is
/// looked at first.
export function createTextReader({
  db,
  engine,
  store,
  isActive,
  onChange,
  onError = () => {},
}: Options): TextReader {
  let running = false;
  let again = false;
  let started = false;

  async function readOne(job: ReadJob, password?: string) {
    const source = await engine.hash(job.path);
    if (!source) return;
    const begin = password === undefined ? beginRead : beginUnlock;
    const reading = await begin(db, job, source);
    onChange();
    if (!reading) return;
    let outcome: ReadOutcome;
    try {
      outcome = await engine.read(job, password);
    } catch (error) {
      onError(error instanceof Error ? error : new Error(String(error)));
      outcome = { status: "failed", reason: "crashed" };
    }
    await finishRead(db, store, reading, outcome);
    onChange();
  }

  async function run() {
    if (!started) {
      await requeueInterrupted(db);
      started = true;
    }
    do {
      again = false;
      for (const job of await pendingReads(db, engine.canRead)) {
        if (!isActive()) return;
        await readOne(job);
        // Something new came in: it goes first.
        if (again) break;
      }
    } while (again);
  }

  function wake() {
    if (running) {
      again = true;
      return;
    }
    if (!isActive()) return;
    running = true;
    void drain();
  }

  async function drain() {
    try {
      await run();
    } catch (error) {
      onError(error instanceof Error ? error : new Error(String(error)));
    } finally {
      running = false;
      // Asked while the last look was ending.
      if (again) {
        again = false;
        wake();
      }
    }
  }

  async function readLocked(job: ReadJob, password: string) {
    try {
      await readOne(job, password);
    } catch (error) {
      onError(error instanceof Error ? error : new Error(String(error)));
    }
  }

  async function unlock(entityId: string, password: string) {
    const job = await readJobOf(db, engine.canRead, entityId);
    if (!job || !(await engine.unlocks(job.path, password))) return false;
    // The person is not kept waiting while a long file is read.
    void readLocked(job, password);
    return true;
  }

  return { canRead: engine.canRead, wake, unlock };
}
