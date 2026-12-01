/// The motions of `src/icons/interface.ts`.

import { type Table, frames, move, play } from "../kit.ts";
import {
  beat,
  boing,
  cascade,
  draw,
  drawAlong,
  hop,
  jelly,
  performer,
  pop,
  quarter,
  shake,
  swell,
  thud,
  turnTo,
  twinkle,
  wink,
  lunge,
} from "../shared.ts";
import { openLid } from "./core.ts";

/// A mark that jumps to be noticed.
const alarm = performer("alarm", 0.65, [
  ["0%", {}],
  ["20%", { y: 0.8, sx: 1.22, sy: 0.78 }],
  ["48%", { y: -2.2, r: -10, sx: 0.86, sy: 1.18 }],
  ["70%", { y: 0.2, r: 8 }],
  ["100%", {}],
]);

const nod = performer("nod", 0.55, [
  ["0%", {}],
  ["25%", { y: -1.8 }],
  ["55%", { y: 1.4, sx: 1.08, sy: 0.9 }],
  ["80%", { y: -0.5 }],
  ["100%", {}],
]);

/// A disc with a sign on it: the disc wobbles and the sign has its say.
const disc = (sign: ReturnType<typeof alarm>) => [jelly("front", { at: [12, 22.2] }), sign];

const funnel = performer("funnel", 0.65, [
  ["0%", {}],
  ["22%", { sx: 1.16, sy: 0.84 }],
  ["48%", { r: -8, sx: 0.86, sy: 1.12 }],
  ["72%", { r: 6, sx: 1.05, sy: 0.96 }],
  ["100%", {}],
]);

/// Hung from one point and set swinging.
const dangle = performer("dangle", 0.8, [
  ["0%", {}],
  ["18%", { r: 20 }],
  ["42%", { r: -14 }],
  ["64%", { r: 9 }],
  ["82%", { r: -4 }],
  ["100%", {}],
]);

const wave = performer("flag", 0.75, [
  ["0%", {}],
  ["22%", { ky: 9, sx: 0.9 }],
  ["46%", { ky: -8, sx: 1.06 }],
  ["70%", { ky: 5, sx: 0.96 }],
  ["100%", {}],
]);

const ring = performer("ring", 0.85, [
  ["0%", {}],
  ["16%", { r: 20 }],
  ["34%", { r: -18 }],
  ["52%", { r: 13 }],
  ["70%", { r: -8 }],
  ["85%", { r: 4 }],
  ["100%", {}],
]);

const clapper = performer("clapper", 0.85, [
  ["0%, 8%", {}],
  ["24%", { x: -3.6 }],
  ["42%", { x: 3.4 }],
  ["60%", { x: -2.4 }],
  ["78%", { x: 1.4 }],
  ["100%", {}],
]);

const zap = performer("zap", 0.55, [
  ["0%", {}],
  ["20%", { y: -3.4, sx: 0.84, sy: 1.14 }],
  ["46%", { y: 1.8, sx: 1.2, sy: 0.84 }],
  ["64%", { x: -1.2, r: -6 }],
  ["80%", { x: 0.9, r: 5 }],
  ["100%", {}],
]);

const shackleHop = performer("shackle", 0.6, [
  ["0%", {}],
  ["30%", { y: -2.8, sy: 1.08 }],
  ["58%", { y: 1.6, sy: 0.9 }],
  ["80%", { y: -0.5 }],
  ["100%", {}],
]);

const shackleOpen = performer("unshackle", 0.7, [
  ["0%", {}],
  ["24%", { y: 0.8 }],
  ["54%", { y: -1.8, r: -26 }],
  ["78%", { r: 6 }],
  ["100%", {}],
]);

const turnKey = performer("key", 0.75, [
  ["0%", {}],
  ["22%", { r: 24 }],
  ["50%", { r: -46, s: 1.08 }],
  ["74%", { r: 12 }],
  ["100%", {}],
]);

const swatchFan = performer("swatch", 0.65, [
  ["0%", {}],
  ["22%", { r: -8 }],
  ["56%", { r: 17 }],
  ["80%", { r: -3 }],
  ["100%", {}],
]);

