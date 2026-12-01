/// Signs an app uses to say something: notices, states, tools and people.

import { createGlassIcon } from "../glass-icon.tsx";
import { type Part, circle, line, path, rect, turned, moving } from "../parts.tsx";
import {
  BERRY,
  BLUE,
  DISC,
  GRAPE,
  LIME,
  MINUS,
  ORANGE,
  PINK,
  SLATE,
  TEAL,
  YELLOW,
  badged,
  drawn,
  struck,
  STAR,
} from "./shapes.ts";

export const CircleCheckIcon = /* @__PURE__ */ createGlassIcon(
  drawn("circle-check", LIME, {
    front: moving("disc", DISC),
    mark: moving("tick", [line("M7.2 12.4l3.2 3.2 6.2-6.4", 2.9)]),
  }),
);

export const CircleAlertIcon = /* @__PURE__ */ createGlassIcon(
  drawn("circle-alert", BERRY, {
    front: DISC,
    mark: [line("M12 7v6", 2.9), circle(12, 17.2, 1.7)],
  }),
);

export const CircleInfoIcon = /* @__PURE__ */ createGlassIcon(
  drawn("circle-info", BLUE, {
    front: DISC,
    mark: [circle(12, 7, 1.7), line("M12 11.2v6", 2.9)],
  }),
);

export const CircleXIcon = /* @__PURE__ */ createGlassIcon(
  drawn("circle-x", BERRY, {
    front: DISC,
    mark: [line("M8.6 8.6l6.8 6.8M15.4 8.6l-6.8 6.8", 2.9)],
  }),
);

export const OctagonAlertIcon = /* @__PURE__ */ createGlassIcon(
  drawn("octagon-alert", BERRY, {
    front: [
      path(
        "M7 2.8Q7.8 2 9 2H15Q16.2 2 17 2.8L21.2 7Q22 7.8 22 9V15Q22 16.2 21.2 17L17 21.2Q16.2 22 15 22H9Q7.8 22 7 21.2L2.8 17Q2 16.2 2 15V9Q2 7.8 2.8 7Z",
      ),
    ],
    mark: [line("M12 7v6", 2.9), circle(12, 17.2, 1.7)],
  }),
);

const EYE = drawn("eye", BLUE, {
  front: [path("M1 12Q5.2 4 12 4T23 12Q18.8 20 12 20T1 12Z")],
  hole: [circle(12, 12, 4.6)],
  over: "M12 12h.01",
  overWidth: 5,
});

export const EyeIcon = /* @__PURE__ */ createGlassIcon(EYE);
export const EyeOffIcon = /* @__PURE__ */ createGlassIcon(struck("eye-off", EYE));

const FUNNEL = drawn("filter", TEAL, {
  front: [
    path(
      "M3 5.8Q1.4 2.8 4.8 2.8H19.2Q22.6 2.8 21 5.8L15 12.8V19.2Q15 20.8 13.6 21.4L11.4 22.4Q9 23.4 9 20.8V12.8Z",
    ),
  ],
});

export const FilterIcon = /* @__PURE__ */ createGlassIcon(FUNNEL);
export const FilterOffIcon = /* @__PURE__ */ createGlassIcon(struck("filter-off", FUNNEL));

const LABEL = drawn("tag", PINK, {
  front: [
    path(
      "M2.4 5.4Q2.4 2.4 5.4 2.4H11Q12.2 2.4 13 3.2L21.2 11.4Q22.8 13 21.2 14.6L14.6 21.2Q13 22.8 11.4 21.2L3.2 13Q2.4 12.2 2.4 11Z",
    ),
  ],
  hole: [circle(7.8, 7.8, 2.2)],
});

export const TagIcon = /* @__PURE__ */ createGlassIcon(LABEL);
export const TagOffIcon = /* @__PURE__ */ createGlassIcon(struck("tag-off", LABEL));

