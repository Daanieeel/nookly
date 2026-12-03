import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { editorExtensions } from "./editor-extensions";

let editor: Editor | null = null;
afterEach(() => editor?.destroy());

function openCodeBlock(code = "") {
  editor = new Editor({
    extensions: editorExtensions({ spaceId: "s", pageId: "p", getEntities: () => [] }),
    content: {
      type: "doc",
      content: [
        {
          type: "codeBlock",
          attrs: { language: "java" },
          content: code ? [{ type: "text", text: code }] : [],
        },
      ],
    },
  });
  editor.commands.setTextSelection(1 + code.length);
  return editor;
}

/// Types one character the way the keyboard does. Returns whether the editor took it over;
/// a character left to the browser can be rewritten by the system (macOS turns `"` into `”`
/// and `--` into a dash), which has to never happen in code.
function press(target: Editor, char: string): boolean {
  const { from, to } = target.state.selection;
  const handled = target.view.someProp("handleTextInput", (f) =>
    f(target.view, from, to, char, () => target.state.tr.insertText(char, from, to)),
  );
  if (!handled) target.view.dispatch(target.state.tr.insertText(char, from, to));
  return Boolean(handled);
}

describe("typing in a code block", () => {
  it("keeps a straight quote typed after a word, which no pair covers", () => {
    const target = openCodeBlock("printf(x");
    expect(press(target, '"')).toBe(true);
    expect(target.state.doc.textContent).toBe('printf(x"');
  });

  it("keeps a straight apostrophe typed after a word", () => {
    const target = openCodeBlock("don");
    expect(press(target, "'")).toBe(true);
    expect(target.state.doc.textContent).toBe("don'");
  });

  it("keeps hyphens as typed, so `--` never becomes a dash", () => {
    const target = openCodeBlock("i-");
    expect(press(target, "-")).toBe(true);
    expect(target.state.doc.textContent).toBe("i--");
  });

  it("still pairs an opening quote and steps over the closing one", () => {
    const target = openCodeBlock("printf(");
    press(target, '"');
    expect(target.state.doc.textContent).toBe('printf(""');
    for (const char of "Ergebnis = %d") press(target, char);
    press(target, '"');
    expect(target.state.doc.textContent).toBe('printf("Ergebnis = %d"');
    expect(target.state.selection.from).toBe(1 + 'printf("Ergebnis = %d"'.length);
  });
});
