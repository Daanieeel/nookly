import { Editor, type JSONContent } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { editorExtensions } from "./editor-extensions";

let editor: Editor | null = null;
afterEach(() => editor?.destroy());

/// An editor with one block and the cursor at the start of its text.
function open(block: JSONContent) {
  editor = new Editor({
    extensions: editorExtensions({ spaceId: "s", pageId: "p", getEntities: () => [] }),
    content: { type: "doc", content: [block] },
  });
  editor.commands.focus("start");
  return editor;
}

/// Types `text` the way the keyboard does, so input rules fire.
function type(target: Editor, text: string) {
  for (const char of text) {
    const { from, to } = target.state.selection;
    const handled = target.view.someProp("handleTextInput", (f) =>
      f(target.view, from, to, char, () => target.state.tr.insertText(char, from, to)),
    );
    if (!handled) target.view.dispatch(target.state.tr.insertText(char, from, to));
  }
  return target.state.doc.firstChild;
}

const heading = (attrs: { level: number; toggle?: string }): JSONContent => ({
  type: "heading",
  attrs: { blockId: "h1", ...attrs },
  content: [{ type: "text", text: "Title" }],
});

describe("typing # at the start of a toggle heading", () => {
  it.each(["open", "closed"])("changes its level and keeps it a %s toggle", (toggle) => {
    const block = type(open(heading({ level: 1, toggle })), "### ");
    expect(block?.attrs).toMatchObject({ level: 3, toggle, blockId: "h1" });
    expect(block?.textContent).toBe("Title");
  });

  it("changes it to a bigger level too", () => {
    const block = type(open(heading({ level: 4, toggle: "open" })), "# ");
    expect(block?.attrs).toMatchObject({ level: 1, toggle: "open" });
  });
});

describe("typing # at the start of another block", () => {
  it("changes a plain heading's level without making it a toggle", () => {
    const block = type(open(heading({ level: 1 })), "## ");
    expect(block?.attrs).toMatchObject({ level: 2, toggle: null, blockId: "h1" });
  });

  it("turns a paragraph into a plain heading that stays the same block", () => {
    const block = type(open({ type: "paragraph", attrs: { blockId: "p1" } }), "## ");
    expect(block?.type.name).toBe("heading");
    expect(block?.attrs).toMatchObject({ level: 2, toggle: null, blockId: "p1" });
  });
});

describe("typing inside a toggle", () => {
  /// What the editor outlines once it has the keyboard.
  const outline = (target: Editor) => {
    target.view.dom.dispatchEvent(new FocusEvent("focus"));
    return target.view.dom.parentElement?.querySelector<HTMLElement>(".toggle-bounds");
  };

  it.each([
    ["a toggle heading", heading({ level: 2, toggle: "open" })],
    [
      "a toggle",
      {
        type: "toggle",
        attrs: { blockId: "t1", toggle: "open" },
        content: [{ type: "paragraph", content: [{ type: "text", text: "Summary" }] }],
      },
    ],
  ])("outlines %s, so its end shows", (_name, block) => {
    const target = open(block);
    document.body.append(target.view.dom.parentElement ?? target.view.dom);
    target.view.focus();
    expect(outline(target)?.hidden).toBe(false);
    document.body.replaceChildren();
  });

  it("outlines nothing in a plain heading", () => {
    const target = open(heading({ level: 2 }));
    document.body.append(target.view.dom.parentElement ?? target.view.dom);
    target.view.focus();
    expect(outline(target)?.hidden).toBe(true);
    document.body.replaceChildren();
  });
});
