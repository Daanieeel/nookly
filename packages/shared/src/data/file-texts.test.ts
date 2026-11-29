import { beforeEach, describe, expect, it } from "vitest";
import type { LocalDb } from "./db.ts";
import { rows, write } from "./db.ts";
import { createSpace, search, trashEntity } from "./entities.ts";
import {
  type CanRead,
  PHONE_ENGINE,
  type TextStore,
  beginRead,
  beginUnlock,
  fileTextStates,
  filesContaining,
  finishRead,
  forgetFileText,
  pendingReads,
  readJobOf,
  refreshFileSearch,
  requestMissingReads,
  requestRead,
  requeueInterrupted,
} from "./file-texts.ts";
import { addFile, addFileLink } from "./files.ts";
import { deleteForever } from "./manage.ts";
import { testDb } from "./test-db.ts";

/// An iPhone: everything but Office documents.
const iphone: CanRead = (kind) => kind !== "office";
const nothing: CanRead = () => false;

let db: LocalDb;
let space: string;
let texts: Map<string, string>;
let store: TextStore;

beforeEach(async () => {
  db = testDb();
  space = await createSpace(db, "S", "#000000");
  texts = new Map();
  store = {
    write: async (text) => {
      const path = `file:///file-text/${text.length}-${text}`;
      texts.set(path, text);
      return path;
    },
    read: async (path) => texts.get(path) ?? null,
  };
});

const add = (name: string) => addFile(db, space, name, `file:///files/${name}`);
const stateOf = async (id: string, canRead = iphone) =>
  (await fileTextStates(db, canRead, [id])).get(id);
const pending = async () => (await pendingReads(db, iphone)).map((j) => j.entityId);
const jobOf = async (id: string) => {
  const job = (await pendingReads(db, iphone)).find((j) => j.entityId === id);
  if (!job) throw new Error("not waiting");
  return job;
};
const found = async (query: string) => (await search(db, query)).map((e) => e.id);

/// A result another device made, as sync brings it.
async function arrived(
  id: string,
  platform: string,
  source: string,
  text: string | null,
  path: string | null = null,
) {
  await write(db, [
    {
      sql: "UPDATE files SET blob = ? WHERE entity_id = ?",
      params: [source, id],
    },
    {
      sql: "INSERT OR REPLACE INTO file_texts (id, entity_id, platform, source_blob, status, engine_version, blob, path, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, ?, 'now')",
      params: [
        `${id}:${platform}`,
        id,
        platform,
        source,
        text === null ? "empty" : "text",
        text === null ? null : "textblob",
        path,
      ],
    },
  ]);
  if (text !== null && path) texts.set(path, text);
}

async function read(id: string, text: string | null, source = "sha-a") {
  const reading = await beginRead(db, await jobOf(id), source);
  if (!reading) throw new Error("nothing to read");
  await finishRead(
    db,
    store,
    reading,
    text === null ? { status: "empty" } : { status: "text", text },
  );
}

