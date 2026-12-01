/// The motions of `src/icons/documents.ts`.

import type { Move, Table } from "../kit.ts";
import {
  boing,
  cascade,
  draw,
  drawAlong,
  fall,
  hop,
  jelly,
  lunge,
  performer,
  pop,
  quarter,
  rise,
  scribble,
  shake,
  swell,
  thud,
} from "../shared.ts";
import { leap, pocket } from "./core.ts";

const flick = performer("flick", 0.55, [
  ["0%", {}],
  ["20%", { x: -1, y: 1, r: -3 }],
  ["55%", { x: 2.4, y: -2.6, r: 8 }],
  ["80%", { x: -0.4, y: 0.4, r: -2 }],
  ["100%", {}],
]);

/// A file: the page wobbles, the sheet behind flicks out, and then its mark has its say.
const file = (...marks: Move[]) => [
  flick("sheet", { at: [14, 10] }),
  jelly("front", { at: [10.6, 22.4] }),
  ...marks,
];

/// A folder bounces open, and then its mark has its say.
const folder = (...marks: Move[]) => [
  pocket("pocket", { at: [11, 18.4] }),
  jelly("flap", { at: [12, 22] }),
  ...marks,
];

const scan = performer("peer", 0.8, [
  ["0%", {}],
  ["22%", { x: -1.4, y: -0.6, r: -10 }],
  ["50%", { x: 0.8, y: -1.6, s: 1.2 }],
  ["76%", { x: 1.2, y: 0.8, r: 9 }],
  ["100%", {}],
]);

const spread = performer("spread", 0.55, [
  ["0%", {}],
  ["25%", { sx: 0.7, sy: 1.08 }],
  ["60%", { sx: 1.34, sy: 0.9 }],
  ["82%", { sx: 0.95 }],
  ["100%", {}],
]);

const zip = performer("zip", 0.5, [
  ["0%", {}],
  ["30%", { y: -2.2, s: 0.7 }],
  ["64%", { y: 1.2, s: 1.24 }],
  ["100%", {}],
]);

const peel = performer("peel", 0.65, [
  ["0%", {}],
  ["24%", { s: 1.18 }],
  ["56%", { r: -12, s: 0.7 }],
  ["80%", { r: 4, s: 1.08 }],
  ["100%", {}],
]);

const jiggle = performer("jiggle", 0.55, [
  ["0%", {}],
  ["22%", { x: -1.6 }],
  ["44%", { x: 1.4 }],
  ["66%", { x: -0.9 }],
  ["84%", { x: 0.4 }],
  ["100%", {}],
]);

/// Sheets of a pile lifting away from the one in front.
const fan = (name: string, y: number) =>
  performer(`fan-${name}`, 0.6, [
    ["0%", {}],
    ["20%", { y: -0.25 * y, sx: 1.06, sy: 0.92 }],
    ["55%", { y, sx: 0.96, sy: 1.04 }],
    ["80%", { y: -0.12 * y }],
    ["100%", {}],
  ]);

const swing = (name: string, r: number) =>
  performer(`swing-${name}`, 0.6, [
    ["0%", {}],
    ["20%", { r: -0.4 * r }],
    ["55%", { r }],
    ["80%", { r: -0.25 * r }],
    ["100%", {}],
  ]);

const lidOff = performer("lid-off", 0.65, [
  ["0%", {}],
  ["22%", { y: 0.8, sx: 1.08, sy: 0.84 }],
  ["54%", { y: -3, r: -9 }],
  ["78%", { y: 0.4, r: 3 }],
  ["100%", {}],
]);

const flapOver = performer("envelope", 0.65, [
  ["0%", {}],
  ["24%", { sy: 0.3 }],
  ["52%", { sy: -0.55 }],
  ["76%", { sy: 1.2 }],
  ["100%", {}],
]);

/// The two cards of a copy pull apart, as one being taken off the other.
const apart = () => [lunge.sw("front"), lunge.ne("back", { delay: 0.05 })];

const mail = () => [
  jelly("front", { at: [12, 19.8] }),
  flapOver("mark", { at: [12, 9], delay: 0.08 }),
];

/// Floats up and sways down, like a feather falling.
const drift = performer("drift", 1.1, [
  ["0%", {}],
  ["20%", { x: 0.8, y: -2.4, r: 7 }],
  ["44%", { x: -1.4, y: -1.5, r: -13 }],
  ["66%", { x: 1, y: -0.6, r: 8 }],
  ["84%", { x: -0.4, r: -3 }],
  ["100%", {}],
]);