export const CategoryIcon = /* @__PURE__ */ createGlassIcon(
  drawn("category", GRAPE, {
    front: [
      ...moving("shape-1", [circle(6.8, 6.8, 4.8)]),
      ...moving("shape-2", [rect(13.2, 2, 9, 9, 2.4)]),
      ...moving("shape-3", [
        path("M5.4 14.4Q6.8 12.2 8.2 14.4L11.4 19.8Q12.6 22 10.2 22H3.4Q1 22 2.2 19.8Z"),
      ]),
      ...moving("shape-4", [
        path(
          "M17.6 12.4Q18 12 18.4 12.4L22.6 16.8Q23 17.2 22.6 17.6L18.4 22Q18 22.4 17.6 22L13.4 17.6Q13 17.2 13.4 16.8Z",
        ),
      ]),
    ],
  }),
);

const SOLID_STAR = drawn("star", YELLOW, {
  front: [STAR],
  shine: [path("M5 10.2l3.6-.6")],
});

export const StarFilledIcon = /* @__PURE__ */ createGlassIcon(SOLID_STAR);
export const StarOffIcon = /* @__PURE__ */ createGlassIcon(struck("star-off", SOLID_STAR));

export const PinOffIcon = /* @__PURE__ */ createGlassIcon(
  struck(
    "pin-off",
    drawn("pin-off", BERRY, {
      front: [
        rect(6.2, 1.6, 11.6, 5.4, 2.7),
        path("M8.6 6h6.8l.7 5.8q3.5 1.4 3.5 4.2 0 1.5-1.6 1.5H6Q4.4 17.5 4.4 16q0-2.8 3.5-4.2Z"),
        rect(10.4, 15, 3.2, 8, 1.6),
      ],
    }),
  ),
);

export const HeartIcon = /* @__PURE__ */ createGlassIcon(
  drawn("heart", BERRY, {
    front: [
      path(
        "M12 21.6Q1.6 15 1.6 8.6Q1.6 3 7 3Q10.2 3 12 5.8Q13.8 3 17 3Q22.4 3 22.4 8.6Q22.4 15 12 21.6Z",
      ),
    ],
    shine: [path("M4.2 9C4.4 7 5.4 5.8 7.2 5.6")],
  }),
);

export const FlagIcon = /* @__PURE__ */ createGlassIcon(
  drawn("flag", BERRY, {
    front: [
      line("M4.4 2.8v18.4", 2.8),
      path("M5 4.2Q8.6 1.8 12.6 3.6T20.2 4Q22 3 22 5V13.4Q22 14.4 21 15Q17 17.2 13 15.4T5 15.8Z"),
    ],
  }),
);

export const BellIcon = /* @__PURE__ */ createGlassIcon(
  drawn("bell", YELLOW, {
    back: [circle(12, 19.4, 3.6)],
    front: [
      path(
        "M12 1.8Q19.2 2.2 19.2 9.6V13.2L21.4 16.4Q22.6 18.6 20 18.6H4Q1.4 18.6 2.6 16.4L4.8 13.2V9.6Q4.8 2.2 12 1.8Z",
      ),
    ],
  }),
);

export const BoltIcon = /* @__PURE__ */ createGlassIcon(
  drawn("bolt", YELLOW, {
    front: [
      path(
        "M12.2 1.8Q14.4 0 14 2.8L13 9.2H18.6Q21.4 9.4 19.6 11.6L11.8 22.2Q9.6 24 10 21.2L11 14.8H5.4Q2.6 14.6 4.4 12.4Z",
      ),
    ],
  }),
);

export const BulbIcon = /* @__PURE__ */ createGlassIcon(
  drawn("bulb", YELLOW, {
    back: [rect(8.2, 16, 7.6, 6.6, 2.4)],
    front: [
      path(
        "M12 1.6Q19.8 2 19.8 9.4Q19.8 12.6 17.2 15Q16 16 15.8 17.4H8.2Q8 16 6.8 15Q4.2 12.6 4.2 9.4Q4.2 2 12 1.6Z",
      ),
    ],
    shine: [path("M7 8.8C7.2 6.6 8.6 5 10.8 4.6")],
  }),
);

