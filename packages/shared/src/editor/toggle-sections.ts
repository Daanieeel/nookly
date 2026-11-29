/// What a toggle heading holds, on the desktop and on the phone, and how the cursor gets out.
///
/// A section's end is saved with the page as a hidden empty paragraph carrying `toggleEnd`,
/// the id of its heading. Nothing but that line ends the section, so headings of any size can
/// be written inside. A toggle heading from before this has no saved end and reaches to the
/// next heading of its level, until the first change to its page saves that end where it is.
/// An older version of Nookly shows the saved end as a blank line.
import type { Node } from "prosemirror-model";
import {
  type EditorState,
  Plugin,
  PluginKey,
  Selection,
  TextSelection,
  type Transaction,
} from "prosemirror-state";
import { Decoration, DecorationSet, type EditorView } from "prosemirror-view";

export interface ToggleSection {
  /// Where the heading is among the page's blocks.
  heading: number;
  /// The first block after what it holds: its saved end, or where it stops without one.
  end: number;
  /// Where its saved end is, `null` while it has none.
  marker: number | null;
}

/// The hidden line that ends a section.
export const isToggleEnd = (node: Node) =>
  node.type.name === "paragraph" && Boolean(node.attrs.toggleEnd) && node.content.size === 0;

const toggleLevel = (node: Node) =>
  node.type.name === "heading" && node.attrs.toggle ? Number(node.attrs.level) : null;

const idOf = (node: Node) => (node.attrs.blockId ? String(node.attrs.blockId) : null);

const blocksOf = (doc: Node) => Array.from({ length: doc.childCount }, (_, i) => doc.child(i));

/// The position before the block at `index`.
export function blockPosition(doc: Node, index: number): number {
  let pos = 0;
  for (let i = 0; i < index; i++) pos += doc.child(i).nodeSize;
  return pos;
}

/// Each toggle heading with its saved end. Ends name their heading; the ones whose names no
/// longer match (a copied or imported page has new ids) pair like brackets.
function pairEnds(blocks: Node[]): Map<number, number> {
  const pairs = new Map<number, number>();
  const taken = new Set<number>();
  const headings = new Map<string, number>();
  blocks.forEach((node, index) => {
    const id = idOf(node);
    if (toggleLevel(node) !== null && id && !headings.has(id)) headings.set(id, index);
  });
  blocks.forEach((node, index) => {
    if (!isToggleEnd(node)) return;
    const heading = headings.get(String(node.attrs.toggleEnd));
    if (heading === undefined || heading > index || pairs.has(heading)) return;
    pairs.set(heading, index);
    taken.add(index);
  });
  const open: number[] = [];
  blocks.forEach((node, index) => {
    if (toggleLevel(node) !== null && !pairs.has(index)) open.push(index);
    else if (isToggleEnd(node) && !taken.has(index)) {
      const heading = open.pop();
      if (heading !== undefined) pairs.set(heading, index);
    }
  });
  return pairs;
}

/// Where a section without a saved end stops: at the next heading of its level or higher, or
/// at the end of a section around it.
function endWithoutMarker(blocks: Node[], heading: number, pairs: Map<number, number>): number {
  const level = toggleLevel(blocks[heading]) ?? 1;
  for (let index = heading + 1; index < blocks.length; index++) {
    const node = blocks[index];
    if (isToggleEnd(node)) return index;
    if (node.type.name === "heading" && Number(node.attrs.level) <= level) return index;
    // A section inside this one, with all it holds.
    index = pairs.get(index) ?? index;
  }
  return blocks.length;
}

/// Every toggle heading of the page, in order, with what it holds.
export function toggleSections(doc: Node): ToggleSection[] {
  const blocks = blocksOf(doc);
  const pairs = pairEnds(blocks);
  const around: ToggleSection[] = [];
  return blocks.flatMap((node, heading) => {
    if (toggleLevel(node) === null) return [];
    const marker = pairs.get(heading) ?? null;
    while (around.length > 0 && (around.at(-1)?.end ?? 0) <= heading) around.pop();
    // A section never reaches past the one it is in.
    const end = Math.min(
      marker ?? endWithoutMarker(blocks, heading, pairs),
      around.at(-1)?.end ?? blocks.length,
    );
    const section = { heading, end, marker };
    around.push(section);
    return [section];
  });
}

const isFolded = (doc: Node, section: ToggleSection) =>
  doc.child(section.heading).attrs.toggle !== "open";

/// The index of the block after what `section` held in `doc`, looked up by id in `next`.
/// `null` when `next` no longer has it after `heading`.
function sameEnd(doc: Node, section: ToggleSection, next: Node[], heading: number): number | null {
  const stop = section.end === section.marker ? section.end + 1 : section.end;
  if (stop >= doc.childCount) return next.length;
  const id = idOf(doc.child(stop));
  const found = next.findIndex(
    (node, index) => index > heading && id !== null && idOf(node) === id,
  );
  return found < 0 ? null : found;
}

