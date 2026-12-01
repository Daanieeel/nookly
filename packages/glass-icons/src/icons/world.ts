/// Places, nature and food.

import { createGlassIcon } from "../glass-icon.tsx";
import { circle, line, path, rect, turned, moving } from "../parts.tsx";
import {
  BERRY,
  BLUE,
  DISC,
  GRAPE,
  LIME,
  ORANGE,
  PINK,
  SLATE,
  TEAL,
  YELLOW,
  drawn,
} from "./shapes.ts";

export const WorldIcon = /* @__PURE__ */ createGlassIcon(
  drawn("world", BLUE, {
    front: DISC,
    mark: [
      line("M2.8 12h18.4M12 2.8c-5.2 4.8-5.2 13.6 0 18.4M12 2.8c5.2 4.8 5.2 13.6 0 18.4", 1.7),
    ],
  }),
);

export const MapPinIcon = /* @__PURE__ */ createGlassIcon(
  drawn("map-pin", BERRY, {
    front: [
      path(
        "M12 1.4Q20.6 1.8 20.6 10Q20.6 15.6 13.4 22.2Q12 23.4 10.6 22.2Q3.4 15.6 3.4 10Q3.4 1.8 12 1.4Z",
      ),
    ],
    hole: [circle(12, 9.8, 3.3)],
  }),
);

export const HomeIcon = /* @__PURE__ */ createGlassIcon(
  drawn("home", ORANGE, {
    front: [
      path(
        "M10.4 2.6Q12 1.4 13.6 2.6L21 8.6Q22.2 9.6 22.2 11.2V18.4Q22.2 22 18.6 22H5.4Q1.8 22 1.8 18.4V11.2Q1.8 9.6 3 8.6Z",
      ),
    ],
    mark: [rect(9.2, 13.8, 5.6, 8.2, 1.8)],
  }),
);

export const BriefcaseIcon = /* @__PURE__ */ createGlassIcon(
  drawn("briefcase", ORANGE, {
    front: [line("M8.6 8V5.4q0-2 2-2h2.8q2 0 2 2V8", 2.7), rect(1.8, 6.8, 20.4, 15.2, 4.4)],
    mark: [rect(1.8, 12.4, 20.4, 1.9, 0)],
  }),
);

export const PlaneIcon = /* @__PURE__ */ createGlassIcon(
  drawn("plane", BLUE, {
    front: [
      path(
        "M12 1.2Q14 1.4 14 4.4V8.8L21.6 13.4Q22.6 14 22.6 15.2V17.4L14 14.8V18.2L16.6 20.2V22.8L12 21.4L7.4 22.8V20.2L10 18.2V14.8L1.4 17.4V15.2Q1.4 14 2.4 13.4L10 8.8V4.4Q10 1.4 12 1.2Z",
      ),
    ],
  }),
);

export const RocketIcon = /* @__PURE__ */ createGlassIcon(
  drawn("rocket", BERRY, {
    back: [
      ...moving("fins", [
        path("M7.4 11.6L2.8 16.4V21L7.4 18.4Z"),
        path("M16.6 11.6l4.6 4.8V21l-4.6-2.6Z"),
      ]),
      ...moving("flame", [path("M9 17h6l-3 6.4Z")]),
    ],
    front: [path("M12 1.2Q17.8 5.4 17.8 12V18H6.2V12Q6.2 5.4 12 1.2Z")],
    hole: [circle(12, 9.6, 2.6)],
  }),
);

export const SunIcon = /* @__PURE__ */ createGlassIcon(
  drawn("sun", YELLOW, {
    front: [
      ...moving("disc", [circle(12, 12, 5.6)]),
      ...moving(
        "rays",
        [0, 45, 90, 135, 180, 225, 270, 315].map((angle) =>
          rect(10.7, 0.4, 2.6, 4.4, 1.3, `rotate(${angle} 12 12)`),
        ),
      ),
    ],
  }),
);

export const MoonIcon = /* @__PURE__ */ createGlassIcon(
  drawn("moon", GRAPE, {
    front: [
      path(
        "M10.4 2.4Q8.8 5.4 9.4 9.2Q11 15.4 17.4 15.2Q19.6 15.2 21.8 14Q20.2 22 12.2 22.2Q2.2 22 1.8 12Q2.4 3.4 10.4 2.4Z",
      ),
    ],
  }),
);

