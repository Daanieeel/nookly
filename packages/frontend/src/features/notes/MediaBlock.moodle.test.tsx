import { screen, waitFor, within } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MoodleFile } from "#/lib/api/moodle.ts";
import { expectNoA11yViolations } from "#/test/axe.ts";
import { makeEntity, makeFile } from "#/test/fixtures.ts";
import { renderWithProviders } from "#/test/render.tsx";
import { callsOf, mockCommand, mockCommandWith } from "#/test/tauri.ts";
import { editorExtensions } from "./editor-extensions";

const SITE = "https://moodle.uni.edu";

const connected = {
  connected: true,
  needsReconnect: false,
  siteUrl: SITE,
  siteName: "Uni Moodle",
  fullName: "Ada Lovelace",
};

const answer = <T,>(data: T) => ({ data, fetchedAt: "2026-10-30T10:00:00Z", offline: false });

const file = (name: string, over: Partial<MoodleFile> = {}): MoodleFile => ({
  kind: "file",
  fileName: name,
  filePath: "/",
  fileSize: 2048,
  fileUrl: `${SITE}/pluginfile.php/1/${name}`,
  timeModified: 5,
  mimeType: "application/pdf",
  ...over,
});

const course = {
  id: 4,
  shortName: "MA1",
  fullName: "Maths 1",
  summary: "",
  startDate: 0,
  endDate: 0,
  progress: null,
  hidden: false,
  overviewFiles: [],
};

const module = (id: number, name: string, modName: string, contents: MoodleFile[]) => ({
  id,
  name,
  modName,
  url: "",
  description: "",
  contents,
});

const contents = [
  {
    id: 1,
    name: "Week 1",
    summary: "",
    modules: [
      module(10, "Lecture slides", "resource", [file("slides.pdf")]),
      module(11, "Handouts", "folder", [file("sheet.pdf"), file("notes.pdf")]),
      module(12, "Course website", "url", [file("site", { kind: "url", fileUrl: SITE })]),
      module(13, "Reading", "page", [file("index.html")]),
    ],
  },
];

beforeEach(() => {
  mockCommand("moodle_status", connected);
  mockCommand("moodle_courses", answer([course]));
  mockCommand("moodle_contents", answer(contents));
  mockCommand("moodle_file_path", "/data/moodle-files/ab12/slides.pdf");
  mockCommand("list_files", []);
  mockCommand("list_labels", []);
  mockCommand("list_courses", []);
  mockCommand("list_entities", []);
  mockCommand("list_relationships", []);
  mockCommand("create_relationship", null);
});

let editor: Editor | null = null;
afterEach(() => editor?.destroy());

function open(type: "file" | "image" = "file", onOuterSubmit = () => {}) {
  editor = new Editor({
    extensions: editorExtensions({ spaceId: "s1", pageId: "p1", getEntities: () => [] }),
    content: { type: "doc", content: [{ type, attrs: { blockId: "m1", rows: "" } }] },
  });
  return renderWithProviders(
    <form aria-label="Around the editor" onSubmit={onOuterSubmit}>
      <EditorContent editor={editor} />
    </form>,
  );
}

const rows = () => editor?.getJSON().content?.[0]?.attrs?.rows;

/// Opens the picker and its one course.
async function openCourse(onOuterSubmit?: () => void) {
  const rendered = open("file", onOuterSubmit);
  await rendered.user.click(await screen.findByRole("button", { name: "From Moodle" }));
  const dialog = await screen.findByRole("dialog", { name: "Add a file from Moodle" });
  await rendered.user.click(await within(dialog).findByRole("option", { name: /Maths 1/ }));
  return { ...rendered, dialog };
}

