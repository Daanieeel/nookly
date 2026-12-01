/// The performances many drawings share. One is made on first use, so only what a table asks
/// for ends up in the stylesheet.

import { type Move, type Pose, type Timing, frames, move, play, raw } from "./kit.ts";

type At = [number, number];

interface Extra extends Timing {
  at?: At;
}

/// A bouncing performance as a move: `frames` builds the keyframes the first time.
export const performer =
  (name: string, time: number, stops: [string, Pose][]) =>
  (parts: string | string[], { at, ...timing }: Extra = {}): Move =>
    move(parts, play(frames(name, ...stops), { time, ...timing }), { at });

const JELLY: [string, Pose][] = [
  ["0%", {}],
  ["22%", { sx: 1.14, sy: 0.84 }],
  ["48%", { sx: 0.9, sy: 1.13 }],
  ["70%", { sx: 1.05, sy: 0.96 }],
  ["86%", { sx: 0.98, sy: 1.02 }],
  ["100%", {}],
];

/// Squashed and stretched like jelly.
export const jelly = performer("jelly", 0.6, JELLY);

/// A short swell.
export const boing = performer("boing", 0.5, [
  ["0%", {}],
  ["35%", { sx: 1.28, sy: 0.9 }],
  ["65%", { sx: 0.93, sy: 1.1 }],
  ["100%", {}],
]);

/// Shrunk, popped out and settled.
export const pop = performer("pop", 0.5, [
  ["0%", {}],
  ["28%", { s: 0.25 }],
  ["60%", { s: 1.42 }],
  ["80%", { s: 0.9 }],
  ["100%", {}],
]);

/// A gentler pop, for a big part that would leave the picture otherwise.
export const swell = performer("swell", 0.55, [
  ["0%", {}],
  ["25%", { s: 0.84 }],
  ["58%", { s: 1.14 }],
  ["80%", { s: 0.96 }],
  ["100%", {}],
]);

/// One after another, each a beat behind the last.
export const cascade = (
  each: (parts: string | string[], extra?: Extra) => Move,
  parts: [string, At?][],
  { step = 0.08, delay = 0, ...extra }: Extra & { step?: number } = {},
): Move[] =>
  parts.map(([part, at], index) => each(part, { ...extra, at, delay: delay + index * step }));

export const hop = performer("hop", 0.6, [
  ["0%", {}],
  ["20%", { y: 0.5, sx: 1.14, sy: 0.85 }],
  ["50%", { y: -3, sx: 0.9, sy: 1.13 }],
  ["74%", { y: 0.4, sx: 1.1, sy: 0.9 }],
  ["100%", {}],
]);

/// Takes a hit from above.
export const thud = performer("thud", 0.55, [
  ["0%", {}],
  ["30%", { y: 1.2, sx: 1.16, sy: 0.8 }],
  ["62%", { y: -0.6, sx: 0.95, sy: 1.08 }],
  ["100%", {}],
]);

/// Shaken from side to side by a turn.
export const shake = performer("shake", 0.6, [
  ["0%", {}],
  ["15%", { r: -13 }],
  ["35%", { r: 11 }],
  ["55%", { r: -8 }],
  ["75%", { r: 4 }],
  ["100%", {}],
]);

/// A quick shiver, for something that rings or buzzes.
export const buzz = performer("buzz", 0.55, [
  ["0%", {}],
  ["14%", { x: -1.4, r: -9 }],
  ["28%", { x: 1.4, r: 9 }],
  ["42%", { x: -1.2, r: -8 }],
  ["56%", { x: 1, r: 7 }],
  ["74%", { x: -0.5, r: -3 }],
  ["100%", {}],
]);

/// Pulls back, dashes the way it points and comes home.
const lunger = (name: string, x: number, y: number) =>
  performer(`lunge-${name}`, 0.55, [
    ["0%", {}],
    ["25%", { x: -2 * x, y: -2 * y, sx: x && !y ? 0.8 : 1, sy: y && !x ? 0.8 : 1 }],
    ["58%", { x: 3.2 * x, y: 3.2 * y, sx: x && !y ? 1.24 : 1, sy: y && !x ? 1.24 : 1 }],
    ["80%", { x: -0.8 * x, y: -0.8 * y }],
    ["100%", {}],
  ]);

