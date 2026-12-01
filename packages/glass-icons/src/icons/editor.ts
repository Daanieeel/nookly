/// Symbols for writing: text style, lists, formulas, tables and layouts.

import { createGlassIcon } from "../glass-icon.tsx";
import { type Part, circle, rect, moving, line, path, turned } from "../parts.tsx";
import { struck, BLUE, drawn } from "./shapes.ts";
import { drawing, head, stroke, symbol } from "./symbol.ts";

export const BoldIcon = /* @__PURE__ */ symbol("bold", [
  stroke("M7 5h6a3.5 3.5 0 0 1 0 7H7ZM7 12h7a3.5 3.5 0 0 1 0 7H7Z", 3.8),
]);
export const ItalicIcon = /* @__PURE__ */ symbol("italic", [
  stroke("M10.4 4.8h7.4M6.2 19.2h7.4M14.2 4.8L9.8 19.2", 3.4),
]);
export const StrikethroughIcon = /* @__PURE__ */ symbol(
  "strikethrough",
  [stroke("M3.4 12h17.2", 3.2)],
  {
    back: [
      stroke(
        "M16.4 7.2c-.8-2-2.4-2.8-4.4-2.8-2.8 0-4.4 1.5-4.4 3.6 0 1.8 1.2 3 4.4 4 3.4 1 4.8 2.2 4.8 4.2 0 2.2-1.8 3.4-4.6 3.4-2.3 0-4-.9-4.7-2.8",
        3.4,
      ),
    ],
  },
);
export const HeadingIcon = /* @__PURE__ */ symbol("heading", [
  stroke("M6.4 4.8v14.4M17.6 4.8v14.4M6.4 12h11.2", 3.8),
]);

const heading = (level: number, digit: string) =>
  /* @__PURE__ */ symbol(`heading-${level}`, [
    ...moving("letter", [stroke("M3.2 6v12M10.4 6v12M3.2 12h7.2", 3)]),
    ...moving("digit", [stroke(digit, 2.7)]),
  ]);

export const Heading1Icon = /* @__PURE__ */ heading(1, "M15.8 12.6l2.8-1.8V18");
export const Heading2Icon = /* @__PURE__ */ heading(
  2,
  "M15.4 12.6c.4-1.4 1.4-2 2.7-2 1.6 0 2.5.9 2.5 2.2 0 .8-.4 1.5-1.2 2.3L15.6 18h5.2",
);
export const Heading3Icon = /* @__PURE__ */ heading(
  3,
  "M15.6 10.8h4.8l-2.8 3c2 0 3.2.9 3.2 2.2 0 1.3-1.2 2.2-2.8 2.2-1.2 0-2.2-.5-2.7-1.4",
);
export const Heading4Icon = /* @__PURE__ */ heading(4, "M19.2 18.2v-7.4L15 16h6.2");
export const Heading5Icon = /* @__PURE__ */ heading(
  5,
  "M20.2 10.8H16l-.4 3.4c.6-.5 1.4-.7 2.4-.7 1.6 0 2.8.9 2.8 2.4s-1.2 2.4-2.8 2.4c-1.2 0-2.2-.5-2.7-1.4",
);
export const Heading6Icon = /* @__PURE__ */ heading(
  6,
  "M20 11.4c-.5-.5-1.1-.7-1.8-.7-1.8 0-2.8 1.6-2.8 4.2 0 2.4 1.1 3.4 2.8 3.4 1.5 0 2.7-.9 2.7-2.4s-1.1-2.3-2.6-2.3c-1.2 0-2.3.6-2.8 1.6",
);

export const LetterCaseIcon = /* @__PURE__ */ symbol(
  "letter-case",
  [stroke("M2.8 18.6L8 5.4l5.2 13.2M4.8 14.2h6.4", 3.2)],
  { back: [stroke("M18 11.8a3.2 3.2 0 1 0 .01 0M21.2 11.6v7", 3)] },
);
export const TextSizeIcon = /* @__PURE__ */ symbol(
  "text-size",
  [stroke("M2.8 7.2V5h11.4v2.2M8.5 5v14M6.4 19h4.2", 3.2)],
  { back: [stroke("M13.8 13.4V12h7.6v1.4M17.6 12v7M16.2 19H19", 2.8)] },
);
export const SpellcheckIcon = /* @__PURE__ */ symbol(
  "spellcheck",
  [stroke("M11.2 16.8l3.2 3.2 6.4-6.8", 3.4)],
  { back: [stroke("M3.4 14L8.4 4l5 10M5.4 10.6h6", 3.2)] },
);

