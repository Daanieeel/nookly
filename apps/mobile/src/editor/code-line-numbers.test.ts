import { EditorState } from "prosemirror-state";
import { codeLineNumbers, codeLineNumbersPlugin, codeLineNumbersKey } from "./code-line-numbers.ts";
import { pageSchema } from "./schema.ts";

const s = pageSchema;
const page = (code: string) =>
  s.node("doc", null, [
    s.node("paragraph", null, [s.text("Intro")]),
    s.node("codeBlock", { language: "typescript" }, code ? [s.text(code)] : []),
  ]);

describe("line numbers in a code block", () => {
  it("number every line, each at the start of its line", () => {
    const widgets = codeLineNumbers(page("one\ntwo\nthree"))
      .find()
      .filter((d) => d.from === d.to);
    // "Intro" takes 7 positions, the block's text starts at 8, a line and its break take 4 and 4.
    expect(widgets.map((d) => d.from)).toEqual([8, 12, 16]);
  });

  it("give the block a gutter as wide as its biggest number, never under two digits", () => {
    const [block] = codeLineNumbers(page("a\nb"))
      .find()
      .filter((d) => d.from !== d.to);
    expect(block.spec.gutter).toBe(3.5);
    const lines = Array.from({ length: 120 }, () => "x").join("\n");
    const [big] = codeLineNumbers(page(lines))
      .find()
      .filter((d) => d.from !== d.to);
    expect(big.spec.gutter).toBe(4.5);
  });

  it("number an empty block's one line", () => {
    const widgets = codeLineNumbers(page(""))
      .find()
      .filter((d) => d.from === d.to);
    expect(widgets.map((d) => d.from)).toEqual([8]);
  });

  it("follow the text while the page is typed in", () => {
    let state = EditorState.create({ doc: page("a\nb"), plugins: [codeLineNumbersPlugin()] });
    state = state.apply(state.tr.insertText("\n", 10));
    const widgets = codeLineNumbersKey
      .getState(state)
      ?.find()
      .filter((d) => d.from === d.to);
    expect(widgets?.map((d) => d.from)).toEqual([8, 10, 11]);
  });
});
