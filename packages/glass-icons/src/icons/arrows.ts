/// Arrows, chevrons and the other symbols that point or move.

import { createGlassIcon } from "../glass-icon.tsx";
import { circle, path, rect, moving } from "../parts.tsx";
import { struck } from "./shapes.ts";
import { drawing, head, ring, stroke, symbol } from "./symbol.ts";

export const ArrowLineUpIcon = /* @__PURE__ */ symbol("arrow-line-up", [
  stroke("M12 19.6V10", 4),
  head(12, 2.8, -90),
]);
export const ArrowLineDownIcon = /* @__PURE__ */ symbol("arrow-line-down", [
  stroke("M12 4.4V14", 4),
  head(12, 21.2, 90),
]);
export const ArrowLineLeftIcon = /* @__PURE__ */ symbol("arrow-line-left", [
  stroke("M19.6 12H10", 4),
  head(2.8, 12, 180),
]);
export const ArrowLineRightIcon = /* @__PURE__ */ symbol("arrow-line-right", [
  stroke("M4.4 12H14", 4),
  head(21.2, 12, 0),
]);
export const ArrowUpRightIcon = /* @__PURE__ */ symbol("arrow-up-right", [
  stroke("M5.4 18.6L14 10", 4),
  head(20, 4, -45, 1.2),
]);
export const ArrowBackUpIcon = /* @__PURE__ */ symbol("arrow-back-up", [
  stroke("M8.6 9h6a5.2 5.2 0 0 1 0 10.4H11", 3.6),
  head(2.4, 9, 180),
]);
export const ArrowForwardUpIcon = /* @__PURE__ */ symbol("arrow-forward-up", [
  stroke("M15.4 9h-6a5.2 5.2 0 0 0 0 10.4H13", 3.6),
  head(21.6, 9, 0),
]);
export const ArrowBarToLeftIcon = /* @__PURE__ */ symbol(
  "arrow-bar-to-left",
  [stroke("M20 12h-6", 3.8), head(8.4, 12, 180)],
  { back: [rect(1.8, 3, 4.4, 18, 2.2)] },
);
export const ArrowBarToRightIcon = /* @__PURE__ */ symbol(
  "arrow-bar-to-right",
  [stroke("M4 12h6", 3.8), head(15.6, 12, 0)],
  { back: [rect(17.8, 3, 4.4, 18, 2.2)] },
);
export const ArrowAutofitWidthIcon = /* @__PURE__ */ symbol(
  "arrow-autofit-width",
  [
    ...moving("shaft", [stroke("M7 17h10", 3)]),
    ...moving("left", [head(2, 17, 180, 0.85)]),
    ...moving("right", [head(22, 17, 0, 0.85)]),
  ],
  { back: [rect(3, 2.4, 18, 8, 3)] },
);
export const ArrowsDiffIcon = /* @__PURE__ */ symbol("arrows-diff", [
  ...moving("top", [stroke("M4 7h9.6", 3.2), head(21.2, 7, 0, 0.85)]),
  ...moving("bottom", [stroke("M20 17h-9.6", 3.2), head(2.8, 17, 180, 0.85)]),
]);
export const ArrowsMaximizeIcon = /* @__PURE__ */ symbol("arrows-maximize", [
  ...moving("ne", [head(21.2, 2.8, -45, 1.2), stroke("M17 7l-3.4 3.4", 3.4)]),
  ...moving("sw", [head(2.8, 21.2, 135, 1.2), stroke("M7 17l3.4-3.4", 3.4)]),
]);
export const ArrowsMinimizeIcon = /* @__PURE__ */ symbol("arrows-minimize", [
  ...moving("ne", [head(13.4, 10.6, 135, 1.15), stroke("M20.4 3.6l-3 3", 3.4)]),
  ...moving("sw", [head(10.6, 13.4, -45, 1.15), stroke("M3.6 20.4l3-3", 3.4)]),
]);
export const ChevronUpIcon = /* @__PURE__ */ symbol("chevron-up", [
  stroke("M5.4 15.2L12 8.6l6.6 6.6", 4),
]);
export const ChevronDownIcon = /* @__PURE__ */ symbol("chevron-down", [
  stroke("M5.4 8.8l6.6 6.6 6.6-6.6", 4),
]);
export const ChevronLeftIcon = /* @__PURE__ */ symbol("chevron-left", [
  stroke("M15.2 5.4L8.6 12l6.6 6.6", 4),
]);
export const ChevronRightIcon = /* @__PURE__ */ symbol(
  "chevron-right",
  moving("tip", [stroke("M8.8 5.4l6.6 6.6-6.6 6.6", 4)]),
);
export const SelectorIcon = /* @__PURE__ */ symbol("selector", [
  ...moving("up", [head(12, 2.4, -90, 1.05)]),
  ...moving("down", [head(12, 21.6, 90, 1.05)]),
]);
export const CaretDownIcon = /* @__PURE__ */ symbol("caret-down", [
  path("M6.4 8.4H17.6Q20 8.6 18.6 10.6L13.4 16.4Q12 17.8 10.6 16.4L5.4 10.6Q4 8.6 6.4 8.4Z"),
]);
export const CaretRightIcon = /* @__PURE__ */ symbol("caret-right", [
  path("M8.4 6.4Q8.6 4 10.6 5.4L16.4 10.6Q17.8 12 16.4 13.4L10.6 18.6Q8.6 20 8.4 17.6Z"),
]);
export const PlayIcon = /* @__PURE__ */ symbol("play", [
  path("M5.6 5.2Q5.6 2 8.4 3.6L19.4 10.2Q21.8 12 19.4 13.8L8.4 20.4Q5.6 22 5.6 18.8Z"),
]);