export const LockIcon = /* @__PURE__ */ createGlassIcon(
  drawn("lock", SLATE, {
    front: [
      ...moving("shackle", [line("M7.4 11V7.4a4.6 4.6 0 0 1 9.2 0V11", 2.9)]),
      ...moving("body", [rect(3.4, 9.6, 17.2, 12.8, 4)]),
    ],
    mark: [circle(12, 16, 2.2)],
  }),
);

export const LockOpenIcon = /* @__PURE__ */ createGlassIcon(
  drawn("lock-open", SLATE, {
    front: [
      ...moving("shackle", [line("M7.4 12V7a4.6 4.6 0 0 1 9-1.3", 2.9)]),
      ...moving("body", [rect(3.4, 10.6, 17.2, 11.8, 4)]),
    ],
    mark: [circle(12, 16.5, 2.2)],
  }),
);

export const KeyIcon = /* @__PURE__ */ createGlassIcon(
  drawn("key", YELLOW, {
    front: [circle(7.6, 12, 6.4), line("M12 12h9.8M17.8 12.4v4.2M21.6 12.4v3", 2.9)],
    hole: [circle(6.8, 12, 2.4)],
  }),
);

const SHIELD: Part[] = [
  path(
    "M10.8 2Q12 1.5 13.2 2L19.6 4.4Q21 5 21 6.6V11.4Q21 19 12.8 22.4Q12 22.7 11.2 22.4Q3 19 3 11.4V6.6Q3 5 4.4 4.4Z",
  ),
];

export const ShieldCheckIcon = /* @__PURE__ */ createGlassIcon(
  drawn("shield-check", LIME, { front: SHIELD, mark: [line("M7.8 11.4l3 3 5.6-5.8", 2.8)] }),
);

export const ShieldLockIcon = /* @__PURE__ */ createGlassIcon(
  drawn("shield-lock", TEAL, {
    front: SHIELD,
    mark: [circle(12, 10, 2.6), rect(10.7, 11, 2.6, 5.8, 1.3)],
  }),
);

export const PaletteIcon = /* @__PURE__ */ createGlassIcon(
  drawn("palette", PINK, {
    front: [
      path(
        "M12 1.8Q22.4 2.2 22.4 11Q22.4 15.6 18 15.6H15.6Q13.2 15.8 14 18Q15.6 22.2 12 22.2Q1.8 21.8 1.6 12Q2 2.2 12 1.8Z",
      ),
    ],
    mark: [
      ...moving("dab-2", [circle(7, 10, 1.75)]),
      ...moving("dab-3", [circle(11.6, 6.6, 1.75)]),
      ...moving("dab-4", [circle(16.8, 8.6, 1.75)]),
      ...moving("dab-1", [circle(7.4, 15.6, 1.75)]),
    ],
  }),
);

export const SwatchIcon = /* @__PURE__ */ createGlassIcon(
  drawn("swatch", PINK, {
    back: [rect(9, 3.4, 7.6, 16.4, 3, "rotate(38 7 18)")],
    front: [rect(2.4, 2.2, 9.6, 19.8, 4)],
    mark: [circle(7.2, 17.2, 1.9)],
  }),
);

export const SparklesIcon = /* @__PURE__ */ createGlassIcon(
  drawn("sparkles", YELLOW, {
    front: [
      ...moving("big", [
        path(
          "M8.4 5.6Q9.4 3.2 10.4 5.6Q11.6 11 16.6 12.2Q19 13.2 16.6 14.2Q11.6 15.4 10.4 20.8Q9.4 23.2 8.4 20.8Q7.2 15.4 2.2 14.2Q-.2 13.2 2.2 12.2Q7.2 11 8.4 5.6Z",
        ),
      ]),
      ...moving("small", [
        path(
          "M17.4 1.8Q18 .4 18.6 1.8Q19.2 4.4 21.8 5Q23.2 5.6 21.8 6.2Q19.2 6.8 18.6 9.4Q18 10.8 17.4 9.4Q16.8 6.8 14.2 6.2Q12.8 5.6 14.2 5Q16.8 4.4 17.4 1.8Z",
        ),
      ]),
    ],
  }),
);

