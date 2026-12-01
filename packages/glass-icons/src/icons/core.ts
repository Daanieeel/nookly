/// The drawings the sidebar and the titlebar started with. A name says what the picture
/// shows, not what an app uses it for.

import { createGlassIcon } from "../glass-icon.tsx";
import { type Part, circle, line, path, rect, sheer, turned, moving } from "../parts.tsx";
import {
  GRAPE,
  BERRY,
  LIME,
  ORANGE,
  PINK,
  BLUE,
  TEAL,
  YELLOW,
  SLATE,
  CALENDAR_BACK,
  CALENDAR_FRONT,
  CALENDAR_SHINE,
  CLOUD_BACK,
  CLOUD_FRONT,
  CLOUD_SHINE,
  FILE_BACK,
  FILE_FRONT,
  FOLDER_BACK,
  FOLDER_FRONT,
  FOLDER_SHINE,
  PIN_HEAD,
  PIN_NEEDLE,
  TILT,
} from "./shapes.ts";

export const DashboardIcon = /* @__PURE__ */ createGlassIcon({
  name: "dashboard",
  hue: GRAPE,
  back: [rect(6.4, 6.4, 11.2, 11.2, 4)],
  front: [
    ...moving("tile-a", [rect(2, 2, 9.3, 12, 3.8)]),
    ...moving("tile-b", [rect(2, 15.4, 9.3, 6.6, 3)]),
    ...moving("tile-c", [rect(12.7, 2, 9.3, 6.8, 3.2)]),
    ...moving("tile-d", [rect(12.7, 10.2, 9.3, 11.8, 3.8)]),
  ],
  shine: [
    path("M4 6.6C4 4.9 4.9 4.1 6.6 4"),
    path("M14.7 4.9C15 4.3 15.5 4 16.3 4"),
    ...moving("tile-d-shine", [path("M14.7 14.6C14.7 13 15.6 12.2 17.2 12.2")]),
  ],
});

export const CalendarIcon = /* @__PURE__ */ createGlassIcon({
  name: "calendar",
  hue: BERRY,
  back: CALENDAR_BACK,
  front: CALENDAR_FRONT,
  mark: [
    ...moving("page", [rect(6.4, 12.2, 11.2, 2.9, 1.45)]),
    ...moving("today", [circle(8.2, 18.2, 1.65)]),
  ],
  shine: CALENDAR_SHINE,
});

export const CalendarGridIcon = /* @__PURE__ */ createGlassIcon({
  name: "calendar-grid",
  hue: ORANGE,
  back: CALENDAR_BACK,
  front: CALENDAR_FRONT,
  mark: [7.4, 12, 16.6].flatMap((x, column) => [
    ...moving(`day-${column + 1}`, [circle(x, 13.2, 1.45)]),
    ...moving(`day-${column + 4}`, [circle(x, 17.9, 1.45)]),
  ]),
  shine: CALENDAR_SHINE,
});

export const CalendarClockIcon = /* @__PURE__ */ createGlassIcon({
  name: "calendar-clock",
  hue: GRAPE,
  back: CALENDAR_BACK,
  front: CALENDAR_FRONT,
  mark: moving("face", [circle(12, 15.2, 5)]),
  over: "M12 12.8v2.6l1.8 1.3",
  overMove: "hands",
  shine: CALENDAR_SHINE,
});

export const CheckSquareIcon = /* @__PURE__ */ createGlassIcon({
  name: "check-square",
  hue: LIME,
  back: moving("shadow", [rect(6.2, 1.8, 16, 16, 5.6)]),
  front: moving("box", [rect(2, 5.4, 16.8, 16.8, 6)]),
  mark: moving("tick", [line("M6.4 14l2.9 2.9 5.2-5.6", 3)]),
  shine: moving("box", [path("M4.1 11.4C4.2 9.2 5.5 7.8 7.7 7.6")]),
});

