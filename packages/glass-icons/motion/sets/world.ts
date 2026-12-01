/// The motions of `src/icons/world.ts`.

import { type Table, move, play, raw } from "../kit.ts";
import {
  boing,
  buzz,
  cascade,
  hop,
  jelly,
  performer,
  pop,
  quarter,
  shake,
  steam,
  swell,
  thud,
  turnTo,
  whirl,
} from "../shared.ts";

/// Meridians that turn over, so the globe seems to spin.
const globe = performer("globe", 0.8, [
  ["0%", {}],
  ["30%", { sx: 0.1 }],
  ["50%", { sx: -1 }],
  ["72%", { sx: 0.1 }],
  ["100%", {}],
]);

const pinDrop = performer("pin-drop", 0.7, [
  ["0%", {}],
  ["26%", { y: -5, sx: 0.88, sy: 1.12 }],
  ["54%", { y: 0.6, sx: 1.2, sy: 0.78 }],
  ["74%", { y: -1.6, sx: 0.95, sy: 1.06 }],
  ["100%", {}],
]);

const door = performer("door", 0.75, [
  ["0%", {}],
  ["35%", { sx: 0.2 }],
  ["65%", { sx: 0.35 }],
  ["100%", {}],
]);

const swing = performer("carry", 0.75, [
  ["0%", {}],
  ["20%", { r: 15 }],
  ["46%", { r: -11 }],
  ["70%", { r: 6 }],
  ["100%", {}],
]);

const takeOff = performer("take-off", 0.8, [
  ["0%", {}],
  ["22%", { y: 2.6, s: 0.9 }],
  ["52%", { y: -5, sx: 0.84, sy: 1.16 }],
  ["76%", { y: 1, r: -6 }],
  ["100%", {}],
]);

const lift = performer("lift-off", 0.8, [
  ["0%", {}],
  ["14%", { x: -0.8, y: 1.4 }],
  ["26%", { x: 0.8, y: 1.6, sx: 1.12, sy: 0.88 }],
  ["60%", { y: -4.4, sx: 0.88, sy: 1.14 }],
  ["82%", { y: 0.8 }],
  ["100%", {}],
]);

/// A flame that dances for as long as the pointer stays.
function flicker(part: string, at: [number, number], { delay = 0, name = "flicker" } = {}) {
  const pose = (sx: number, sy: number, skew: number) =>
    `transform: skewX(calc(var(--glass-spring) * ${skew}deg)) scale(calc(1 + var(--glass-spring) * ${sx}), calc(1 + var(--glass-spring) * ${sy}))`;
  raw(name, [
    ["0%, 100%", [pose(0, 0, 0)]],
    ["22%", [pose(-0.1, 0.18, -7)]],
    ["46%", [pose(0.1, -0.12, 5)]],
    ["72%", [pose(-0.06, 0.1, -4)]],
  ]);
  return move(part, play(name, { time: 0.6, delay, loop: true }), { at });
}

const rock = performer("sway", 0.85, [
  ["0%", {}],
  ["20%", { r: -15 }],
  ["46%", { r: 13 }],
  ["70%", { r: -6 }],
  ["86%", { r: 2 }],
  ["100%", {}],
]);

const unfurl = performer("unfurl", 0.6, [
  ["0%", {}],
  ["26%", { s: 0.55 }],
  ["60%", { s: 1.2 }],
  ["82%", { s: 0.94 }],
  ["100%", {}],
]);

const puff = performer("puff", 0.65, [
  ["0%", {}],
  ["26%", { sx: 0.92, sy: 0.82 }],
  ["58%", { sx: 1.1, sy: 1.14 }],
  ["80%", { sx: 0.97, sy: 0.96 }],
  ["100%", {}],
]);

const pour = performer("pour", 0.75, [
  ["0%", {}],
  ["28%", { r: 6 }],
  ["58%", { r: -14 }],
  ["80%", { r: 4 }],
  ["100%", {}],
]);

const jiggle = performer("yolk", 0.65, [
  ["0%", {}],
  ["20%", { x: -1.4, sx: 1.1, sy: 0.9 }],
  ["42%", { x: 1.4, sx: 0.92, sy: 1.1 }],
  ["64%", { x: -0.8, sx: 1.04, sy: 0.97 }],
  ["84%", { x: 0.4 }],
  ["100%", {}],
]);

const wag = performer("wag", 0.65, [
  ["0%", {}],
  ["20%", { r: 20 }],
  ["40%", { r: -18 }],
  ["60%", { r: 14 }],
  ["80%", { r: -8 }],
  ["100%", {}],
]);

