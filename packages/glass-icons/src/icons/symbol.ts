/// What the small symbols (arrows, writing, diagrams) are built from. They are pictures like
/// every other icon: thick and solid in front, with their second part, if there is one,
/// faint behind.

import { type Drawing, createGlassIcon } from "../glass-icon.tsx";
import { type Part, line, path } from "../parts.tsx";
import { SLATE, drawn } from "./shapes.ts";

type Rest = Partial<Pick<Drawing, "back" | "hole" | "mark" | "shine">>;

export const drawing = (name: string, front: Part[], rest?: Rest): Drawing =>
  drawn(name, SLATE, { ...rest, front });

export const symbol = (name: string, front: Part[], rest?: Rest) =>
  /* @__PURE__ */ createGlassIcon(drawing(name, front, rest));

/// A thick line with round ends.
export const stroke = (d: string, width = 3.6): Part => line(d, width);

// A solid arrow head pointing right, with its point at the origin.
const HEAD = "M-6-4.4Q-6-6.8-4.2-5.2L-.4-1.6Q1.1 0-.4 1.6L-4.2 5.2Q-6 6.8-6 4.4Z";

/// A solid arrow head with its point at `x`, `y`, turned to face `angle` degrees clockwise
/// from the right.
export const head = (x: number, y: number, angle: number, size = 1): Part => ({
  ...path(HEAD),
  transform: `translate(${x} ${y}) rotate(${angle}) scale(${size})`,
});

/// A whole circle as a line, to be stroked.
export const ring = (cx: number, cy: number, r: number) =>
  `M${cx} ${cy - r}a${r} ${r} 0 1 1-.01 0Z`;