/// Brings the saved ends in line after a change: every toggle heading gets one where its
/// section was, ends without a heading go, and an end somebody wrote into is a line again.
function repairEnds(before: Node, state: EditorState): Transaction | null {
  // Most pages have no toggle heading, and every keystroke comes through here.
  const concerned = blocksOf(state.doc).some(
    (node) => toggleLevel(node) !== null || Boolean(node.attrs.toggleEnd),
  );
  if (!concerned) return null;
  const tr = state.tr;
  const paragraph = state.schema.nodes.paragraph;
  state.doc.forEach((node, pos) => {
    if (node.type === paragraph && node.attrs.toggleEnd && node.content.size > 0) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, toggleEnd: null });
    }
  });
  const blocks = blocksOf(tr.doc);
  const pairs = pairEnds(blocks);
  const owners = new Map([...pairs].map(([heading, marker]) => [marker, heading]));
  const old = new Map(
    toggleSections(before).map((section) => [idOf(before.child(section.heading)), section]),
  );
  const sections = toggleSections(tr.doc);
  /// The headings that need an end, by the index it goes before.
  const missing = new Map<number, string[]>();
  for (const section of sections) {
    const id = idOf(blocks[section.heading]);
    // A heading without an id gets one first; this runs again then.
    if (section.marker !== null || !id) continue;
    const was = old.get(id);
    const kept = was ? sameEnd(before, was, blocks, section.heading) : null;
    const around = sections.findLast(
      (s) => s.heading < section.heading && s.marker !== null && s.end > section.heading,
    );
    const at = Math.min(kept ?? section.end, around?.end ?? blocks.length);
    missing.set(at, [id, ...(missing.get(at) ?? [])]);
  }
  // From the end of the page, so earlier positions stay where they are.
  let pos = tr.doc.content.size;
  for (let index = blocks.length; index >= 0; index--) {
    const node = index < blocks.length ? blocks[index] : null;
    pos -= node?.nodeSize ?? 0;
    if (node && isToggleEnd(node)) {
      const heading = owners.get(index);
      const id = heading === undefined ? null : idOf(blocks[heading]);
      if (heading === undefined) tr.delete(pos, pos + node.nodeSize);
      else if (id && node.attrs.toggleEnd !== id) {
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, toggleEnd: id });
      }
    }
    const ids = missing.get(index);
    if (ids) {
      tr.insert(
        pos,
        ids.map((id) => paragraph.create({ toggleEnd: id })),
      );
    }
  }
  // There is always a line below the last section, to click or arrow into.
  if (tr.doc.lastChild && isToggleEnd(tr.doc.lastChild)) {
    tr.insert(tr.doc.content.size, paragraph.create());
  }
  return tr.docChanged ? tr : null;
}

/// Moves a cursor off a hidden end, onward in the direction it was going.
function offHiddenEnd(before: EditorState, state: EditorState): Transaction | null {
  const { selection, doc } = state;
  if (!selection.empty || selection.$head.depth !== 1) return null;
  if (!isToggleEnd(selection.$head.parent)) return null;
  const index = selection.$head.index(0);
  const step = before.selection.head > selection.head ? -1 : 1;
  for (const direction of [step, -step]) {
    for (let i = index + direction; i >= 0 && i < doc.childCount; i += direction) {
      if (isToggleEnd(doc.child(i))) continue;
      const edge = blockPosition(doc, i) + (direction < 0 ? doc.child(i).nodeSize : 0);
      return state.tr.setSelection(Selection.near(doc.resolve(edge), direction));
    }
  }
  return null;
}

/// Whether the cursor is on the first (`-1`) or last (`1`) line of its top level block.
function atBlockEdge(view: EditorView, direction: "up" | "down" | "left" | "right"): boolean {
  const { $head } = view.state.selection;
  const back = direction === "up" || direction === "left";
  for (let depth = $head.depth; depth > 1; depth--) {
    const index = $head.index(depth - 1);
    if (index !== (back ? 0 : $head.node(depth - 1).childCount - 1)) return false;
  }
  if (direction === "left") return $head.parentOffset === 0;
  if (direction === "right") return $head.parentOffset === $head.parent.content.size;
  return view.endOfTextblock(direction);
}

