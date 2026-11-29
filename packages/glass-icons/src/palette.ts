/// The colours of an icon, worked out for a surface and a glass strength. Every value that
/// changes with the strength runs from its soft end (0) to its full end (1).

export type GlassTheme = "light" | "dark";

type Pair<T> = readonly [top: T, bottom: T];

/// An icon's own colour: the back shape from top to bottom, and the shade under its edge.
export type Hue = readonly [top: string, bottom: string, deep: string];

interface Surface {
  back: { soft: Pair<string>; full: Pair<string> };
  /// How solid the back shape is, from top to bottom.
  backOpacity: number;
  deep: string;
  glass: { colors: Pair<string>; soft: Pair<number>; full: Pair<number> };
  edge: { color: string; soft: number; full: number };
  mark: string;
  /// The line drawn on top of a mark, so it has to stand out against it.
  over: string;
  /// A badge on a corner, which has to stand out against what is behind the icon.
  badge: string;
  /// How much of the blurred back shape shows through the glass.
  frost: number;
}

/// Grey has no hue to tell the parts apart, so they differ in brightness instead: the glass
/// stands far from the surface, its marks are cut in the opposite tone, and the back shape
/// sits halfway between.
const NEUTRAL = {
  dark: {
    back: { soft: ["#808080", "#666666"], full: ["#9a9a9a", "#6e6e6e"] },
    backOpacity: 1,
    deep: "#444444",
    glass: { colors: ["#ffffff", "#e4e4e4"], soft: [0.94, 0.9], full: [0.7, 0.55] },
    edge: { color: "#ffffff", soft: 0, full: 0.5 },
    mark: "#141414",
    over: "#f5f5f5",
    badge: "#f5f5f5",
    frost: 0.6,
  },
  light: {
    back: { soft: ["#909090", "#767676"], full: ["#8a8a8a", "#5a5a5a"] },
    backOpacity: 1,
    deep: "#000000",
    glass: { colors: ["#333333", "#1a1a1a"], soft: [0.94, 0.96], full: [0.7, 0.78] },
    edge: { color: "#000000", soft: 0.18, full: 0.45 },
    mark: "#ffffff",
    over: "#141414",
    badge: "#141414",
    frost: 0.5,
  },
} satisfies Record<GlassTheme, Surface>;

function tinted([top, bottom, deep]: Hue, theme: GlassTheme): Surface {
  const back: Pair<string> = [top, bottom];
  const dark = theme === "dark";
  return {
    back: { soft: back, full: back },
    backOpacity: 1,
    deep,
    glass: {
      colors: back,
      soft: dark ? [0.82, 0.74] : [0.9, 0.9],
      full: dark ? [0.55, 0.38] : [0.8, 0.78],
    },
    edge: {
      color: dark ? bottom : deep,
      soft: dark ? 0.08 : 0.15,
      full: dark ? 0.55 : 0.45,
    },
    mark: "#ffffff",
    over: deep,
    badge: dark ? top : deep,
    frost: dark ? 0.75 : 0.6,
  };
}

/// The colour of the text around the icon. It is only known to the page, so it can't be
/// mixed: the parts differ in how much of it shows.
function inherited(theme: GlassTheme): Surface {
  const both: Pair<string> = ["currentColor", "currentColor"];
  const { mark, over } = NEUTRAL[theme];
  return {
    back: { soft: both, full: both },
    backOpacity: 0.55,
    deep: "#000000",
    glass: { colors: both, soft: [1, 0.94], full: [0.8, 0.6] },
    edge: { color: "#000000", soft: 0.08, full: 0.3 },
    mark,
    over,
    badge: "currentColor",
    frost: 0.5,
  };
}

type Rgb = readonly [number, number, number];

function parseHex(color: string): Rgb | null {
  const digits = /^#(?:([\da-f]{3})|([\da-f]{6}))$/i.exec(color.trim());
  if (!digits) return null;
  const hex = digits[2] ?? [...digits[1]].map((digit) => digit + digit).join("");
  const channel = (at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
  return [channel(0), channel(2), channel(4)];
}

const mixNumber = (from: number, to: number, amount: number) =>
  Math.round((from + (to - from) * amount) * 1000) / 1000;

function mixRgb(from: Rgb, to: Rgb, amount: number): Rgb {
  const channel = (at: 0 | 1 | 2) => Math.round(from[at] + (to[at] - from[at]) * amount);
  return [channel(0), channel(1), channel(2)];
}

const toHex = (rgb: Rgb) => `#${rgb.map((value) => value.toString(16).padStart(2, "0")).join("")}`;

/// Between two colours written as `#rrggbb`, which every colour in this file is.
function mixColor(from: string, to: string, amount: number): string {
  const start = parseHex(from);
  const end = parseHex(to);
  return start && end ? toHex(mixRgb(start, end, amount)) : to;
}

/// How a small icon is painted in its own colour, to match the large one: the front in the
/// middle of that one's shading (deeper on a dark surface, which shows through the glass), the
/// back shape light and nearly solid, details in white, and a line over a detail in the shade
/// under its edge.
export function flatTint([top, bottom, deep]: Hue, theme: GlassTheme) {
  const middle = mixColor(top, bottom, 0.5);
  return {
    paint: theme === "dark" ? mixColor(middle, "#000000", 0.15) : middle,
    back: top,
    backOpacity: 0.85,
    mark: "#ffffff",
    over: deep,
    badge: theme === "dark" ? top : deep,
  };
}

/// The hue of any hex colour: lighter at the top, darker under the edge. Null for anything
/// that is not a hex colour.
export function hueFrom(color: string): Hue | null {
  const rgb = parseHex(color);
  if (!rgb) return null;
  return [
    toHex(mixRgb(rgb, [255, 255, 255], 0.45)),
    toHex(rgb),
    toHex(mixRgb(rgb, [0, 0, 0], 0.5)),
  ];
}

/// What paints an icon: its own hue, the colour of the surrounding text, or grey for null.
export type Paint = Hue | "currentColor" | null;

function surfaceFor(paint: Paint, theme: GlassTheme): Surface {
  if (paint === "currentColor") return inherited(theme);
  return paint ? tinted(paint, theme) : NEUTRAL[theme];
}

/// What the drawing needs, with the strength already applied.
export function lookFor(paint: Paint, theme: GlassTheme, strength: number) {
  const surface = surfaceFor(paint, theme);
  const amount = Math.min(1, Math.max(0, strength));
  const at = (soft: number, full: number) => mixNumber(soft, full, amount);
  const { back, glass, edge } = surface;
  return {
    back: [
      mixColor(back.soft[0], back.full[0], amount),
      mixColor(back.soft[1], back.full[1], amount),
    ],
    backOpacity: surface.backOpacity,
    deep: surface.deep,
    glass: glass.colors,
    glassOpacity: [at(glass.soft[0], glass.full[0]), at(glass.soft[1], glass.full[1])],
    edge: edge.color,
    edgeOpacity: at(edge.soft, edge.full),
    shade: at(0.12, 0.7),
    light: at(0.1, 0.65),
    rimTop: at(0.22, 0.95),
    rimBottom: at(0, 0.5),
    glintOpacity: at(0.12, 0.92),
    glintWidth: at(1.1, 1.4),
    markShadow: at(0, 0.22),
    mark: surface.mark,
    over: surface.over,
    badge: surface.badge,
    frost: surface.frost,
  };
}

export type Look = ReturnType<typeof lookFor>;
