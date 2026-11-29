import { addFile, createSpace, fileTextStates, search } from "@nookly/shared/data";
import { testData } from "../test/render.tsx";
import { canRead } from "../test/text-reader.ts";
import { type TextEngine, createTextReader } from "./file-reader.ts";

const texts = new Map<string, string>();
const store = {
  write: async (text: string) => {
    texts.set(`file:///${text}`, text);
    return `file:///${text}`;
  },
  read: async (path: string) => texts.get(path) ?? null,
};

const until = async (check: () => boolean | Promise<boolean>) => {
  for (let i = 0; i < 200; i++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error("never happened");
};

async function phone(read: TextEngine["read"], isActive = () => true) {
  const data = testData();
  const space = await createSpace(data.db, "Uni", "#000000");
  const engine: TextEngine = {
    canRead,
    hash: async (path) => `sha-${path}`,
    unlocks: async (_path, password) => password === "secret",
    read,
  };
  const reader = createTextReader({ db: data.db, engine, store, isActive, onChange: () => {} });
  const add = (name: string) => addFile(data.db, space, name, `file:///${name}`);
  const state = async (id: string) => (await fileTextStates(data.db, canRead, [id])).get(id);
  return { data, reader, add, state };
}

describe("the phone's reading queue", () => {
  it("reads every waiting file, one at a time, newest first", async () => {
    const order: string[] = [];
    let busy = 0;
    const { data, reader, add, state } = await phone(async (job) => {
      expect(++busy).toBe(1);
      await new Promise((resolve) => setTimeout(resolve, 2));
      busy--;
      order.push(job.name);
      return { status: "text", text: `words of ${job.name}` };
    });
    const first = await add("a.pdf");
    // Added later, so it is the newer one.
    await new Promise((resolve) => setTimeout(resolve, 5));
    const second = await add("b.pdf");
    reader.wake();
    reader.wake();
    await until(async () => (await state(first)) === "searchable");
    expect(order).toEqual(["b.pdf", "a.pdf"]);
    expect((await search(data.db, "words of a")).map((e) => e.id)).toEqual([first]);
    expect(await state(second)).toBe("searchable");
  });

  it("does nothing while the app is not on screen, and goes on when it is", async () => {
    let active = false;
    const read = jest.fn(async () => ({ status: "empty" }) as const);
    const { reader, add, state } = await phone(read, () => active);
    const id = await add("a.pdf");
    reader.wake();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(read).not.toHaveBeenCalled();
    active = true;
    reader.wake();
    await until(async () => (await state(id)) === "noText");
  });

  it("counts a reader that breaks as a try, and moves on", async () => {
    const { reader, add, state } = await phone(async (job) => {
      if (job.name === "bad.pdf") throw new Error("broke");
      return { status: "empty" };
    });
    const good = await add("good.pdf");
    const bad = await add("bad.pdf");
    // One try each time it is woken, three in all.
    for (let i = 0; i < 3; i++) {
      reader.wake();
      await new Promise((resolve) => setTimeout(resolve, 30));
    }
    await until(async () => (await state(bad)) === "failed");
    expect(await state(good)).toBe("noText");
  });

  it("reads a locked file with its password, and only with the right one", async () => {
    const { data, reader, add, state } = await phone(async (_job, password) =>
      password === "secret"
        ? { status: "text", text: "guarded numbat" }
        : { status: "failed", reason: "locked" },
    );
    const id = await add("a.pdf");
    reader.wake();
    await until(async () => (await state(id)) === "locked");

    expect(await reader.unlock(id, "guess")).toBe(false);
    expect(await state(id)).toBe("locked");

    expect(await reader.unlock(id, "secret")).toBe(true);
    await until(async () => (await state(id)) === "searchable");
    expect((await search(data.db, "numbat")).map((e) => e.id)).toEqual([id]);
  });
});