export const ClipboardCheckIcon = /* @__PURE__ */ createGlassIcon({
  name: "clipboard-check",
  hue: BLUE,
  back: moving("clip", [rect(6, 1.4, 12, 11, 3.8)]),
  front: moving("board", [rect(3, 5.8, 18, 16.6, 5.2)]),
  mark: moving("tick", [line("M8.4 14.2l2.6 2.6 4.8-5.1", 2.9)]),
  shine: moving("board", [path("M5.1 11.2C5.2 9.4 6.2 8.2 8 8")]),
});

export const PinIcon = /* @__PURE__ */ createGlassIcon({
  name: "pin",
  hue: BERRY,
  back: [...moving("spot", [circle(15.2, 14.6, 5.4)]), ...PIN_NEEDLE],
  front: PIN_HEAD,
  shine: moving(
    "head",
    turned(TILT, [
      path("M6.6 15.2C7.2 14 8.1 13.3 9.2 12.9"),
      path("M8.2 3.9C8.4 3.2 8.9 2.8 9.8 2.7"),
    ]),
  ),
});

const PENCIL_TILT = `translate(1.2 -.6) ${TILT}`;

export const PencilIcon = /* @__PURE__ */ createGlassIcon({
  name: "pencil",
  hue: ORANGE,
  back: [rect(2.2, 6.4, 14.4, 15.4, 4.6)],
  front: turned(PENCIL_TILT, [
    path(
      "M7.6 5.2C7.6 2.4 9.2 1 12 1s4.4 1.4 4.4 4.2V16Q16.4 17 15.9 17.8L13.4 21.8Q12 23.8 10.6 21.8L8.1 17.8Q7.6 17 7.6 16Z",
    ),
  ]),
  mark: turned(PENCIL_TILT, [line("M8.8 7.6h6.4", 1.6)]),
  shine: turned(PENCIL_TILT, [path("M9.8 10.4v4.6"), path("M9.7 4.4C9.9 3.5 10.4 3 11.2 2.8")]),
});

export const BookIcon = /* @__PURE__ */ createGlassIcon({
  name: "book",
  hue: ORANGE,
  back: moving("pages", [rect(7, 1.6, 14.4, 17.4, 4.4)]),
  front: moving("cover", [rect(2.6, 5, 15, 17.4, 4.8)]),
  mark: moving("cover", [rect(6, 8.8, 8.2, 2.7, 1.35), rect(6, 16.2, 8.2, 2.7, 1.35)]),
  shine: moving("cover", [path("M4.6 13.6v-3")]),
});

export const ScreenIcon = /* @__PURE__ */ createGlassIcon({
  name: "screen",
  hue: TEAL,
  back: [
    ...moving("bubble", [circle(17.2, 6.6, 5)]),
    ...moving("stand", [rect(6.6, 14, 8.8, 8.6, 3)]),
  ],
  front: moving("board", [rect(1.8, 4.8, 19, 13.8, 4.6)]),
  mark: [
    ...moving("line-1", [line("M6.4 10h8", 2.5)]),
    ...moving("line-2", [line("M6.4 14h4.4", 2.5)]),
  ],
  shine: moving("board", [path("M3.7 9.4C3.8 7.9 4.7 7 6.2 6.8")]),
});

export const ChartIcon = /* @__PURE__ */ createGlassIcon({
  name: "chart",
  hue: LIME,
  back: [rect(2, 11, 20, 11.4, 4.6)],
  front: [
    ...moving("bar-1", [rect(3.2, 9.4, 4.8, 10.4, 2.4)]),
    ...moving("bar-2", [rect(9.6, 1.8, 4.8, 18, 2.4)]),
    ...moving("bar-3", [rect(16, 5.6, 4.8, 14.2, 2.4)]),
  ],
  shine: moving("bar-2", [path("M11.2 8V5.4")]),
});