describe("a file block and Moodle", () => {
  it("offers Moodle on an empty file block once Moodle is connected", async () => {
    open();
    expect(await screen.findByRole("button", { name: "From Moodle" })).toBeTruthy();
  });

  it("does not offer Moodle to someone who never connected it", async () => {
    mockCommand("moodle_status", { ...connected, connected: false, siteUrl: null });
    open();
    await screen.findByRole("button", { name: "Upload" });
    await waitFor(() => expect(callsOf("moodle_status")).toHaveLength(1));
    expect(screen.queryByRole("button", { name: "From Moodle" })).toBeNull();
  });

  it("does not offer Moodle on other media blocks", async () => {
    open("image");
    await screen.findByRole("button", { name: "Upload" });
    expect(screen.queryByRole("button", { name: "From Moodle" })).toBeNull();
    expect(callsOf("moodle_status")).toHaveLength(0);
  });

  it("asks to connect again when the sign in is gone", async () => {
    mockCommand("moodle_status", { ...connected, connected: false, needsReconnect: true });
    const { user } = open();
    await user.click(await screen.findByRole("button", { name: "From Moodle" }));
    expect(await screen.findByText("Connect Moodle again")).toBeTruthy();
    expect(callsOf("moodle_courses")).toHaveLength(0);
  });

  it("lists a course's files by section, without links and pages", async () => {
    const { dialog } = await openCourse();
    expect(await within(dialog).findByRole("option", { name: /Lecture slides/ })).toBeTruthy();
    expect(within(dialog).getByRole("option", { name: /sheet\.pdf/ })).toBeTruthy();
    expect(within(dialog).getByText("Week 1")).toBeTruthy();
    expect(within(dialog).queryByRole("option", { name: /Course website/ })).toBeNull();
    expect(within(dialog).queryByRole("option", { name: /index\.html/ })).toBeNull();
    await expectNoA11yViolations();
  });

  it("searches the files and goes back to the courses", async () => {
    const { user, dialog } = await openCourse();
    await within(dialog).findByRole("option", { name: /Lecture slides/ });
    await user.type(within(dialog).getByPlaceholderText("Search files"), "notes");
    expect(within(dialog).getByRole("option", { name: /notes\.pdf/ })).toBeTruthy();
    expect(within(dialog).queryByRole("option", { name: /Lecture slides/ })).toBeNull();
    await user.click(within(dialog).getByRole("button", { name: "Back to Courses" }));
    expect(await within(dialog).findByRole("option", { name: /Maths 1/ })).toBeTruthy();
  });

  it("imports the picked file into the page's Space and shows it in the block", async () => {
    mockCommand(
      "import_file_with_details",
      makeFile({}, { id: "f9", title: "Lecture slides.pdf", spaceId: "s1" }),
    );
    const { user, dialog } = await openCourse();
    await user.click(await within(dialog).findByRole("option", { name: /Lecture slides/ }));
    // The same form as importing on the Moodle page, and nothing happens before Import.
    expect(await within(dialog).findByLabelText("Name")).toHaveProperty(
      "value",
      "Lecture slides.pdf",
    );
    expect(callsOf("import_file_with_details")).toHaveLength(0);
    await expectNoA11yViolations();
    await user.click(within(dialog).getByRole("button", { name: "Import" }));
    await waitFor(() => expect(rows()).toBe("[Lecture slides.pdf](mention:f9)"));
    expect(callsOf("import_file_with_details")).toEqual([
      expect.objectContaining({
        spaceId: "s1",
        sourcePath: "/data/moodle-files/ab12/slides.pdf",
      }),
    ]);
    // Attached to the page, as an upload is.
    await waitFor(() => expect(callsOf("create_relationship")).toHaveLength(1));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  // A block editor can sit inside a form, such as a new task's description.
  it("does not submit a form around the editor when it imports", async () => {
    mockCommand("import_file_with_details", makeFile({}, { id: "f9", title: "Slides.pdf" }));
    const submitted = vi.fn();
    const { user, dialog } = await openCourse(submitted);
    await user.click(await within(dialog).findByRole("option", { name: /Lecture slides/ }));
    await user.click(await within(dialog).findByRole("button", { name: "Import" }));
    await waitFor(() => expect(rows()).toBe("[Slides.pdf](mention:f9)"));
    expect(submitted).not.toHaveBeenCalled();
  });

  it("goes back to the files when the import is cancelled", async () => {
    const { user, dialog } = await openCourse();
    await user.click(await within(dialog).findByRole("option", { name: /Lecture slides/ }));
    await user.click(await within(dialog).findByRole("button", { name: "Cancel" }));
    expect(await within(dialog).findByRole("option", { name: /Lecture slides/ })).toBeTruthy();
    expect(rows()).toBe("");
  });

  it("keeps the dialog and leaves the block empty when the import fails", async () => {
    mockCommandWith("import_file_with_details", () => {
      throw { kind: "Io", message: "No room left on this disk." };
    });
    const { user, dialog } = await openCourse();
    await user.click(await within(dialog).findByRole("option", { name: /Lecture slides/ }));
    await user.click(await within(dialog).findByRole("button", { name: "Import" }));
    expect(await within(dialog).findByText("No room left on this disk.")).toBeTruthy();
    expect(rows()).toBe("");
  });

  it("uses a file imported before as it is, without a second copy", async () => {
    mockCommand("list_files", [
      makeFile(
        { origin: `moodle:${file("slides.pdf").fileUrl}` },
        { id: "f1", title: "My slides.pdf", spaceId: "s1" },
      ),
    ]);
    mockCommand("get_file", makeFile({}, { id: "f1", title: "My slides.pdf" }));
    mockCommand("get_entity", makeEntity({ id: "f1", type: "file", title: "My slides.pdf" }));
    const { user, dialog } = await openCourse();
    const option = await within(dialog).findByRole("option", { name: /Lecture slides.*In Nookly/ });
    await user.click(option);
    await waitFor(() => expect(rows()).toBe("[My slides.pdf](mention:f1)"));
    expect(callsOf("import_file_with_details")).toHaveLength(0);
  });
});
