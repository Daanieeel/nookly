import { createCard, createDeck, createSpace, type LocalDb } from "@nookly/shared/data";
import { NodeSqliteDriver } from "@nookly/shared/testing";
import { File } from "expo-file-system";
import { saveAnkiPackage } from "./share.ts";
import { nodeEngine } from "./test-sqlite.ts";
import { memorySource, readEntry, readZip } from "./zip.ts";

async function setup() {
  const db: LocalDb = {
    driver: new NodeSqliteDriver(),
    newId: () => crypto.randomUUID(),
    now: () => new Date(),
  };
  const space = await createSpace(db, "Work", "#0070f3");
  return { db, space };
}

/// Writes a package where a test can read it: pieces kept in memory, and put in the file
/// when it is closed.
const memorySink = (file: File) => {
  const parts: Uint8Array[] = [];
  return {
    write: async (chunk: Uint8Array) => void parts.push(chunk),
    close: () => {
      file.create({ overwrite: true });
      file.write(Uint8Array.from(parts.flatMap((p) => [...p])));
    },
  };
};

describe("saving a deck as an Anki package", () => {
  it("writes the package whole, then hands it to the share sheet", async () => {
    const { db, space } = await setup();
    const deck = await createDeck(db, space, "Cells: a/b");
    await createCard(db, deck, "Front", "Back");
    const shared: { uri: string; name: string | undefined }[] = [];
    const result = await saveAnkiPackage(db, deck, {
      sqlite: nodeEngine,
      files: () => ({ find: async () => null }),
      sharing: {
        isAvailableAsync: async () => true,
        shareAsync: async (uri, options) => void shared.push({ uri, name: options?.dialogTitle }),
      },
      sink: memorySink,
    });
    // A name that is safe to store.
    expect(result).toEqual({ cards: 1, left: [], filename: "Cells ab.apkg" });
    expect(shared).toHaveLength(1);
    const bytes = new File(shared[0]?.uri ?? "").bytesSync();
    const entries = await readZip(memorySource(bytes));
    expect([...entries.keys()]).toEqual(["collection.anki2", "media"]);
    const media = entries.get("media");
    expect(
      media && new TextDecoder().decode(await readEntry(memorySource(bytes), media, 100)),
    ).toBe("{}");
    expect(new File(`${shared[0]?.uri}.part`).exists).toBe(false);
  });

  it("leaves nothing behind when the export fails", async () => {
    const { db } = await setup();
    const shared: string[] = [];
    await expect(
      saveAnkiPackage(db, "missing", {
        sqlite: nodeEngine,
        files: () => ({ find: async () => null }),
        sharing: {
          isAvailableAsync: async () => true,
          shareAsync: async (uri) => void shared.push(uri),
        },
        sink: memorySink,
      }),
    ).rejects.toThrow("This deck isn't here anymore.");
    expect(shared).toEqual([]);
  });
});