export const CardsIcon = /* @__PURE__ */ createGlassIcon({
  name: "cards",
  hue: PINK,
  back: moving("card-back", [rect(8.8, 1.8, 12.8, 16.4, 4.2, "rotate(12 15 10)")]),
  front: moving("card-front", [rect(2.4, 4.8, 14.4, 17.8, 4.6, "rotate(-8 9.6 13.7)")]),
  mark: moving("card-front", [rect(6.9, 11, 5.4, 5.4, 1.4, "rotate(37 9.6 13.7)")]),
  shine: moving("card-front", [path("M4 10.4C3.9 8.6 4.8 7.4 6.4 7.1")]),
});

export const NoteIcon = /* @__PURE__ */ createGlassIcon({
  name: "note",
  hue: YELLOW,
  back: [rect(7, 1.6, 14.4, 17, 4.4)],
  front: moving("page", [rect(2.6, 5, 15.4, 17.4, 4.8)]),
  mark: [
    ...moving("line-1", [line("M6.8 10.4h7", 2.2)]),
    ...moving("line-2", [line("M6.8 14.4h7", 2.2)]),
    ...moving("line-3", [line("M6.8 18.4h3.8", 2.2)]),
  ],
  shine: moving("page", [path("M4.5 9.4C4.6 8.2 5.3 7.3 6.4 7")]),
});

export const FileIcon = /* @__PURE__ */ createGlassIcon({
  name: "file",
  hue: TEAL,
  back: FILE_BACK,
  front: FILE_FRONT,
  mark: moving("fold", [
    path("M12.2 7.4Q12.2 6.2 13.1 7.1L16.3 10.3Q17.2 11.2 16 11.2H14Q12.2 11.2 12.2 9.4Z"),
  ]),
  shine: moving("front", [path("M4.8 13.4v-3.2")]),
});

export const BookmarkIcon = /* @__PURE__ */ createGlassIcon({
  name: "bookmark",
  hue: BLUE,
  back: moving("behind", [
    path(
      "M9 5.4Q9 1.4 13 1.4H18Q22 1.4 22 5.4V17.4Q22 19.6 20 18.6L15.5 16L11 18.6Q9 19.6 9 17.4Z",
    ),
  ]),
  front: moving("ribbon", [
    path(
      "M3 9.2Q3 5 7.2 5H12.8Q17 5 17 9.2V20.4Q17 23.4 14.4 21.8L11.2 19.8Q10 19.1 8.8 19.8L5.6 21.8Q3 23.4 3 20.4Z",
    ),
  ]),
  mark: moving("ribbon", [line("M7.2 10.4h5.6", 2.5)]),
  shine: moving("ribbon", [path("M5 13.4v-3.4")]),
});

export const PotIcon = /* @__PURE__ */ createGlassIcon({
  name: "pot",
  hue: ORANGE,
  back: [
    ...moving("pan", [circle(4.2, 14, 3), circle(19.8, 14, 3)]),
    ...moving("steam-1", [line("M9 2.4C7.9 3.7 10.1 4.9 9 6.4", 2.3)]),
    ...moving("steam-2", [line("M15 2.4C13.9 3.7 16.1 4.9 15 6.4", 2.3)]),
  ],
  front: moving("pan", [
    path("M4 11.6Q4 9.2 6.4 9.2H17.6Q20 9.2 20 11.6V16.4Q20 22.4 14 22.4H10Q4 22.4 4 16.4Z"),
  ]),
  mark: moving("pan", [line("M7.8 13.6h8.4", 2.5)]),
  shine: moving("pan", [path("M6.2 17.4C6.1 16.6 6.1 16 6.2 15.4")]),
});

export const GraduationCapIcon = /* @__PURE__ */ createGlassIcon({
  name: "graduation-cap",
  hue: GRAPE,
  back: [
    ...moving("cap", [
      path("M5.4 10H18.6V16.6Q18.6 18.4 16.6 19.5Q14.5 20.8 12 20.8T7.4 19.5Q5.4 18.4 5.4 16.6Z"),
    ]),
    ...moving("tassel", [line("M20.8 9v6.8", 2), circle(20.8, 17.6, 1.9)]),
  ],
  front: moving("cap", [
    path(
      "M10.2 3.5Q12 2.7 13.8 3.5L21.6 7.2Q23.6 8.4 21.6 9.6L13.8 13.3Q12 14.1 10.2 13.3L2.4 9.6Q.4 8.4 2.4 7.2Z",
    ),
  ]),
  mark: moving("cap", [circle(12, 8.4, 1.7)]),
  shine: moving("cap", [path("M5.4 7.8L9.4 5.9")]),
});

