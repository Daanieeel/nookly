/// Files, folders and the other things that hold writing.

import { createGlassIcon } from "../glass-icon.tsx";
import { type Part, circle, line, path, rect, turned, sheer, moving } from "../parts.tsx";
import {
  BERRY,
  BLUE,
  EXCLAMATION,
  FILE_BACK,
  FILE_FRONT,
  FILE_SHINE,
  FOLDER_BACK,
  FOLDER_FRONT,
  FOLDER_SHINE,
  GRAPE,
  LIME,
  ORANGE,
  PLUS,
  SLATE,
  TEAL,
  YELLOW,
  badged,
  drawn,
  struck,
  CLOCK,
} from "./shapes.ts";

const sheet = (name: string, mark: Part[]) =>
  drawn(name, TEAL, { back: FILE_BACK, front: FILE_FRONT, mark, shine: FILE_SHINE });

const file = (name: string, mark: Part[]) => /* @__PURE__ */ createGlassIcon(sheet(name, mark));

export const FileTextIcon = /* @__PURE__ */ file("file-text", [
  line("M7 9.8h3.4M7 14h7.4M7 18.2h5", 2.2),
]);
export const FileCodeIcon = /* @__PURE__ */ file("file-code", [
  line("M8.8 12.4l-2.9 3 2.9 3M12.4 12.4l2.9 3-2.9 3", 2.2),
]);
export const FileDownloadIcon = /* @__PURE__ */ file("file-download", [
  line("M10.6 11v7.6M7.3 15.6l3.3 3.2 3.3-3.2", 2.4),
]);
export const FileUploadIcon = /* @__PURE__ */ file("file-upload", [
  line("M10.6 19v-7.6M7.3 14.4l3.3-3.2 3.3 3.2", 2.4),
]);
export const FileExportIcon = /* @__PURE__ */ file("file-export", [
  line("M6.4 15.4h8M11.2 12.1l3.3 3.3-3.3 3.3", 2.4),
]);
export const FilePlusIcon = /* @__PURE__ */ file("file-plus", [
  line("M10.6 11.6v7.6M6.8 15.4h7.6", 2.5),
]);
export const FileSearchIcon = /* @__PURE__ */ file("file-search", [
  line("M9.8 11.2a3.2 3.2 0 1 0 .01 0M12.2 16.8l2.6 2.6", 2.1),
]);
export const FileSpreadsheetIcon = /* @__PURE__ */ file(
  "file-spreadsheet",
  [6, 11.4].flatMap((x, column) => [
    ...moving(`cell-${column * 2 + 1}`, [rect(x, 11.2, 3.8, 3.2, 0.8)]),
    ...moving(`cell-${column * 2 + 2}`, [rect(x, 16.4, 3.8, 3.2, 0.8)]),
  ]),
);
export const FileDocxIcon = /* @__PURE__ */ file("file-docx", [
  line("M6.2 12l1.8 7 2.6-5 2.6 5 1.8-7", 2),
]);
export const FilePdfIcon = /* @__PURE__ */ file("file-pdf", [
  line("M8.2 19.4v-7.8h3a2.4 2.4 0 0 1 0 4.8h-3", 2.3),
]);
export const FileZipIcon = /* @__PURE__ */ file("file-zip", [
  ...moving("tooth-1", [rect(8, 6.8, 2.6, 2.2, 0.6)]),
  ...moving("tooth-2", [rect(10.6, 9.2, 2.6, 2.2, 0.6)]),
  ...moving("tooth-3", [rect(8, 11.6, 2.6, 2.2, 0.6)]),
  ...moving("tooth-4", [rect(8.2, 15.2, 4.8, 4.6, 1.2)]),
]);
export const FileOffIcon = /* @__PURE__ */ createGlassIcon(
  struck("file-off", { ...sheet("file-off", []), back: [] }),
);

const folder = (name: string, mark?: Part[]) =>
  drawn(name, BLUE, { back: FOLDER_BACK, front: FOLDER_FRONT, mark, shine: FOLDER_SHINE });

export const FolderPlusIcon = /* @__PURE__ */ createGlassIcon(
  folder("folder-plus", [line("M12 11.6v7.4M8.3 15.3h7.4", 2.6)]),
);
export const FolderSearchIcon = /* @__PURE__ */ createGlassIcon(
  folder("folder-search", [line("M11.2 11.8a3 3 0 1 0 .01 0M13.5 17l2.5 2.5", 2.3)]),
);
export const FolderShareIcon = /* @__PURE__ */ createGlassIcon(
  folder("folder-share", [line("M8.4 15.3h7M12.4 12.2l3.2 3.1-3.2 3.1", 2.5)]),
);
export const FolderOpenIcon = /* @__PURE__ */ createGlassIcon(
  drawn("folder-open", BLUE, {
    back: FOLDER_BACK,
    front: [
      path(
        "M3.8 12.2Q4.4 10 6.6 10H20.4Q23.4 10 22.6 12.8L20.8 19.8Q20.2 22 17.8 22H4.4Q1.6 22 2 19.2Z",
      ),
    ],
  }),
);

