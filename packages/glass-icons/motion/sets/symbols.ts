/// The motions of `src/icons/symbols.ts`.

import { type Table, frames, move, play } from "../kit.ts";
import {
  QUARTER,
  arrive,
  boing,
  cascade,
  draw,
  drawAlong,
  hop,
  jelly,
  lunge,
  performer,
  pop,
  quarter,
  shake,
  spinning,
  stretchX,
  swell,
  thud,
  turnTo,
  twinkle,
  whirl,
} from "../shared.ts";
import { STUCK, stab, twang } from "./core.ts";

/// A dot of three: it jumps, squashed going up and coming down.
function jump(way: "up" | "side") {
  const far = way === "up" ? -4.6 : 4.6;
  const squat = way === "up" ? 0.9 : -0.9;
  const stop = (offset: number, wide: number, tall: number) =>
    way === "up" ? { y: offset, sx: wide, sy: tall } : { x: offset, sx: tall, sy: wide };
  return frames(
    `wave-${way}`,
    ["0%", {}],
    ["20%", stop(squat, 1.34, 0.68)],
    ["50%", stop(far, 0.8, 1.24)],
    ["75%", stop(Math.round(squat * 600) / 1000, 1.26, 0.76)],
    ["100%", {}],
  );
}

const dots = (way: "up" | "side", at: (n: number) => [number, number]) =>
  [4.4, 12, 19.6].map((place, n) =>
    move(`dot-${n + 1}`, play(jump(way), { time: 0.55, delay: n * 0.09 }), { at: at(place) }),
  );

/// One row of the drag handle, stretched away from the other.
function grip(part: string, way: number, x: number) {
  const name = frames(
    `grip-${part}`,
    ["0%", {}],
    ["25%", { x: -1.2 * way, sx: 0.82, sy: 1.08 }],
    ["60%", { x: 2.8 * way, sx: 1.2, sy: 0.92 }],
    ["100%", { x: 1.4 * way }],
  );
  return move(part, play(name, { time: 0.45 }), { at: [x, 12], hold: { x: 1.4 * way } });
}

/// A knob that changes sides, smearing on the way.
function knob(part: string, way: number, at: [number, number]) {
  const name = frames(
    part,
    ["0%", {}],
    ["18%", { x: -way, sx: 0.8, sy: 1.2 }],
    ["55%", { x: 7.9 * way, sx: 1.4, sy: 0.72 }],
    ["78%", { x: 5.5 * way, sx: 0.9, sy: 1.1 }],
    ["100%", { x: 6.4 * way }],
  );
  return move(part, play(name, { time: 0.55 }), { at, hold: { x: 6.4 * way } });
}

/// Add and close: wound back, spun a quarter and left there.
const cross = () =>
  move("cross", play(frames("spin", ...QUARTER), { time: 0.55 }), {
    at: [12, 12],
    hold: { r: 90 },
  });

/// An arrow that flies into what it is aimed at.
const shoot = performer("shoot", 0.65, [
  ["0%", {}],
  ["30%", { x: 3.6, y: -3.6 }],
  ["56%", { x: -2, y: 2, s: 1.12 }],
  ["72%", { x: 0.6, y: -0.6 }],
  ["86%", { x: -0.3, y: 0.3 }],
  ["100%", {}],
]);

const snip = (name: string, way: number) =>
  performer(`snip-${name}`, 0.7, [
    ["0%", {}],
    ["20%", { r: -14 * way }],
    ["40%", { r: 13 * way }],
    ["60%", { r: -9 * way }],
    ["80%", { r: 5 * way }],
    ["100%", {}],
  ]);

const swish = performer("swish", 0.7, [
  ["0%", {}],
  ["22%", { r: -18 }],
  ["52%", { r: 20 }],
  ["76%", { r: -6 }],
  ["100%", {}],
]);

const tip = performer("tip", 0.85, [
  ["0%", {}],
  ["20%", { r: -14 }],
  ["45%", { r: 11 }],
  ["68%", { r: -6 }],
  ["85%", { r: 3 }],
  ["100%", {}],
]);

const ride = performer("ride", 0.8, [
  ["0%", {}],
  ["24%", { r: -17 }],
  ["46%", { r: -13, x: 0.6 }],
  ["68%", { r: 5, x: 0.4 }],
  ["84%", { r: -2 }],
  ["100%", {}],
]);

const clipOn = performer("clip-on", 0.65, [
  ["0%", {}],
  ["24%", { y: -3.4, r: -6 }],
  ["56%", { y: 1.4, r: 3, sy: 0.92 }],
  ["80%", { y: -0.4 }],
  ["100%", {}],
]);

const slideIn = performer("slide-line", 0.5, [
  ["0%", {}],
  ["28%", { x: -2.2, sx: 0.9 }],
  ["62%", { x: 2.2, sx: 1.08 }],
  ["100%", {}],
]);

const popped = (parts: [string, [number, number]][], delay = 0, step = 0.08) =>
  cascade(pop, parts, { delay, step });

