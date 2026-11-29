// @vitest-environment jsdom
import { type Node, Schema } from "prosemirror-model";
import { type Command, EditorState, TextSelection, type Transaction } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { afterEach, describe, expect, it } from "vitest";
import { toggleSections, toggleSectionsPlugin } from "./toggle-sections.ts";

const blockId = { default: null };
const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: {
      group: "block",
      content: "text*",
      attrs: { blockId, toggleEnd: { default: null } },
      toDOM: () => ["p", 0],
    },
    heading: {
      group: "block",
      content: "text*",
      attrs: { blockId, level: { default: 1 }, toggle: { default: null } },
      toDOM: (node) => [`h${node.attrs.level}`, 0],
    },
    toggle: {
      group: "block",
      content: "paragraph+",
      attrs: { blockId, toggle: { default: "open" } },
      toDOM: () => ["div", 0],
    },
    text: {},
  },
});

const text = (value: string) => (value ? [schema.text(value)] : []);
const p = (value: string, id = value || null) =>
  schema.node("paragraph", { blockId: id }, text(value));
const h = (level: number, value: string, toggle: string | null = "open") =>
  schema.node("heading", { level, toggle, blockId: value }, text(value));
/// The hidden line that ends the section of the heading with this id.
const end = (of: string) => schema.node("paragraph", { toggleEnd: of, blockId: `end-${of}` });

/// The page in short: `#2 name` a toggle heading, `[name]` the end of a section, `_` an
/// empty line.
function outline(doc: Node) {
  const out: string[] = [];
  doc.forEach((node) => {
    if (node.type.name === "heading") {
      out.push(`${node.attrs.toggle ? "#" : "="}${node.attrs.level} ${node.textContent}`);
    } else if (node.attrs.toggleEnd) out.push(`[${node.attrs.toggleEnd}]`);
    else out.push(node.textContent || "_");
  });
  return out;
}

/// What each toggle heading holds.
function holds(doc: Node) {
  return Object.fromEntries(
    toggleSections(doc).map((section) => {
      const texts: string[] = [];
      for (let i = section.heading + 1; i < section.end; i++) {
        if (!doc.child(i).attrs.toggleEnd) texts.push(doc.child(i).textContent);
      }
      return [doc.child(section.heading).textContent, texts];
    }),
  );
}

describe("what a toggle heading holds", () => {
  it("is everything up to its end, headings of any size included", () => {
    const doc = schema.node("doc", null, [
      h(2, "a"),
      p("one"),
      h(1, "big", null),
      p("two"),
      end("a"),
      p("out"),
    ]);
    expect(holds(doc)).toEqual({ a: ["one", "big", "two"] });
  });

  it("ends at the next heading of its level while it has no saved end", () => {
    const doc = schema.node("doc", null, [h(2, "a"), p("one"), h(2, "b", null), p("two")]);
    expect(holds(doc)).toEqual({ a: ["one"] });
  });

  it("nests, the inner end first", () => {
    const doc = schema.node("doc", null, [
      h(1, "a"),
      h(2, "b"),
      p("in b"),
      end("b"),
      p("in a"),
      end("a"),
      p("out"),
    ]);
    expect(holds(doc)).toEqual({ a: ["b", "in b", "in a"], b: ["in b"] });
  });

  // A copied or imported page gives its blocks new ids, so the ids stop matching.
  it("still pairs headings and ends whose ids no longer match", () => {
    const doc = schema.node("doc", null, [
      h(1, "a"),
      h(2, "b"),
      end("old-b"),
      end("old-a"),
      p("x"),
    ]);
    expect(holds(doc)).toEqual({ a: ["b"], b: [] });
  });

  it("holds an inner toggle that has no saved end up to the outer end", () => {
    const doc = schema.node("doc", null, [h(1, "a"), h(2, "new"), p("one"), end("a"), p("out")]);
    expect(holds(doc)).toEqual({ a: ["new", "one"], new: ["one"] });
  });
});

let view: EditorView | null = null;
afterEach(() => {
  view?.destroy();
  view = null;
  document.body.replaceChildren();
});

/// An editor on `blocks`. jsdom has no layout, so every line counts as the last and the
/// first of its block.
function open(blocks: Node[], at: string) {
  const doc = schema.node("doc", null, blocks);
  let pos = 1;
  doc.descendants((node, offset) => {
    if (node.isTextblock && node.textContent === at) pos = offset + 1 + node.content.size;
  });
  const plugin = toggleSectionsPlugin({ skip: (tr: Transaction) => tr.getMeta("remote") === true });
  view = new EditorView(document.body.appendChild(document.createElement("div")), {
    state: EditorState.create({
      doc,
      selection: TextSelection.create(doc, pos),
      plugins: [plugin],
    }),
  });
  view.endOfTextblock = () => true;
  return view;
}

/// Presses a key, as the editor would handle it.
function press(editor: EditorView, key: string) {
  const event = new KeyboardEvent("keydown", { key });
  return Boolean(editor.someProp("handleKeyDown", (handle) => handle(editor, event)));
}

/// The text of the block the cursor is in.
const here = (editor: EditorView) => editor.state.selection.$head.parent.textContent;
const type: (value: string) => Command = (value) => (state, dispatch) => {
  dispatch?.(state.tr.insertText(value));
  return true;
};

