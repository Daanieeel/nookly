/// Calendar pages and clock faces.

import { createGlassIcon } from "../glass-icon.tsx";
import { type Part, circle, line, path, rect, moving } from "../parts.tsx";
import {
  BERRY,
  BLUE,
  CALENDAR_BACK,
  CALENDAR_FRONT,
  CALENDAR_SHINE,
  DISC,
  EDIT,
  GRAPE,
  ORANGE,
  PLUS,
  badged,
  drawn,
  struck,
} from "./shapes.ts";

const page = (name: string, mark: Part[]) =>
  drawn(name, BERRY, {
    back: CALENDAR_BACK,
    front: CALENDAR_FRONT,
    mark,
    shine: CALENDAR_SHINE,
  });

const BLANK = page("calendar-blank", [rect(6.4, 12.2, 11.2, 2.9, 1.45)]);

export const CalendarBlankIcon = /* @__PURE__ */ createGlassIcon(BLANK);

export const CalendarCheckIcon = /* @__PURE__ */ createGlassIcon(
  page("calendar-check", [line("M8.2 15.2l2.7 2.7 5-5.2", 2.8)]),
);

export const CalendarDotIcon = /* @__PURE__ */ createGlassIcon(
  page("calendar-dot", [circle(12, 15.2, 3.2)]),
);

export const CalendarMonthIcon = /* @__PURE__ */ createGlassIcon(
  page(
    "calendar-month",
    [6.2, 12.8].flatMap((x, column) => [
      ...moving(`month-${column * 2 + 1}`, [rect(x, 11.2, 5, 3.6, 1.2)]),
      ...moving(`month-${column * 2 + 2}`, [rect(x, 16.6, 5, 3.6, 1.2)]),
    ]),
  ),
);

export const CalendarWeekIcon = /* @__PURE__ */ createGlassIcon(
  page(
    "calendar-week",
    [5.8, 10.5, 15.2].flatMap((x, at) => moving(`week-${at + 1}`, [rect(x, 11.2, 3, 8.8, 1.5)])),
  ),
);

export const CalendarStatsIcon = /* @__PURE__ */ createGlassIcon(
  page("calendar-stats", [
    ...moving("bar-1", [rect(6, 15.6, 3, 4.4, 1.2)]),
    ...moving("bar-2", [rect(10.5, 11.2, 3, 8.8, 1.2)]),
    ...moving("bar-3", [rect(15, 13.4, 3, 6.6, 1.2)]),
  ]),
);

export const CalendarPlusIcon = /* @__PURE__ */ createGlassIcon(
  page("calendar-plus", [line("M12 11.4v7.6M8.2 15.2h7.6", 2.8)]),
);

export const CalendarXIcon = /* @__PURE__ */ createGlassIcon(
  page("calendar-x", [line("M9 12.2l6 6M15 12.2l-6 6", 2.7)]),
);

export const CalendarUserIcon = /* @__PURE__ */ createGlassIcon(
  page("calendar-user", [circle(12, 12.8, 2.5), path("M7 20.4Q7.6 16.2 12 16.2T17 20.4Z")]),
);

export const CalendarDueIcon = /* @__PURE__ */ createGlassIcon(
  page("calendar-due", [line("M12 11.6v4", 2.9), circle(12, 19.4, 1.6)]),
);

export const CalendarOffIcon = /* @__PURE__ */ createGlassIcon(struck("calendar-off", BLANK));

const CLOCK = drawn("clock", BLUE, {
  front: DISC,
  mark: [line("M12 6.6v5.8l3.8 2.4", 2.6)],
  shine: [path("M4.4 10.4C5 7.4 7.4 5 10.4 4.4")],
});

export const ClockIcon = /* @__PURE__ */ createGlassIcon(CLOCK);

export const ClockPlusIcon = /* @__PURE__ */ createGlassIcon(
  badged("clock-plus", { ...CLOCK, hue: GRAPE }, PLUS),
);

export const ClockEditIcon = /* @__PURE__ */ createGlassIcon(
  badged("clock-edit", { ...CLOCK, hue: ORANGE }, EDIT),
);

export const HourglassIcon = /* @__PURE__ */ createGlassIcon(
  drawn("hourglass", BLUE, {
    back: moving("glass", [rect(3.4, 1.2, 17.2, 4.2, 2.1), rect(3.4, 18.6, 17.2, 4.2, 2.1)]),
    front: moving("glass", [
      path(
        "M5.8 4H18.2V6Q18.2 9.4 14.8 12Q18.2 14.6 18.2 18V20H5.8V18Q5.8 14.6 9.2 12Q5.8 9.4 5.8 6Z",
      ),
    ]),
    // The sand: what is left above, and the heap below.
    mark: moving("glass", [
      path("M9 7.6H15Q14.4 9 12 10.4Q9.6 9 9 7.6Z"),
      path("M8.2 17.4Q9.4 14.2 12 14.2T15.8 17.4Z"),
    ]),
  }),
);

export const AlarmClockIcon = /* @__PURE__ */ createGlassIcon(
  drawn("alarm-clock", BLUE, {
    back: [
      ...moving("bells", [circle(5.2, 5.6, 3.9), circle(18.8, 5.6, 3.9)]),
      ...moving("feet", [line("M6.8 19.4L4.8 22.2M17.2 19.4L19.2 22.2", 2.8)]),
    ],
    front: moving("face", [circle(12, 12.8, 9)]),
    mark: moving("hands", [line("M12 8.2V13L15.4 15", 2.6)]),
  }),
);