export const ConfettiIcon = /* @__PURE__ */ createGlassIcon(
  drawn("confetti", ORANGE, {
    front: [
      ...moving("cone", [
        path("M3.4 22Q1.4 22.8 2.2 20.8L6.8 9Q7.6 7.4 8.8 8.6L15.4 15.2Q16.6 16.4 15 17.2Z"),
      ]),
      ...moving("bit-1", [circle(19, 15.4, 1.9)]),
      ...moving("bit-2", [circle(9.8, 3.4, 1.9)]),
      ...moving("bit-3", [circle(20.2, 3.8, 2.3)]),
      ...moving("ribbon", [line("M13.2 10.8q.6-4 4.2-4.6", 2.4)]),
    ],
  }),
);

export const TrophyIcon = /* @__PURE__ */ createGlassIcon(
  drawn("trophy", YELLOW, {
    back: [line("M6.6 4.6H3.2Q2.8 10.2 7.4 10.8M17.4 4.6h3.4q.4 5.6-4.2 6.2", 2.4)],
    front: [
      path("M6 2.2H18V9Q18 15 12 15T6 9Z"),
      rect(10.3, 13, 3.4, 7, 1),
      rect(6.6, 18.4, 10.8, 4, 2),
    ],
  }),
);

export const TrashXIcon = /* @__PURE__ */ createGlassIcon(
  drawn("trash-x", SLATE, {
    back: [rect(7.9, 1, 8.2, 5.4, 2.4), rect(2.4, 3.8, 19.2, 5, 2.5)],
    front: [path("M4 7.4H20L19 18.6Q18.6 22.6 14.6 22.6H9.4Q5.4 22.6 5 18.6Z")],
    mark: [line("M9.2 12l5.6 5.6M14.8 12l-5.6 5.6", 2.5)],
  }),
);

const SLANT = "rotate(45 12 12)";

export const EraserIcon = /* @__PURE__ */ createGlassIcon(
  drawn("eraser", PINK, {
    back: [rect(10, 19.6, 12.4, 2.8, 1.4)],
    front: turned(SLANT, [rect(7, 2.2, 10, 18.6, 3.6)]),
    mark: turned(SLANT, [rect(6, 12.8, 12, 2, 0)]),
  }),
);

export const HighlighterIcon = /* @__PURE__ */ createGlassIcon(
  drawn("highlighter", YELLOW, {
    back: [rect(2, 19.2, 20, 3.6, 1.8)],
    front: turned(SLANT, [
      rect(7.8, 0.6, 8.4, 13, 2.8),
      path("M8.6 14.8h6.8l-1.1 3q-.2.8-1 .8h-2.6q-.8 0-1-.8Z"),
    ]),
  }),
);

export const MegaphoneIcon = /* @__PURE__ */ createGlassIcon(
  drawn("megaphone", ORANGE, {
    back: [rect(5.8, 12, 4.4, 10, 2.2)],
    front: [
      ...moving("horn", [
        path(
          "M2.4 8.8Q2.4 7 4.2 7H7.8L16.2 2.8Q18.4 1.8 18.4 4.2V16.8Q18.4 19.2 16.2 18.2L7.8 14H4.2Q2.4 14 2.4 12.2Z",
        ),
      ]),
      ...moving("sound", [line("M21.8 8v5", 2.5)]),
    ],
  }),
);

export const MessagesIcon = /* @__PURE__ */ createGlassIcon(
  drawn("messages", BLUE, {
    back: [rect(8.4, 2.2, 14, 11.6, 4)],
    front: [
      path(
        "M1.6 12.4Q1.6 8 6 8H12.8Q17.2 8 17.2 12.4V13.4Q17.2 17.8 12.8 17.8H8.8L4.4 21.8Q2.2 23.2 2.2 20.8V16.8Q1.6 15.6 1.6 13.8Z",
      ),
    ],
  }),
);

const BUST: Part[] = [
  ...moving("head", [circle(12, 7.2, 5.2)]),
  ...moving("body", [
    path("M3.2 19.8Q4.2 14 12 14T20.8 19.8Q21.2 22.4 18.2 22.4H5.8Q2.8 22.4 3.2 19.8Z"),
  ]),
];
const PERSON = drawn("user", GRAPE, { front: BUST });

