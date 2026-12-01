/// The few shapes icons are made of, as data, so one drawing can be painted in any colour:
/// once as the back shape, again as a mask, and again as a mark.

import type { ReactNode } from "react";

/// The area filters and masks work on, wide enough for shapes that reach past the grid.
export const AREA = { x: -5, y: -5, width: 34, height: 34 };

export type Part = Geometry & {
  /// For a see through sheet of the back shape: how solid it is, from 0 to 1.
  opacity?: number;
  /// Names a part that can move on its own, for `motion.css`.
  move?: string;
};

type Geometry =
  | {
      kind: "rect";
      x: number;
      y: number;
      width: number;
      height: number;
      radius: number;
      transform?: string;
    }
  | { kind: "circle"; cx: number; cy: number; r: number; transform?: string }
  | { kind: "path"; d: string; transform?: string }
  /// A stroked path with round ends.
  | { kind: "line"; d: string; width: number; transform?: string };

export const rect = (
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
  transform?: string,
): Part => ({ kind: "rect", x, y, width, height, radius, transform });

export const circle = (cx: number, cy: number, r: number): Part => ({
  kind: "circle",
  cx,
  cy,
  r,
});

export const path = (d: string): Part => ({ kind: "path", d });

export const line = (d: string, width: number): Part => ({ kind: "line", d, width });

/// The same shape, see through.
export const sheer = (opacity: number, part: Part): Part => ({ ...part, opacity });

/// The same shapes, all turned or moved together.
export const turned = (transform: string, parts: Part[]): Part[] =>
  parts.map((part) => ({ ...part, transform }));

/// The same shapes as one part that can move, named for `motion.css`.
export const moving = (move: string, parts: Part[]): Part[] =>
  parts.map((part) => ({ ...part, move }));

/// A group around a part that moves. Every copy of the part gets one, in the masks too, so
/// they all move together. The shape keeps its own transform inside.
///
/// `motion.css` finds a drawing's part by the class: a browser looks a class up at once, where
/// it would try hundreds of attribute rules on every part.
export const Movable = ({
  icon,
  move,
  children,
}: {
  icon: string;
  move: string | undefined;
  children: ReactNode;
}) =>
  move === undefined ? (
    children
  ) : (
    <g data-move={move} className={`glass-${icon}__${move}`}>
      {children}
    </g>
  );

/// The parts of one layer, each named after the layer unless it has a name of its own, so
/// every part of a drawing can move.
export const layered = (layer: string, parts: Part[]): Part[] =>
  parts.map((part) => (part.move === undefined ? { ...part, move: layer } : part));

/// Parts that lie next to each other and move as one, grouped.
export function together(parts: Part[]): Part[][] {
  const runs: Part[][] = [];
  for (const part of parts) {
    const last = runs[runs.length - 1];
    if (last && last[0].move === part.move) last.push(part);
    else runs.push([part]);
  }
  return runs;
}

/// A fill shape made wider all around by a stroke of its own paint.
const widened = (paint: string, grow: number | undefined) =>
  grow ? { stroke: paint, strokeWidth: grow, strokeLinejoin: "round" as const } : {};

function Drawn({ part, paint, grow }: { part: Part; paint: string; grow?: number }) {
  const { transform, opacity } = part;
  const around = widened(paint, grow);
  switch (part.kind) {
    case "rect":
      return (
        <rect
          x={part.x}
          y={part.y}
          width={part.width}
          height={part.height}
          rx={part.radius}
          fill={paint}
          transform={transform}
          opacity={opacity}
          {...around}
        />
      );
    case "circle":
      return (
        <circle
          cx={part.cx}
          cy={part.cy}
          r={part.r}
          fill={paint}
          transform={transform}
          opacity={opacity}
          {...around}
        />
      );
    case "path":
      return <path d={part.d} fill={paint} transform={transform} opacity={opacity} {...around} />;
    case "line":
      return (
        <path
          d={part.d}
          fill="none"
          stroke={paint}
          strokeWidth={part.width + (grow ?? 0)}
          strokeLinecap="round"
          strokeLinejoin="round"
          transform={transform}
          opacity={opacity}
          // So a line that draws itself can be told how far along it is, from 0 to 1.
          pathLength={part.move === undefined ? undefined : 1}
        />
      );
  }
}

export function Parts({
  icon,
  parts,
  paint,
  grow,
}: {
  icon: string;
  parts: Part[];
  paint: string;
  grow?: number;
}) {
  return together(parts).map((run, index) => (
    // A drawing never changes, so a shape's place in it is its identity.
    // oxlint-disable-next-line react/no-array-index-key
    <Movable key={index} icon={icon} move={run[0].move}>
      {run.map((part, at) => (
        // oxlint-disable-next-line react/no-array-index-key
        <Drawn key={at} part={part} paint={paint} grow={grow} />
      ))}
    </Movable>
  ));
}
