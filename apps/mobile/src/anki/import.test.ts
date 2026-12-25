import { type LocalDb, createSpace, getEntity, listCards } from "@nookly/shared/data";
import { NodeSqliteDriver } from "@nookly/shared/testing";
import { zipSync } from "fflate";
import { importApkg, previewApkg } from "./import.ts";
import { Folder } from "./test-folder.ts";
import {
  BASIC,
  CLOZE,
  DECK,
  DEFAULT_DECK,
  ONE_FIELD,
  OTHER_DECK,
  type Layout,
  type TestMedia,
  type TestNote,
  basic,
  buildPackage,
  templated,
} from "./test-package.ts";
import { nodeEngine } from "./test-sqlite.ts";
import { memorySource } from "./zip.ts";

const bytes = (s: string) => new TextEncoder().encode(s);
const LAYOUTS: Layout[] = ["legacy", "newest"];

let ids = 0;
async function setup() {
  const driver = new NodeSqliteDriver();
  const db: LocalDb = {
    driver,
    newId: () => `00000000-0000-4000-8000-${String(++ids).padStart(12, "0")}`,
    now: () => new Date(),
  };
  const space = await createSpace(db, "Work", "#0070f3");
  const other = await createSpace(db, "Home", "#111111");
  return { db, driver, space, other };
}

const count = (driver: NodeSqliteDriver, table: string) =>
  Number(driver.rows(`SELECT COUNT(*) AS n FROM ${table}`)[0]?.n);

async function pack(layout: Layout, notes: TestNote[], media: TestMedia = []) {
  return memorySource(await buildPackage(layout, notes, media));
}

async function texts(db: LocalDb, deck: string) {
  return (await listCards(db, deck)).map((c) => [c.front, c.back]);
}