export const PauseIcon = /* @__PURE__ */ symbol("pause", [
  ...moving("left", [rect(4.6, 3.4, 5.4, 17.2, 2.2)]),
  ...moving("right", [rect(14, 3.4, 5.4, 17.2, 2.2)]),
]);

export const RefreshIcon = /* @__PURE__ */ symbol("refresh", [
  stroke("M18.8 9.2A7.4 7.4 0 0 0 6.6 7.6", 3.2),
  head(3.8, 12.2, 108, 0.9),
  stroke("M5.2 14.8a7.4 7.4 0 0 0 12.2 1.6", 3.2),
  head(20.2, 11.8, -72, 0.9),
]);

const REPEAT = drawing("repeat", [
  stroke("M4.4 11.4v-.6a4 4 0 0 1 4-4h6.4", 3.2),
  head(21.2, 6.8, 0, 0.9),
  stroke("M19.6 12.6v.6a4 4 0 0 1-4 4H9.2", 3.2),
  head(2.8, 17.2, 180, 0.9),
]);

export const RepeatIcon = /* @__PURE__ */ createGlassIcon(REPEAT);
export const RepeatOffIcon = /* @__PURE__ */ createGlassIcon(struck("repeat-off", REPEAT));
export const RestoreIcon = /* @__PURE__ */ symbol(
  "restore",
  [stroke("M6.2 7.4a7.8 7.8 0 1 1-1.4 7.2", 3.4), head(3.4, 11.6, 112), circle(12.2, 12, 2.8)],
  { back: [circle(12.2, 12, 6)] },
);
export const HistoryIcon = /* @__PURE__ */ symbol(
  "history",
  [
    ...moving("arrow", [stroke("M6.2 7.4a7.8 7.8 0 1 1-1.4 7.2", 3), head(3.4, 11.6, 112, 0.9)]),
    ...moving("hands", [stroke("M12.4 8v4.4l3 2", 2.8)]),
  ],
  { back: [circle(12.2, 12, 7)] },
);
export const LoaderIcon = /* @__PURE__ */ symbol(
  "loader",
  [stroke("M12 3.4a8.6 8.6 0 0 1 8.6 8.6", 4)],
  { back: [stroke(ring(12, 12, 8.6), 4)] },
);

const TRAY = stroke("M3.8 15.8v1.4a3.4 3.4 0 0 0 3.4 3.4h9.6a3.4 3.4 0 0 0 3.4-3.4v-1.4", 3.8);

export const DownloadIcon = /* @__PURE__ */ symbol(
  "download",
  moving("arrow", [stroke("M12 3.6v6", 4), head(12, 16.4, 90, 1.15)]),
  { back: moving("tray", [TRAY]) },
);
export const UploadIcon = /* @__PURE__ */ symbol(
  "upload",
  [stroke("M12 15v-5", 4), head(12, 2.2, -90, 1.15)],
  { back: [TRAY] },
);
export const LogoutIcon = /* @__PURE__ */ symbol(
  "logout",
  [stroke("M10 12h6", 3.6), head(22.4, 12, 0)],
  { back: [rect(2, 2.4, 11.4, 19.2, 4)] },
);
export const ExternalLinkIcon = /* @__PURE__ */ symbol(
  "external-link",
  [stroke("M11.6 12.4L16 8", 3.6), head(21.6, 2.4, -45, 1.25)],
  { back: [rect(2, 5.4, 16.6, 16.6, 4.6)] },
);