export const FolderIcon = /* @__PURE__ */ createGlassIcon({
  name: "folder",
  hue: BLUE,
  back: FOLDER_BACK,
  front: FOLDER_FRONT,
  shine: FOLDER_SHINE,
});

export const TrashIcon = /* @__PURE__ */ createGlassIcon({
  name: "trash",
  hue: SLATE,
  back: moving("lid", [rect(7.9, 1, 8.2, 5.4, 2.4), rect(2.4, 3.8, 19.2, 5, 2.5)]),
  front: moving("bin", [path("M4 7.4H20L19 18.6Q18.6 22.6 14.6 22.6H9.4Q5.4 22.6 5 18.6Z")]),
  mark: moving("bin", [line("M9.6 12.2v5.8M14.4 12.2v5.8", 2.5)]),
});

export const GearIcon = /* @__PURE__ */ createGlassIcon({
  name: "gear",
  hue: BLUE,
  back: [circle(12, 12, 6.2)],
  front: [
    circle(12, 12, 8),
    ...[0, 45, 90, 135, 180, 225, 270, 315].map((angle) =>
      rect(10, 0.9, 4, 6, 2, `rotate(${angle} 12 12)`),
    ),
  ],
  hole: [circle(12, 12, 2.9)],
  shine: moving("shine", [path("M6.6 10.4C7 8.5 8.4 7.1 10.3 6.7"), path("M11.3 2.9v.9")]),
});

export const SearchIcon = /* @__PURE__ */ createGlassIcon({
  name: "search",
  hue: TEAL,
  back: [line("M13.4 13.4l7.2 7.2", 5)],
  front: [circle(10, 10, 8.6)],
  hole: [circle(10, 10, 3.3)],
  shine: [path("M3.9 9.2C4.3 6.3 6.3 4.3 9.2 3.9")],
});

// An arrow is read by its outline alone, so it is a single pane with nothing behind it.
const ARROW: Part[] = [
  path(
    "M9.8 3.6Q12.8 1.8 12.8 5.2V8.2H18.8Q22.2 8.2 22.2 11.6V12.4Q22.2 15.8 18.8 15.8H12.8V18.8Q12.8 22.2 9.8 20.4L3 14.2Q.8 12 3 9.8Z",
  ),
];
const ARROW_SHINE: Part[] = [path("M4.8 11.4L8.8 7.6")];
const MIRRORED = "matrix(-1 0 0 1 24 0)";

export const ArrowLeftIcon = /* @__PURE__ */ createGlassIcon({
  name: "arrow-left",
  hue: SLATE,
  back: [],
  front: ARROW,
  shine: ARROW_SHINE,
});

export const ArrowRightIcon = /* @__PURE__ */ createGlassIcon({
  name: "arrow-right",
  hue: SLATE,
  back: [],
  front: turned(MIRRORED, ARROW),
  shine: turned(MIRRORED, ARROW_SHINE),
});

// One window cut down the middle. Two separate pills would read as a pause button.
export const ColumnsIcon = /* @__PURE__ */ createGlassIcon({
  name: "columns",
  hue: TEAL,
  back: [],
  front: [rect(1.6, 3.2, 20.8, 17.6, 4.6)],
  hole: moving("divider", [rect(11, 1, 2, 22, 0)]),
  shine: [path("M3.6 8.2C3.7 6.5 4.5 5.5 6.2 5.2"), path("M15 5.2h2.4")],
});