/// Thrown out from the horn of confetti.
const burst = (name: string, x: number, y: number) =>
  performer(`burst-${name}`, 0.7, [
    ["0%", {}],
    ["20%", { x: -0.4 * x, y: -0.4 * y, s: 0.4 }],
    ["55%", { x, y, s: 1.3 }],
    ["80%", { x: 0.2 * x, y: 0.2 * y, s: 0.94 }],
    ["100%", {}],
  ]);

const recoil = performer("recoil", 0.6, [
  ["0%", {}],
  ["24%", { x: 1.2, y: -1.2, sx: 1.1, sy: 0.92 }],
  ["52%", { x: -2, y: 2, sx: 0.9, sy: 1.08 }],
  ["78%", { x: 0.5, y: -0.5 }],
  ["100%", {}],
]);

const rub = performer("rub", 0.75, [
  ["0%", {}],
  ["18%", { x: -3.4, y: 0.4 }],
  ["38%", { x: 2.6 }],
  ["58%", { x: -2.6, y: 0.4 }],
  ["78%", { x: 1.4 }],
  ["100%", {}],
]);

const stroke = performer("sweep", 0.65, [
  ["0%", {}],
  ["25%", { x: -4 }],
  ["62%", { x: 4, r: 6 }],
  ["84%", { x: -0.8 }],
  ["100%", {}],
]);

/// The line a marker leaves, growing from its start.
const trail = performer("trail", 0.65, [
  ["0%", {}],
  ["25%", { sx: 0.1 }],
  ["70%", { sx: 1.12 }],
  ["100%", {}],
]);

const click = performer("click", 0.6, [
  ["0%", {}],
  ["28%", { x: -2.2, y: 1.4, r: -16, s: 0.92 }],
  ["56%", { x: 1.2, y: -0.8, r: 9, s: 1.1 }],
  ["76%", { r: -3 }],
  ["100%", {}],
]);

