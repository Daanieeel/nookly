import type { CSSProperties } from "react";
import { cn } from "@nookly/ui/lib/utils";
import { ArrowCursor, HandCursor } from "./cursors/cursors";

export type Point = { x: number; y: number };

/// The macOS cursors (`cursors/cursors.tsx`): drawn in a 256 unit box at the arrow's size
/// on screen, each with its hotspot (the arrow's tip, the fingertip) in those units.
const CURSOR_SIZE = 32;
const CURSORS = {
  arrow: { Glyph: ArrowCursor, hotspot: { x: 79, y: 36 } },
  hand: { Glyph: HandCursor, hotspot: { x: 92, y: 42 } },
};

/// The macOS cursor on the desktop, a fingertip on the phone and the tablet. The cursor is
/// the arrow on its way and the pointing hand over what it clicks, as over Nookly's buttons.
export function Pointer({
  at,
  pressed,
  moving = false,
  touch = false,
  large = false,
}: {
  at: Point | null;
  pressed: boolean;
  moving?: boolean;
  touch?: boolean;
  /// The iPad is drawn at its size in points and scaled down, so its finger is bigger.
  large?: boolean;
}) {
  const style: CSSProperties = {
    transform: at
      ? `translate(${at.x}px, ${at.y}px) scale(${pressed ? 0.82 : 1})`
      : "translate(50%, 60%)",
  };
  const motion = cn(
    "pointer-events-none absolute top-0 left-0 z-40 transition-[transform,opacity] duration-900 ease-[cubic-bezier(0.65,0,0.35,1)] motion-reduce:transition-none",
    at ? "opacity-100" : "opacity-0",
  );
  if (touch) {
    return (
      <span
        style={style}
        className={cn(
          motion,
          "rounded-full border border-foreground/25 bg-foreground/15 shadow-md",
          large ? "-mt-7 -ml-7 size-14" : "-mt-5 -ml-5 size-10",
        )}
      />
    );
  }
  const shown = at && !moving ? "hand" : "arrow";
  return (
    <span data-cursor={shown} style={style} className={motion}>
      {Object.entries(CURSORS).map(([name, { Glyph, hotspot }]) => (
        <Glyph
          key={name}
          size={CURSOR_SIZE}
          className={cn("absolute top-0 left-0 max-w-none", name !== shown && "opacity-0")}
          style={{
            translate: `${(-hotspot.x * CURSOR_SIZE) / 256}px ${(-hotspot.y * CURSOR_SIZE) / 256}px`,
          }}
        />
      ))}
    </span>
  );
}
