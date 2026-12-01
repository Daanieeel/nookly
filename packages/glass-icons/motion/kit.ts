/// What a motion is written with: poses, the keyframes made of them, and the rules that tell
/// a part of a drawing what to perform.

/// Where a part stands at one moment. Anything left out is as the drawing has it.
export interface Pose {
  x?: number;
  y?: number;
  /// Degrees clockwise.
  r?: number;
  kx?: number;
  ky?: number;
  sx?: number;
  sy?: number;
  /// Both scales at once.
  s?: number;
  /// A drop that comes after the turn, along the turned part's own upright.
  dy?: number;
  /// Stretched along a diagonal: how wide across it, and how long along it.
  across?: number;
  along?: number;
}

export type Stop = [at: string, pose: Pose];

const SPRING = "var(--glass-spring)";

const REST: Required<Omit<Pose, "s">> = {
  x: 0,
  y: 0,
  r: 0,
  kx: 0,
  ky: 0,
  sx: 1,
  sy: 1,
  dy: 0,
  across: 1,
  along: 1,
};
type Channel = keyof typeof REST;

const UNIT = {
  x: "px",
  y: "px",
  r: "deg",
  kx: "deg",
  ky: "deg",
  sx: "",
  sy: "",
  dy: "px",
  across: "",
  along: "",
} satisfies Record<Channel, string>;

const num = (value: number) => String(Math.round(value * 1000) / 1000);

function filled({ s, ...pose }: Pose): typeof REST {
  const both = s === undefined ? REST : { ...REST, sx: s, sy: s };
  return { ...both, ...pose };
}

/// A value written as where it belongs plus its bounce away from there, which the spring
/// factor scales.
function sprung(value: number, base: number, channel: Channel): string {
  const unit = UNIT[channel];
  const away = Math.round((value - base) * 10000) / 10000;
  if (away === 0) return `${num(base)}${base ? unit : ""}`;
  const term = `${SPRING} * ${num(away)}${unit}`;
  const sum = base ? `${num(base)}${unit} + ${term}` : term;
  const scale = unit === "";
  // A strong spring must not turn a shape inside out.
  if (scale && away <= -0.3 * (Math.abs(base) || 1)) return `max(0.1, ${sum})`;
  return `calc(${sum})`;
}

/// The transform functions the channels in use make up, in the order they apply.
function transform(used: Set<Channel>, value: (channel: Channel) => string): string {
  const out: string[] = [];
  if (used.has("x") && used.has("y")) out.push(`translate(${value("x")}, ${value("y")})`);
  else if (used.has("x")) out.push(`translateX(${value("x")})`);
  else if (used.has("y")) out.push(`translateY(${value("y")})`);
  if (used.has("r")) out.push(`rotate(${value("r")})`);
  if (used.has("dy")) out.push(`translateY(${value("dy")})`);
  if (used.has("kx")) out.push(`skewX(${value("kx")})`);
  if (used.has("ky")) out.push(`skewY(${value("ky")})`);
  if (used.has("sx") && used.has("sy")) out.push(`scale(${value("sx")}, ${value("sy")})`);
  else if (used.has("sx")) out.push(`scaleX(${value("sx")})`);
  else if (used.has("sy")) out.push(`scaleY(${value("sy")})`);
  if (used.has("across") || used.has("along")) {
    out.push(`rotate(45deg) scale(${value("across")}, ${value("along")}) rotate(-45deg)`);
  }
  return out.join(" ");
}

// SAFETY: `REST` is a literal with exactly the channels as its keys.
const CHANNELS = Object.keys(REST) as Channel[];

const channels = (poses: (typeof REST)[]) =>
  new Set(CHANNELS.filter((c) => poses.some((pose) => pose[c] !== REST[c])));

/// Every keyframes block written so far, by name.
export const FRAMES = new Map<string, string>();

const block = (name: string, stops: [string, string[]][]) =>
  `@keyframes glass-${name} {\n${stops
    .map(([at, lines]) => `  ${at} {\n${lines.map((l) => `    ${l};\n`).join("")}  }\n`)
    .join("")}}`;

function define(name: string, text: string): string {
  const before = FRAMES.get(name);
  if (before !== undefined && before !== text) throw new Error(`two motions are called ${name}`);
  FRAMES.set(name, text);
  return name;
}

/// Keyframes written out by hand, for what is no transform.
export const raw = (name: string, stops: [string, string[]][]) => define(name, block(name, stops));

/// A bouncing motion. The first two stops (rest and the wind up) are measured from where it
/// starts, the others from where it ends. All that lies in between is bounce.
export function frames(name: string, ...stops: Stop[]): string {
  const poses = stops.map(([, pose]) => filled(pose));
  const used = channels(poses);
  return raw(
    name,
    stops.map(([at], index) => {
      const base = index <= 1 ? poses[0] : poses[poses.length - 1];
      const value = (c: Channel) => sprung(poses[index][c], base[c], c);
      return [at, [`transform: ${transform(used, value) || "none"}`]];
    }),
  );
}

export interface Timing {
  time?: number;
  delay?: number;
  /// Goes on for as long as the pointer stays.
  loop?: boolean;
  ease?: string;
  /// How often it plays, if not once.
  times?: number;
  fill?: "both";
}

/// One performance of some keyframes, as a value of the `animation` property.
export function play(name: string, timing: Timing = {}): string {
  const { time = 0.6, delay = 0, loop, ease = "ease-in-out", times, fill } = timing;
  const parts = [
    `glass-${name}`,
    `${time}s`,
    ease,
    delay ? `${Math.round(delay * 100) / 100}s` : "",
    loop ? "infinite" : "",
    times ? String(times) : "",
    fill ?? "",
  ];
  return parts.filter(Boolean).join(" ");
}

/// What one or more parts of a drawing do.
export interface Move {
  parts: string[];
  lines: string[];
  /// The element inside the part that the lines are for.
  child?: string;
}

export interface Options {
  /// The point the part turns and grows around.
  at?: [number, number];
  /// The pose the part keeps while the pointer stays.
  hold?: Pose;
}

/// A held pose, grown by `--glass-on` so the part eases back once the pointer leaves.
function held(pose: Pose): string {
  const target = filled(pose);
  const used = channels([target]);
  return transform(used, (c) => {
    const away = num(target[c] - REST[c]) + UNIT[c];
    return REST[c]
      ? `calc(${REST[c]} + var(--glass-on) * ${away})`
      : `calc(var(--glass-on) * ${away})`;
  });
}

export function move(
  parts: string | string[],
  performance: string | string[],
  { at, hold }: Options = {},
): Move {
  const lines: string[] = [];
  if (at) lines.push(`transform-origin: ${at[0]}px ${at[1]}px`);
  if (hold) lines.push(`transform: ${held(hold)}`);
  lines.push(`--glass-play: ${[performance].flat().join(", ")}`);
  return { parts: [parts].flat(), lines };
}

/// The motions of a family of drawings, by the name of each drawing.
export type Table = Record<string, Move[]>;

/// The same motions for each of the drawings named.
export const every = (names: string[], moves: (name: string) => Move[]): Table =>
  Object.fromEntries(names.map((name) => [name, moves(name)]));
