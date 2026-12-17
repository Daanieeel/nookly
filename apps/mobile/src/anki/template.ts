/// Anki card templates: what a note's fields look like on the front and back of its card.
///
/// A note type lays its fields out with a template (`{{Front}}`, `{{#Picture}}...{{/Picture}}`).
/// Rendering one gives the HTML Anki shows, which `html.ts` then reads. Only what decides what
/// is shown is understood: fields, sections that show when a field has something in it
/// (`{{#F}}`) or when it has not (`{{^F}}`), `{{FrontSide}}` and comments. Filters keep the
/// field they name (`{{text:F}}` shows `F`), except those that show nothing on their own: a
/// hint, which Anki hides, and a box to type the answer in.

type Node =
  | { kind: "text"; text: string }
  /// A field, behind its filters.
  | { kind: "field"; parts: string[] }
  | { kind: "section"; field: string; inverted: boolean; body: Node[] };

/// What Anki fills in itself and a note does not hold.
const SPECIAL = new Set(["Tags", "Type", "Deck", "Subdeck", "Card", "CardFlag"]);

interface Open {
  before: Node[];
  field: string;
  inverted: boolean;
}

function parse(template: string): Node[] {
  // The sections being read: the nodes before each one, and what opens it.
  const open: Open[] = [];
  let nodes: Node[] = [];
  const close = (until?: string) => {
    for (let top = open.pop(); top; top = open.pop()) {
      top.before.push({ kind: "section", field: top.field, inverted: top.inverted, body: nodes });
      nodes = top.before;
      if (top.field === until) break;
    }
  };
  let rest = template;
  while (rest !== "") {
    const start = rest.indexOf("{{");
    const length = start < 0 ? -1 : rest.slice(start + 2).indexOf("}}");
    if (start < 0 || length < 0) {
      nodes.push({ kind: "text", text: rest });
      break;
    }
    if (start > 0) nodes.push({ kind: "text", text: rest.slice(0, start) });
    const tag = rest.slice(start + 2, start + 2 + length).trim();
    rest = rest.slice(start + 2 + length + 2);
    const mark = tag.charAt(0);
    if (tag === "" || mark === "!") continue;
    if (mark === "#" || mark === "^") {
      open.push({ before: nodes, field: tag.slice(1).trim(), inverted: mark === "^" });
      nodes = [];
    } else if (mark === "/") {
      // A closing tag that matches nothing open is ignored. Sections left open inside the one
      // it closes close with it.
      const name = tag.slice(1).trim();
      if (open.some((o) => o.field === name)) close(name);
    } else {
      nodes.push({ kind: "field", parts: tag.split(":").map((p) => p.trim()) });
    }
  }
  // Sections never closed hold what follows them to the end.
  close();
  return nodes;
}

/// Whether a field shows nothing: only spaces and empty line breaks, as in Anki.
const EMPTY = /^(?:[\s​]|<\/?(?:br|div)\s*\/?>)*$/i;

function write(nodes: Node[], fields: Map<string, string>, front: string): string {
  let out = "";
  for (const node of nodes) {
    if (node.kind === "text") {
      out += node.text;
    } else if (node.kind === "field") {
      const name = node.parts[node.parts.length - 1] ?? "";
      const filters = node.parts.slice(0, -1);
      if (filters.includes("type") || filters.includes("hint")) continue;
      if (name === "FrontSide") out += front;
      else if (!SPECIAL.has(name)) out += fields.get(name) ?? "";
    } else if (EMPTY.test(fields.get(node.field) ?? "") === node.inverted) {
      out += write(node.body, fields, front);
    }
  }
  return out;
}

/// The HTML of `template` for a note whose fields are `fields` (name and value). `front` is
/// what `{{FrontSide}}` stands for.
export function renderTemplate(
  template: string,
  fields: Map<string, string>,
  front: string,
): string {
  return write(parse(template), fields, front);
}