export const lunge = {
  left: lunger("left", -1, 0),
  right: lunger("right", 1, 0),
  up: lunger("up", 0, -1),
  down: lunger("down", 0, 1),
  ne: lunger("ne", 0.75, -0.75),
  nw: lunger("nw", -0.75, -0.75),
  se: lunger("se", 0.75, 0.75),
  sw: lunger("sw", -0.75, 0.75),
};

/// Slides in from a side and bumps into its place.
const arriver = (name: string, x: number, y: number) =>
  performer(`arrive-${name}`, 0.55, [
    ["0%", {}],
    ["24%", { x: 5 * x, y: 5 * y, s: 0.6 }],
    ["60%", { x: -1.8 * x, y: -1.8 * y, s: 1.16 }],
    ["82%", { x: 0.6 * x, y: 0.6 * y, s: 0.96 }],
    ["100%", {}],
  ]);

export const arrive = {
  left: arriver("left", -1, 0),
  right: arriver("right", 1, 0),
  up: arriver("up", 0, -1),
  down: arriver("down", 0, 1),
};

/// Drops in from above and lands flat.
export const fall = performer("fall", 0.6, [
  ["0%", {}],
  ["22%", { y: -3.4, sx: 0.84, sy: 1.18 }],
  ["55%", { y: 3.2, sx: 1.24, sy: 0.74 }],
  ["78%", { y: -1.2, sx: 0.96, sy: 1.05 }],
  ["100%", {}],
]);

/// Shoots up and drops back.
export const rise = performer("rise", 0.6, [
  ["0%", {}],
  ["22%", { y: 2.4, sx: 1.2, sy: 0.78 }],
  ["55%", { y: -4, sx: 0.82, sy: 1.2 }],
  ["78%", { y: 1.2, sx: 1.08, sy: 0.92 }],
  ["100%", {}],
]);

export const stretchX = performer("stretch-x", 0.55, [
  ["0%", {}],
  ["25%", { sx: 0.7, sy: 1.12 }],
  ["58%", { sx: 1.22, sy: 0.86 }],
  ["80%", { sx: 0.95, sy: 1.04 }],
  ["100%", {}],
]);

export const stretchY = performer("stretch-y", 0.55, [
  ["0%", {}],
  ["25%", { sx: 1.12, sy: 0.7 }],
  ["58%", { sx: 0.86, sy: 1.22 }],
  ["80%", { sx: 1.04, sy: 0.95 }],
  ["100%", {}],
]);

/// Squashed flat from where it stands and sprung back up.
export const grow = performer("grow", 0.55, [
  ["0%", {}],
  ["25%", { sx: 1.32, sy: 0.28 }],
  ["60%", { sx: 0.8, sy: 1.24 }],
  ["80%", { sx: 1.1, sy: 0.92 }],
  ["100%", {}],
]);

/// Wound back, spun a quarter turn and overshot. For pictures that look the same after it.
export const QUARTER: [string, Pose][] = [
  ["0%", {}],
  ["22%", { r: -24, s: 0.76 }],
  ["62%", { r: 112, s: 1.24 }],
  ["82%", { r: 83, s: 0.94 }],
  ["100%", { r: 90 }],
];
export const quarter = performer("spin", 0.55, QUARTER);

/// Once all the way round, clockwise or back.
const turner = (name: string, way: number) =>
  performer(name, 0.75, [
    ["0%", {}],
    ["18%", { r: -45 * way }],
    ["70%", { r: 395 * way }],
    ["86%", { r: 348 * way }],
    ["100%", { r: 360 * way }],
  ]);
export const whirl = turner("whirl", 1);
export const unwhirl = turner("unwhirl", -1);

/// A turn to the next place where the picture looks as it did: `step` degrees on.
export const turnTo = (step: number) =>
  performer(`turn-${step}`, 0.65, [
    ["0%", {}],
    ["22%", { r: -step * 0.25, s: 0.82 }],
    ["62%", { r: step * 1.22, s: 1.16 }],
    ["82%", { r: step * 0.94, s: 0.96 }],
    ["100%", { r: step }],
  ]);