export const interfaceIcons: Table = {
  // Done marks draw themselves again.
  "circle-check": [
    jelly("disc", { at: [12, 22.2] }),
    drawAlong("tick", jelly("tick", { at: [12, 22.2] }), { delay: 0.05 }),
  ],
  "circle-alert": disc(alarm("mark", { at: [12, 18.6] })),
  "circle-info": disc(nod("mark", { at: [12, 17.2] })),
  "circle-x": disc(quarter("mark", { at: [12, 12] })),
  "octagon-alert": [shake("front", { at: [12, 22] }), alarm("mark", { at: [12, 18.6] })],
  eye: [wink(["front", "over"], { at: [12, 12] })],
  "eye-off": [shake("front", { at: [12, 12] })],
  filter: [funnel("front", { at: [12, 13] })],
  "filter-off": [shake("front", { at: [12, 13] })],
  tag: [dangle("front", { at: [7.8, 7.8] })],
  "tag-off": [dangle("front", { at: [7.8, 7.8] })],
  category: cascade(pop, [
    ["shape-1", [6.8, 6.8]],
    ["shape-2", [17.7, 6.5]],
    ["shape-4", [18, 17.2]],
    ["shape-3", [6.8, 18]],
  ]),
  // Five points: a fifth of a turn looks like where it began.
  star: [turnTo(72)("front", { at: [12, 12.6] })],
  "star-off": [shake("front", { at: [12, 12.6] })],
  "pin-off": [shake("front", { at: [12, 17] })],
  heart: [beat("front", { at: [12, 13] })],
  flag: [wave("front", { at: [4.4, 12] })],
  bell: [ring("front", { at: [12, 2.4] }), clapper("back")],
  bolt: [zap("front", { at: [12, 22] })],
  bulb: [swell("front", { at: [12, 16.4] }), thud("back", { at: [12, 22.6] })],
  lock: [shackleHop("shackle", { at: [12, 11] }), jelly(["body", "mark"], { at: [12, 22.4] })],
  "lock-open": [
    shackleOpen("shackle", { at: [7.4, 11.4] }),
    jelly(["body", "mark"], { at: [12, 22.4] }),
  ],
  key: [turnKey("front", { at: [7.6, 12] })],
  "shield-check": [thud("front", { at: [12, 22.5] }), draw("mark", { delay: 0.18 })],
  "shield-lock": [thud("front", { at: [12, 22.5] }), pop("mark", { at: [12, 12.4], delay: 0.15 })],
  palette: [
    jelly("front", { at: [12, 22.2] }),
    ...cascade(
      pop,
      [
        ["dab-1", [7.4, 15.6]],
        ["dab-2", [7, 10]],
        ["dab-3", [11.6, 6.6]],
        ["dab-4", [16.8, 8.6]],
      ],
      { step: 0.09 },
    ),
  ],
  swatch: [swatchFan("back", { at: [7, 18] }), jelly(["front", "mark"], { at: [7.2, 22] })],
  sparkles: [twinkle("big", { at: [9.4, 13.2] }), twinkle("small", { at: [18, 5.6], delay: 0.18 })],
  confetti: [
    recoil("cone", { at: [2.4, 21.6] }),
    burst("a", 2.6, 1.2)("bit-1", { at: [19, 15.4], delay: 0.1 }),
    burst("b", -0.6, -2.4)("bit-2", { at: [9.8, 3.4], delay: 0.14 }),
    burst("c", 2, -2)("bit-3", { at: [20.2, 3.8], delay: 0.18 }),
    draw("ribbon", { delay: 0.1 }),
  ],
  trophy: [
    hop("front", { at: [12, 22.4] }),
    performer("handles", 0.6, [
      ["0%, 20%", {}],
      ["52%", { sx: 1.2, sy: 0.9 }],
      ["76%", { sx: 0.95 }],
      ["100%", {}],
    ])("back", { at: [12, 7.6] }),
  ],
  "trash-x": [openLid("back"), jelly(["front", "mark"], { at: [12, 22.6] })],
  eraser: [rub(["front", "mark"], { at: [12, 18] }), trail("back", { at: [22.4, 21] })],
  highlighter: [stroke("front", { at: [12, 18] }), trail("back", { at: [2, 21] })],
  megaphone: [
    recoil("horn", { at: [4, 11] }),
    performer("blare", 0.65, [
      ["0%", {}],
      ["25%", { x: -1.2, sy: 0.4 }],
      ["55%", { x: 1.2, sy: 1.5 }],
      ["78%", { sy: 0.86 }],
      ["100%", {}],
    ])("sound", { at: [21.8, 10.5], delay: 0.1 }),
    jelly("back", { at: [8, 22], delay: 0.08 }),
  ],
  messages: [pop("back", { at: [15.4, 8], delay: 0.14 }), swell("front", { at: [4, 21] })],
  user: [hop("head", { at: [12, 12.4], delay: 0.06 }), jelly("body", { at: [12, 22.4] })],
  "user-minus": [hop("head", { at: [12, 12.4], delay: 0.06 }), jelly("body", { at: [12, 22.4] })],
  "user-circle": disc(nod("mark", { at: [12, 18] })),
  // Shared Spaces: one hops, the other peeks out from behind.
  users: [
    hop("person", { at: [8.8, 22.2] }),
    move(
      "friend",
      play(
        frames(
          "peek",
          ["0%", {}],
          ["28%", { x: -2, y: 0.4, s: 0.92 }],
          ["62%", { x: 3.2, y: -1.6, s: 1.1 }],
          ["100%", { x: 1.6 }],
        ),
        { delay: 0.06 },
      ),
      { at: [18, 20.4], hold: { x: 1.6 } },
    ),
  ],
  smile: [
    jelly("front", { at: [12, 22.2] }),
    wink("eyes", { at: [12, 9.4], delay: 0.1 }),
    boing("mouth", { at: [12, 16], delay: 0.15 }),
  ],
  robot: [
    jelly("front", { at: [12, 21.8] }),
    dangle("antenna", { at: [12, 6.8] }),
    pop("ears", { at: [12, 14.1], delay: 0.1 }),
    wink("eyes", { at: [12, 12.2], delay: 0.18 }),
    boing("mouth", { at: [12, 17.4], delay: 0.2 }),
  ],
  puzzle: [click("front", { at: [12, 14] })],
  presentation: [
    jelly("front", { at: [12, 16.6] }),
    draw("mark", { delay: 0.08, time: 0.4 }),
    jelly("back", { at: [12, 15], delay: 0.08 }),
  ],
  "line-chart": [jelly("front", { at: [12, 21.6] }), draw("mark", { delay: 0.08, time: 0.4 })],
  // Off it goes, and a new one flies in.
  "paper-plane": [lunge.ne("plane")],
};