export const symbols: Table = {
  // Done marks draw themselves again.
  check: [
    drawAlong("tick", boing("tick", { at: [12, 14], time: 0.3, delay: 0.28 }), { time: 0.32 }),
  ],
  plus: [cross()],
  close: [cross()],
  minus: [stretchX("front")],
  dots: dots("up", (x) => [x, 12]),
  "dots-vertical": dots("side", (y) => [12, y]),
  // Drag handles: the two rows stretch apart.
  "grip-vertical": [grip("left", -1, 8), grip("right", 1, 16)],
  "grip-horizontal": [lunge.up("front"), lunge.down("back")],
  ban: [shake("front")],
  dot: [boing("front")],
  "circle-dot": [swell("ring"), pop("core", { delay: 0.1 })],
  "circle-dashed": [spinning("front", { time: 2.4 })],
  "circle-off": [shake("front")],
  target: [swell("back"), swell("ring", { delay: 0.07 }), pop("core", { delay: 0.16 })],
  "target-arrow": [shoot("front", { at: [11, 13] }), thud("back", { at: [11, 21.2], delay: 0.3 })],
  progress: [whirl("front"), jelly("back", { at: [12, 20.4] })],
  "star-outline": [turnTo(72)("front", { at: [12, 12.6] })],
  "pin-outline": [
    move(["head", "front"], play(stab()), { at: [12, 12], hold: STUCK }),
    move("needle", play(twang(), { time: 0.65 }), { at: [5.6, 18.4] }),
  ],
  link: [lunge.ne("front"), lunge.sw("back")],
  "link-plus": [lunge.ne("front"), lunge.sw("back")],
  unlink: [lunge.ne("front"), lunge.sw("back"), twinkle("spark", { delay: 0.16 })],
  at: [jelly("front", { at: [12, 22.8] }), draw("mark", { delay: 0.05, time: 0.6 })],
  command: [quarter("front")],
  share: [
    draw("back", { delay: 0.06 }),
    ...popped(
      [
        ["node-1", [5.2, 12]],
        ["node-2", [18.6, 4.6]],
        ["node-3", [18.6, 19.4]],
      ],
      0,
      0.14,
    ),
  ],
  "git-compare": [
    draw("back", { delay: 0.06, time: 0.55 }),
    ...popped(
      [
        ["from", [5.6, 5.4]],
        ["to", [18.4, 18.6]],
      ],
      0,
      0.3,
    ),
  ],
  hierarchy: [
    pop("node-1", { at: [12, 5.2] }),
    draw("back", { delay: 0.1 }),
    ...popped(
      [
        ["node-2", [5.8, 18.4]],
        ["node-3", [18.2, 18.4]],
      ],
      0.26,
    ),
  ],
  "binary-tree": [
    draw("branches", { delay: 0.05, time: 0.55 }),
    pop("node-1", { at: [12, 4.6] }),
    pop("node-2", { at: [6.8, 12.4], delay: 0.12 }),
    pop("node-3", { at: [17.4, 12.4], delay: 0.16 }),
    pop("node-4", { at: [3.8, 19.8], delay: 0.26 }),
    pop("node-5", { at: [10.2, 19.8], delay: 0.3 }),
  ],
  schema: [
    draw("back", { delay: 0.06, time: 0.5 }),
    ...popped(
      [
        ["node-1", [6.7, 5.7]],
        ["node-2", [6.7, 18.3]],
        ["node-3", [17.9, 18.3]],
      ],
      0,
      0.14,
    ),
  ],
  topology: [boing("front", { at: [12, 13] }), swell("back", { at: [12, 13], delay: 0.08 })],
  timeline: [
    draw("line", { delay: 0.05, time: 0.5 }),
    hop("point-1", { at: [3.8, 20.4] }),
    hop("point-2", { at: [9.2, 13.2], delay: 0.1 }),
    hop("point-3", { at: [14.8, 17.6], delay: 0.2 }),
    hop("point-4", { at: [20.2, 9.4], delay: 0.3 }),
  ],
  subtask: [
    jelly("parent", { at: [7.7, 9] }),
    draw("back", { delay: 0.05 }),
    arrive.left("child", { at: [16.3, 17.3], delay: 0.16 }),
  ],
  route: [
    pop("start", { at: [5.2, 18.4] }),
    draw("back", { delay: 0.08, time: 0.55 }),
    pop("end", { at: [18.8, 5.6], delay: 0.5 }),
  ],
  // Customize sidebar: the knobs change sides.
  sliders: [knob("knob-a", -1, [15.2, 6.8]), knob("knob-b", 1, [8.8, 17.2])],
  fingerprint: [draw("front", { time: 0.6 }), draw("back", { delay: 0.12, time: 0.55 })],
  // The signal comes in from the dot outwards.
  wifi: popped(
    [
      ["signal", [12, 18.8]],
      ["arc-1", [12, 18.8]],
      ["arc-2", [12, 18.8]],
    ],
    0,
    0.12,
  ),
  "wifi-off": [shake("signal"), shake("arc-1"), shake("arc-2")],
  menu: cascade(slideIn, [["line-1"], ["line-2"], ["line-3"]], { step: 0.07 }),
  scale: [tip(["beam", "back"], { at: [12, 6.2] }), jelly("stand", { at: [12, 20.4] })],
  // Six arms: a sixth of a turn looks like where it began.
  snowflake: [turnTo(60)("front")],
  bike: [ride(["front", "back"], { at: [5.6, 21] })],
  scissors: [
    snip("one", 1)("front", { at: [12.3, 12.2] }),
    snip("two", -1)("back", { at: [12.3, 11.8] }),
  ],
  wand: [
    swish(["tip", "back"], { at: [4, 20] }),
    twinkle("spark-1", { at: [7, 5.2], delay: 0.14 }),
    twinkle("spark-2", { at: [19.4, 3.8], delay: 0.24 }),
    twinkle("spark-3", { at: [19.4, 16.2], delay: 0.34 }),
  ],
  paperclip: [clipOn("front", { at: [14.8, 18] }), jelly("back", { at: [9.3, 22], delay: 0.2 })],
  quote: [hop("quote-1", { at: [7, 18.8] }), hop("quote-2", { at: [17.2, 18.8], delay: 0.12 })],
};
