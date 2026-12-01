/// The motions of `src/icons/calendar.ts`.

import { type Move, type Table, frames, move, play } from "../kit.ts";
import {
  boing,
  cascade,
  draw,
  grow,
  hop,
  jelly,
  performer,
  pop,
  quarter,
  shake,
  whirl,
  buzz,
} from "../shared.ts";
import { calendarPage } from "./core.ts";

const page = (...marks: Move[]) => [...calendarPage(), ...marks];

const dueJump = performer("due", 0.6, [
  ["0%", {}],
  ["22%", { y: 0.8, sx: 1.25, sy: 0.75 }],
  ["52%", { y: -2.6, sx: 0.82, sy: 1.2 }],
  ["76%", { y: 0.6, sx: 1.12, sy: 0.9 }],
  ["100%", {}],
]);

/// Clock hands that go once round.
export const hands = () => [jelly("front", { at: [12, 22.2] }), whirl("mark", { at: [12, 12.4] })];

/// Turned over, and held that way while the pointer stays.
const tipOver = () =>
  frames(
    "tip-over",
    ["0%", {}],
    ["22%", { r: -45, s: 0.82 }],
    ["62%", { r: 219.6, s: 1.16 }],
    ["82%", { r: 169.2, s: 0.96 }],
    ["100%", { r: 180 }],
  );

export const calendar: Table = {
  "calendar-blank": page(boing("mark", { at: [12, 13.6] })),
  "calendar-check": page(draw("mark", { delay: 0.08 })),
  "calendar-dot": page(pop("mark", { at: [12, 15.2], delay: 0.08 })),
  "calendar-month": page(
    ...cascade(
      pop,
      [
        ["month-1", [8.7, 13]],
        ["month-2", [8.7, 18.4]],
        ["month-3", [15.3, 13]],
        ["month-4", [15.3, 18.4]],
      ],
      { step: 0.07 },
    ),
  ),
  "calendar-week": page(
    ...cascade(grow, [
      ["week-1", [7.3, 20]],
      ["week-2", [12, 20]],
      ["week-3", [16.7, 20]],
    ]),
  ),
  "calendar-stats": page(
    ...cascade(grow, [
      ["bar-1", [7.5, 20]],
      ["bar-2", [12, 20]],
      ["bar-3", [16.5, 20]],
    ]),
  ),
  "calendar-plus": page(quarter("mark", { at: [12, 15.2] })),
  "calendar-x": page(quarter("mark", { at: [12, 15.2] })),
  "calendar-user": page(hop("mark", { at: [12, 20.4], delay: 0.08 })),
  "calendar-due": page(dueJump("mark", { at: [12, 20.6], delay: 0.08 })),
  "calendar-off": [shake("page", { at: [12, 15] }), shake("rings", { at: [12, 15] })],
  clock: hands(),
  "clock-plus": hands(),
  "clock-edit": hands(),
  hourglass: [move("glass", play(tipOver(), { time: 0.7 }), { at: [12, 12], hold: { r: 180 } })],
  // It rings: the bells buzz and the clock shakes on its feet.
  "alarm-clock": [
    buzz("bells", { at: [12, 12.8] }),
    shake("face", { at: [12, 21.8] }),
    shake("hands", { at: [12, 21.8] }),
  ],
};
