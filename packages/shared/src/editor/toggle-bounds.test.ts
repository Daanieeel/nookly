// @vitest-environment jsdom
import { Schema } from "prosemirror-model";
import { EditorState, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { afterEach, describe, expect, it } from "vitest";
import { toggleBounds, toggleBoundsPlugin } from "./toggle-bounds.ts";

const schema = new Schema({
  nodes: {
    doc: { content: "block+" },
    paragraph: { group: "block", content: "text*", toDOM: () => ["p", 0] },
    heading: {
      group: "block",
      content: "text*",
      attrs: { level: { default: 1 }, toggle: { default: null } },
      toDOM: (node) => [`h${node.attrs.level}`, 0],
    },
    toggle: {
      group: "block",
      content: "paragraph+",
      attrs: { toggle: { default: "open" } },
      toDOM: () => ["div", { class: "toggle" }, 0],
    },
    text: {},
  },
});

const text = (value: string) => (value ? [schema.text(value)] : []);
const p = (value: string) => schema.node("paragraph", null, text(value));
const h = (level: number, value: string, toggle: string | null = null) =>
  schema.node("heading", { level, toggle }, text(value));

const blocks = [
  p("before"),
  h(2, "outer", "open"),
  p("under outer"),
  h(3, "inner", "open"),
  p("under inner"),
  h(3, "plain"),
  p("under plain"),
  h(2, "next"),
  p("after"),
];

/// A state with the cursor at the start of the first text that is exactly `at`.
function stateAt(nodes: typeof blocks, at: string) {
  const doc = schema.node("doc", null, nodes);
  let pos: number | null = null;
  doc.descendants((node, offset) => {
    if (pos === null && node.isTextblock && node.textContent === at) pos = offset + 1;
  });
  if (pos === null) throw new Error(`no block ${at}`);
  return EditorState.create({ doc, selection: TextSelection.create(doc, pos) });
}

/// The texts of the blocks the bounds cover.
function covered(state: EditorState, showClosed = false) {
  const bounds = toggleBounds(state, showClosed);
  if (!bounds) return null;
  const texts: string[] = [];
  state.doc.slice(bounds.from, bounds.to).content.forEach((node) => texts.push(node.textContent));
  return texts;
}

describe("what a toggle around the cursor reaches over", () => {
  it("runs from a toggle heading to the next heading of its level", () => {
    expect(covered(stateAt(blocks, "under plain"))).toEqual([
      "outer",
      "under outer",
      "inner",
      "under inner",
      "plain",
      "under plain",
    ]);
  });

  it("is the innermost toggle heading's section", () => {
    expect(covered(stateAt(blocks, "under inner"))).toEqual(["inner", "under inner"]);
    expect(covered(stateAt(blocks, "inner"))).toEqual(["inner", "under inner"]);
  });

  it("is nothing before a toggle heading or past its section", () => {
    expect(covered(stateAt(blocks, "before"))).toBeNull();
    expect(covered(stateAt(blocks, "after"))).toBeNull();
    expect(covered(stateAt(blocks, "next"))).toBeNull();
  });

  it("runs to the end of the page when no heading ends the section", () => {
    expect(covered(stateAt([h(1, "all", "open"), p("one"), p("two")], "two"))).toEqual([
      "all",
      "one",
      "two",
    ]);
  });

  it("leaves out a folded section, unless the editor does not fold", () => {
    const state = stateAt([h(1, "folded", "closed"), p("hidden")], "folded");
    expect(covered(state)).toBeNull();
    expect(covered(state, true)).toEqual(["folded", "hidden"]);
  });

  it("is the toggle block the cursor is in", () => {
    const toggle = schema.node("toggle", null, [p("summary"), p("body")]);
    expect(covered(stateAt([p("before"), toggle, p("after")], "body"))).toEqual(["summarybody"]);
  });
});

describe("the outline drawn around it", () => {
  let view: EditorView | null = null;
  afterEach(() => {
    view?.destroy();
    view = null;
    document.body.replaceChildren();
  });

  function open(at: string, editable = true) {
    const host = document.body.appendChild(document.createElement("div"));
    const { doc, selection } = stateAt(blocks, at);
    view = new EditorView(host, {
      state: EditorState.create({ doc, selection, plugins: [toggleBoundsPlugin()] }),
      editable: () => editable,
    });
    return host;
  }
  const outline = () => document.querySelector<HTMLElement>(".toggle-bounds");
  const shown = () => outline()?.hasAttribute("data-shown");
  const focus = () => {
    view?.focus();
    view?.dom.dispatchEvent(new FocusEvent("focus"));
  };
  const moveTo = (text: string) => {
    if (!view) throw new Error("no view");
    const { selection } = stateAt(blocks, text);
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, selection.from)));
  };

  it("shows while the cursor is typing inside a toggle", () => {
    open("under inner");
    expect(shown()).toBe(false);
    focus();
    expect(shown()).toBe(true);
    expect(outline()?.getAttribute("aria-hidden")).toBe("true");
  });

  it("goes away when the cursor leaves the toggle or the editor", () => {
    open("under inner");
    focus();
    moveTo("before");
    expect(shown()).toBe(false);
    moveTo("under inner");
    expect(shown()).toBe(true);
    view?.dom.blur();
    view?.dom.dispatchEvent(new FocusEvent("blur"));
    expect(shown()).toBe(false);
  });

  // It fades, so it has to stay drawn: an element that is not displayed cannot.
  it("stays on the page to fade out, and gives up its size once it has", () => {
    open("under inner");
    focus();
    const element = outline();
    if (!element) throw new Error("no outline");
    element.style.height = "120px";
    moveTo("before");
    expect(element.hidden).toBe(false);
    expect(element.style.height).toBe("120px");
    element.dispatchEvent(new Event("transitionend"));
    expect(element.style.height).toBe("0px");
  });

  it("keeps its size when it has faded in", () => {
    open("under inner");
    focus();
    const element = outline();
    if (!element) throw new Error("no outline");
    element.style.height = "120px";
    element.dispatchEvent(new Event("transitionend"));
    expect(element.style.height).toBe("120px");
  });

  it("fades in again in another toggle instead of jumping there", async () => {
    open("under inner");
    focus();
    const element = outline();
    if (!element) throw new Error("no outline");
    const changes: boolean[] = [];
    const observer = new MutationObserver((records) => {
      for (const _ of records) changes.push(element.hasAttribute("data-shown"));
    });
    observer.observe(element, { attributeFilter: ["data-shown"] });
    moveTo("under plain");
    await Promise.resolve();
    observer.disconnect();
    expect(changes).toHaveLength(2);
    expect(shown()).toBe(true);
    expect(element.style.transition).toBe("");
  });

  it("does not start over while typing in the same toggle", async () => {
    open("under inner");
    focus();
    const element = outline();
    if (!element) throw new Error("no outline");
    let changes = 0;
    const observer = new MutationObserver((records) => (changes += records.length));
    observer.observe(element, { attributeFilter: ["data-shown"] });
    view?.dispatch(view.state.tr.insertText("!"));
    await Promise.resolve();
    observer.disconnect();
    expect(changes).toBe(0);
  });

  it("stays away on a page that cannot be edited", () => {
    open("under inner", false);
    view?.dom.dispatchEvent(new FocusEvent("focus"));
    expect(shown()).toBe(false);
  });

  it("is removed with the editor", () => {
    open("under inner");
    view?.destroy();
    view = null;
    expect(outline()).toBeNull();
  });
});
