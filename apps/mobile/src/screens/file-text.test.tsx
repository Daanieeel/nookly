import { addFile, beginRead, createSpace, finishRead, pendingReads } from "@nookly/shared/data";
import { fireEvent, screen, waitFor } from "@testing-library/react-native";
import { renderScreens, testData } from "../test/render.tsx";
import { FileDetail, FileRows } from "./FileScreens.tsx";
import { ScrollView } from "react-native";
import { canRead, readingData } from "../test/text-reader.ts";

const store = { write: async () => "file:///t.txt.gz", read: async () => "words" };

async function failedFile() {
  const data = readingData(testData());
  const space = await createSpace(data.db, "Uni", "#000000");
  const id = await addFile(data.db, space, "scan.pdf", "file:///scan.pdf");
  for (let i = 0; i < 3; i++) {
    const [job] = await pendingReads(data.db, canRead);
    const reading = await beginRead(data.db, job, "sha");
    if (!reading) throw new Error("nothing to read");
    await finishRead(data.db, store, reading, { status: "failed", reason: "timeout" });
  }
  return { data, space, id };
}

describe("where a file's text is, on the phone", () => {
  it("says a document takes a computer, and to turn on sync", async () => {
    const data = readingData(testData());
    const space = await createSpace(data.db, "Uni", "#000000");
    const id = await addFile(data.db, space, "essay.docx", "file:///essay.docx");
    await renderScreens({ index: () => <FileDetail id={id} /> }, data);
    expect(
      await screen.findByText(
        "Turn on sync and open Nookly on your computer to make this file searchable.",
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText("Try Again")).toBeNull();
  });

  it("offers to try a failed file again", async () => {
    const { data, id } = await failedFile();
    await renderScreens({ index: () => <FileDetail id={id} /> }, data);
    expect(await screen.findByText("Could not read this file")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Try Again" }));
    expect(await screen.findByText("Waiting")).toBeOnTheScreen();
    expect(data.woken()).toBeGreaterThan(0);
  });

  it("asks for the password of a locked file, and says when it is wrong", async () => {
    const data = readingData(testData());
    const space = await createSpace(data.db, "Uni", "#000000");
    const id = await addFile(data.db, space, "letter.pdf", "file:///letter.pdf");
    const [job] = await pendingReads(data.db, canRead);
    const reading = await beginRead(data.db, job, "sha");
    if (!reading) throw new Error("nothing to read");
    await finishRead(data.db, store, reading, { status: "failed", reason: "locked" });
    await renderScreens({ index: () => <FileDetail id={id} /> }, data);

    expect(await screen.findByText("Needs a password")).toBeOnTheScreen();
    expect(screen.queryByText("Try Again")).toBeNull();
    await fireEvent.press(screen.getByRole("button", { name: "Enter Password" }));

    await fireEvent.changeText(await screen.findByLabelText("Password"), "guess");
    await fireEvent.press(screen.getByRole("button", { name: "Unlock" }));
    expect(await screen.findByText("Wrong password")).toBeOnTheScreen();
    expect(data.unlocked).toEqual([]);

    await fireEvent.changeText(screen.getByLabelText("Password"), "secret");
    await fireEvent.press(screen.getByRole("button", { name: "Unlock" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Unlock" })).toBeNull());
    expect(data.unlocked).toEqual([id]);
  });

  it("marks it in the list and offers Reindex only then", async () => {
    const { data, space } = await failedFile();
    await renderScreens(
      {
        index: () => (
          <ScrollView>
            <FileRows spaceId={space} />
          </ScrollView>
        ),
      },
      data,
    );
    expect(await screen.findByTestId("file-text-alert")).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole("button", { name: "Reindex" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Reindex" })).toBeNull());
    expect(screen.getByTestId("file-text-clock")).toBeOnTheScreen();
  });
});
