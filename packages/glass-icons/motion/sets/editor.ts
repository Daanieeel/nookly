/// The motions of `src/icons/editor.ts`.

import { type Table, every } from "../kit.ts";
import {
  arrive,
  boing,
  cascade,
  draw,
  hop,
  jelly,
  lunge,
  performer,
  pop,
  quarter,
  shake,
  stretchX,
  stretchY,
  thud,
  turnTo,
  scribble,
} from "../shared.ts";
import { dashed } from "./arrows.ts";

const lean = performer("lean", 0.65, [
  ["0%", {}],
  ["22%", { kx: 10 }],
  ["52%", { kx: -16 }],
  ["76%", { kx: 6 }],
  ["100%", {}],
]);

const wiggle = performer("wiggle", 0.65, [
  ["0%", {}],
  ["18%", { x: -1.8 }],
  ["40%", { x: 1.8 }],
  ["62%", { x: -1.1 }],
  ["82%", { x: 0.5 }],
  ["100%", {}],
]);

/// Pulled apart from the middle, and let go again.
const widen = performer("widen", 0.55, [
  ["0%", {}],
  ["24%", { s: 0.82 }],
  ["58%", { s: 1.18 }],
  ["80%", { s: 0.96 }],
  ["100%", {}],
]);

/// Drawn in towards the middle.
const gather = performer("gather", 0.55, [
  ["0%", {}],
  ["24%", { s: 1.14 }],
  ["58%", { s: 0.78 }],
  ["80%", { s: 1.05 }],
  ["100%", {}],
]);

const zoom = (name: string, size: number) =>
  performer(`zoom-${name}`, 0.65, [
    ["0%", {}],
    ["22%", { s: 2 - size, r: -6 }],
    ["58%", { s: size, r: 5 }],
    ["80%", { s: 1 + (1 - size) * 0.25 }],
    ["100%", {}],
  ]);

const tumble = performer("tumble", 0.55, [
  ["0%", {}],
  ["25%", { r: -10, s: 0.85 }],
  ["58%", { r: 16, s: 1.15 }],
  ["80%", { r: -4 }],
  ["100%", {}],
]);

const drop = performer("drop-column", 0.6, [
  ["0%", {}],
  ["24%", { sy: 0.55 }],
  ["58%", { sy: 1.12 }],
  ["80%", { sy: 0.94 }],
  ["100%", {}],
]);

const squeeze = performer("squeeze", 0.5, [
  ["0%", {}],
  ["25%", { sx: 1.18 }],
  ["60%", { sx: 0.78 }],
  ["80%", { sx: 1.07 }],
  ["100%", {}],
]);

/// The window's column squeezes, and its arrow, if any, dashes.
const side = (column: [number, number], way?: "left" | "right", x = 0) => [
  squeeze("column", { at: column }),
  ...(way ? [dashed("arrow", way, [x, 12])] : []),
];

