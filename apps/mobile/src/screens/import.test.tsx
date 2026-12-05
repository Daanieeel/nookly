import {
  listDecks,
  listCards,
  createCourse,
  createSpace,
  createTask,
  listTasks,
  exportNooklyFile,
} from "@nookly/shared/data";
import { fireEvent, waitFor } from "expo-router/testing-library";
import { renderScreens, testData } from "../test/render.tsx";
import { choose } from "../test/sheet.ts";
import { FixedFilePicker } from "../test/menu.ts";
import { ImportScreen } from "./ImportScreen.tsx";
import { Folder } from "../anki/test-folder.ts";
import { basic, buildPackage } from "../anki/test-package.ts";
import { nodeEngine } from "../anki/test-sqlite.ts";

async function setup(text: string | null) {
  const data = testData();
  const space = await createSpace(data.db, "Work", "#0070f3");
  const course = await createCourse(data.db, space, "Algorithms");
  const picker = new FixedFilePicker(text);
  const screen = await renderScreens(
    { index: () => <ImportScreen spaceId={space} />, "entity/[id]": () => null },
    data,
    "/",
    { filePicker: picker },
  );
  return { ...screen, data, space, course };
}

describe("importing a Nookly file", () => {
  it("shows what a file holds before it makes anything, then makes it", async () => {
    const source = testData();
    const there = await createSpace(source.db, "Home", "#111111");
    await createTask(source.db, there, "Write the report");
    const { text } = await exportNooklyFile(source.db, (await listTasks(source.db))[0].entity.id);
    const screen = await setup(text);
    await fireEvent.press(await screen.findByRole("button", { name: "Choose File" }));
    expect(await screen.findByText("Write the report")).toBeTruthy();
    expect(screen.getByText("Status: Backlog")).toBeTruthy();
    expect(screen.getByText("0 subtasks")).toBeTruthy();
    // Nothing is made until it is asked for.
    expect(await listTasks(screen.data.db)).toHaveLength(0);
    await fireEvent.press(screen.getByRole("button", { name: "Import" }));
    await waitFor(async () => expect(await listTasks(screen.data.db)).toHaveLength(1));
    await waitFor(() => expect(screen.getPathname()).toMatch(/^\/entity\//));
  });

  it("says why a file cannot be read and makes nothing", async () => {
    const screen = await setup("not a nookly file");
    await fireEvent.press(await screen.findByRole("button", { name: "Choose File" }));
    expect(await screen.findByText("This is not a Nookly file.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Import" })).toBeNull();
  });

  it("asks which course an assignment goes in", async () => {
    const file = JSON.stringify({
      format: "nookly-assignment",
      version: 1,
      kind: "assignment",
      title: "Sheet 1",
      course: "Some course",
      status: "not_started",
      dueDate: null,
      grade: null,
      weight: null,
      blocks: [],
    });
    const screen = await setup(file);
    await fireEvent.press(await screen.findByRole("button", { name: "Choose File" }));
    expect(await screen.findByText("From the course Some course")).toBeTruthy();
    const button = screen.getByRole("button", { name: "Import" });
    expect(button.props.accessibilityState.disabled).toBe(true);
    await choose(screen, "Course", "Algorithms");
    expect(screen.getByRole("button", { name: "Import" }).props.accessibilityState.disabled).toBe(
      false,
    );
  });

  it("checks an Anki package, then makes its cards as a new deck", async () => {
    const data = testData();
    const space = await createSpace(data.db, "Work", "#0070f3");
    const png = Uint8Array.from([137, 80, 78, 71, 1]);
    const bytes = await buildPackage(
      "newest",
      [basic('Name this<br><img src="cell.png">', "A <b>cell</b>"), basic("Capital", "Paris")],
      [["cell.png", png]],
    );
    const folder = new Folder();
    const screen = await renderScreens(
      { index: () => <ImportScreen spaceId={space} />, "entity/[id]": () => null },
      data,
      "/",
      {
        filePicker: new FixedFilePicker(null, { name: "Cells.apkg", data: bytes }),
        anki: { sqlite: nodeEngine, place: folder },
      },
    );
    await fireEvent.press(await screen.findByRole("button", { name: "Choose File" }));
    expect(await screen.findByText("Biology")).toBeTruthy();
    expect(screen.getByText("Cards arrive as new, with no review history")).toBeTruthy();
    expect(screen.getByText("1 media file arrives as a new File")).toBeTruthy();
    expect(screen.getByText("2 cards")).toBeTruthy();
    // Nothing is made until it is asked for.
    expect(await listDecks(data.db)).toHaveLength(0);
    expect(folder.files.size).toBe(0);
    await fireEvent.press(screen.getByRole("button", { name: "Import" }));
    await waitFor(async () => expect(await listDecks(data.db)).toHaveLength(1));
    const [deck] = await listDecks(data.db);
    expect(await listCards(data.db, deck?.entity.id ?? "")).toHaveLength(2);
    expect([...folder.files.values()]).toEqual([png]);
    await waitFor(() => expect(screen.getPathname()).toMatch(/^\/entity\//));
  });

  it("says why an Anki package cannot be read and makes nothing", async () => {
    const data = testData();
    const space = await createSpace(data.db, "Work", "#0070f3");
    const screen = await renderScreens(
      { index: () => <ImportScreen spaceId={space} />, "entity/[id]": () => null },
      data,
      "/",
      {
        filePicker: new FixedFilePicker(null, {
          name: "Broken.apkg",
          data: new TextEncoder().encode("nope"),
        }),
        anki: { sqlite: nodeEngine, place: new Folder() },
      },
    );
    await fireEvent.press(await screen.findByRole("button", { name: "Choose File" }));
    expect(
      await screen.findByText("This is not an Anki deck file (it is not a package)."),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Import" })).toBeNull();
  });
});