export const documents: Table = {
  "file-text": file(draw("mark", { delay: 0.1, time: 0.55 })),
  "file-code": file(spread("mark", { at: [10.6, 15.4], delay: 0.08 })),
  "file-download": file(fall("mark", { at: [10.6, 15], delay: 0.08 })),
  "file-upload": file(rise("mark", { at: [10.6, 15], delay: 0.08 })),
  "file-export": file(lunge.right("mark", { delay: 0.08 })),
  "file-plus": file(quarter("mark", { at: [10.6, 15.4] })),
  "file-search": file(scan("mark", { at: [10, 15] })),
  "file-spreadsheet": file(
    ...cascade(
      pop,
      [
        ["cell-1", [7.9, 12.8]],
        ["cell-3", [13.3, 12.8]],
        ["cell-2", [7.9, 18]],
        ["cell-4", [13.3, 18]],
      ],
      { step: 0.07 },
    ),
  ),
  "file-docx": file(draw("mark", { delay: 0.1, time: 0.5 })),
  "file-pdf": file(draw("mark", { delay: 0.1, time: 0.5 })),
  "file-zip": file(
    ...cascade(zip, [
      ["tooth-1", [9.3, 7.9]],
      ["tooth-2", [11.9, 10.3]],
      ["tooth-3", [9.3, 12.7]],
      ["tooth-4", [10.6, 17.5]],
    ]),
  ),
  "file-off": [shake("front", { at: [10.6, 22.4] })],
  "folder-plus": folder(quarter("mark", { at: [12, 15.3] })),
  "folder-search": folder(scan("mark", { at: [11.5, 15] })),
  "folder-share": folder(lunge.right("mark", { delay: 0.08 })),
  "folder-open": [
    pocket("pocket", { at: [11, 18.4] }),
    performer("gape", 0.6, [
      ["0%", {}],
      ["20%", { kx: 4, sy: 1.1 }],
      ["55%", { kx: -14, sy: 0.74 }],
      ["80%", { kx: 4, sy: 1.04 }],
      ["100%", {}],
    ])("front", { at: [12, 22] }),
  ],
  "sticky-note": [jelly("front", { at: [12, 21.4] }), peel("back", { at: [14.8, 14.8] })],
  notebook: [
    jiggle("rings"),
    jelly("front", { at: [13, 22], delay: 0.06 }),
    draw("mark", { delay: 0.12, time: 0.4 }),
  ],
  markdown: [jelly("front", { at: [12, 19.4] }), draw("mark", { delay: 0.05, time: 0.55 })],
  clipboard: [
    thud("back", { at: [12, 12.4] }),
    jelly("front", { at: [12, 22.4], delay: 0.12 }),
    boing("mark", { at: [12, 11], delay: 0.16 }),
  ],
  "clipboard-list": [
    thud("back", { at: [12, 12.4] }),
    jelly("front", { at: [12, 22.4], delay: 0.12 }),
    ...cascade(
      pop,
      [
        ["dot-1", [7.8, 12]],
        ["dot-2", [7.8, 17.2]],
      ],
      { delay: 0.1, step: 0.12 },
    ),
    draw("lines", { delay: 0.16, time: 0.45 }),
  ],
  copy: apart(),
  "copy-plus": [
    lunge.ne("back"),
    swell("front", { at: [8.8, 15.2] }),
    quarter("mark", { at: [8.8, 15.2] }),
  ],
  "sheet-stack": [
    fan("high", -2.8)("sheet-1", { at: [12, 8], delay: 0.07 }),
    fan("mid", -1.6)("sheet-2", { at: [12, 12] }),
    jelly(["front", "mark"], { at: [12, 22.6] }),
  ],
  papers: [
    swing("left", -14)("sheet-left", { at: [12, 18] }),
    swing("right", 14)("sheet-right", { at: [12, 18] }),
    jelly(["front", "mark"], { at: [12, 22.6] }),
  ],
  archive: [
    lidOff("back", { at: [4, 10] }),
    jelly(["front", "mark"], { at: [12, 21.8], delay: 0.12 }),
  ],
  box: [hop(["front", "mark"], { at: [12, 22.4] })],
  inbox: [fall("back", { at: [12, 12.4] }), jelly("front", { at: [12, 21.8], delay: 0.2 })],
  mail: mail(),
  "mail-alert": mail(),
  "bookmark-plus": [leap("front", { at: [12, 22] }), quarter("mark", { at: [12, 10] })],
  writing: [
    scribble(["front", "mark"], { at: [10, 21.2] }),
    jelly("back", { at: [8.8, 20.6], delay: 0.2 }),
  ],
  feather: [drift("quill", { at: [12, 12] })],
  "square-check": [
    jelly("front", { at: [12, 21.6] }),
    drawAlong("mark", jelly("mark", { at: [12, 21.6] }), { delay: 0.05 }),
  ],
  "pencil-plus": [scribble(["front", "mark"], { at: [2.8, 18.4] })],
  "file-time": [
    jelly("sheet", { at: [10.2, 22.6] }),
    jelly("under", { at: [14, 18.2], delay: 0.1 }),
  ],
};
