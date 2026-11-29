import {
  PAGE_FRAGMENT,
  blockToNode,
  nodeToBlockInput,
  pageBlocks,
  seedPage,
} from "@nookly/shared/blocks";
import { Editor, type JSONContent } from "@tiptap/core";
import Collaboration from "@tiptap/extension-collaboration";
import { afterEach, describe, expect, it } from "vitest";
import * as Y from "yjs";
import { makeBlock } from "#/test/fixtures.ts";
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
    expect(outline(target)?.hasAttribute("data-shown")).toBe(true);
    document.body.replaceChildren();
  });

  it("outlines nothing in a plain heading", () => {
    const target = open(heading({ level: 2 }));
    document.body.append(target.view.dom.parentElement ?? target.view.dom);
    target.view.focus();
    expect(outline(target)?.hasAttribute("data-shown")).toBe(false);
    document.body.replaceChildren();
  });
});

const line = (value: string, id = value): JSONContent => ({
  type: "paragraph",
  attrs: { blockId: id },
  content: [{ type: "text", text: value }],
});

/// An editor on several blocks, the cursor at the end of the line that reads `at`.
function openPage(blocks: JSONContent[], at: string) {
  editor = new Editor({
    extensions: editorExtensions({ spaceId: "s", pageId: "p", getEntities: () => [] }),
    content: { type: "doc", content: blocks },
  });
  let pos = 1;
  editor.state.doc.descendants((node, offset) => {
    if (node.isTextblock && node.textContent === at) pos = offset + 1 + node.content.size;
  });
  editor.commands.setTextSelection(pos);
  // jsdom has no layout, so every line counts as the last of its block.
  editor.view.endOfTextblock = () => true;
  return editor;
}

const arrowDown = (target: Editor) =>
  target.view.someProp("handleKeyDown", (handle) =>
    handle(target.view, new KeyboardEvent("keydown", { key: "ArrowDown" })),
  );

/// The page's lines, a saved section end as `[end]`.
function lines(target: Editor) {
  const out: string[] = [];
  target.state.doc.forEach((node) => out.push(node.attrs.toggleEnd ? "[end]" : node.textContent));
  return out;
}

const folded = (target: Editor) =>
  [...target.view.dom.querySelectorAll(".toggle-folded")].map((el) => el.textContent);

describe("a toggle heading's section", () => {
  const page = [heading({ level: 2, toggle: "open" }), line("inside")];

  it("is left with the down arrow, also at the end of the page", () => {
    const target = openPage(page, "inside");
    arrowDown(target);
    expect(lines(target)).toEqual(["Title", "inside", "[end]", ""]);
    expect(target.state.selection.$head.index(0)).toBe(3);
  });

  it("keeps a heading typed inside it, folded away with the rest", () => {
    const target = openPage([...page, line("more")], "inside");
    target.commands.insertContent("!");
    target.commands.setTextSelection(target.state.doc.child(0).nodeSize + 1);
    type(target, "# ");
    expect(target.state.doc.child(1).type.name).toBe("heading");
    const first = target.state.doc.child(0);
    target.view.dispatch(
      target.state.tr.setNodeMarkup(0, undefined, { ...first.attrs, toggle: "closed" }),
    );
    expect(folded(target)).toEqual(["inside!", "more", ""].filter((text) => text !== ""));
  });

  it("is not touched by opening or reloading a page", () => {
    const target = openPage(page, "inside");
    target.chain().setContent({ type: "doc", content: page }, { emitUpdate: false }).run();
    expect(lines(target)).toEqual(["Title", "inside"]);
  });

  it("is saved and read back as a paragraph that names its heading", () => {
    const target = openPage(page, "inside");
    arrowDown(target);
    const end = target.getJSON().content?.[2];
    const saved = end ? nodeToBlockInput(end) : null;
    expect(saved).toMatchObject({
      blockType: "paragraph",
      content: "",
      attrs: { toggleEnd: "h1" },
    });
    const again = blockToNode(
      makeBlock({ id: "end", blockType: "paragraph", content: "", attrs: { toggleEnd: "h1" } }),
    );
    expect(again.attrs).toEqual({ blockId: "end", toggleEnd: "h1" });
  });

  it("reaches a live page's document, which only opening leaves alone", () => {
    const doc = new Y.Doc();
    seedPage(doc, [
      makeBlock({
        id: "h1",
        position: 0,
        blockType: "heading2",
        content: "Title",
        attrs: { toggle: "open" },
      }),
      makeBlock({ id: "inside", position: 1, blockType: "paragraph", content: "inside" }),
    ]);
    editor = new Editor({
      extensions: [
        ...editorExtensions({
          spaceId: "s",
          pageId: "p",
          getEntities: () => [],
          collaborative: true,
        }),
        Collaboration.configure({ document: doc, field: PAGE_FRAGMENT }),
      ],
    });
    expect(pageBlocks(doc)).toHaveLength(2);
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
    editor.view.endOfTextblock = () => true;
    arrowDown(editor);
    expect(pageBlocks(doc).map((block) => block.attrs?.toggleEnd || block.content)).toEqual([
      "Title",
      "inside",
      "h1",
      "",
    ]);
  });
});