describe("importing an Anki package", () => {
  it("makes the front and back of each note a new card, in both layouts", async () => {
    for (const layout of LAYOUTS) {
      const { db, other } = await setup();
      const source = await pack(layout, [
        basic("Capital of France", "<b>Paris</b>"),
        basic("1 &lt; 2<br>and more", "\\(x^2\\)"),
        { model: BASIC, fields: ["Atom", "Smallest unit", "extra field"], deck: OTHER_DECK },
      ]);
      const id = await importApkg(db, other, source, "x.apkg", nodeEngine, new Folder());
      const deck = await getEntity(db, id);
      expect(deck?.type).toBe("index_card_deck");
      expect(deck?.spaceId).toBe(other);
      // Titled after the first note's deck, at its top level.
      expect(deck?.title).toBe("Biology");
      expect(await texts(db, id)).toEqual([
        ["Capital of France", "**Paris**"],
        ["1 < 2\nand more", "$x^2$"],
        ["Atom", "Smallest unit"],
      ]);
      const cards = await listCards(db, id);
      expect(cards.every((c) => c.state === "new" && c.reps === 0 && !c.lastReviewAt)).toBe(true);
    }
  });

  it("makes a card of what the note type's template shows, in both layouts", async () => {
    // Bug: the first two fields were taken as front and back, so a custom note type whose first
    // field is an id made the id the front and the question the back, and the answer was lost.
    for (const layout of LAYOUTS) {
      const { db, other } = await setup();
      const source = await pack(
        layout,
        [
          templated(["k1-01", "<p>What is <b>latency</b>?</p>", "", "<p>Delay.</p>", "K1"]),
          templated([
            "k1-02",
            "<p>Name the layers.</p>",
            '<img src="layers.png">',
            "<ul><li>One</li><li>Two</li></ul>",
            "K1",
          ]),
          // The answer is all the note holds: it is still a card.
          templated(["", "", "", "Only an answer", ""]),
        ],
        [["layers.png", Uint8Array.from([137, 80, 78, 71])]],
      );
      const preview = await previewApkg(source, "x.apkg", nodeEngine);
      expect(preview.items[0]?.text).toBe("K1 \u00b7 k1-01");
      const id = await importApkg(db, other, source, "x.apkg", nodeEngine, new Folder());
      const cards = await listCards(db, id);
      expect(cards).toHaveLength(3);

      // The question as the template lays it out, the answer without the question again.
      expect(cards[0]?.front).toBe("K1 \u00b7 k1-01\nWhat is **latency**?");
      expect(cards[0]?.back).toBe("Delay.\nNo picture");

      const front = cards[1]?.frontBlocks ?? [];
      expect(front[0]).toMatchObject({
        type: "paragraph",
        content: "K1 \u00b7 k1-02\nName the layers.",
      });
      expect(front[1]?.type).toBe("image");
      expect(front[1]?.content.startsWith("[layers.png](mention:")).toBe(true);
      const back = cards[1]?.backBlocks ?? [];
      expect(back).toHaveLength(1);
      expect(back[0]).toMatchObject({ type: "bulleted_list", content: "One\nTwo" });

      expect(cards[2]?.back).toBe("Only an answer\nNo picture");
    }
  });

  it("counts what Nookly cannot make a card of, and leaves it out", async () => {
    const { db, driver, space } = await setup();
    const source = await pack("legacy", [
      basic("kept", "yes"),
      { model: CLOZE, fields: ["The {{c1::heart}} pumps", ""], deck: DECK },
      { model: ONE_FIELD, fields: ["alone"], deck: DECK },
      basic("<br>", "&nbsp;"),
    ]);
    const preview = await previewApkg(source, "x.apkg", nodeEngine);
    expect([
      preview.format,
      preview.kind,
      preview.title,
      preview.count,
      preview.countLabel,
    ]).toEqual(["apkg", "deck", "Biology", 1, "card"]);
    expect(preview.facts).toContain("Cards arrive as new, with no review history");
    expect(preview.facts).toContain("1 cloze note is not imported");
    expect(preview.facts).toContain("2 empty notes are not imported");
    const id = await importApkg(db, space, source, "x.apkg", nodeEngine, new Folder());
    expect(await texts(db, id)).toEqual([["kept", "yes"]]);

    // Nothing to import says why, and makes nothing.
    const onlyCloze = await pack("newest", [
      { model: CLOZE, fields: ["{{c1::a}}", ""], deck: DECK },
    ]);
    const entities = count(driver, "entities");
    await expect(previewApkg(onlyCloze, "x.apkg", nodeEngine)).rejects.toThrow("1 cloze note");
    await expect(
      importApkg(db, space, onlyCloze, "x.apkg", nodeEngine, new Folder()),
    ).rejects.toThrow("1 cloze note");
    expect(count(driver, "entities")).toBe(entities);
  });

  it("brings pictures and sounds along as new Files in the chosen Space", async () => {
    for (const layout of LAYOUTS) {
      const { db, driver, other } = await setup();
      const folder = new Folder();
      const png = Uint8Array.from([137, 80, 78, 71, 1, 2, 3]);
      const source = await pack(
        layout,
        [
          basic('Name this<br><img src="cell.png">', "A <b>cell</b>"),
          basic("Same picture", '<img src="cell.png"><br>and <img src="my%20pic.jpg">'),
          basic(
            "[sound:ding.mp3]Listen",
            '<img src="gone.png"> <img src="https://example.com/web.png">',
          ),
        ],
        [
          ["cell.png", png],
          ["my pic.jpg", bytes("jpeg bytes")],
          ["ding.mp3", bytes("mp3 bytes")],
        ],
      );
      const preview = await previewApkg(source, "x.apkg", nodeEngine);
      expect(preview.facts).toContain("3 media files arrive as new Files");
      expect(preview.facts).toContain(
        "1 picture or sound is missing from the file, so it becomes text",
      );
      expect(preview.items[0]?.text).toBe("Name this");

      const files = count(driver, "files");
      const progress: number[] = [];
      const id = await importApkg(db, other, source, "x.apkg", nodeEngine, folder, (p) =>
        progress.push(p.done),
      );
      // One File for each picture however many cards show it.
      expect(count(driver, "files")).toBe(files + 3);
      expect(progress).toEqual([1, 2, 3]);
      const cards = await listCards(db, id);

      const front = cards[0]?.frontBlocks ?? [];
      expect(front[0]).toMatchObject({ type: "paragraph", content: "Name this" });
      expect(front[1]?.type).toBe("image");
      const mention = /^\[cell\.png\]\(mention:([\w-]+)\)$/.exec(front[1]?.content ?? "");
      const fileId = mention?.[1] ?? "";
      expect(fileId).not.toBe("");
      const [file] = driver.rows(
        "SELECT f.local_path, e.space_id FROM files f JOIN entities e ON e.id = f.entity_id WHERE e.id = ?",
        fileId,
      );
      expect(file?.space_id).toBe(other);
      expect(folder.files.get(String(file?.local_path))).toEqual(png);
      expect(cards[0]?.back).toBe("A **cell**");
      expect(cards[0]?.backBlocks).toBeNull();

      // The second card shows the same File, and a name with a space and a percent sign.
      const second = cards[1]?.backBlocks ?? [];
      expect(second[0]?.content).toContain(fileId);
      expect(second[1]?.content).toBe("and");
      expect(second[2]?.content.startsWith("[my pic.jpg](mention:")).toBe(true);

      // A sound is an audio block, a missing picture a paragraph with its name, and an
      // address on the web stays an address.
      const thirdFront = cards[2]?.frontBlocks ?? [];
      expect(thirdFront[0]?.type).toBe("audio");
      expect(thirdFront[0]?.content.startsWith("[ding.mp3](mention:")).toBe(true);
      expect(thirdFront[1]?.content).toBe("Listen");
      const thirdBack = cards[2]?.backBlocks ?? [];
      expect(thirdBack[0]).toMatchObject({ type: "paragraph", content: "gone.png" });
      expect(thirdBack[1]).toMatchObject({ type: "image", content: "https://example.com/web.png" });
    }
  });

  it("keeps the cards in the order of the package", async () => {
    const { db, space } = await setup();
    const notes = Array.from({ length: 60 }, (_, i) => basic(`q${i}`, `a${i}`));
    const id = await importApkg(
      db,
      space,
      await pack("legacy", notes),
      "x.apkg",
      nodeEngine,
      new Folder(),
    );
    expect((await texts(db, id)).map(([front]) => front)).toEqual(notes.map((n) => n.fields[0]));
  });

  it("leaves nothing behind when it fails", async () => {
    const { db, driver, space } = await setup();
    const folder = new Folder();
    folder.failOn = "b.png";
    const source = await pack(
      "legacy",
      [basic('<img src="a.png">', "ok"), basic('<img src="b.png">', "broken")],
      [
        ["a.png", bytes("aaa")],
        ["b.png", bytes("bbb")],
      ],
    );
    const before = ["entities", "index_cards", "files"].map((t) => count(driver, t));
    await expect(importApkg(db, space, source, "x.apkg", nodeEngine, folder)).rejects.toThrow(
      "The disk is full.",
    );
    expect(["entities", "index_cards", "files"].map((t) => count(driver, t))).toEqual(before);
    // The file of the first picture was kept and taken back.
    expect(folder.files.size).toBe(0);
  });

  it("does not take back a file the phone already held", async () => {
    const { db, space } = await setup();
    const folder = new Folder();
    folder.files.set("file:///files/a.png", bytes("aaa"));
    folder.failOn = "b.png";
    const source = await pack(
      "legacy",
      [basic('<img src="a.png">', "ok"), basic('<img src="b.png">', "broken")],
      [
        ["a.png", bytes("aaa")],
        ["b.png", bytes("bbb")],
      ],
    );
    await expect(importApkg(db, space, source, "x.apkg", nodeEngine, folder)).rejects.toThrow();
    expect(folder.files.has("file:///files/a.png")).toBe(true);
  });

  it("refuses a file that is not a package, clearly", async () => {
    const { db, driver, space } = await setup();
    const garbage = zipSync({
      "collection.anki2": bytes("this is not a database at all, not at all"),
    });
    const cases: [Uint8Array, string][] = [
      [bytes('{ "format": "nookly-deck" }'), "not an Anki deck file"],
      [zipSync({}), "no collection"],
      [zipSync({ "notes.txt": bytes("hi") }), "no collection"],
      [garbage, "not valid"],
    ];
    const entities = count(driver, "entities");
    for (const [data, expected] of cases) {
      const source = memorySource(data);
      await expect(previewApkg(source, "x.apkg", nodeEngine)).rejects.toThrow(expected);
      await expect(
        importApkg(db, space, source, "x.apkg", nodeEngine, new Folder()),
      ).rejects.toThrow(expected);
    }
    expect(count(driver, "entities")).toBe(entities);
  });

  it("makes two decks when it is imported twice", async () => {
    const { db, space } = await setup();
    const source = await pack("legacy", [basic("q", "a")]);
    const first = await importApkg(db, space, source, "x.apkg", nodeEngine, new Folder());
    const second = await importApkg(db, space, source, "x.apkg", nodeEngine, new Folder());
    expect(first).not.toBe(second);
    expect(await texts(db, first)).toEqual(await texts(db, second));
  });

  it("files the cards of many Anki decks in one deck, and says so", async () => {
    const { db, space } = await setup();
    const source = await pack("legacy", [
      basic("a", "1"),
      { model: BASIC, fields: ["b", "2"], deck: OTHER_DECK },
    ]);
    expect((await previewApkg(source, "x.apkg", nodeEngine)).facts).toContain(
      "Cards of 2 Anki decks arrive in one deck",
    );
    const id = await importApkg(db, space, source, "x.apkg", nodeEngine, new Folder());
    expect(await texts(db, id)).toHaveLength(2);

    // The empty Default deck is no title: the file's name is.
    const onlyDefault = await pack("legacy", [
      { model: BASIC, fields: ["q", "a"], deck: DEFAULT_DECK },
    ]);
    expect((await previewApkg(onlyDefault, "My Spanish.apkg", nodeEngine)).title).toBe(
      "My Spanish",
    );
  });
});
