/// An outline around the toggle the cursor is typing in, on the desktop and on the phone: a
/// plain toggle, or a toggle heading with everything it holds (`toggle-sections.ts`).
/// Without it nothing on the page says where a toggle ends.
import type { ResolvedPos } from "prosemirror-model";
import { type EditorState, Plugin, PluginKey } from "prosemirror-state";
import type { EditorView } from "prosemirror-view";
import { blockPosition, toggleSections } from "./toggle-sections.ts";

/// The range of the blocks a toggle holds, as positions between them.
export interface ToggleRange {
  from: number;
  to: number;
}

/// The plain toggle around the cursor, the innermost one.
function toggleBlock($head: ResolvedPos): ToggleRange | null {
  for (let depth = $head.depth; depth > 0; depth--) {
    if ($head.node(depth).type.name === "toggle") {
      return { from: $head.before(depth), to: $head.after(depth) };
    }
  }
  return null;
}

/// The section of the innermost toggle heading the cursor is under. A folded section shows
/// nothing under its heading, so it has no outline unless `showClosed` says the editor shows
/// folded sections too.
function toggleSection($head: ResolvedPos, showClosed: boolean): ToggleRange | null {
  const { doc } = $head;
  const current = $head.index(0);
  const section = toggleSections(doc).findLast((s) => s.heading <= current && current < s.end);
  if (!section || (doc.child(section.heading).attrs.toggle !== "open" && !showClosed)) return null;
  return { from: blockPosition(doc, section.heading), to: blockPosition(doc, section.end) };
}

/// The toggle around the cursor, or `null` outside of one.
export function toggleBounds(state: EditorState, showClosed = false): ToggleRange | null {
  const { $head } = state.selection;
  return toggleBlock($head) ?? toggleSection($head, showClosed);
}

/// The element drawing a block, if it has one of its own.
function blockElement(view: EditorView, pos: number): HTMLElement | null {
  const dom = view.nodeDOM(pos);
  return dom instanceof HTMLElement ? dom : null;
}

/// Where the last block of a range starts.
function lastBlockStart(view: EditorView, range: ToggleRange): number {
  const $end = view.state.doc.resolve(range.to);
  return range.to - ($end.nodeBefore?.nodeSize ?? 0);
}

/// Draws the outline as one element over the page, since the blocks of a section are siblings
/// with margins between them and some of them clip what sticks out. `data-shown` marks it as
/// there, and the style sheets fade it by that. `showClosed` is for an editor that does not
/// fold sections (the phone).
export function toggleBoundsPlugin({ showClosed = false }: { showClosed?: boolean } = {}): Plugin {
  return new Plugin({
    key: new PluginKey("toggleBounds"),
    view(view) {
      const outline = view.dom.ownerDocument.createElement("div");
      outline.className = "toggle-bounds";
      outline.setAttribute("aria-hidden", "true");
      outline.contentEditable = "false";
      /// The first block of the toggle outlined last.
      let outlined: HTMLElement | null = null;
      // Faded out, it gives up its height, so it cannot stretch a page that got shorter.
      outline.addEventListener("transitionend", () => {
        if (!outline.hasAttribute("data-shown")) outline.style.height = "0px";
      });

      const draw = () => {
        // The editor moves to its place after it is made, and the outline goes with it.
        const host = view.dom.parentElement;
        if (!host) return;
        if (outline.parentElement !== host) {
          if (getComputedStyle(host).position === "static") host.style.position = "relative";
          host.append(outline);
        }
        const range =
          view.editable && view.hasFocus() ? toggleBounds(view.state, showClosed) : null;
        const first = range ? blockElement(view, range.from) : null;
        const last = range ? blockElement(view, lastBlockStart(view, range)) : null;
        if (!first || !last) {
          outline.removeAttribute("data-shown");
          return;
        }
        // In another toggle it starts over, so it fades in there instead of jumping.
        const startOver = first !== outlined && outline.hasAttribute("data-shown");
        if (startOver) {
          outline.style.transition = "none";
          outline.removeAttribute("data-shown");
        }
        outlined = first;
        const base = host.getBoundingClientRect();
        const start = first.getBoundingClientRect();
        const content = view.dom.getBoundingClientRect();
        outline.style.top = `${start.top - base.top}px`;
        outline.style.height = `${last.getBoundingClientRect().bottom - start.top}px`;
        outline.style.left = `${start.left - base.left}px`;
        outline.style.width = `${content.right - start.left}px`;
        if (startOver) {
          // Lays it out unshown at its new place, which the fade then starts from.
          outline.getBoundingClientRect();
          outline.style.transition = "";
        }
        outline.toggleAttribute("data-shown", true);
      };

      view.dom.addEventListener("focus", draw);
      view.dom.addEventListener("blur", draw);
      // Pictures and diagrams grow after they were laid out, without a change to the page.
      const resize = "ResizeObserver" in globalThis ? new ResizeObserver(draw) : null;
      resize?.observe(view.dom);
      draw();
      return {
        update: draw,
        destroy() {
          view.dom.removeEventListener("focus", draw);
          view.dom.removeEventListener("blur", draw);
          resize?.disconnect();
          outline.remove();
        },
      };
    },
  });
}