const swim = performer("swim", 0.65, [
  ["0%", {}],
  ["28%", { x: -1.4, sy: 1.06 }],
  ["64%", { x: 1.8, sy: 0.94 }],
  ["100%", {}],
]);

const flap = performer("ears", 0.6, [
  ["0%", {}],
  ["24%", { sy: 0.62 }],
  ["52%", { sy: 1.28 }],
  ["76%", { sy: 0.9 }],
  ["100%", {}],
]);

const flip = performer("flip", 0.75, [
  ["0%", {}],
  ["22%", { y: 1, sy: 0.82 }],
  ["52%", { y: -3.4, sy: -0.7 }],
  ["76%", { y: 0.6, sy: 1.1 }],
  ["100%", {}],
]);

export const world: Table = {
  world: [jelly("front", { at: [12, 22.2] }), globe("mark", { at: [12, 12] })],
  "map-pin": [pinDrop("front", { at: [12, 23] })],
  home: [jelly("front", { at: [12, 22] }), door("mark", { at: [9.2, 18] })],
  briefcase: [swing(["front", "mark"], { at: [12, 3.4] })],
  plane: [takeOff("front", { at: [12, 12] })],
  rocket: [
    lift(["front", "fins"], { at: [12, 18] }),
    flicker("flame", [12, 17], { name: "thrust" }),
  ],
  sun: [whirl("rays"), swell("disc", { delay: 0.08 })],
  moon: [rock("front", { at: [12, 12] })],
  flame: [flicker("front", [12, 22.6]), flicker("mark", [12, 20.2], { delay: 0.2 })],
  leaf: [rock(["front", "mark"], { at: [3.2, 21] })],
  plant: [
    unfurl("leaf-left", { at: [11, 12.2] }),
    unfurl("leaf-right", { at: [13, 12.2], delay: 0.1 }),
    jelly("back", { at: [12, 22.6] }),
  ],
  seedling: [unfurl("front", { at: [12, 20] }), thud("back", { at: [12, 22.6] })],
  // Five petals: a fifth of a turn looks like where it began.
  flower: [turnTo(72)("front", { at: [12, 9.6] }), rock("back", { at: [12, 22] })],
  apple: [rock("front", { at: [12, 22] }), buzz("back", { at: [12, 6.4] })],
  cake: [
    jelly(["front", "mark"], { at: [12, 22.4] }),
    flicker("flame", [12, 5.4], { name: "candle" }),
  ],
  bread: [puff(["front", "mark"], { at: [12, 21] })],
  beer: [pour(["front", "mark"], { at: [10, 22.4] }), hop("back", { at: [10.4, 8], delay: 0.1 })],
  coffee: [jelly("front", { at: [10, 22] }), steam("back", { at: [10, 5.8] })],
  soup: [jelly("front", { at: [12, 22.4] }), steam("back", { at: [11.5, 6.6] })],
  salad: [jelly("front", { at: [12, 22.2] }), hop("back", { at: [12, 13], delay: 0.08 })],
  "fried-egg": [jelly("front", { at: [12, 22] }), jiggle("over", { at: [12, 12.4] })],
  fish: [wag("tail", { at: [8, 12] }), swim(["body", "mark"], { at: [14, 12] })],
  pig: [
    flap("back", { at: [12, 8] }),
    jelly("front", { at: [12, 22.4] }),
    boing(["snout", "over"], { at: [12, 15.9], delay: 0.12 }),
    pop("eyes", { at: [12, 9.8], delay: 0.2 }),
  ],
  pepper: [rock("front", { at: [8, 18] }), buzz("back", { at: [13.6, 7.6] })],
  "chef-hat": [puff(["front", "mark"], { at: [12, 22] })],
  football: [jelly("front", { at: [12, 22.2] }), quarter("mark", { at: [12, 12] })],
  paw: [
    thud("pad", { at: [12, 22] }),
    ...cascade(
      pop,
      [
        ["toe-1", [4.2, 10.4]],
        ["toe-2", [8.8, 5]],
        ["toe-3", [15.2, 5]],
        ["toe-4", [19.8, 10.4]],
      ],
      { delay: 0.12 },
    ),
  ],
  drumstick: [shake(["front", "back"], { at: [3.8, 20.2] })],
  steak: [flip("front", { at: [12, 10.4] }), thud("back", { at: [12, 21.4], delay: 0.4 })],
  // The bag hops, and its handle follows.
  backpack: [hop("bag", { at: [12, 22.4] }), jelly("loop", { at: [12, 6], delay: 0.1 })],
};