describe("a phone reading files", () => {
  it("reads a picture and finds it by its words", async () => {
    const id = await add("receipt.jpg");
    expect(await stateOf(id)).toBe("waiting");
    expect(await pending()).toEqual([id]);

    const reading = await beginRead(db, await jobOf(id), "sha-a");
    expect(await stateOf(id)).toBe("reading");
    expect(await pending()).toEqual([]);
    if (!reading) throw new Error("nothing to read");
    await finishRead(db, store, reading, { status: "text", text: "wolframite 12,50" });

    expect(await stateOf(id)).toBe("searchable");
    expect(await found("wolframite")).toEqual([id]);
    expect(await filesContaining(db, "WOLFRAMITE")).toEqual(new Set([id]));
    expect(await filesContaining(db, "100%")).toEqual(new Set());
    expect(await rows(db, "SELECT id, platform, status, engine_version FROM file_texts")).toEqual([
      { id: `${id}:ios`, platform: "ios", status: "text", engine_version: PHONE_ENGINE },
    ]);
  });

  it("keeps no words as a result", async () => {
    const id = await add("blank.png");
    await read(id, null);
    expect(await stateOf(id)).toBe("noText");
    expect(await pending()).toEqual([]);
  });

  it("says a document takes a computer", async () => {
    const id = await add("essay.docx");
    expect(await stateOf(id)).toBe("needsComputer");
    expect(await pending()).toEqual([]);
    expect(await stateOf(await add("scan.pdf"), nothing)).toBe("needsComputer");
  });

  it("has nothing to say about sound and links", async () => {
    expect(await stateOf(await add("song.mp3"))).toBeNull();
    const link = await addFileLink(db, space, "https://example.com/report.pdf");
    expect(await stateOf(link)).toBeNull();
  });

  it("does not read what another device already read", async () => {
    const id = await add("scan.pdf");
    await arrived(id, "macos", "sha-a", "from the mac");
    expect(await beginRead(db, await jobOf(id), "sha-a")).toBeNull();
    // Its text is on the way down.
    expect(await stateOf(id)).toBe("waiting");

    await arrived(id, "macos", "sha-a", "from the mac", "file:///file-text/mac");
    expect(await refreshFileSearch(db, store, id)).toBe(true);
    expect(await stateOf(id)).toBe("searchable");
    expect(await found("from the mac")).toEqual([id]);
  });

  it("prefers the computer's words and never removes any", async () => {
    const id = await add("scan.pdf");
    await read(id, "phone words");
    await arrived(id, "macos", "sha-a", null);
    await refreshFileSearch(db, store, id);
    expect(await found("phone words")).toEqual([id]);

    await arrived(id, "macos", "sha-a", "mac words", "file:///file-text/mac");
    await refreshFileSearch(db, store, id);
    expect(await found("mac words")).toEqual([id]);
    expect(await found("phone words")).toEqual([]);
  });

  it("tries a passing failure three times, then offers to try again", async () => {
    const id = await add("scan.pdf");
    for (let attempt = 1; attempt <= 3; attempt++) {
      const reading = await beginRead(db, await jobOf(id), "sha-a");
      if (!reading) throw new Error("nothing to read");
      await finishRead(db, store, reading, { status: "failed", reason: "timeout" });
    }
    expect(await stateOf(id)).toBe("failed");
    expect(await pending()).toEqual([]);

    await requestRead(db, iphone, id);
    expect(await stateOf(id)).toBe("waiting");
    await read(id, "at last");
    expect(await stateOf(id)).toBe("searchable");
  });

  it("gives up on a file that keeps ending the app", async () => {
    const id = await add("huge.pdf");
    for (let attempt = 1; attempt <= 3; attempt++) {
      expect(await beginRead(db, await jobOf(id), "sha-a")).not.toBeNull();
      await requeueInterrupted(db);
    }
    expect(await beginRead(db, await jobOf(id), "sha-a")).toBeNull();
    expect(await stateOf(id)).toBe("failed");
  });

  it("reads again after a file is replaced, without the old words", async () => {
    const id = await add("scan.pdf");
    const reading = await beginRead(db, await jobOf(id), "sha-a");
    if (!reading) throw new Error("nothing to read");
    await write(db, [
      {
        sql: "UPDATE files SET local_path = 'file:///files/new.pdf' WHERE entity_id = ?",
        params: [id],
      },
    ]);
    await forgetFileText(db, id);
    await finishRead(db, store, reading, { status: "text", text: "old words" });
    expect(await found("old words")).toEqual([]);
    expect(await pending()).toEqual([id]);
  });

  it("asks for every file without text that it can read", async () => {
    const blank = await add("blank.png");
    await read(blank, null);
    const done = await add("done.pdf");
    await read(done, "words");
    await add("essay.docx");
    const gone = await add("gone.pdf");
    await trashEntity(db, gone);

    expect(await requestMissingReads(db, iphone, space)).toBe(1);
    expect(await pending()).toEqual([blank]);
  });

  it("deletes a file's text with the file", async () => {
    const id = await add("scan.pdf");
    await read(id, "words");
    await trashEntity(db, id);
    await deleteForever(db, id);
    for (const table of ["file_texts", "file_reads", "file_search"]) {
      expect(await rows(db, `SELECT * FROM ${table}`)).toEqual([]);
    }
  });
});

describe("a file with a password", () => {
  async function lockedFile() {
    const id = await add("letter.pdf");
    const reading = await beginRead(db, await jobOf(id), "sha-a");
    if (!reading) throw new Error("nothing to read");
    await finishRead(db, store, reading, { status: "failed", reason: "locked" });
    return id;
  }

  it("says it needs one, and waits for it", async () => {
    const id = await lockedFile();
    expect(await stateOf(id)).toBe("locked");
    expect(await pending()).toEqual([]);
  });

  it("becomes searchable once it is read with the password", async () => {
    const id = await lockedFile();
    const job = await readJobOf(db, iphone, id);
    if (!job) throw new Error("nothing to unlock");

    const reading = await beginUnlock(db, job, "sha-a");
    expect(await stateOf(id)).toBe("reading");
    if (!reading) throw new Error("nothing to read");
    await finishRead(db, store, reading, { status: "text", text: "periwinkle" });

    expect(await stateOf(id)).toBe("searchable");
    expect(await found("periwinkle")).toEqual([id]);
    expect(await beginUnlock(db, job, "sha-a")).toBeNull();
  });

  it("has nothing to unlock on a device that cannot read it", async () => {
    const id = await lockedFile();
    expect(await readJobOf(db, nothing, id)).toBeNull();
  });
});
