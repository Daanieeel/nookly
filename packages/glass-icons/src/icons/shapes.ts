/// Shapes and hues several drawings share, and the two ways one drawing becomes another.

import type { Sign } from "../badge.tsx";
import type { Drawing } from "../glass-icon.tsx";
import type { Hue } from "../palette.ts";
import { type Part, circle, line, moving, path, rect, turned } from "../parts.tsx";

export const GRAPE: Hue = ["#cfa6ff", "#8a4cf0", "#4a1a9e"];
export const BERRY: Hue = ["#ff9bb2", "#f03a68", "#9c0b34"];
export const LIME: Hue = ["#b4f27c", "#3fbb30", "#176b12"];
export const ORANGE: Hue = ["#ffd06e", "#ff8a14", "#a84a00"];
export const PINK: Hue = ["#ffb7de", "#ef55a8", "#9a1862"];
export const BLUE: Hue = ["#93d4ff", "#2b7ff0", "#0b3f99"];
export const TEAL: Hue = ["#8ef2e0", "#14b3a6", "#05645f"];
export const YELLOW: Hue = ["#ffe680", "#f5b700", "#8a6000"];
export const SLATE: Hue = ["#c9d1dc", "#77849a", "#3a4454"];

// A calendar page: two rings on a back page, the glass page in front.
export const CALENDAR_BACK: Part[] = [
  rect(3.6, 2.8, 16.8, 13, 4.5),
  ...moving("rings", [rect(6.4, 0.8, 3.4, 6.4, 1.7), rect(14.2, 0.8, 3.4, 6.4, 1.7)]),
];
export const CALENDAR_FRONT: Part[] = moving("page", [rect(2, 7.6, 20, 14.8, 5)]);
export const CALENDAR_SHINE: Part[] = moving("page", [path("M4 13C4 11 5 9.8 6.8 9.5")]);

// A cloud with a smaller one behind it. What happens to it is cut into the front one.
export const CLOUD_BACK: Part[] = [circle(16.6, 8.4, 5.2)];
export const CLOUD_FRONT: Part[] = [
  path(
    "M6.6 21.4Q1.2 21.4 1.2 16.4Q1.2 12.1 5.4 11.4Q6.4 5.6 12 5.6Q17.2 5.6 18.5 10.4Q22.9 10.9 22.9 15.9Q22.9 21.4 17.2 21.4Z",
  ),
];
export const CLOUD_SHINE: Part[] = [path("M7.4 10.6C8 9 9.2 8 10.8 7.7")];

export const FILE_BACK: Part[] = moving("sheet", [rect(7.4, 1.6, 14, 17, 4.4)]);
export const FILE_FRONT: Part[] = moving("front", [
  path(
    "M2.8 9.6Q2.8 5 7.4 5H12.4Q14 5 15.1 6.1L17.3 8.3Q18.4 9.4 18.4 11V17.8Q18.4 22.4 13.8 22.4H7.4Q2.8 22.4 2.8 17.8Z",
  ),
]);
export const FILE_SHINE: Part[] = moving("front", [path("M4.8 13.4v-3.2")]);

export const FOLDER_BACK: Part[] = moving("pocket", [
  path(
    "M2.6 7Q2.6 2.8 6.8 2.8H9q1.4 0 2.3 1.1l1 1.2h4.9q4.2 0 4.2 4.2V14q0 4.4-4.4 4.4H7q-4.4 0-4.4-4.4Z",
  ),
]);
export const FOLDER_FRONT: Part[] = moving("flap", [rect(1.8, 8.6, 20.4, 13.4, 4.6)]);
export const FOLDER_SHINE: Part[] = moving("flap", [path("M3.8 13C3.9 11.6 4.8 10.7 6.2 10.6")]);

export const DISC: Part[] = [circle(12, 12, 10.2)];

export const TILT = "rotate(45 12 12)";

// A drawing pin, leaning to the right.
export const PIN_NEEDLE: Part[] = moving("needle", turned(TILT, [rect(10.3, 14, 3.4, 9.6, 1.7)]));
export const PIN_HEAD: Part[] = moving(
  "head",
  turned(TILT, [
    rect(6.2, 1, 11.6, 5.8, 2.9),
    path("M8.6 5.5h6.8l.9 6.2q3.7 1.5 3.7 4.4 0 1.5-1.6 1.5H5.6Q4 17.6 4 16.1q0-2.9 3.7-4.4Z"),
  ]),
);

export const STAR: Part = path(
  "M10.6 2.9Q12 .4 13.4 2.9L15.5 7.4L20.8 8.2Q23.4 8.8 21.5 10.7L17.7 14.3L18.7 19.4Q19 22.1 16.6 20.9L12 18.4L7.4 20.9Q5 22.1 5.3 19.4L6.3 14.3L2.5 10.7Q.6 8.8 3.2 8.2L8.5 7.4Z",
);

/// The same picture struck through, with a gap on both sides of the strike.
export function struck(name: string, { over: _over, mark: _mark, ...drawing }: Drawing): Drawing {
  return {
    ...drawing,
    name,
    front: [...drawing.front, ...moving("strike", [line("M3.4 3.4l17.2 17.2", 2.8)])],
    hole: [
      ...(drawing.hole ?? []),
      ...moving("strike", [line("M6.2 2.2l17.4 17.4M.4 4.8l17.4 17.4", 1.5)]),
    ],
  };
}

/// The signs a corner badge can carry.
export const CLOCK: Sign = { sign: "M17.6 15v2.8l2 1.3" };
export const PLUS: Sign = { sign: "M17.6 14.4v6.4M14.4 17.6h6.4" };
export const MINUS: Sign = { sign: "M14.4 17.6h6.4" };
export const EXCLAMATION: Sign = { sign: "M17.6 14.2v3M17.6 21h.01" };
/// A pencil is a solid shape, so its outline stays thin.
export const EDIT: Sign = { sign: "M14.4 20.8l.7-2.8 4-4 2.1 2.1-4 4Z", width: 1.1 };

/// The same picture with a sign in a badge on its lower right corner.
export function badged(name: string, drawing: Drawing, badge: Sign): Drawing {
  return { ...drawing, name, badge };
}

/// A drawing from its parts. Most have no back shape of their own.
export const drawn = (
  name: string,
  hue: Hue,
  parts: Pick<Drawing, "front"> & Partial<Omit<Drawing, "name" | "hue">>,
): Drawing => ({ back: [], ...parts, name, hue });
