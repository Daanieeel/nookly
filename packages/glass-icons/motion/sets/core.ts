/// The motions of `src/icons/core.ts`.

import { type Pose, type Table, frames, move, play, raw } from "../kit.ts";
import {
  cascade,
  draw,
  drawAlong,
  fall,
  grow,
  jelly,
  lunge,
  performer,
  pop,
  quarter,
  rise,
  scribble,
  shake,
  steam,
  swell,
  thud,
  whirl,
} from "../shared.ts";

/// The dashboard's tiles trade heights, so they change their own shape.
function tile(
  part: string,
  [y, height]: [number, number],
  [dy, dh]: [number, number],
  bounce: [number, number][],
) {
  const stops: [string, number, number][] = [
    ["0%", 0, 0],
    ["20%", ...bounce[0]],
    ["58%", ...bounce[1]],
    ["80%", ...bounce[2]],
    ["100%", dy, dh],
  ];
  // The first two stops are measured from where the tile starts, the others from where it ends.
  const sprung = (value: number, base: number) => {
    const away = Math.round((value - base) * 10000) / 10000;
    if (!away) return `${base}px`;
    return `${base}px + var(--glass-spring) * ${away}px`;
  };
  const size = (value: number, base: number, floor = false) => {
    const away = value - base;
    if (!away) return `${base}px`;
    const sum = sprung(value, base);
    return floor && away <= -0.3 * base ? `max(1px, ${sum})` : `calc(${sum})`;
  };
  raw(
    part,
    stops.map(([at, a, b], index) => {
      const [fromY, fromH] = index <= 1 ? [y, height] : [y + dy, height + dh];
      return [
        at,
        [
          `y: ${size(Math.round((y + a) * 100) / 100, fromY)}`,
          `height: ${size(Math.round((height + b) * 100) / 100, fromH, true)}`,
        ],
      ];
    }),
  );
  return {
    parts: [part],
    child: "rect",
    lines: [
      `y: calc(${y}px + var(--glass-on) * ${dy}px)`,
      `height: calc(${height}px + var(--glass-on) * ${dh}px)`,
      "transition:\n        y 0.3s ease-out,\n        height 0.3s ease-out",
      `--glass-shape: ${play(part)}`,
    ],
  };
}

const calendarRings = performer("rings", 0.55, [
  ["0%", {}],
  ["20%", { y: 0.9, sy: 0.88 }],
  ["50%", { y: -1.3, sy: 1.08 }],
  ["76%", { y: 0.4, sy: 0.95 }],
  ["100%", {}],
]);

/// The rings of a calendar hop and its page wobbles.
export const calendarPage = () => [
  calendarRings("rings", { at: [12, 7.2], delay: 0.05 }),
  jelly("page", { at: [12, 22.4] }),
];

const cloudBob = performer("cloud-bob", 0.9, [
  ["0%", {}],
  ["30%", { y: -2.2, sx: 0.95, sy: 1.07 }],
  ["62%", { y: 1, sx: 1.06, sy: 0.94 }],
  ["82%", { y: -0.5 }],
  ["100%", {}],
]);

/// The small cloud behind drifts while the front one breathes.
export const cloud = () => [
  cloudBob("back", { at: [16.6, 8.4], delay: 0.1 }),
  jelly("front", { at: [12, 21.4] }),
];

const scan = performer("scan", 0.85, [
  ["0%", {}],
  ["20%", { x: -2.4, y: -0.8, r: -8 }],
  ["46%", { x: 0.8, y: -2.4, s: 1.12 }],
  ["72%", { x: 1.8, y: 1, r: 8 }],
  ["88%", { x: -0.6, y: 0.5 }],
  ["100%", {}],
]);

const slide = performer("slide", 0.6, [
  ["0%", {}],
  ["25%", { x: -3 }],
  ["60%", { x: 3.4 }],
  ["82%", { x: -1 }],
  ["100%", {}],
]);