export const StickyNoteIcon = /* @__PURE__ */ createGlassIcon(
  drawn("sticky-note", YELLOW, {
    back: [path("M14.8 22.4V18.2Q14.8 14.8 18.2 14.8H22.4Z")],
    front: [
      path(
        "M2.6 6.6Q2.6 2.6 6.6 2.6H17.4Q21.4 2.6 21.4 6.6V12.6H17Q12.6 12.6 12.6 17V21.4H6.6Q2.6 21.4 2.6 17.4Z",
      ),
    ],
  }),
);

export const NotebookIcon = /* @__PURE__ */ createGlassIcon(
  drawn("notebook", ORANGE, {
    front: [
      rect(5, 2, 16, 20, 4.4),
      ...moving(
        "rings",
        [5.6, 11, 16.4].map((y) => rect(2, y, 5.4, 2.4, 1.2)),
      ),
    ],
    mark: [line("M10.8 8h6M10.8 12h6", 2.2)],
  }),
);

export const MarkdownIcon = /* @__PURE__ */ createGlassIcon(
  drawn("markdown", SLATE, {
    front: [rect(1.2, 4.6, 21.6, 14.8, 4)],
    mark: [line("M4.8 15.6V8.8l3 3.4 3-3.4v6.8M16.8 8.6v6.8M14 13l2.8 3 2.8-3", 2)],
  }),
);

const CLIP: Part[] = [rect(6, 1.4, 12, 11, 3.8)];
const BOARD: Part[] = [rect(3, 5.8, 18, 16.6, 5.2)];

export const ClipboardIcon = /* @__PURE__ */ createGlassIcon(
  drawn("clipboard", BLUE, {
    back: CLIP,
    front: BOARD,
    mark: [rect(7.6, 9.6, 8.8, 2.8, 1.4)],
  }),
);
export const ClipboardListIcon = /* @__PURE__ */ createGlassIcon(
  drawn("clipboard-list", BLUE, {
    back: CLIP,
    front: BOARD,
    mark: [
      ...moving("dot-1", [circle(7.8, 12, 1.5)]),
      ...moving("dot-2", [circle(7.8, 17.2, 1.5)]),
      ...moving("lines", [line("M12 12h4.6M12 17.2h4.6", 2.4)]),
    ],
  }),
);

const twoCards = (name: string, mark?: Part[]) =>
  drawn(name, SLATE, {
    back: [rect(8, 1.6, 14.4, 14.4, 4.4)],
    front: [rect(1.6, 8, 14.4, 14.4, 4.4)],
    mark,
  });

export const CopyIcon = /* @__PURE__ */ createGlassIcon(twoCards("copy"));
export const CopyPlusIcon = /* @__PURE__ */ createGlassIcon(
  twoCards("copy-plus", [line("M8.8 11.4v7.6M5 15.2h7.6", 2.6)]),
);

export const SheetStackIcon = /* @__PURE__ */ createGlassIcon(
  drawn("sheet-stack", GRAPE, {
    back: [
      ...moving("sheet-1", [sheer(0.55, rect(6.2, 1.4, 11.6, 13, 3.6))]),
      ...moving("sheet-2", [sheer(0.85, rect(4, 5.4, 16, 13, 4))]),
    ],
    front: [rect(2, 10.4, 20, 12.2, 4)],
    mark: [line("M7.2 15.2h9.6M7.2 18.8h5.8", 2.2)],
    shine: [path("M4 14.6C4.1 13.3 4.9 12.5 6.3 12.3")],
  }),
);
export const PapersIcon = /* @__PURE__ */ createGlassIcon(
  drawn("papers", GRAPE, {
    back: [
      ...moving("sheet-left", [sheer(0.55, rect(2.8, 3.2, 13, 15.4, 3.4, "rotate(-15 9.5 11)"))]),
      ...moving("sheet-right", [sheer(0.85, rect(8.4, 2.2, 13, 15.4, 3.4, "rotate(13 15 10)"))]),
    ],
    front: [rect(4, 7.4, 16, 15.2, 4)],
    mark: [line("M8.4 13.2h7.2M8.4 17.4h4.4", 2.2)],
    shine: [path("M6 11.6C6.1 10.3 6.9 9.5 8.3 9.3")],
  }),
);

export const ArchiveIcon = /* @__PURE__ */ createGlassIcon(
  drawn("archive", ORANGE, {
    back: [rect(1.8, 2.8, 20.4, 7.2, 2.6)],
    front: [rect(3.4, 9.4, 17.2, 12.4, 3.8)],
    mark: [line("M9.4 13.8h5.2", 2.7)],
  }),
);