export const FlameIcon = /* @__PURE__ */ createGlassIcon(
  drawn("flame", ORANGE, {
    front: [
      path(
        "M12.4 1.2Q13 5.4 16.6 8.4Q20.6 11.8 20.6 15Q20 22.4 12 22.6Q4 22.4 3.4 15Q3.6 11.2 6.4 8.4Q6.8 10.8 9 11.6Q8.2 5.8 12.4 1.2Z",
      ),
    ],
    mark: [path("M12 13Q15.8 16.2 14.8 18.6Q14 20.2 12 20.2T9.2 18.6Q8.2 16.2 12 13Z")],
  }),
);

export const LeafIcon = /* @__PURE__ */ createGlassIcon(
  drawn("leaf", LIME, {
    front: [
      path("M21 3Q22.4 15 15.2 19.2Q9.6 22.2 5.6 18.8Q2.2 14.8 5 9.4Q9 2.2 21 3Z"),
      line("M3.2 21l3.4-3.4", 2.6),
    ],
    mark: [line("M6.6 17.6Q10 11.8 15.2 8.8", 2)],
  }),
);

export const PlantIcon = /* @__PURE__ */ createGlassIcon(
  drawn("plant", LIME, {
    back: [path("M6 14.4H18L16.8 20.4Q16.4 22.6 14.2 22.6H9.8Q7.6 22.6 7.2 20.4Z")],
    front: [
      ...moving("leaf-left", [path("M11 12.2Q3.2 12.8 2.8 4.8Q10.4 4.4 11 12.2Z")]),
      ...moving("leaf-right", [path("M13 12.2Q13.2 2.2 21.2 1.8Q21.8 11.4 13 12.2Z")]),
      rect(10.7, 10, 2.6, 6, 1.3),
    ],
  }),
);

export const SeedlingIcon = /* @__PURE__ */ createGlassIcon(
  drawn("seedling", LIME, {
    back: [rect(3.4, 19, 17.2, 3.6, 1.8)],
    front: [
      line("M12 20v-8", 2.9),
      path("M11.6 14Q2.8 14.4 2.4 6Q11 5.6 11.6 14Z"),
      path("M12.4 12Q12.8 3.4 21.4 3Q21.8 11.8 12.4 12Z"),
    ],
  }),
);

export const FlowerIcon = /* @__PURE__ */ createGlassIcon(
  drawn("flower", PINK, {
    back: [line("M12 14v8", 2.8)],
    front: [
      circle(12, 4.8, 3.8),
      circle(16.6, 8.2, 3.8),
      circle(14.8, 13.4, 3.8),
      circle(9.2, 13.4, 3.8),
      circle(7.4, 8.2, 3.8),
      circle(12, 9.6, 3.6),
    ],
    hole: [circle(12, 9.6, 2.5)],
  }),
);

export const AppleIcon = /* @__PURE__ */ createGlassIcon(
  drawn("apple", BERRY, {
    back: [path("M12 6.4Q11.2.8 17.4 1Q17.6 6 12 6.4Z")],
    front: [
      path(
        "M12 7.4Q14 5.6 16.8 6Q21.4 7 21.4 12.4Q21.4 16.6 18.6 20Q16.4 23 13.8 22Q12 21.2 10.2 22Q7.6 23 5.4 20Q2.6 16.6 2.6 12.4Q2.6 7 7.2 6Q10 5.6 12 7.4Z",
      ),
    ],
    shine: [path("M5.2 12C5.4 10.4 6.2 9.2 7.8 8.8")],
  }),
);

export const CakeIcon = /* @__PURE__ */ createGlassIcon(
  drawn("cake", PINK, {
    front: [
      rect(2.4, 10.4, 19.2, 12, 3.4),
      rect(10.7, 5, 2.6, 7, 1.3),
      ...moving("flame", [circle(12, 3.4, 2.2)]),
    ],
    mark: [line("M3 15.4q2.25 2.6 4.5 0t4.5 0 4.5 0 4.5 0", 1.9)],
  }),
);

