import { act, waitFor } from "@testing-library/react";
import { Editor, type JSONContent } from "@tiptap/core";
import { EditorContent } from "@tiptap/react";
import { afterEach, describe, expect, it } from "vitest";
import { settings } from "#/lib/settings/settings.ts";
import { renderWithProviders } from "#/test/render.tsx";
import { editorExtensions } from "./editor-extensions";

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  settings.reset("notes.codeLineNumbers");
  settings.reset("notes.codeWrap");
});

const code = (text: string): JSONContent => ({
  type: "codeBlock",
  attrs: { blockId: "c1", language: "plaintext" },
  content: [{ type: "text", text }],
});

async function open(text: string) {
  editor = new Editor({
    extensions: editorExtensions({ spaceId: "s", pageId: "p", getEntities: () => [] }),
    content: { type: "doc", content: [code(text)] },
  });
  renderWithProviders(<EditorContent editor={editor} />);
  await waitFor(() => expect(document.querySelector(".code-block-wrapper")).not.toBeNull());
  return editor;
}
const numbers = () =>
  [...document.querySelectorAll(".code-line-number")].map((element) => element.textContent);

const holder = () =>
  document.querySelector<HTMLElement>("pre.code-block-body > [data-node-view-content]");

describe("long lines in code blocks", () => {
  // The bug: tiptap's own stylesheet (outside any layer) says `pre-wrap` on every `pre`, and its
  // inline `pre-wrap` on the code did the same, so no rule of ours could make them scroll or wrap.
  // The `!important` rules for this class are pinned in `code-wrap-styles.test.ts`.
  it("scroll sideways by default", async () => {
    await open("a");
    expect(holder()?.classList.contains("code-wrap")).toBe(false);
  });

  it("wrap while the setting is on, and follow it as it changes", async () => {
    settings.set("notes.codeWrap", true);
    await open("a");
    expect(holder()?.classList.contains("code-wrap")).toBe(true);
    act(() => settings.set("notes.codeWrap", false));
    await waitFor(() => expect(holder()?.classList.contains("code-wrap")).toBe(false));
  });
});

describe("line numbers in code blocks", () => {
  it("are on by default", async () => {
    await open("a\nb");
    expect(numbers()).toEqual(["1", "2"]);
  });

  it("number every line", async () => {
    await open("a\nb\n\nd");
    expect(numbers()).toEqual(["1", "2", "3", "4"]);
  });

  it("follow the setting as it changes, and the text as it is edited", async () => {
    const target = await open("a");
    expect(numbers()).toEqual(["1"]);
    act(() => {
      target.commands.insertContentAt(2, "\nb");
    });
    await waitFor(() => expect(numbers()).toEqual(["1", "2"]));
    settings.set("notes.codeLineNumbers", false);
    await waitFor(() => expect(numbers()).toEqual([]));
    settings.set("notes.codeLineNumbers", true);
    await waitFor(() => expect(numbers()).toEqual(["1", "2"]));
  });

  it("are not part of the code", async () => {
    const target = await open("a\nb");
    expect(target.state.doc.textContent).toBe("a\nb");
    expect(document.querySelector(".code-line-number")?.getAttribute("contenteditable")).toBe(
      "false",
    );
  });
});