const flash = (parts: string) => {
  const name = raw("flash", [
    ["0%", ["opacity: 1", "transform: translateY(0) scale(1)"]],
    ["18%", ["opacity: 0.15", "transform: translateY(calc(var(--glass-spring) * -2px)) scale(1)"]],
    [
      "36%",
      [
        "opacity: 1",
        "transform: translateY(calc(var(--glass-spring) * 2px)) scale(calc(1 + var(--glass-spring) * 0.3))",
      ],
    ],
    ["54%", ["opacity: 0.2", "transform: translateY(0) scale(1)"]],
    ["72%, 100%", ["opacity: 1", "transform: translateY(0) scale(1)"]],
  ]);
  return move(parts, play(name), { at: [12, 14.5] });
};

const clipSnap = performer("clip", 0.55, [
  ["0%", {}],
  ["22%", { y: -2.8, sx: 0.9, sy: 1.12 }],
  ["45%", { y: 2.6, sx: 1.22, sy: 0.74 }],
  ["70%", { y: -1, sx: 0.95, sy: 1.06 }],
  ["100%", {}],
]);

/// Where the pin ends up once stuck in.
export const STUCK: Pose = { x: -1.3, y: 1.3 };

export const stab = () =>
  frames(
    "stab",
    ["0%", {}],
    ["32%", { x: 2.4, y: -2.4, along: 1.14, across: 0.9 }],
    ["55%", { x: -2.4, y: 2.4, along: 0.72, across: 1.24 }],
    ["78%", { x: -0.6, y: 0.6, along: 1.1, across: 0.93 }],
    ["100%", STUCK],
  );

export const twang = () =>
  frames(
    "twang",
    ["0%, 50%", {}],
    ["62%", { r: 8 }],
    ["74%", { r: -6 }],
    ["86%", { r: 3 }],
    ["100%", {}],
  );

const speak = performer("speak", 0.6, [
  ["0%", {}],
  ["22%", { x: -0.8, y: 0.8, s: 0.55 }],
  ["56%", { x: 1.8, y: -1.8, s: 1.38 }],
  ["80%", { x: -0.3, y: 0.3, s: 0.9 }],
  ["100%", {}],
]);

/// A card that swings from `rest` further out, around the fan's foot.
function fanned(part: string, rest: number, [wind, over, back]: [number, number, number]) {
  const name = frames(
    part,
    ["0%", {}],
    ["20%", { r: wind, s: 0.92 }],
    ["55%", { r: over, s: 1.06 }],
    ["78%", { r: back, s: 0.98 }],
    ["100%", { r: rest }],
  );
  return move(part, play(name, { time: 0.55 }), { at: [12, 21], hold: { r: rest } });
}

const sheetFlick = () =>
  frames(
    "sheet",
    ["0%", {}],
    ["20%", { x: -1, y: 1, r: -3 }],
    ["55%", { x: 3.4, y: -3.6, r: 10 }],
    ["78%", { x: 1.2, y: -1.2, r: -3 }],
    ["100%", { x: 1.8, y: -1.8 }],
  );

export const leap = performer("drop", 0.6, [
  ["0%", {}],
  ["18%", { y: 1, sx: 1.15, sy: 0.84 }],
  ["45%", { y: -4, sx: 0.82, sy: 1.2 }],
  ["70%", { y: 1.4, sx: 1.14, sy: 0.86 }],
  ["86%", { y: -0.6, sx: 0.97, sy: 1.04 }],
  ["100%", {}],
]);

const rattle = performer("rattle", 0.65, [
  ["0%", {}],
  ["15%", { r: -8, sx: 1.1, sy: 0.88 }],
  ["35%", { r: 7, sx: 0.94, sy: 1.08 }],
  ["55%", { r: -5, sx: 1.04, sy: 0.97 }],
  ["75%", { r: 2.5 }],
  ["100%", {}],
]);

const toss = performer("toss", 0.7, [
  ["0%", {}],
  ["18%", { y: 1.6, sx: 1.12, sy: 0.84 }],
  ["46%", { y: -5.4, r: -14, sx: 0.94, sy: 1.1 }],
  ["72%", { y: 1, r: 4, sx: 1.14, sy: 0.85 }],
  ["88%", { y: -0.8, r: -1, sx: 0.98, sy: 1.02 }],
  ["100%", {}],
]);