export const BreadIcon = /* @__PURE__ */ createGlassIcon(
  drawn("bread", ORANGE, {
    front: [
      path(
        "M12 3.6Q22.8 3.6 22.8 9.4Q22.8 12.2 20.4 13V18.2Q20.4 21 17.6 21H6.4Q3.6 21 3.6 18.2V13Q1.2 12.2 1.2 9.4Q1.2 3.6 12 3.6Z",
      ),
    ],
    mark: [line("M8.8 8.4l-1.8 3.4M13.8 8.4L12 11.8M18.4 8.8L17 11.4", 1.9)],
  }),
);

export const BeerIcon = /* @__PURE__ */ createGlassIcon(
  drawn("beer", YELLOW, {
    back: [circle(6.2, 5.6, 3.2), circle(10.6, 4.2, 3.6), circle(14.6, 5.8, 3)],
    front: [
      rect(3.6, 7, 13, 15.4, 3.4),
      line("M17 10.4h1.4q2.8 0 2.8 2.8v2.4q0 2.8-2.8 2.8H17", 2.5),
    ],
    mark: [line("M7.8 11.6v6.2M12.4 11.6v6.2", 2)],
  }),
);

export const CoffeeIcon = /* @__PURE__ */ createGlassIcon(
  drawn("coffee", ORANGE, {
    back: [line("M7.4 2.4v3.4M12.4 2.4v3.4", 2.5)],
    front: [
      path("M2.8 8.6H17.2V15.2Q17.2 22 10 22T2.8 15.2Z"),
      line("M17.4 10.8h1.2q2.8 0 2.8 2.8t-3.8 3.4", 2.5),
    ],
  }),
);

export const SoupIcon = /* @__PURE__ */ createGlassIcon(
  drawn("soup", ORANGE, {
    back: [line("M8.4 2.4q-1.8 2.2 0 4.2M14.6 2.4q-1.8 2.2 0 4.2", 2.4)],
    front: [path("M1.8 10H22.2Q22.2 17.8 15.8 20.4V22.4H8.2V20.4Q1.8 17.8 1.8 10Z")],
  }),
);

export const SaladIcon = /* @__PURE__ */ createGlassIcon(
  drawn("salad", LIME, {
    back: [circle(7, 9.4, 4.4), circle(13, 7.4, 5), circle(18.4, 10.2, 3.8)],
    front: [path("M1.8 12.4H22.2Q21.6 22.2 12 22.2T1.8 12.4Z")],
  }),
);

export const FriedEggIcon = /* @__PURE__ */ createGlassIcon(
  drawn("fried-egg", YELLOW, {
    front: [
      path(
        "M12.4 2Q18.6 2.2 19.2 7.8Q23.4 11 21.8 16.2Q19.8 22.2 13 21.8Q4.2 22.8 2.4 16Q1.2 11 5.2 8.2Q6.4 2.2 12.4 2Z",
      ),
    ],
    hole: [circle(12, 12.4, 4.8)],
    over: "M12 12.4h.01",
    overWidth: 5.4,
  }),
);

export const FishIcon = /* @__PURE__ */ createGlassIcon(
  drawn("fish", TEAL, {
    front: [
      ...moving("body", [
        path("M5.6 12Q9.4 4.8 14.8 5Q20.2 5.4 23 12Q20.2 18.6 14.8 19Q9.4 19.2 5.6 12Z"),
      ]),
      ...moving("tail", [path("M8 12L2.2 6.6Q1 5.8 1 7.4V16.6Q1 18.2 2.2 17.4Z")]),
    ],
    mark: [circle(17.4, 10.4, 1.7)],
  }),
);

export const PigIcon = /* @__PURE__ */ createGlassIcon(
  drawn("pig", PINK, {
    back: [path("M3.2 10L3 2.4L10.4 5Z"), path("M20.8 10L21 2.4L13.6 5Z")],
    front: [circle(12, 13, 9.4)],
    mark: [
      ...moving("eyes", [circle(8.2, 9.8, 1.5), circle(15.8, 9.8, 1.5)]),
      ...moving("snout", [rect(7.4, 13, 9.2, 5.8, 2.9)]),
    ],
    over: "M10.4 15.9h.01M13.6 15.9h.01",
  }),
);

