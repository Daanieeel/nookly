/// Screens, machines and what plugs into them.

import { createGlassIcon } from "../glass-icon.tsx";
import { circle, line, path, rect, moving } from "../parts.tsx";
import {
  BERRY,
  BLUE,
  CLOUD_BACK,
  CLOUD_FRONT,
  CLOUD_SHINE,
  EXCLAMATION,
  PINK,
  SLATE,
  TEAL,
  badged,
  drawn,
  struck,
} from "./shapes.ts";

const DESKTOP = drawn("desktop", TEAL, {
  back: [rect(8.4, 15, 7.2, 6.6, 1.6), rect(6, 19.4, 12, 3, 1.5)],
  front: [rect(1.6, 2.6, 20.8, 14.4, 4)],
});

export const DesktopIcon = /* @__PURE__ */ createGlassIcon(DESKTOP);
export const DesktopAlertIcon = /* @__PURE__ */ createGlassIcon(
  badged("desktop-alert", { ...DESKTOP, hue: BERRY }, EXCLAMATION),
);

const LAPTOP = drawn("laptop", SLATE, {
  back: [rect(0.8, 15.8, 22.4, 4.6, 2.3)],
  front: [rect(3.8, 3.6, 16.4, 12.6, 3.2)],
});

export const LaptopIcon = /* @__PURE__ */ createGlassIcon(LAPTOP);
export const LaptopOffIcon = /* @__PURE__ */ createGlassIcon(struck("laptop-off", LAPTOP));

export const MobileIcon = /* @__PURE__ */ createGlassIcon(
  drawn("mobile", SLATE, {
    front: [rect(5.6, 1.4, 12.8, 21.2, 4.2)],
    mark: [line("M10.4 18.6h3.2", 2.1)],
  }),
);

export const TabletIcon = /* @__PURE__ */ createGlassIcon(
  drawn("tablet", SLATE, {
    front: [rect(3, 1.8, 18, 20.4, 4.2)],
    mark: [line("M10 18.4h4", 2.1)],
  }),
);

export const DevicesIcon = /* @__PURE__ */ createGlassIcon(
  drawn("devices", TEAL, {
    back: [rect(1.4, 2.6, 17, 13.6, 3.4)],
    front: [rect(12.4, 8, 10.2, 14.4, 3.2)],
    mark: [line("M16.4 18.8h2.2", 1.8)],
  }),
);

export const AppWindowIcon = /* @__PURE__ */ createGlassIcon(
  drawn("app-window", BLUE, {
    front: [rect(1.8, 3.2, 20.4, 17.6, 4.4)],
    mark: [
      ...moving("bar", [rect(3.6, 8.6, 16.8, 1.9, 0.9)]),
      ...moving("dot-1", [circle(6.2, 6.2, 1.1)]),
      ...moving("dot-2", [circle(9.8, 6.2, 1.1)]),
    ],
  }),
);

export const TerminalIcon = /* @__PURE__ */ createGlassIcon(
  drawn("terminal", SLATE, {
    front: moving("window", [rect(1.8, 3.2, 20.4, 17.6, 4.4)]),
    mark: [
      ...moving("prompt", [line("M6.2 8.4l3.6 3.6-3.6 3.6", 2.4)]),
      ...moving("cursor", [line("M12.6 16h5", 2.4)]),
    ],
  }),
);

export const ServerIcon = /* @__PURE__ */ createGlassIcon(
  drawn("server", SLATE, {
    front: [rect(2.2, 2.4, 19.6, 8.8, 3), rect(2.2, 12.8, 19.6, 8.8, 3)],
    mark: [
      ...moving("light-1", [circle(6.8, 6.8, 1.5)]),
      ...moving("light-2", [circle(6.8, 17.2, 1.5)]),
    ],
  }),
);

export const DatabaseIcon = /* @__PURE__ */ createGlassIcon(
  drawn("database", BLUE, {
    front: [
      path(
        "M3.6 5.4C3.6 3.2 7.4 1.6 12 1.6s8.4 1.6 8.4 3.8V18.6C20.4 20.8 16.6 22.4 12 22.4s-8.4-1.6-8.4-3.8Z",
      ),
    ],
    mark: [line("M4.6 9.2C6.4 11.8 17.6 11.8 19.4 9.2M4.6 15C6.4 17.6 17.6 17.6 19.4 15", 1.8)],
  }),
);

