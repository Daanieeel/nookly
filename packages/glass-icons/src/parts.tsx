/// The few shapes icons are made of, as data, so one drawing can be painted in any colour:
/// once as the back shape, again as a mask, and again as a mark.

/// The area filters and masks work on, wide enough for shapes that reach past the grid.
export const AREA = { x: -5, y: -5, width: 34, height: 34 };

export type Part = Geometry & {
  /// For a see through sheet of the back shape: how solid it is, from 0 to 1.
  opacity?: number;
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
        />
      );
  }
}

export function Parts({ parts, paint, grow }: { parts: Part[]; paint: string; grow?: number }) {
  return parts.map((part, index) => (
    // A drawing never changes, so a shape's place in it is its identity.
    // oxlint-disable-next-line react/no-array-index-key
    <Drawn key={index} part={part} paint={paint} grow={grow} />
  ));
}