/// Leaves the toggle forwards from its last line: to the line after it, which is made when
/// the page ends there.
function leaveForward(view: EditorView, showFolded: boolean): boolean {
  const { state } = view;
  const { doc } = state;
  const index = state.selection.$head.index(0);
  const sections = toggleSections(doc);
  const folded = sections.find((s) => s.heading === index && !showFolded && isFolded(doc, s));
  let next = folded ? folded.end : index + 1;
  // Sections without a saved end that the page ends in.
  const open = sections.filter(
    (s) => s.marker === null && s.heading <= index && s.end === doc.childCount,
  );
  const atEnd = next === doc.childCount;
  const after = atEnd ? null : doc.child(next);
  const toggleBlock = doc.child(index).type.name === "toggle";
  if (!folded && !(after && isToggleEnd(after)) && !(atEnd && (open.length > 0 || toggleBlock))) {
    return false;
  }
  while (next < doc.childCount && isToggleEnd(doc.child(next))) next++;
  const tr = state.tr;
  if (next === doc.childCount) {
    const paragraph = state.schema.nodes.paragraph;
    const ends = open
      .toReversed()
      .flatMap((s) => idOf(doc.child(s.heading)) ?? [])
      .map((id) => paragraph.create({ toggleEnd: id }));
    tr.insert(tr.doc.content.size, [...ends, paragraph.create()]);
    tr.setSelection(TextSelection.create(tr.doc, tr.doc.content.size - 1));
  } else {
    tr.setSelection(Selection.near(tr.doc.resolve(blockPosition(tr.doc, next)), 1));
  }
  view.dispatch(tr.scrollIntoView());
  return true;
}

/// The last line above `index` that shows, as a cursor at its end.
function lineAbove(doc: Node, index: number, showFolded: boolean): Selection | null {
  const folded = showFolded ? [] : toggleSections(doc).filter((section) => isFolded(doc, section));
  for (let i = index - 1; i >= 0; i--) {
    if (isToggleEnd(doc.child(i))) continue;
    if (folded.some((s) => s.heading < i && i < s.end)) continue;
    return Selection.near(doc.resolve(blockPosition(doc, i) + doc.child(i).nodeSize), -1);
  }
  return null;
}

function handleKey(view: EditorView, event: KeyboardEvent, showFolded: boolean): boolean {
  if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return false;
  const { selection, doc } = view.state;
  if (!(selection instanceof TextSelection) || !selection.empty) return false;
  const { $head } = selection;
  const index = $head.index(0);
  const markerBefore = index > 0 && isToggleEnd(doc.child(index - 1));
  const markerAfter = index + 1 < doc.childCount && isToggleEnd(doc.child(index + 1));
  const moveUp = () => {
    const above = lineAbove(doc, index, showFolded);
    if (above) view.dispatch(view.state.tr.setSelection(above).scrollIntoView());
    return Boolean(above);
  };
  switch (event.key) {
    case "ArrowDown":
    case "ArrowRight":
      return (
        atBlockEdge(view, event.key === "ArrowDown" ? "down" : "right") &&
        leaveForward(view, showFolded)
      );
    case "ArrowUp":
    case "ArrowLeft":
      return markerBefore && atBlockEdge(view, event.key === "ArrowUp" ? "up" : "left") && moveUp();
    case "Backspace": {
      // Backspace after a section goes back into it, and takes an empty line with it.
      if (!markerBefore || $head.depth !== 1 || $head.parentOffset !== 0) return false;
      const above = lineAbove(doc, index, showFolded);
      if (!above) return false;
      const tr = view.state.tr.setSelection(above);
      if ($head.parent.content.size === 0 && index < doc.childCount - 1) {
        tr.delete($head.before(), $head.after());
      }
      view.dispatch(tr.scrollIntoView());
      return true;
    }
    case "Delete":
      return markerAfter && atBlockEdge(view, "right");
    default:
      return false;
  }
}

export interface ToggleSectionsOptions {
  /// A change this editor must not answer: one from another device, or a page being loaded.
  skip?: (tr: Transaction) => boolean;
  /// For an editor that shows folded sections too (the phone).
  showFolded?: boolean;
}

/// Keeps the saved ends right as the page is edited, hides them, and moves the cursor out of
/// and back into a toggle.
export function toggleSectionsPlugin({
  skip = () => false,
  showFolded = false,
}: ToggleSectionsOptions = {}): Plugin {
  return new Plugin({
    key: new PluginKey("toggleSections"),
    appendTransaction(transactions, before, state) {
      const edited = transactions.some(
        (tr) => tr.docChanged && !skip(tr.getMeta("appendedTransaction") ?? tr),
      );
      const repaired = edited ? repairEnds(before.doc, state) : null;
      const moved = offHiddenEnd(before, repaired ? state.apply(repaired) : state);
      if (!repaired) return moved;
      if (moved) repaired.setSelection(Selection.fromJSON(repaired.doc, moved.selection.toJSON()));
      return repaired;
    },
    props: {
      decorations({ doc }) {
        const hidden: Decoration[] = [];
        doc.forEach((node, pos) => {
          if (isToggleEnd(node)) {
            hidden.push(Decoration.node(pos, pos + node.nodeSize, { class: "toggle-end" }));
          }
        });
        return DecorationSet.create(doc, hidden);
      },
      handleKeyDown: (view, event) => handleKey(view, event, showFolded),
    },
  });
}
