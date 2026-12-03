import { type RefObject, useLayoutEffect, useRef, useState } from "react";

/// The grid's tiles are this many pixels, apart by `GAP`: fixed, so which row is where is
/// arithmetic and the page does not have to be asked.
const TILE = 104;
const GAP = 4;
const ROW = TILE + GAP;
/// Rows drawn beyond the screen on both sides: very many, so a quick scroll or a jump with the
/// keyboard never shows an empty grid, and the tabbing through tiles reaches a long way.
const OVERSCAN = 15;

interface View {
  cols: number;
  first: number;
  last: number;
  rows: number;
}

export interface WindowedGrid {
  ref: RefObject<HTMLUListElement | null>;
  /// The columns while they are known, and `0` before.
  cols: number;
  /// The tiles to draw: `[from, to)` of the list.
  from: number;
  to: number;
  padTop: number;
  padBottom: number;
}

/// Draws only the rows of a long grid that are on the screen, because a page of hundreds of
/// drawn icons scrolls badly in many browsers however simple each one is. Until the grid has a
/// width (on the server, before the first layout, in a test) nothing is left out.
export function useWindowedGrid(count: number): WindowedGrid {
  const ref = useRef<HTMLUListElement>(null);
  const [view, setView] = useState<View | null>(null);

  useLayoutEffect(() => {
    const grid = ref.current;
    if (!grid) return;
    let frame = 0;

    const measure = () => {
      frame = 0;
      const width = grid.clientWidth;
      if (!width) return;
      const cols = Math.max(1, Math.floor((width + GAP) / ROW));
      const rows = Math.ceil(count / cols);
      const top = grid.getBoundingClientRect().top;
      const first = Math.min(rows, Math.max(0, Math.floor(-top / ROW) - OVERSCAN));
      const last = Math.min(rows, Math.max(first, Math.ceil((innerHeight - top) / ROW) + OVERSCAN));
      setView((now) =>
        now && now.cols === cols && now.first === first && now.last === last && now.rows === rows
          ? now
          : { cols, first, last, rows },
      );
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };

    measure();
    addEventListener("scroll", schedule, { passive: true });
    addEventListener("resize", schedule);
    const resize = new ResizeObserver(schedule);
    resize.observe(grid);
    return () => {
      removeEventListener("scroll", schedule);
      removeEventListener("resize", schedule);
      resize.disconnect();
      if (frame) cancelAnimationFrame(frame);
    };
  }, [count]);

  // A count that changed since the last measure still fits the old columns for a moment.
  if (!view) return { ref, cols: 0, from: 0, to: count, padTop: 0, padBottom: 0 };
  const rows = Math.ceil(count / view.cols);
  const last = Math.min(view.last, rows);
  const first = Math.min(view.first, last);
  return {
    ref,
    cols: view.cols,
    from: first * view.cols,
    to: Math.min(count, last * view.cols),
    padTop: first * ROW,
    padBottom: (rows - last) * ROW,
  };
}