export const FileImportIcon = /* @__PURE__ */ createGlassIcon({
  name: "file-import",
  hue: BLUE,
  back: [rect(7, 1.6, 14.4, 17, 4.4)],
  front: [rect(2.6, 5, 15.4, 17.4, 4.8)],
  mark: [line("M10.3 9.8v7.6M6.9 14.4l3.4 3.4 3.4-3.4", 2.5)],
  shine: [path("M4.5 9.4C4.6 8.2 5.3 7.3 6.4 7")],
});

/// A layer seen at an angle: a rounded square, turned and pressed flat.
const layer = (y: number): Part =>
  rect(0, 0, 17, 17, 4.4, `translate(12 ${y}) scale(1 .56) rotate(45) translate(-8.5 -8.5)`);

// Three see through layers, the lowest faintest.
export const StackIcon = /* @__PURE__ */ createGlassIcon({
  name: "stack",
  hue: GRAPE,
  back: [
    ...moving("low", [sheer(0.36, layer(16.4))]),
    ...moving("middle", [sheer(0.64, layer(11.8))]),
  ],
  front: moving("top", [layer(7.2)]),
  shine: moving("top", [path("M6.4 6.4Q8 5.2 9.8 4.4")]),
});

export const CloudIcon = /* @__PURE__ */ createGlassIcon({
  name: "cloud",
  hue: BLUE,
  back: CLOUD_BACK,
  front: CLOUD_FRONT,
  shine: CLOUD_SHINE,
});

export const CloudCheckIcon = /* @__PURE__ */ createGlassIcon({
  name: "cloud-check",
  hue: LIME,
  back: CLOUD_BACK,
  front: CLOUD_FRONT,
  mark: [line("M8 14.8l2.9 2.9 5.2-5.4", 2.8)],
  shine: CLOUD_SHINE,
});

export const CloudUpIcon = /* @__PURE__ */ createGlassIcon({
  name: "cloud-up",
  hue: BLUE,
  back: CLOUD_BACK,
  front: CLOUD_FRONT,
  mark: [line("M12 18.4v-7.2M8.6 14.4L12 11l3.4 3.4", 2.5)],
  shine: CLOUD_SHINE,
});

export const CloudXIcon = /* @__PURE__ */ createGlassIcon({
  name: "cloud-x",
  hue: BERRY,
  back: CLOUD_BACK,
  front: CLOUD_FRONT,
  mark: [line("M9.2 11.8l5.6 5.6M14.8 11.8l-5.6 5.6", 2.6)],
  shine: CLOUD_SHINE,
});

export const CloudStormIcon = /* @__PURE__ */ createGlassIcon({
  name: "cloud-storm",
  hue: YELLOW,
  back: CLOUD_BACK,
  front: CLOUD_FRONT,
  mark: [path("M13.4 8.8L7.8 15.6H11.2L10 20.2L16.2 13H12.6Z")],
  shine: CLOUD_SHINE,
});

// A gap on both sides keeps the strike apart from the cloud it crosses.
export const CloudOffIcon = /* @__PURE__ */ createGlassIcon({
  name: "cloud-off",
  hue: SLATE,
  back: CLOUD_BACK,
  front: [...CLOUD_FRONT, ...moving("strike", [line("M3.4 3.6l17.2 17.2", 2.8)])],
  hole: moving("strike", [line("M6.1 2.3l17.2 17.2M.9 5.1l17.2 17.2", 1.5)]),
  shine: CLOUD_SHINE,
});

export const WarningIcon = /* @__PURE__ */ createGlassIcon({
  name: "warning",
  hue: YELLOW,
  back: [],
  front: moving("sign", [
    path("M9 3.8Q12 -.6 15 3.8L22.6 17Q25 22.2 19.4 22.2H4.6Q-1 22.2 1.4 17Z"),
  ]),
  mark: moving("bang", [line("M12 8.6v5.4", 2.8), circle(12, 18, 1.65)]),
  shine: moving("sign", [path("M5.2 15.6L7.8 11.1")]),
});