export const ChipIcon = /* @__PURE__ */ createGlassIcon(
  drawn("chip", TEAL, {
    back: [line("M9 2v20M15 2v20M2 9h20M2 15h20", 2.2)],
    front: [rect(5, 5, 14, 14, 3.6)],
    mark: [rect(9.2, 9.2, 5.6, 5.6, 1.6)],
  }),
);

export const PlugIcon = /* @__PURE__ */ createGlassIcon(
  drawn("plug", SLATE, {
    front: [
      path("M5.4 8H18.6V12Q18.6 18.4 12 18.4T5.4 12Z"),
      rect(7.6, 1.4, 3, 9, 1.5),
      rect(13.4, 1.4, 3, 9, 1.5),
      rect(10.4, 16.8, 3.2, 6, 1.6),
    ],
  }),
);

export const KeyboardIcon = /* @__PURE__ */ createGlassIcon(
  drawn("keyboard", SLATE, {
    front: [rect(1.2, 4.4, 21.6, 15.2, 4)],
    mark: [
      ...[5.4, 9.8, 14.2, 18.6].flatMap((x, at) => moving(`key-${at + 1}`, [circle(x, 9.4, 1.35)])),
      ...moving("space", [line("M7.8 15.2h8.4", 2.3)]),
    ],
  }),
);

export const FloppyIcon = /* @__PURE__ */ createGlassIcon(
  drawn("floppy", BLUE, {
    front: [
      path(
        "M2.6 6.4Q2.6 2.6 6.4 2.6H16.2L21.4 7.8V17.6Q21.4 21.4 17.6 21.4H6.4Q2.6 21.4 2.6 17.6Z",
      ),
    ],
    mark: [
      ...moving("label", [rect(6.8, 2.6, 8.4, 5.8, 1.4)]),
      ...moving("disk", [circle(12, 15, 3.2)]),
    ],
  }),
);

export const CameraIcon = /* @__PURE__ */ createGlassIcon(
  drawn("camera", SLATE, {
    back: [rect(7.4, 2.4, 9.2, 7, 2.4)],
    front: [rect(1.6, 5.8, 20.8, 15.8, 4.6)],
    hole: moving("lens", [circle(12, 13.6, 4)]),
  }),
);

export const PhotoIcon = /* @__PURE__ */ createGlassIcon(
  drawn("photo", TEAL, {
    front: [rect(2.2, 2.8, 19.6, 18.4, 4.6)],
    mark: [
      ...moving("sun", [circle(8.2, 8.6, 2)]),
      ...moving("hills", [
        path(
          "M4.8 18.4L10 12.8Q11 11.8 12 12.8L13.6 14.4L15.4 12.6Q16.4 11.6 17.4 12.6L19.4 14.8V18.4Z",
        ),
      ]),
    ],
  }),
);

export const MovieIcon = /* @__PURE__ */ createGlassIcon(
  drawn("movie", SLATE, {
    back: [path("M2.2 6L18.8 1.6Q20 1.4 20.2 2.6L20.8 5.2L3 10Z")],
    front: [rect(2.4, 8.8, 19.2, 13.2, 3.6)],
    mark: [path("M9.8 12.4L15.8 15.4L9.8 18.4Z")],
  }),
);

export const MusicIcon = /* @__PURE__ */ createGlassIcon(
  drawn("music", PINK, {
    front: [circle(6.2, 18, 3.8), circle(17.6, 15.8, 3.8), line("M8.8 18V5.4l11.4-2.6v13", 2.5)],
  }),
);

export const CloudDownloadIcon = /* @__PURE__ */ createGlassIcon(
  drawn("cloud-download", BLUE, {
    back: CLOUD_BACK,
    front: CLOUD_FRONT,
    mark: [line("M12 10.4v7.4M8.6 14.6l3.4 3.4 3.4-3.4", 2.5)],
    shine: CLOUD_SHINE,
  }),
);