export const ListIcon = /* @__PURE__ */ symbol(
  "list",
  [6, 12, 18].flatMap((y, at) => moving(`bullet-${at + 1}`, [circle(4.4, y, 2.4)])),
  { back: [stroke("M11 6h9.4M11 12h9.4M11 18h9.4", 3.4)] },
);
export const ListChecksIcon = /* @__PURE__ */ symbol(
  "list-checks",
  [stroke("M2.8 5.8l2 2L8.4 4M2.8 12l2 2 3.6-3.8M2.8 18.2l2 2 3.6-3.8", 2.6)],
  { back: [stroke("M13 6h7.6M13 12h7.6M13 18h7.6", 3.4)] },
);
export const ListNumbersIcon = /* @__PURE__ */ symbol(
  "list-numbers",
  [stroke("M3.6 4.8L5.4 3.6v5.6M3.4 14.4c.2-1 .9-1.5 1.8-1.5 1.8 0 2.1 1.8.7 3.2L3.4 19h4.2", 2.5)],
  { back: [stroke("M12.6 6h8M12.6 12h8M12.6 18h8", 3.4)] },
);
export const ListDetailsIcon = /* @__PURE__ */ symbol(
  "list-details",
  [
    ...moving("box-1", [rect(2.4, 2.8, 8, 8, 2.6)]),
    ...moving("box-2", [rect(2.4, 13.2, 8, 8, 2.6)]),
  ],
  { back: [stroke("M14.2 5h6.4M14.2 9h3.6M14.2 15.4h6.4M14.2 19.4h3.6", 2.8)] },
);

export const CodeIcon = /* @__PURE__ */ symbol(
  "code",
  [stroke("M7.4 7L2.8 12l4.6 5M16.6 7l4.6 5-4.6 5", 3.6)],
  { back: [stroke("M13.8 4.4l-3.6 15.2", 3)] },
);
export const NumberIcon = /* @__PURE__ */ symbol("number", [
  stroke("M10 3.8L7.4 20.2M16.6 3.8L14 20.2M4.8 8.8h15M3.8 15.2h15", 3),
]);
export const SumIcon = /* @__PURE__ */ symbol("sum", [
  stroke("M17.8 7.8V4.8H6.4L12.8 12l-6.4 7.2h11.4v-3", 3.4),
]);
export const FunctionIcon = /* @__PURE__ */ symbol(
  "function",
  [stroke("M3.4 19.8c2.8.4 4.2-1 4.8-3.8L10 8c.6-2.8 2-4.2 4.8-3.8M6.2 11h7.2", 3)],
  { back: [stroke("M15 14l5.6 6.2M20.6 14L15 20.2", 3)] },
);
export const MathSymbolsIcon = /* @__PURE__ */ symbol(
  "math-symbols",
  [stroke("M6.6 3.4v6.8M3.2 6.8H10M4.2 14.6l4.8 4.8M9 14.6l-4.8 4.8", 3)],
  { back: [stroke("M14.4 6.8h6.4M14.4 15h6.4M14.4 19.4h6.4", 3)] },
);
export const MathFractionIcon = /* @__PURE__ */ symbol(
  "math-fraction",
  [stroke("M3.6 12h16.8", 3.4)],
  {
    back: [
      ...moving("top", [rect(7.4, 1.6, 9.2, 7.4, 2.6)]),
      ...moving("bottom", [rect(7.4, 15, 9.2, 7.4, 2.6)]),
    ],
  },
);
export const RegexIcon = /* @__PURE__ */ symbol(
  "regex",
  [stroke("M16.4 3.6v10M12.2 6.2l8.4 4.8M20.6 6.2L12.2 11", 3)],
  { back: [rect(2.8, 13.4, 8, 8, 2.6)] },
);
export const ReplaceIcon = /* @__PURE__ */ symbol(
  "replace",
  [
    ...moving("target", [rect(12, 12, 10, 10, 3)]),
    ...moving("arrow", [stroke("M12.8 5h1.4a4 4 0 0 1 4 4", 2.8), head(18.2, 11, 90, 0.6)]),
  ],
  { back: [rect(2, 2, 8.4, 8.4, 2.8)] },
);
export const TransformIcon = /* @__PURE__ */ symbol(
  "transform",
  [circle(5.4, 5.4, 3.4), circle(18.6, 5.4, 3.4), circle(5.4, 18.6, 3.4), circle(18.6, 18.6, 3.4)],
  { back: [stroke("M5.4 5.4h13.2v13.2H5.4Z", 2.6)] },
);
export const SelectAllIcon = /* @__PURE__ */ symbol("select-all", [rect(7.4, 7.4, 9.2, 9.2, 2.6)], {
  back: [
    stroke(
      "M3.2 7V5.8a2.6 2.6 0 0 1 2.6-2.6H7M17 3.2h1.2a2.6 2.6 0 0 1 2.6 2.6V7M20.8 17v1.2a2.6 2.6 0 0 1-2.6 2.6H17M7 20.8H5.8a2.6 2.6 0 0 1-2.6-2.6V17M11 3.2h2M11 20.8h2M3.2 11v2M20.8 11v2",
      2.8,
    ),
  ],
});

