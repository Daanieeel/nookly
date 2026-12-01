/// The motions of `src/icons/devices.ts`.

import type { Table } from "../kit.ts";
import {
  blink,
  boing,
  buzz,
  cascade,
  fall,
  grow,
  hop,
  jelly,
  performer,
  pop,
  shake,
  swell,
  thud,
  wink,
} from "../shared.ts";
import { cloud } from "./core.ts";

const desktop = () => [
  jelly("front", { at: [12, 17] }),
  thud("back", { at: [12, 22.4], delay: 0.1 }),
];

/// A lid that dips and swings up on its hinge.
const lidUp = performer("lid-up", 0.65, [
  ["0%", {}],
  ["28%", { sx: 1.06, sy: 0.55 }],
  ["60%", { sx: 0.96, sy: 1.14 }],
  ["80%", { sy: 0.96 }],
  ["100%", {}],
]);

const prompt = performer("prompt", 0.55, [
  ["0%", {}],
  ["30%", { x: -1.4, sx: 0.82, sy: 1.12 }],
  ["60%", { x: 2.2, sx: 1.24, sy: 0.84 }],
  ["100%", {}],
]);

const press = performer("press", 0.45, [
  ["0%", {}],
  ["35%", { y: 1.4, sx: 1.12, sy: 0.72 }],
  ["68%", { y: -0.6, sx: 0.96, sy: 1.1 }],
  ["100%", {}],
]);

const plugIn = performer("plug-in", 0.65, [
  ["0%", {}],
  ["30%", { y: -3.4, sx: 0.94, sy: 1.06 }],
  ["55%", { y: 2.2, sx: 1.14, sy: 0.84 }],
  ["76%", { y: -0.6 }],
  ["100%", {}],
]);

const insert = performer("insert", 0.6, [
  ["0%", {}],
  ["22%", { y: -3.2 }],
  ["58%", { y: 1.8, sx: 1.1, sy: 0.86 }],
  ["80%", { y: -0.4 }],
  ["100%", {}],
]);

/// A landscape turn and back, as a tablet gets.
const tilt = performer("tilt", 0.75, [
  ["0%", {}],
  ["20%", { r: 12 }],
  ["58%", { r: -96, s: 0.9 }],
  ["80%", { r: 6 }],
  ["100%", {}],
]);

const ripple = performer("ripple", 0.55, [
  ["0%", {}],
  ["30%", { y: 1.4, sy: 0.7 }],
  ["62%", { y: -1.4, sy: 1.2 }],
  ["82%", { y: 0.4 }],
  ["100%", {}],
]);

const clap = performer("clap", 0.65, [
  ["0%", {}],
  ["30%", { r: -18 }],
  ["55%", { r: 10 }],
  ["72%", { r: -5 }],
  ["100%", {}],
]);

const groove = performer("groove", 0.8, [
  ["0%", {}],
  ["18%", { y: 0.6, r: -11, sx: 1.08, sy: 0.9 }],
  ["42%", { y: -2, r: 10, sx: 0.94, sy: 1.08 }],
  ["66%", { y: 0.4, r: -7, sx: 1.04, sy: 0.96 }],
  ["84%", { y: -0.8, r: 3 }],
  ["100%", {}],
]);

export const devices: Table = {
  desktop: desktop(),
  "desktop-alert": desktop(),
  laptop: [lidUp("front", { at: [12, 16.2] }), thud("back", { at: [12, 20.4], delay: 0.15 })],
  "laptop-off": [shake("front", { at: [12, 16.2] }), thud("back", { at: [12, 20.4] })],
  mobile: [buzz(["front", "mark"], { at: [12, 12] })],
  tablet: [tilt(["front", "mark"], { at: [12, 12] })],
  devices: [
    hop(["front", "mark"], { at: [17.5, 22.4] }),
    jelly("back", { at: [9.9, 16.2], delay: 0.1 }),
  ],
  "app-window": [
    jelly("front", { at: [12, 20.8] }),
    ...cascade(pop, [
      ["dot-1", [6.2, 6.2]],
      ["dot-2", [9.8, 6.2]],
    ]),
    boing("bar", { at: [12, 9.5], delay: 0.16 }),
  ],
  // The terminal card: the prompt nudges and the cursor blinks.
  terminal: [
    boing("window", { at: [12, 20.8] }),
    prompt("prompt", { at: [8, 12] }),
    blink("cursor"),
  ],
  server: [
    thud("front", { at: [12, 21.6] }),
    blink("light-1", { delay: 0 }),
    blink("light-2", { delay: 0.2 }),
  ],
  database: [jelly("front", { at: [12, 22.4] }), ripple("mark", { at: [12, 13], delay: 0.08 })],
  chip: [
    swell("back"),
    jelly("front", { at: [12, 19], delay: 0.08 }),
    pop("mark", { delay: 0.14 }),
  ],
  plug: [plugIn("front", { at: [12, 22.8] })],
  keyboard: [
    ...cascade(
      press,
      [
        ["key-1", [5.4, 9.4]],
        ["key-2", [9.8, 9.4]],
        ["key-3", [14.2, 9.4]],
        ["key-4", [18.6, 9.4]],
      ],
      { step: 0.07 },
    ),
    press("space", { at: [12, 15.2], delay: 0.3 }),
    jelly("front", { at: [12, 19.6] }),
  ],
  floppy: [
    jelly("front", { at: [12, 21.4] }),
    insert("label", { at: [11, 8.4] }),
    pop("disk", { at: [12, 15], delay: 0.18 }),
  ],
  camera: [
    jelly("front", { at: [12, 21.6] }),
    hop("back", { at: [12, 9.4] }),
    wink("lens", { at: [12, 13.6], delay: 0.15 }),
  ],
  photo: [
    jelly("front", { at: [12, 21.2] }),
    fall("sun", { at: [8.2, 8.6] }),
    grow("hills", { at: [12, 18.4], delay: 0.08 }),
  ],
  movie: [
    clap("back", { at: [3, 10] }),
    jelly("front", { at: [12, 22], delay: 0.28 }),
    pop("mark", { at: [12.8, 15.4], delay: 0.3 }),
  ],
  music: [groove("front", { at: [12, 20] })],
  "cloud-download": [...cloud(), fall("mark", { at: [12, 14.2], delay: 0.1 })],
};