export const PepperIcon = /* @__PURE__ */ createGlassIcon(
  drawn("pepper", BERRY, {
    back: [line("M13.6 7.6q.2-4.2 5-5.2", 2.8)],
    front: [
      path("M8.4 8.4Q13.4 5.4 17.8 8.6Q20.4 13.8 15 18.8Q9.8 23.4 2.2 21.8Q8.2 18 8.4 12.6Z"),
    ],
  }),
);

export const ChefHatIcon = /* @__PURE__ */ createGlassIcon(
  drawn("chef-hat", SLATE, {
    front: [
      path(
        "M6.4 22V14.2Q1.8 13.4 1.8 9Q2.2 4.4 7 4.6Q8.4 1.6 12 1.6T17 4.6Q21.8 4.4 22.2 9Q22.2 13.4 17.6 14.2V22Z",
      ),
    ],
    mark: [rect(6.4, 16.8, 11.2, 1.9, 0)],
  }),
);

export const FootballIcon = /* @__PURE__ */ createGlassIcon(
  drawn("football", SLATE, {
    front: DISC,
    mark: [
      path("M12 7.2L16.6 10.6L14.8 16H9.2L7.4 10.6Z"),
      line("M12 7.2V3M16.6 10.6l4-1.4M14.8 16l2.4 3.4M9.2 16l-2.4 3.4M7.4 10.6l-4-1.4", 1.6),
    ],
  }),
);

export const PawIcon = /* @__PURE__ */ createGlassIcon(
  drawn("paw", ORANGE, {
    front: [
      ...moving("pad", [
        path(
          "M12 11.8Q16.2 11.8 18.6 16.8Q20.4 22 15.8 22Q14 22 12 21Q10 22 8.2 22Q3.6 22 5.4 16.8Q7.8 11.8 12 11.8Z",
        ),
      ]),
      ...moving("toe-1", [circle(4.2, 10.4, 2.8)]),
      ...moving("toe-2", [circle(8.8, 5, 2.9)]),
      ...moving("toe-3", [circle(15.2, 5, 2.9)]),
      ...moving("toe-4", [circle(19.8, 10.4, 2.8)]),
    ],
  }),
);

export const DrumstickIcon = /* @__PURE__ */ createGlassIcon(
  drawn("drumstick", ORANGE, {
    back: [line("M9.6 14.4l-4.8 4.8", 3.4), circle(3.4, 17.8, 2.4), circle(6.2, 20.6, 2.4)],
    front: [
      path(
        "M13.6 1.8Q20.4 1.6 22 7.2Q23.2 12.8 17.8 15.6Q14.2 17.4 10.8 16.4L7.6 13.2Q6.4 9.8 8.4 6.2Q10.4 2.4 13.6 1.8Z",
      ),
    ],
    shine: [path("M10.6 7.2c.8-1.4 2-2.4 3.6-2.8")],
  }),
);

const STEAK =
  "M9.4 2.8Q16.6 1.4 20.4 5.4Q24 10 19.8 14.2Q15.6 18.8 8.4 18Q2 17 2 11.8Q2.2 4.4 9.4 2.8Z";

export const SteakIcon = /* @__PURE__ */ createGlassIcon(
  drawn("steak", BERRY, {
    back: turned("translate(0 3.4)", [path(STEAK)]),
    front: [path(STEAK)],
    hole: [circle(9, 10.8, 2.8)],
    shine: [path("M13 5.2c2-.2 3.8.4 5 1.8")],
  }),
);

export const BackpackIcon = /* @__PURE__ */ createGlassIcon(
  drawn("backpack", BLUE, {
    // The handle, and a pocket on each side.
    back: [
      ...moving("loop", [line("M8.8 7V5Q8.8 2 12 2T15.2 5V7", 2.6)]),
      ...moving("bag", [rect(1.6, 11.4, 5.6, 9, 2.4), rect(16.8, 11.4, 5.6, 9, 2.4)]),
    ],
    front: moving("bag", [
      path("M4.4 11.6Q4.4 4.8 12 4.8T19.6 11.6V18.6Q19.6 22.6 15.6 22.6H8.4Q4.4 22.6 4.4 18.6Z"),
    ]),
    mark: moving("bag", [rect(7.4, 13.6, 9.2, 5.8, 2.4), line("M9.4 9.4h5.2", 2)]),
  }),
);
