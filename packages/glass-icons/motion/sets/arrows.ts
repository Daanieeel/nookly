/// The motions of `src/icons/arrows.ts`.

import { type Table, frames, move, play } from "../kit.ts";
import {
  fall,
  jelly,
  lunge,
  performer,
  rise,
  spinning,
  stretchX,
  thud,
  turnTo,
  unwhirl,
  whirl,
} from "../shared.ts";

/// A chevron that dashes its way and stays a step on, as one that opens something does.
function dash(way: "left" | "right", rest: number) {
  const x = way === "right" ? 1 : -1;
  return frames(
    `dash-${way}`,
    ["0%", {}],
    ["25%", { x: -2.2 * x, sx: 0.74, sy: 1.16 }],
    ["60%", { x: 3.6 * x, sx: 1.38, sy: 0.78 }],
    ["82%", { x: 0.8 * x, sx: 0.94, sy: 1.05 }],
    ["100%", { x: rest }],
  );
}

export const dashed = (part: string, way: "left" | "right", at: [number, number]) => {
  const rest = way === "right" ? 1.6 : -1.4;
  return move(part, play(dash(way, rest), { time: 0.5 }), { at, hold: { x: rest } });
};

/// An arrow that hooks back before it goes.
const hook = (name: string, way: number) =>
  performer(`hook-${name}`, 0.6, [
    ["0%", {}],
    ["24%", { x: -1.4 * way, r: -16 * way, s: 0.9 }],
    ["60%", { x: 2.4 * way, r: 14 * way, s: 1.12 }],
    ["82%", { x: -0.5 * way, r: -4 * way }],
    ["100%", {}],
  ]);

const bar = performer("bar", 0.55, [
  ["0%, 35%", {}],
  ["55%", { sx: 1.35, sy: 0.88 }],
  ["75%", { sx: 0.85, sy: 1.06 }],
  ["100%", {}],
]);

const rewound = performer("rewind", 0.7, [
  ["0%", {}],
  ["22%", { r: 28 }],
  ["66%", { r: -42, s: 1.08 }],
  ["84%", { r: 10 }],
  ["100%", {}],
]);

export const arrows: Table = {
  "arrow-line-up": [lunge.up("front")],
  "arrow-line-down": [lunge.down("front")],
  "arrow-line-left": [lunge.left("front")],
  "arrow-line-right": [lunge.right("front")],
  "arrow-up-right": [lunge.ne("front")],
  "arrow-back-up": [hook("back", -1)("front", { at: [14, 14] })],
  "arrow-forward-up": [hook("forward", 1)("front", { at: [10, 14] })],
  "arrow-bar-to-left": [lunge.left("front"), bar("back", { at: [4, 12] })],
  "arrow-bar-to-right": [lunge.right("front"), bar("back", { at: [20, 12] })],
  "arrow-autofit-width": [
    lunge.left("left"),
    lunge.right("right"),
    stretchX("shaft", { at: [12, 17] }),
    stretchX("back", { at: [12, 6.4], delay: 0.1 }),
  ],
  "arrows-diff": [lunge.right("top"), lunge.left("bottom", { delay: 0.08 })],
  "arrows-maximize": [lunge.ne("ne"), lunge.sw("sw")],
  "arrows-minimize": [lunge.sw("ne"), lunge.ne("sw")],
  "chevron-up": [lunge.up("front")],
  "chevron-down": [lunge.down("front")],
  "chevron-left": [lunge.left("front")],
  "chevron-right": [dashed("tip", "right", [12, 12])],
  selector: [lunge.up("up"), lunge.down("down")],
  "caret-down": [lunge.down("front")],
  "caret-right": [lunge.right("front")],
  play: [lunge.right("front")],
  // The two bars take turns jumping.
  pause: [thud("left", { at: [7.3, 20.6] }), thud("right", { at: [16.7, 20.6], delay: 0.12 })],
  refresh: [whirl("front")],
  // The same picture after half a turn.
  repeat: [turnTo(180)("front")],
  "repeat-off": [jelly("front")],
  restore: [unwhirl("front", { at: [12.2, 12] }), jelly("back", { at: [12.2, 12], delay: 0.1 })],
  history: [
    rewound("arrow", { at: [12.2, 12] }),
    unwhirl("hands", { at: [12.4, 12.4] }),
    jelly("back", { at: [12.2, 12], delay: 0.1 }),
  ],
  loader: [spinning("front", { time: 0.8 })],
  // Updates: the arrow drops into the tray.
  download: [
    fall("arrow", { at: [12, 16.4] }),
    jelly("tray", { at: [12, 20.6], time: 0.5, delay: 0.25 }),
  ],
  upload: [
    rise("front", { at: [12, 15] }),
    jelly("back", { at: [12, 20.6], time: 0.5, delay: 0.1 }),
  ],
  logout: [lunge.right("front"), bar("back", { at: [7.7, 12] })],
  "external-link": [lunge.ne("front"), jelly("back", { at: [10.3, 22], delay: 0.12 })],
};