const tassel = performer("tassel", 0.85, [
  ["0%", {}],
  ["18%", { y: 1.6, r: -8 }],
  ["46%", { y: -6, r: 30 }],
  ["66%", { y: 0.8, r: -22 }],
  ["82%", { y: -0.5, r: 12 }],
  ["92%", { r: -5 }],
  ["100%", {}],
]);

/// A layer of the stack that springs to `rest`, up or down.
function layer(
  part: string,
  y: number,
  rest: number,
  [wind, over, back]: [number, number, number],
) {
  const name = frames(
    `layer-${part}`,
    ["0%", {}],
    ["20%", { y: wind, sx: 1.12, sy: 0.82 }],
    ["55%", { y: over, sx: 0.9, sy: 1.12 }],
    ["80%", { y: back, sx: 1.04, sy: 0.96 }],
    ["100%", { y: rest }],
  );
  return move(part, play(name, { time: 0.55 }), { at: [12, y], hold: { y: rest } });
}

const flapOpen = () =>
  frames(
    "flap",
    ["0%", {}],
    ["20%", { kx: 4, sy: 1.1 }],
    ["55%", { kx: -16, sy: 0.72 }],
    ["78%", { kx: -6, sy: 0.9 }],
    ["100%", { kx: -10, sy: 0.82 }],
  );

export const pocket = performer("pocket", 0.55, [
  ["0%", {}],
  ["25%", { y: 0.5, sx: 1.06, sy: 0.92 }],
  ["55%", { y: -2, sx: 0.95, sy: 1.08 }],
  ["80%", { y: 0.3, sx: 1.01, sy: 0.99 }],
  ["100%", {}],
]);

/// A bin's lid flies open and stays ajar.
export function openLid(part = "lid") {
  const ajar = { x: -0.6, y: -2.2, r: -17 };
  const name = frames(
    "lid",
    ["0%", {}],
    ["20%", { y: 1.4, sx: 1.08, sy: 0.8 }],
    ["52%", { x: -1.2, y: -5.4, r: -32, sx: 0.94, sy: 1.12 }],
    ["76%", { x: -0.4, y: -1, r: -8, sx: 1.04, sy: 0.96 }],
    ["100%", ajar],
  );
  return move(part, play(name), { at: [4.4, 8.8], hold: ajar });
}

/// A sign rocking on its base; `lift` is how high its mark jumps meanwhile.
function rock(name: string, part: string, lift: number) {
  const rocking = frames(
    name,
    ["0%", {}],
    ["15%", { r: -12 }],
    ["35%", { r: 10, dy: lift }],
    ["55%", { r: -7, dy: lift * -0.2 }],
    ["75%", { r: 3.5 }],
    ["100%", {}],
  );
  return move(part, play(rocking, { time: 0.7 }), { at: [12, 22.2] });
}

const cog = () =>
  frames(
    "cog",
    ["0%", {}],
    ["22%", { r: -14, s: 0.93 }],
    ["62%", { r: 106, s: 1.07 }],
    ["82%", { r: 85, s: 0.98 }],
    ["100%", { r: 90 }],
  );