describe("keeping every toggle heading's end", () => {
  it("saves the end of an older section where it is now, on the first change", () => {
    const editor = open([h(2, "a"), p("one"), h(2, "b", null)], "one");
    type("!")(editor.state, editor.dispatch);
    expect(outline(editor.state.doc)).toEqual(["#2 a", "one!", "[a]", "=2 b"]);
  });

  it("gives a section at the end of the page a line after it, outside of it", () => {
    const editor = open([h(2, "a"), p("one")], "one");
    type("!")(editor.state, editor.dispatch);
    expect(outline(editor.state.doc)).toEqual(["#2 a", "one!", "[a]", "_"]);
  });

  // The change that would have ended the section under the old rule must not end it.
  it("keeps the section when a heading is made inside it", () => {
    const editor = open([h(2, "a"), p("one"), p("two")], "one");
    const state = editor.state;
    const pos = state.selection.$head.before();
    editor.dispatch(
      state.tr.setNodeMarkup(pos, state.schema.nodes.heading, { blockId: "one", level: 1 }),
    );
    expect(holds(editor.state.doc).a).toEqual(["one", "two"]);
  });

  it("changes nothing for a page that only arrived from elsewhere", () => {
    const editor = open([h(2, "a"), p("one")], "one");
    editor.dispatch(editor.state.tr.insertText("!").setMeta("remote", true));
    expect(outline(editor.state.doc)).toEqual(["#2 a", "one!"]);
  });

  it("leaves a page without toggle headings as it is", () => {
    const editor = open([h(2, "a", null), p("one")], "one");
    type("!")(editor.state, editor.dispatch);
    expect(outline(editor.state.doc)).toEqual(["=2 a", "one!"]);
  });

  it("saves several ends at once, the inner before the outer", () => {
    const editor = open([h(1, "a"), h(2, "b"), p("one"), h(1, "c"), p("two")], "two");
    type("!")(editor.state, editor.dispatch);
    expect(outline(editor.state.doc)).toEqual([
      "#1 a",
      "#2 b",
      "one",
      "[b]",
      "[a]",
      "#1 c",
      "two!",
      "[c]",
      "_",
    ]);
    expect(holds(editor.state.doc)).toEqual({ a: ["b", "one"], b: ["one"], c: ["two!"] });
  });

  it("drops an end whose heading is no toggle anymore", () => {
    const editor = open([h(2, "a"), p("one"), end("a"), p("out")], "one");
    editor.dispatch(editor.state.tr.setNodeMarkup(0, undefined, { blockId: "a", level: 2 }));
    expect(outline(editor.state.doc)).toEqual(["=2 a", "one", "out"]);
  });

  it("turns an end someone wrote into back into a line", () => {
    const editor = open([h(2, "a"), end("a"), p("out")], "out");
    editor.dispatch(editor.state.tr.insertText("oops", 4));
    expect(outline(editor.state.doc)).toEqual(["#2 a", "oops", "[a]", "out"]);
  });
});

describe("moving out of a toggle", () => {
  const page = () => [h(2, "a"), p("one"), end("a"), p("out")];

  it.each(["ArrowDown", "ArrowRight"])("leaves its last line with %s", (key) => {
    const editor = open(page(), "one");
    expect(press(editor, key)).toBe(true);
    expect(here(editor)).toBe("out");
  });

  it("makes the line after a section at the end of the page", () => {
    const editor = open([h(2, "a"), p("one")], "one");
    expect(press(editor, "ArrowDown")).toBe(true);
    expect(outline(editor.state.doc)).toEqual(["#2 a", "one", "[a]", "_"]);
    expect(editor.state.selection.$head.index(0)).toBe(3);
  });

  it("skips a folded section from its heading", () => {
    const editor = open([h(2, "a", "closed"), p("hidden"), end("a"), p("out")], "a");
    expect(press(editor, "ArrowDown")).toBe(true);
    expect(here(editor)).toBe("out");
  });

  it("makes the line after a toggle block at the end of the page", () => {
    const toggle = schema.node("toggle", { blockId: "t" }, [p("summary"), p("body")]);
    const editor = open([toggle], "body");
    expect(press(editor, "ArrowDown")).toBe(true);
    expect(editor.state.doc.childCount).toBe(2);
    expect(editor.state.selection.$head.index(0)).toBe(1);
  });

  it("leaves the arrow to the editor inside a section", () => {
    const editor = open([h(2, "a"), p("one"), p("two"), end("a"), p("out")], "one");
    expect(press(editor, "ArrowDown")).toBe(false);
  });

  it("goes back up into the section from the line after it", () => {
    const editor = open(page(), "out");
    editor.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 11)));
    expect(press(editor, "ArrowUp")).toBe(true);
    expect(here(editor)).toBe("one");
  });

  it("goes back with Backspace without removing the end", () => {
    const editor = open(page(), "out");
    editor.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, 11)));
    expect(press(editor, "Backspace")).toBe(true);
    expect(outline(editor.state.doc)).toEqual(["#2 a", "one", "[a]", "out"]);
    expect(here(editor)).toBe("one");
  });

  it("keeps Delete on the last line from pulling the end in", () => {
    const editor = open(page(), "one");
    expect(press(editor, "Delete")).toBe(true);
    expect(outline(editor.state.doc)).toEqual(["#2 a", "one", "[a]", "out"]);
  });

  it("never leaves the cursor on the hidden end", () => {
    const editor = open(page(), "one");
    const at = editor.state.doc.child(0).nodeSize + editor.state.doc.child(1).nodeSize + 1;
    editor.dispatch(editor.state.tr.setSelection(TextSelection.create(editor.state.doc, at)));
    expect(here(editor)).toBe("out");
  });
});