export const UserIcon = /* @__PURE__ */ createGlassIcon(PERSON);
export const UserMinusIcon = /* @__PURE__ */ createGlassIcon(
  badged("user-minus", { ...PERSON, hue: BERRY }, MINUS),
);

export const UserCircleIcon = /* @__PURE__ */ createGlassIcon(
  drawn("user-circle", GRAPE, {
    front: DISC,
    mark: [circle(12, 9, 3.6), path("M6 18.4Q7.4 13.8 12 13.8T18 18.4Q15.4 20.4 12 20.4T6 18.4Z")],
  }),
);

export const UsersIcon = /* @__PURE__ */ createGlassIcon(
  drawn("users", GRAPE, {
    back: moving("friend", [
      circle(17.2, 7.4, 4),
      path("M13.4 13.2Q22.8 11.4 23.2 18.4Q23.4 20.4 21.4 20.4H16.8Z"),
    ]),
    front: moving("person", [
      circle(8.8, 8, 4.8),
      path("M1 19.6Q1.8 14 8.8 14T16.6 19.6Q17 22.2 14.2 22.2H3.4Q.6 22.2 1 19.6Z"),
    ]),
  }),
);

export const SmileIcon = /* @__PURE__ */ createGlassIcon(
  drawn("smile", YELLOW, {
    front: DISC,
    mark: [
      ...moving("eyes", [circle(8.4, 9.4, 1.75), circle(15.6, 9.4, 1.75)]),
      ...moving("mouth", [line("M7.8 14.6q4.2 4.2 8.4 0", 2.4)]),
    ],
  }),
);

export const RobotIcon = /* @__PURE__ */ createGlassIcon(
  drawn("robot", TEAL, {
    back: [
      ...moving("antenna", [rect(10.7, 1, 2.6, 6.6, 1.3)]),
      ...moving("ears", [rect(0.6, 10.6, 4, 7, 2), rect(19.4, 10.6, 4, 7, 2)]),
    ],
    front: [rect(3.2, 5.8, 17.6, 16, 5.2)],
    mark: [
      ...moving("eyes", [circle(8.6, 12.2, 2), circle(15.4, 12.2, 2)]),
      ...moving("mouth", [line("M9 17.4h6", 2)]),
    ],
  }),
);

export const PuzzleIcon = /* @__PURE__ */ createGlassIcon(
  drawn("puzzle", LIME, {
    front: [
      path(
        "M3 8Q3 5.8 5.2 5.8H8.4Q7.6 1.4 12 1.4T15.6 5.8H17.2Q19.4 5.8 19.4 8V10.2Q23.4 9.6 23.4 14T19.4 18.2V20.2Q19.4 22.4 17.2 22.4H5.2Q3 22.4 3 20.2Z",
      ),
    ],
  }),
);

export const PresentationIcon = /* @__PURE__ */ createGlassIcon(
  drawn("presentation", TEAL, {
    back: [line("M7.8 22l4.2-7 4.2 7", 2.5)],
    front: [rect(1.8, 2.6, 20.4, 14, 3.2)],
    mark: [line("M6.4 12.2l3.2-3.4 3.2 2.6 4.6-4.6", 2.1)],
  }),
);

export const LineChartIcon = /* @__PURE__ */ createGlassIcon(
  drawn("line-chart", LIME, {
    front: [rect(2, 2.4, 20, 19.2, 4.8)],
    mark: [line("M5.8 15.8l4.2-4.6 3.4 3 5-5.8", 2.5)],
  }),
);

export const PaperPlaneIcon = /* @__PURE__ */ createGlassIcon(
  drawn("paper-plane", BLUE, {
    // The wing on the far side of the fold.
    back: moving("plane", [path("M9.6 13.4V20.2Q9.8 22 11.2 20.8L15 17Z")]),
    front: moving("plane", [
      path("M20.2 2.2Q23 1.2 22 4L16.2 20Q15.2 22.4 13.4 20.6L9.4 14.6L3.4 10.6Q1.6 8.8 4 8Z"),
    ]),
    mark: moving("plane", [line("M10.4 13.6L17.2 6.8", 1.9)]),
  }),
);