// A magnifier like the search icon's, with the sign cut into its lens.
const magnifier = (name: string, sign: string) =>
  /* @__PURE__ */ symbol(name, [circle(10, 10, 8.6)], {
    back: [stroke("M13.4 13.4l7.2 7.2", 5)],
    mark: [stroke(sign, 2.6)],
  });

export const ZoomInIcon = /* @__PURE__ */ magnifier("zoom-in", "M6.2 10h7.6M10 6.2v7.6");
export const ZoomOutIcon = /* @__PURE__ */ magnifier("zoom-out", "M6.2 10h7.6");
export const MaximizeIcon = /* @__PURE__ */ symbol(
  "maximize",
  [
    stroke(
      "M3.6 8.4V6.2a2.6 2.6 0 0 1 2.6-2.6h2.2M15.6 3.6h2.2a2.6 2.6 0 0 1 2.6 2.6v2.2M20.4 15.6v2.2a2.6 2.6 0 0 1-2.6 2.6h-2.2M8.4 20.4H6.2a2.6 2.6 0 0 1-2.6-2.6v-2.2",
      3.4,
    ),
  ],
  { back: [rect(7.6, 7.6, 8.8, 8.8, 2.6)] },
);
export const SeparatorIcon = /* @__PURE__ */ symbol("separator", [
  ...moving("line", [stroke("M3.6 12h16.8", 3.4)]),
  ...moving("up", [head(12, 2.2, -90, 0.8)]),
  ...moving("down", [head(12, 21.8, 90, 0.8)]),
]);
export const RectangleIcon = /* @__PURE__ */ symbol("rectangle", [rect(2, 5.4, 20, 13.2, 4)]);
export const RectangleTallIcon = /* @__PURE__ */ symbol("rectangle-tall", [
  rect(5.4, 2, 13.2, 20, 4),
]);

// A window with one side as a solid column, and the arrow that moves it in what is left.
const sidebar = (name: string, left: number, arrow?: string) =>
  /* @__PURE__ */ symbol(
    name,
    [
      ...moving("column", [rect(left, 2.8, 7.8, 18.4, 3.6)]),
      ...(arrow ? moving("arrow", [stroke(arrow, 3)]) : []),
    ],
    { back: [rect(2, 2.8, 20, 18.4, 4.6)] },
  );

export const SidebarLeftIcon = /* @__PURE__ */ sidebar("sidebar-left", 2);
export const SidebarRightIcon = /* @__PURE__ */ sidebar("sidebar-right", 14.2);
export const SidebarLeftCollapseIcon = /* @__PURE__ */ sidebar(
  "sidebar-left-collapse",
  2,
  "M17.6 8.8L14.4 12l3.2 3.2",
);
export const SidebarLeftExpandIcon = /* @__PURE__ */ sidebar(
  "sidebar-left-expand",
  2,
  "M14.6 8.8l3.2 3.2-3.2 3.2",
);
export const SidebarRightCollapseIcon = /* @__PURE__ */ sidebar(
  "sidebar-right-collapse",
  14.2,
  "M6.4 8.8L9.6 12l-3.2 3.2",
);
export const SidebarRightExpandIcon = /* @__PURE__ */ sidebar(
  "sidebar-right-expand",
  14.2,
  "M9.4 8.8L6.2 12l3.2 3.2",
);

// A table: the row that matters in front, the rest behind.
const CELL_ROWS = (y: number): Part[] => [rect(2, y, 9, 5, 1.6), rect(13, y, 9, 5, 1.6)];
const TABLE = drawing("table", [rect(2, 2.4, 20, 6.4, 2.8)], {
  back: [...CELL_ROWS(10), ...CELL_ROWS(16.6)],
});

