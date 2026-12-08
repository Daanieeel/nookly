import { createHash } from "node:crypto";
import { ApiClient } from "@nookly/shared/api";
import { createSpace, createTask } from "@nookly/shared/data";
import * as Crypto from "expo-crypto";
import { File, Paths } from "expo-file-system";
import { gunzipSync, strFromU8 } from "fflate";
import { deviceAnswers, deviceCalendarStore } from "../moodle/device.ts";
import { saveNooklyFile } from "../screens/entity-actions.tsx";
import { testData } from "../test/render.tsx";
import { backUpBeforeSync } from "./backup.ts";
import { phoneTextStore } from "./file-text.ts";
import { phoneBlobs, storeBase64, storePicked } from "./files.ts";

const digestOf = (bytes: Uint8Array) => createHash("sha256").update(bytes).digest();
const sha256 = (bytes: Uint8Array) => digestOf(bytes).toString("hex");
const text = (value: string) => new TextEncoder().encode(value);

// On the phone a file is written, copied and moved off the JavaScript thread: nothing has
// happened until the promise says so. The library's stand in does it at once, which would
// hide code that goes on too early.
function later<Args extends unknown[]>(real: (this: File, ...args: Args) => Promise<void>) {
  return async function (this: File, ...args: Args) {
    await new Promise((resolve) => setTimeout(resolve, 5));
    return real.apply(this, args);
  };
}

// The stand in's own, kept before any test replaces them.
const { write, copy, move, bytesSync } = File.prototype;

beforeEach(() => {
  jest.spyOn(File.prototype, "write").mockImplementation(later(write));
  jest.spyOn(File.prototype, "copy").mockImplementation(later(copy));
  jest.spyOn(File.prototype, "move").mockImplementation(later(move));
  // The phone hashes a file in its native code, and bytes it made with expo-crypto; under
  // Node, Node's own SHA-256 stands in for both.
  jest.spyOn(File.prototype, "digest").mockImplementation(async function (this: File) {
    return sha256(bytesSync.call(this));
  });
  jest.spyOn(Crypto, "digest").mockImplementation(async (_algorithm, data) => {
    // SAFETY: the phone's code hashes bytes it read from a file, or made itself.
    const bytes = data as Uint8Array<ArrayBuffer>;
    return new Uint8Array(digestOf(bytes)).buffer;
  });
});
afterEach(() => jest.restoreAllMocks());

describe("files are whole by the time the phone goes on", () => {
  it("has the backup in place, holding the whole database", async () => {
    const bytes = text("SQLite format 3\0 everything I have");
    const { path } = await backUpBeforeSync({ serializeAsync: async () => bytes }, true);
    expect(await new File(path).bytes()).toEqual(bytes);
  });

  it("keeps a File's words under a name made from them", async () => {
    const uri = await phoneTextStore.write("lecture notes");
    const bytes = await new File(uri).bytes();
    expect(strFromU8(gunzipSync(bytes))).toBe("lecture notes");
    expect(uri).toContain(`${sha256(bytes).slice(0, 24)}.txt.gz`);
  });

  it("has a picked file copied", async () => {
    const picked = new File(Paths.cache, "picked.txt");
    picked.writeSync("picked contents");
    const { uri } = await storePicked(picked);
    expect(new File(uri).textSync()).toBe("picked contents");
  });

  it("has a File from a Nookly file stored", async () => {
    const uri = await storeBase64("attached.txt", btoa("attached contents"));
    expect(new File(uri).textSync()).toBe("attached contents");
  });

  it("says so when a File cannot be stored", async () => {
    jest.spyOn(File.prototype, "writeSync").mockImplementation(() => {
      throw new Error("The disk is full.");
    });
    await expect(storeBase64("big.txt", btoa("too much"))).rejects.toThrow("The disk is full.");
  });

  it("has a download in place before its row points at it", async () => {
    const bytes = text("downloaded contents");
    jest.spyOn(File, "createDownloadTask").mockImplementation((_url, destination) => {
      const task = {
        downloadAsync: async () => {
          const file = new File(destination.uri);
          file.writeSync(bytes);
          return file;
        },
        cancel: () => {},
      };
      // SAFETY: a download only calls these two.
      return task as ReturnType<typeof File.createDownloadTask>;
    });
    const arrived: string[] = [];
    const api = new ApiClient({
      baseUrl: "https://example.test",
      tokens: { load: async () => "token", save: async () => {} },
    });
    const blobs = phoneBlobs(
      "https://example.test",
      api,
      { query: async () => [], batch: async () => ({ outcome: "done" }) },
      async ({ path }) => void arrived.push(new File(path).textSync()),
    );
    await blobs.download(sha256(bytes), { table: "files", pk: "1", filename: "a.txt" });
    expect(arrived).toEqual(["downloaded contents"]);
  });

  it("can read the calendar and a kept answer right after saving them", async () => {
    await deviceCalendarStore.write('{"events":[]}');
    expect(await deviceCalendarStore.read()).toBe('{"events":[]}');
    await deviceAnswers.set("key", "answer");
    expect(await deviceAnswers.get("key")).toBe("answer");
  });

  it("shares an item's Nookly file only once it is written", async () => {
    const data = testData();
    const space = await createSpace(data.db, "Uni", "#3b82f6");
    const task = await createTask(data.db, space, "Hand in the essay");
    const shared: string[] = [];
    await saveNooklyFile(data.db, task, {
      isAvailableAsync: async () => true,
      shareAsync: async (uri) => void shared.push(new File(uri).textSync()),
    });
    expect(shared).toHaveLength(1);
    expect(shared[0]).toContain("Hand in the essay");
  });
});
