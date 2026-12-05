import type { Node as ProseNode } from "prosemirror-model";
import { Plugin, PluginKey } from "prosemirror-state";
import { Decoration, DecorationSet } from "prosemirror-view";

export const codeLineNumbersKey = new PluginKey<DecorationSet>("codeLineNumbers");

/// A number at the start of a line, hung into the block's gutter so a line that wraps
/// continues to the right of it. Drawn only when the page's styles ask for it.
function numberOf(pos: number, line: number, gutter: number) {
  return Decoration.widget(
    pos,
    () => {
      const element = document.createElement("span");
      element.className = "code-line-number";
      element.contentEditable = "false";
      element.setAttribute("aria-hidden", "true");
      element.style.width = `${gutter}ch`;
      element.style.marginLeft = `-${gutter}ch`;
      element.textContent = String(line);
      return element;
    },
    { side: -1, key: `line-${line}-${gutter}`, ignoreSelection: true },
  );
}

/// A number for every line of every code block, as the desktop draws them. They are widgets,
/// so they are never part of the code or of a copy. The block gets a gutter as wide as its
/// biggest number (`--code-gutter`, read by the page's styles).
export function codeLineNumbers(doc: ProseNode): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name !== "codeBlock") return true;
    const lines = node.textContent.split("\n");
    const gutter = Math.max(2, String(lines.length).length) + 1.5;
    decorations.push(
      Decoration.node(
        pos,
        pos + node.nodeSize,
        { style: `--code-gutter: ${gutter}ch` },
        { gutter },
      ),
    );
    let offset = pos + 1;
    lines.forEach((line, index) => {
      decorations.push(numberOf(offset, index + 1, gutter));
      offset += line.length + 1;
    });
    return false;
  });
  return DecorationSet.create(doc, decorations);
}

/// Numbers the lines of code blocks. Whether they show is the page's styles' to say.
export function codeLineNumbersPlugin(): Plugin<DecorationSet> {
  return new Plugin<DecorationSet>({
    key: codeLineNumbersKey,
    state: {
      init: (_, { doc }) => codeLineNumbers(doc),
      apply: (tr, set) => (tr.docChanged ? codeLineNumbers(tr.doc) : set),
    },
    props: {
      decorations: (state) => codeLineNumbersKey.getState(state),
    },
  });
}