export const BoxIcon = /* @__PURE__ */ createGlassIcon(
  drawn("box", ORANGE, {
    front: [
      path(
        "M10.4 2Q12 1.2 13.6 2L20.4 5.6Q21.8 6.4 21.8 8.2V15.8Q21.8 17.6 20.4 18.4L13.6 22Q12 22.8 10.4 22L3.6 18.4Q2.2 17.6 2.2 15.8V8.2Q2.2 6.4 3.6 5.6Z",
      ),
    ],
    mark: [line("M6.2 8.4L12 11.6l5.8-3.2M12 11.6v6.6", 2.1)],
  }),
);

export const InboxIcon = /* @__PURE__ */ createGlassIcon(
  drawn("inbox", BLUE, {
    back: [rect(5.6, 2.4, 12.8, 10, 2.8)],
    front: [
      path(
        "M2 12.2Q2 10.8 3.4 10.8H7.4Q8.4 14.8 12 14.8T16.6 10.8H20.6Q22 10.8 22 12.2V17.4Q22 21.8 17.6 21.8H6.4Q2 21.8 2 17.4Z",
      ),
    ],
  }),
);

const ENVELOPE = drawn("mail", BLUE, {
  front: [rect(1.6, 4.2, 20.8, 15.6, 4.4)],
  mark: [line("M5.8 9l6.2 4.6L18.2 9", 2.4)],
});

export const MailIcon = /* @__PURE__ */ createGlassIcon(ENVELOPE);
export const MailAlertIcon = /* @__PURE__ */ createGlassIcon(
  badged("mail-alert", { ...ENVELOPE, hue: BERRY }, EXCLAMATION),
);

const RIBBON: Part[] = [
  path(
    "M4.4 6.4Q4.4 2.2 8.6 2.2H15.4Q19.6 2.2 19.6 6.4V20.2Q19.6 23.4 16.8 21.6L13.4 19.4Q12 18.6 10.6 19.4L7.2 21.6Q4.4 23.4 4.4 20.2Z",
  ),
];

export const BookmarkPlusIcon = /* @__PURE__ */ createGlassIcon(
  drawn("bookmark-plus", BLUE, {
    front: RIBBON,
    mark: [line("M12 6.4v7.2M8.4 10h7.2", 2.5)],
  }),
);

const QUILL = "translate(4.4 2.8) rotate(45 12 12)";

export const WritingIcon = /* @__PURE__ */ createGlassIcon(
  drawn("writing", ORANGE, {
    back: [rect(1.8, 2, 14, 18.6, 4.2)],
    front: turned(QUILL, [
      path("M8.4 4.6Q8.4 1.4 12 1.4T15.6 4.6V15.4L13.2 19.8Q12 21.6 10.8 19.8L8.4 15.4Z"),
    ]),
    mark: turned(QUILL, [line("M9.4 7h5.2", 1.6)]),
  }),
);

// Drawn upright, the tip at the top, then leaned to the right.
const PLUME = "rotate(45 12 12)";

export const FeatherIcon = /* @__PURE__ */ createGlassIcon(
  drawn("feather", TEAL, {
    // The far side of the vane, with the split in its edge.
    back: moving(
      "quill",
      turned(PLUME, [
        path("M13-2.4C9 .2 6.2 4 6 8.4L9.8 10.8L6.2 11.2C6.8 14.4 9 16.8 12 18L13.5 8Z"),
      ]),
    ),
    // The near side, and the quill it all grows from.
    front: moving(
      "quill",
      turned(PLUME, [
        path(
          "M13-2.4C17.2.4 18.8 4.2 18.2 8.2L14.4 11.4L17.4 11.2C16.2 14.6 14.4 16.8 12 18C11 11 11 4.4 13-2.4Z",
        ),
        line("M12 16V25.2", 2.5),
      ]),
    ),
  }),
);

export const SquareCheckIcon = /* @__PURE__ */ createGlassIcon(
  drawn("square-check", LIME, {
    front: [rect(2.4, 2.4, 19.2, 19.2, 5.6)],
    mark: [line("M7.2 12.4l3.2 3.2 6.2-6.6", 3)],
  }),
);

const SLANTED = "translate(-1.4 -1.4) rotate(45 12 12)";

export const PencilPlusIcon = /* @__PURE__ */ createGlassIcon(
  badged(
    "pencil-plus",
    drawn("pencil-plus", ORANGE, {
      front: turned(SLANTED, [
        path("M8.2 5Q8.2 1.2 12 1.2T15.8 5V16.4L13.4 21Q12 23 10.6 21L8.2 16.4Z"),
      ]),
      mark: turned(SLANTED, [line("M9.4 7.4h5.2", 1.6)]),
    }),
    PLUS,
  ),
);

// Something to hand in: a sheet of writing with a clock on it.
export const FileTimeIcon = /* @__PURE__ */ createGlassIcon(
  badged(
    "file-time",
    drawn("file-time", BLUE, {
      back: moving("under", [rect(7, 1.2, 14, 17, 4.2)]),
      front: moving("sheet", [rect(2.4, 3.2, 15.6, 19.4, 4.4)]),
      mark: moving("sheet", [line("M6.4 8.4h7.6M6.4 12.6h4.2", 2.3)]),
    }),
    CLOCK,
  ),
);
