/** @jest-environment jsdom */
import type { Attrs } from "prosemirror-model";
import { EditorState, TextSelection } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { blockIds, markdownRules, SLASH_ITEMS, toggleHeading, toggleOutline } from "./commands.ts";
import { pageSchema as schema } from "./schema.ts";

/// A page of one block, the cursor at the start of its text.
function open(type: "paragraph" | "heading", attrs: Attrs) {
  const host = document.createElement("div");
  document.body.append(host);
  const block = schema.nodes[type].create({ blockId: "b1", ...attrs }, schema.text("Title"));
  const doc = schema.nodes.doc.create(null, [block]);
  const state = EditorState.create({ doc, plugins: [markdownRules, blockIds] });
  const view = new EditorView(host, { state });
  view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1)));
  const first = () => view.state.doc.child(0);
  /// Types `text` the way the keyboard does, so the markdown rules fire.
  const type_ = (text: string) => {
    for (const char of text) {
      const { from, to } = view.state.selection;
      const insert = () => view.state.tr.insertText(char, from, to);
      if (!view.someProp("handleTextInput", (f) => f(view, from, to, char, insert))) {
        view.dispatch(insert());
      }
    }
  };
  return { view, first, type: type_ };
}

describe("a toggle heading on the phone", () => {
  it.each(["open", "closed"])("keeps its %s toggle when # changes its level", (toggle) => {
    const page = open("heading", { level: 1, toggle });
    page.type("### ");
    expect(page.first().attrs).toMatchObject({ level: 3, toggle, blockId: "b1" });
    expect(page.first().textContent).toBe("Title");
  });

  it("keeps its toggle when the toolbar or the block menu changes its level", () => {
    const page = open("heading", { level: 1, toggle: "closed" });
    toggleHeading(3)(page.view.state, page.view.dispatch);
    expect(page.first().attrs).toMatchObject({ level: 3, toggle: "closed", blockId: "b1" });
    const menu = SLASH_ITEMS.find((i) => i.id === "h4");
    menu?.run(page.view.state, page.view.dispatch);
    expect(page.first().attrs).toMatchObject({ level: 4, toggle: "closed", blockId: "b1" });
  });

  it("turns a paragraph into a plain heading that stays the same block", () => {
    const page = open("paragraph", {});
    page.type("## ");
    expect(page.first().type.name).toBe("heading");
    expect(page.first().attrs).toMatchObject({ level: 2, toggle: null, blockId: "b1" });
  });
});

describe("typing inside a toggle on the phone", () => {
  // The phone shows a folded section's text, so it outlines closed toggle headings too.
  it.each(["open", "closed"])("outlines the section of an %s toggle heading", (toggle) => {
    const host = document.createElement("div");
    document.body.append(host);
    const block = schema.nodes.heading.create({ blockId: "b1", level: 2, toggle });
    const doc = schema.nodes.doc.create(null, [block]);
    const view = new EditorView(host, {
      state: EditorState.create({ doc, plugins: [toggleOutline()] }),
    });
    view.focus();
    view.dom.dispatchEvent(new FocusEvent("focus"));
    expect(host.querySelector(".toggle-bounds")?.hasAttribute("data-shown")).toBe(true);
    view.destroy();
  });
});
