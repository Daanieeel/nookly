/// <reference types="node" />
import { screen } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { renderWithProviders } from "#/test/render.tsx";
import { mockCommand } from "#/test/tauri.ts";
import { editorExtensions } from "./editor-extensions";

// Read from disk: the test run turns imported style sheets into empty modules.
const css = readFileSync(join(__dirname, "../../styles.css"), "utf8");

/// The declarations of the rule with exactly this selector.
const rule = (selector: string) =>
  new RegExp(`\\n\\s*${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`).exec(
    css,
  )?.[1] ?? "";

let editor: Editor | null = null;
afterEach(() => editor?.destroy());

// jsdom does no layout, so these pin the structure and the rules that make an empty file
// block look right in a narrow window: the choices move under the title together and share
// the whole row, instead of huddling in its left corner.
describe("the empty file block in a narrow window", () => {
  it("keeps its choices together in one group", async () => {
    mockCommand("moodle_status", { connected: false, needsReconnect: false });
    editor = new Editor({
      extensions: editorExtensions({ spaceId: "s1", pageId: "p1", getEntities: () => [] }),
      content: { type: "doc", content: [{ type: "file", attrs: { blockId: "m1", rows: "" } }] },
    });
    renderWithProviders(<EditorContent editor={editor} />);
    const upload = await screen.findByRole("button", { name: "Upload" });
    const actions = upload.parentElement;
    expect(actions?.classList.contains("media-picker-actions")).toBe(true);
    expect(actions?.previousElementSibling?.classList.contains("media-picker-title")).toBe(true);
  });

  it("lets the title take the spare room while both fit on one line", () => {
    expect(rule(".tiptap-content .media-picker-title:has(+ .media-picker-actions)")).toContain(
      "flex: 999 1 auto",
    );
  });

  it("spreads the choices over the whole row once they have it to themselves", () => {
    expect(rule(".tiptap-content .media-picker-actions")).toContain("flex: 1 0 auto");
    expect(rule(".tiptap-content .media-picker-actions > *")).toContain("flex: 1 0 auto");
  });
});