export const TableIcon = /* @__PURE__ */ createGlassIcon(TABLE);
export const TableOffIcon = /* @__PURE__ */ createGlassIcon(struck("table-off", TABLE));
export const TableRowIcon = /* @__PURE__ */ symbol("table-row", [rect(2, 8.9, 20, 6.2, 2.6)], {
  back: [rect(2, 2, 20, 4.8, 2), rect(2, 17.2, 20, 4.8, 2)],
});

const tile = (n: number, x: number, y: number): Part => ({
  ...rect(x, y, 9, 9, 3),
  move: `tile-${n}`,
});

export const GridIcon = /* @__PURE__ */ symbol("grid", [tile(1, 2.2, 2.2), tile(3, 12.8, 12.8)], {
  back: [tile(2, 12.8, 2.2), tile(4, 2.2, 12.8)],
});
export const GridPlusIcon = /* @__PURE__ */ symbol(
  "grid-plus",
  [tile(1, 2.2, 2.2), ...moving("plus", [stroke("M17.3 13.6v7.4M13.6 17.3H21", 3.2)])],
  { back: [tile(2, 12.8, 2.2), tile(4, 2.2, 12.8)] },
);
export const RowsIcon = /* @__PURE__ */ symbol("rows", [rect(2.4, 2.8, 19.2, 8.4, 3)], {
  back: [rect(2.4, 12.8, 19.2, 8.4, 3)],
});
export const KanbanIcon = /* @__PURE__ */ symbol(
  "kanban",
  [
    ...moving("column-1", [rect(2, 2.6, 5.8, 18.8, 2.4)]),
    ...moving("column-3", [rect(16.2, 2.6, 5.8, 15.4, 2.4)]),
  ],
  { back: [...moving("column-2", [rect(9.1, 2.6, 5.8, 11.4, 2.4)])] },
);

const COLUMN_LEFT = rect(2.4, 2.6, 8.4, 18.8, 3);
const COLUMN_RIGHT = rect(13.2, 2.6, 8.4, 18.8, 3);
const ROW_TOP = rect(2.6, 2.4, 18.8, 8.4, 3);
const ROW_BOTTOM = rect(2.6, 13.2, 18.8, 8.4, 3);

// The row or column that is there stays behind, and what happens beside it is in front.
const beside = (name: string, there: Part, sign: string) =>
  /* @__PURE__ */ symbol(name, [stroke(sign, 3.4)], { back: [there] });

export const ColumnInsertLeftIcon = /* @__PURE__ */ beside(
  "column-insert-left",
  COLUMN_RIGHT,
  "M6 8v8M2 12h8",
);
export const ColumnInsertRightIcon = /* @__PURE__ */ beside(
  "column-insert-right",
  COLUMN_LEFT,
  "M18 8v8M14 12h8",
);
export const ColumnRemoveIcon = /* @__PURE__ */ beside(
  "column-remove",
  COLUMN_LEFT,
  "M14.8 9.2l5.6 5.6M20.4 9.2l-5.6 5.6",
);
export const RowInsertTopIcon = /* @__PURE__ */ beside(
  "row-insert-top",
  ROW_BOTTOM,
  "M12 2v8M8 6h8",
);
export const RowInsertBottomIcon = /* @__PURE__ */ beside(
  "row-insert-bottom",
  ROW_TOP,
  "M12 14v8M8 18h8",
);
export const RowRemoveIcon = /* @__PURE__ */ beside(
  "row-remove",
  ROW_TOP,
  "M9.2 14.8l5.6 5.6M14.8 14.8l-5.6 5.6",
);

const ACROSS = "rotate(-45 12 12)";
const ALONG = "rotate(45 12 12)";

export const PencilRulerIcon = /* @__PURE__ */ createGlassIcon(
  drawn("pencil-ruler", BLUE, {
    back: moving("ruler", turned(ACROSS, [rect(8.6, -0.6, 6.8, 25.2, 2.2)])),
    front: moving(
      "pencil",
      turned(ALONG, [
        path("M8.6 2.6Q8.6-.2 12-.2T15.4 2.6V17.4L13.2 22.2Q12 24.2 10.8 22.2L8.6 17.4Z"),
      ]),
    ),
    mark: moving("pencil", turned(ALONG, [line("M9.8 5.4h4.4M9.8 16.4h4.4", 1.5)])),
  }),
);