export const core: Table = {
  dashboard: [
    tile(
      "tile-a",
      [2, 12],
      [0, -5.2],
      [
        [0, 1.8],
        [0, -6.4],
        [0, -4.4],
      ],
    ),
    tile(
      "tile-b",
      [15.4, 6.6],
      [-5.2, 5.2],
      [
        [1.4, -1.4],
        [-6.6, 6.6],
        [-4.4, 4.4],
      ],
    ),
    tile(
      "tile-c",
      [2, 6.8],
      [0, 5.2],
      [
        [0, -1.6],
        [0, 6.6],
        [0, 4.4],
      ],
    ),
    tile(
      "tile-d",
      [10.2, 11.8],
      [5.2, -5.2],
      [
        [-1.6, 1.6],
        [6.4, -6.4],
        [4.6, -4.6],
      ],
    ),
    move(
      "tile-d-shine",
      play(
        frames(
          "tile-d-shine",
          ["0%", {}],
          ["20%", { y: -1.6 }],
          ["58%", { y: 6.4 }],
          ["80%", { y: 4.6 }],
          ["100%", { y: 5.2 }],
        ),
      ),
      { hold: { y: 5.2 } },
    ),
  ],
  // Calendar: today jumps two days on.
  calendar: [
    ...calendarPage(),
    move(
      "today",
      play(
        frames(
          "today",
          ["0%", {}],
          ["15%", { x: -0.6, y: 0.6, sx: 1.35, sy: 0.68 }],
          ["45%", { x: 3.8, y: -4.4, sx: 0.82, sy: 1.24 }],
          ["70%", { x: 7.6, y: 0.5, sx: 1.5, sy: 0.6 }],
          ["85%", { x: 7.6, y: -1, sx: 0.9, sy: 1.12 }],
          ["100%", { x: 7.6 }],
        ),
      ),
      { at: [8.2, 18.2], hold: { x: 7.6 } },
    ),
  ],
  // Semesters: the days pop up one after another.
  "calendar-grid": [
    ...calendarPage(),
    ...[7.4, 12, 16.6, 7.4, 12, 16.6].map((x, n) =>
      pop(`day-${n + 1}`, {
        at: [x, n < 3 ? 13.2 : 17.9],
        delay: ((n % 3) + Math.floor(n / 3)) * 0.07,
      }),
    ),
  ],
  // Exams: the clock bulges and the hands whirl once round.
  "calendar-clock": [
    ...calendarPage(),
    jelly("face", { at: [12, 15.2], delay: 0.06 }),
    whirl("hands", { at: [12, 15.2] }),
  ],
  // Tasks: the box wobbles and the check is ticked again.
  "check-square": [
    jelly("shadow", { at: [14, 17.8], delay: 0.08 }),
    jelly("box", { at: [10.4, 22.2] }),
    drawAlong("tick", jelly("tick", { at: [10.4, 22.2] }), { delay: 0.05 }),
  ],
  // Assignments: the clip snaps down, the board takes the hit, then the check.
  "clipboard-check": [
    clipSnap("clip", { at: [12, 12.4] }),
    jelly("board", { at: [12, 22.4], time: 0.5, delay: 0.2 }),
    drawAlong("tick", jelly("tick", { at: [12, 22.4], time: 0.5, delay: 0.2 }), { delay: 0.12 }),
  ],
  // Pinned: pulled out, then stabbed in.
  pin: [
    move("head", play(stab()), { at: [12, 12], hold: STUCK }),
    move("needle", play(twang(), { time: 0.65 }), { at: [5.6, 18.4] }),
    move(
      "spot",
      play(
        frames(
          "pin-thud",
          ["0%, 48%", {}],
          ["66%", { s: 1.3 }],
          ["84%", { s: 0.92 }],
          ["100%", {}],
        ),
        { time: 0.65 },
      ),
      { at: [15.2, 14.6] },
    ),
  ],
  // Courses: the cover swings open on its spine.
  book: [
    move(
      "cover",
      play(
        frames(
          "cover",
          ["0%", {}],
          ["20%", { ky: 2, sx: 1.1 }],
          ["55%", { ky: -14, sx: 0.68 }],
          ["78%", { ky: -6, sx: 0.9 }],
          ["100%", { ky: -9, sx: 0.82 }],
        ),
        { time: 0.55 },
      ),
      { at: [2.6, 13.7], hold: { ky: -9, sx: 0.82 } },
    ),
    move(
      "pages",
      play(
        frames(
          "pages",
          ["0%", {}],
          ["20%", { x: -0.6, y: 0.5 }],
          ["55%", { x: 1.8, y: -1.6 }],
          ["100%", { x: 0.8, y: -0.8 }],
        ),
        { time: 0.55 },
      ),
      { hold: { x: 0.8, y: -0.8 } },
    ),
  ],
  // Sessions: the board stretches, the speaker pops up and the lines appear.
  screen: [
    jelly("board", { at: [11.3, 18.6] }),
    jelly("stand", { at: [11, 22.6], delay: 0.08 }),
    speak("bubble", { at: [17.2, 6.6] }),
    ...[1, 2].map((n) =>
      drawAlong(`line-${n}`, jelly(`line-${n}`, { at: [11.3, 18.6] }), {
        delay: (n - 1) * 0.09,
        time: 0.26,
      }),
    ),
  ],
  // Grades: the bars are squashed flat and spring up.
  chart: cascade(
    grow,
    [
      ["bar-1", [5.6, 19.8]],
      ["bar-2", [12, 19.8]],
      ["bar-3", [18.4, 19.8]],
    ],
    { step: 0.09 },
  ),
  // Decks: the cards fan out.
  cards: [fanned("card-back", 14, [-5, 21, 10]), fanned("card-front", -11, [4, -17, -8])],
  // Notes: the page wobbles and the lines are written in, one by one.
  note: [
    jelly("page", { at: [10.3, 22.4] }),
    ...[1, 2, 3].map((n) =>
      drawAlong(`line-${n}`, jelly(`line-${n}`, { at: [10.3, 22.4] }), {
        delay: (n - 1) * 0.08,
        time: 0.24,
      }),
    ),
  ],
  // Files: the sheet behind flicks out.
  file: [
    move("sheet", play(sheetFlick(), { time: 0.55 }), {
      at: [14, 10],
      hold: { x: 1.8, y: -1.8 },
    }),
    jelly(["front", "fold"], { at: [10.6, 22.4] }),
  ],
  // Bookmarks: the ribbon leaps and drops back in.
  bookmark: [leap("ribbon", { at: [10, 21] }), leap("behind", { at: [15.5, 16], delay: 0.09 })],
  // Recipes: the pot rattles and steams for as long as it is hovered.
  pot: [
    rattle("pan", { at: [12, 22.4] }),
    steam("steam-1", { at: [9, 6.4] }),
    steam("steam-2", { at: [15, 6.4], delay: 0.35 }),
  ],
  // Moodle: the cap is tossed and the tassel swings after it.
  "graduation-cap": [toss("cap", { at: [12, 19] }), tassel("tassel", { at: [20.8, 9] })],
  // Saved views: the layers spring apart.
  stack: [
    layer("top", 7.2, -2.4, [1.4, -4.4, -1.6]),
    layer("low", 16.4, 1.6, [-1, 3, 0.9]),
    jelly("middle", { at: [12, 11.8], time: 0.55 }),
  ],
  // Spaces: the folder falls open.
  folder: [
    move("flap", play(flapOpen(), { time: 0.55 }), {
      at: [12, 22],
      hold: { kx: -10, sy: 0.82 },
    }),
    pocket("pocket", { at: [11, 18.4] }),
  ],
  // Trash: the bin gulps and the lid flies open.
  trash: [openLid(), jelly("bin", { at: [12, 22.6] })],
  // A warning rocks on its base while its mark jumps.
  warning: [rock("rock", "sign", 0), rock("rock-bang", "bang", -2.6)],
  // The pencil scribbles on its paper.
  pencil: [
    scribble(["front", "mark"], { at: [5.4, 19.2] }),
    jelly("back", { at: [9.4, 21.8], delay: 0.15 }),
  ],
  // The cog turns on by two teeth.
  gear: [
    move("front", play(cog(), { time: 0.65 }), { at: [12, 12], hold: { r: 90 } }),
    swell("back", { delay: 0.05 }),
  ],
  // The glass goes looking.
  search: [scan(["back", "front"], { at: [10, 10] })],
  "arrow-left": [lunge.left("front")],
  "arrow-right": [lunge.right("front")],
  // The divider is pushed to either side.
  columns: [slide("divider"), jelly("front", { at: [12, 20.8] })],
  // The arrow drops into the page, which catches it.
  "file-import": [
    fall("mark", { at: [10.3, 14] }),
    jelly("front", { at: [10.3, 22.4], delay: 0.22 }),
    thud("back", { at: [14.2, 18.6], delay: 0.28 }),
  ],
  cloud: cloud(),
  "cloud-check": [...cloud(), draw("mark", { delay: 0.12 })],
  "cloud-up": [...cloud(), rise("mark", { at: [12, 14.7], delay: 0.1 })],
  "cloud-x": [...cloud(), quarter("mark", { at: [12, 14.6] })],
  "cloud-storm": [
    shake("front", { at: [12, 13] }),
    cloudBob("back", { at: [16.6, 8.4] }),
    flash("mark"),
  ],
  "cloud-off": cloud(),
};