/// Goes round and round for as long as the pointer stays.
export const spinning = (
  parts: string | string[],
  { at, time = 1 }: { at?: At; time?: number } = {},
): Move => {
  const name = raw("round", [
    ["from", ["transform: rotate(0deg)"]],
    ["to", ["transform: rotate(360deg)"]],
  ]);
  return move(parts, play(name, { time, ease: "linear", loop: true }), { at });
};

export const twinkle = performer("twinkle", 0.65, [
  ["0%", {}],
  ["25%", { r: -30, s: 0.35 }],
  ["60%", { r: 35, s: 1.35 }],
  ["80%", { r: -8, s: 0.92 }],
  ["100%", {}],
]);

/// A line writing itself.
export const draw = (
  parts: string | string[],
  { delay = 0, time = 0.32 }: { delay?: number; time?: number } = {},
): Move => {
  const name = raw("draw", [
    ["from", ["stroke-dasharray: 1 2", "stroke-dashoffset: 1.05"]],
    ["to", ["stroke-dasharray: 1 2", "stroke-dashoffset: 0"]],
  ]);
  return move(parts, play(name, { time, delay, fill: "both" }));
};

/// A line writing itself while the part also performs something else.
export const drawAlong = (
  parts: string,
  other: Move,
  { delay = 0, time = 0.3 }: { delay?: number; time?: number } = {},
): Move => {
  const written = draw(parts, { delay, time });
  const performance = (m: Move) =>
    m.lines.find((line) => line.startsWith("--glass-play: "))?.slice("--glass-play: ".length) ?? "";
  const rest = other.lines.filter((line) => !line.startsWith("--glass-play: "));
  return {
    parts: [parts],
    lines: [...rest, `--glass-play: ${performance(written)}, ${performance(other)}`],
  };
};

/// Blinks on and off.
export const blink = (parts: string, { delay = 0.1 }: { delay?: number } = {}): Move => {
  const name = raw("blink", [
    ["0%, 50%, 100%", ["opacity: 1"]],
    ["25%, 75%", ["opacity: 0"]],
  ]);
  return move(parts, play(name, { time: 0.8, ease: "steps(1)", delay, times: 2 }));
};

/// Shut and open, the way an eye does.
export const wink = performer("wink", 0.6, [
  ["0%", {}],
  ["25%", { sx: 1.2, sy: 0.12 }],
  ["50%", { sx: 0.9, sy: 1.3 }],
  ["75%", { sy: 0.9 }],
  ["100%", {}],
]);

/// Two quick beats.
export const beat = performer("beat", 0.75, [
  ["0%", {}],
  ["14%", { s: 1.24 }],
  ["28%", { s: 0.92 }],
  ["46%", { s: 1.2 }],
  ["66%", { s: 0.96 }],
  ["100%", {}],
]);

/// Smoke that climbs and fades for as long as the pointer stays.
export const steam = (parts: string, { at, delay = 0 }: { at: At; delay?: number }): Move => {
  const size = (x: number, y: number) =>
    `scale(calc(1 + var(--glass-spring) * ${x}), calc(1 + var(--glass-spring) * ${y}))`;
  const name = raw("steam", [
    ["0%", ["opacity: 0", `transform: translateY(2px) ${size(-0.2, -0.45)}`]],
    ["30%", ["opacity: 1"]],
    ["100%", ["opacity: 0", `transform: translateY(-3.6px) ${size(0.2, 0.3)}`]],
  ]);
  return move(parts, play(name, { time: 1.1, ease: "ease-out", delay, loop: true }), { at });
};

/// A pen at work, bending as it goes.
export const scribble = performer("scribble", 0.75, [
  ["0%", {}],
  ["16%", { r: -17, kx: 11 }],
  ["36%", { x: 1.6, r: 10, kx: -10 }],
  ["56%", { x: 0.4, r: -12, kx: 7 }],
  ["76%", { x: 1, r: 6, kx: -4 }],
  ["100%", {}],
]);