export const editor: Table = {
  bold: [stretchX("front", { at: [12, 19] })],
  italic: [lean("front", { at: [8, 19.2] })],
  strikethrough: [draw("front", { delay: 0.15, time: 0.35 }), wiggle("back")],
  heading: [jelly("front", { at: [12, 19.2] })],
  ...every(
    [1, 2, 3, 4, 5, 6].map((level) => `heading-${level}`),
    () => [jelly("letter", { at: [6.8, 18] }), hop("digit", { at: [18, 18], delay: 0.1 })],
  ),
  "letter-case": [hop("front", { at: [8, 18.6] }), hop("back", { at: [18, 18.6], delay: 0.12 })],
  "text-size": [
    performer("louder", 0.6, [
      ["0%", {}],
      ["25%", { s: 0.82 }],
      ["58%", { s: 1.18 }],
      ["80%", { s: 0.97 }],
      ["100%", {}],
    ])("front", { at: [8.5, 19] }),
    gather("back", { at: [17.6, 19], delay: 0.05 }),
  ],
  spellcheck: [draw("front", { delay: 0.1 }), jelly("back", { at: [8.4, 14] })],
  list: [
    ...cascade(pop, [
      ["bullet-1", [4.4, 6]],
      ["bullet-2", [4.4, 12]],
      ["bullet-3", [4.4, 18]],
    ]),
    draw("back", { delay: 0.08, time: 0.5 }),
  ],
  "list-checks": [draw("front", { time: 0.5 }), draw("back", { delay: 0.12, time: 0.5 })],
  "list-numbers": [draw("front", { time: 0.5 }), draw("back", { delay: 0.12, time: 0.5 })],
  "list-details": [
    ...cascade(
      pop,
      [
        ["box-1", [6.4, 6.8]],
        ["box-2", [6.4, 17.2]],
      ],
      { step: 0.14 },
    ),
    draw("back", { delay: 0.1, time: 0.55 }),
  ],
  code: [widen("front"), tumble("back", { delay: 0.08 })],
  number: [lean("front", { at: [12, 20] })],
  sum: [stretchY("front", { at: [12, 19.2] })],
  function: [tumble("front", { at: [9, 12] }), quarter("back", { at: [17.8, 17.1] })],
  "math-symbols": [boing("front", { at: [6.6, 12] }), draw("back", { delay: 0.1, time: 0.45 })],
  "math-fraction": [lunge.up("top"), lunge.down("bottom"), stretchX("front", { at: [12, 12] })],
  regex: [turnTo(180)("front", { at: [16.4, 8.6] }), hop("back", { at: [6.8, 21.4], delay: 0.1 })],
  replace: [
    pop("back", { at: [6.2, 6.2] }),
    lunge.down("arrow", { delay: 0.1 }),
    pop("target", { at: [17, 17], delay: 0.22 }),
  ],
  transform: [widen("front"), turnTo(90)("back")],
  "select-all": [gather("back"), pop("front", { delay: 0.12 })],
  "zoom-in": [zoom("in", 1.22)(["back", "front", "mark"], { at: [10, 10] })],
  "zoom-out": [zoom("out", 0.76)(["back", "front", "mark"], { at: [10, 10] })],
  maximize: [widen("front"), gather("back")],
  separator: [lunge.up("up"), lunge.down("down"), stretchX("line", { at: [12, 12] })],
  rectangle: [stretchX("front")],
  "rectangle-tall": [stretchY("front")],
  "sidebar-left": side([2, 12]),
  "sidebar-right": side([22, 12]),
  "sidebar-left-collapse": side([2, 12], "left", 16),
  "sidebar-left-expand": side([2, 12], "right", 16.2),
  "sidebar-right-collapse": side([22, 12], "right", 8),
  "sidebar-right-expand": side([22, 12], "left", 7.8),
  table: [hop("front", { at: [12, 8.8] }), jelly("back", { at: [12, 21.6], delay: 0.1 })],
  "table-off": [shake("front"), shake("back")],
  "table-row": [wiggle("front"), jelly("back", { at: [12, 12], delay: 0.08 })],
  grid: [
    pop("tile-1", { at: [6.7, 6.7] }),
    pop("tile-2", { at: [17.3, 6.7], delay: 0.08 }),
    pop("tile-3", { at: [17.3, 17.3], delay: 0.16 }),
    pop("tile-4", { at: [6.7, 17.3], delay: 0.24 }),
  ],
  "grid-plus": [
    pop("tile-1", { at: [6.7, 6.7] }),
    pop("tile-2", { at: [17.3, 6.7], delay: 0.08 }),
    quarter("plus", { at: [17.3, 17.3] }),
    pop("tile-4", { at: [6.7, 17.3], delay: 0.16 }),
  ],
  rows: [thud("front", { at: [12, 11.2] }), lunge.down("back", { delay: 0.12 })],
  kanban: [
    drop("column-1", { at: [4.9, 2.6] }),
    drop("column-2", { at: [12, 2.6], delay: 0.08 }),
    drop("column-3", { at: [19.1, 2.6], delay: 0.16 }),
  ],
  "column-insert-left": [arrive.left("front", { at: [6, 12] }), jelly("back", { delay: 0.18 })],
  "column-insert-right": [arrive.right("front", { at: [18, 12] }), jelly("back", { delay: 0.18 })],
  "column-remove": [quarter("front", { at: [17.6, 12] }), jelly("back", { at: [6.6, 21.4] })],
  "row-insert-top": [arrive.up("front", { at: [12, 6] }), jelly("back", { delay: 0.18 })],
  "row-insert-bottom": [arrive.down("front", { at: [12, 18] }), jelly("back", { delay: 0.18 })],
  "row-remove": [quarter("front", { at: [12, 17.6] }), jelly("back", { at: [12, 10.8] })],
  "pencil-ruler": [scribble("pencil", { at: [4, 20] }), shake("ruler", { at: [12, 12] })],
};
