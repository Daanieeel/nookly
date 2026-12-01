import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import * as library from "./index.ts";
import {
  ChartIcon,
  ClockPlusIcon,
  DashboardIcon,
  EyeOffIcon,
  type GlassIcon,
  NoteIcon,
  PlusIcon,
} from "./index.ts";
import { motionCss } from "../motion/css.ts";
import css from "./motion.css?raw";

afterEach(() => {
  cleanup();
  document.body.innerHTML = "";
});

const ICONS = Object.entries(library).filter((entry): entry is [string, GlassIcon] =>
  entry[0].endsWith("Icon"),
);

/// A part of a drawing as the stylesheet names it: one class of its own, which a browser finds
/// at once among hundreds of rules.
const TARGET = /\.glass-([\w-]+?)__([\w-]+)/g;

const targets = (text: string) =>
  [...text.matchAll(TARGET)].map(([, icon, move]) => ({ icon, move }));

/// Every part the stylesheet speaks of.
const MOVES = targets(css);

const NAMES = ICONS.map(([, Icon]) => {
  const { container, unmount } = render(<Icon />);
  const name = container.querySelector("svg")?.getAttribute("data-glass-icon") ?? "";
  unmount();
  return name;
});

/// Every rule that names parts of drawings, with the declarations it gives them.
const RULES = [...css.matchAll(/((?:\.glass-[\w-]+__[\w-]+[^,{]*,?\s*)+)\{([^{}]*)\}/g)].map(
  ([, selectors, body]) => ({ targets: targets(selectors), body }),
);

/// The selector that sets the parts in motion, with `.on` standing in for the pointer.
function hovering(): string {
  const found = /\n\s*(:is\([^{]*:hover[^{]*)\{\s*--glass-on: 1;/.exec(css);
  if (!found) throw new Error("no rule sets the parts in motion");
  return found[1].trim().replace(/:hover/g, ".on");
}

/// Each drawing, rendered once.
const DRAWN = new Map<string, Element>();

function drawn(name: string): Element {
  if (DRAWN.size === 0) {
    for (const [, Icon] of ICONS) {
      const { container, unmount } = render(<Icon />);
      const svg = container.querySelector("svg");
      const name = svg?.getAttribute("data-glass-icon");
      if (svg && name) DRAWN.set(name, svg);
      unmount();
    }
  }
  const svg = DRAWN.get(name);
  if (!svg) throw new Error(`no icon is called ${name}`);
  return svg;
}

describe("icon motion", () => {
  it("gives every drawing a motion of its own", () => {
    const performing = new Set(
      RULES.filter((rule) => /--glass-(play|shape):/.test(rule.body)).flatMap((rule) =>
        rule.targets.map((target) => target.icon),
      ),
    );
    expect(NAMES.filter((name) => !performing.has(name))).toEqual([]);
  });

  it("is written from the tables in `motion/`, never by hand", () => {
    const squeezed = (text: string) => text.replace(/\s+/g, "");
    expect(squeezed(css)).toBe(squeezed(motionCss()));
  });

  it("names each layer of a drawing, so it can move on its own", () => {
    const { container } = render(<ClockPlusIcon />);
    for (const move of ["front", "mark", "badge"]) {
      expect(container.querySelector(`[data-move="${move}"]`), move).not.toBeNull();
    }
  });

  it("draws the strike of a crossed out picture", () => {
    const { container } = render(<EyeOffIcon />);
    expect(container.querySelectorAll('mask [data-move="strike"]').length).toBeGreaterThan(0);
    expect(css).toMatch(/\[data-glass-icon\] \[data-move="strike"\] \{[^}]*glass-draw/);
  });

  it("only draws what is made of lines", () => {
    const wrong = RULES.filter((rule) => rule.body.includes("glass-draw")).flatMap((rule) =>
      rule.targets
        .filter(
          ({ icon, move }) => !drawn(icon).querySelector(`[data-move="${move}"] [pathLength]`),
        )
        .map(({ icon, move }) => `${icon}: ${move}`),
    );
    expect(wrong).toEqual([]);
  });

  it.each([
    ["a button", '<button class="on"><i data-move="a" id="x"></i></button>'],
    ["a menu item", '<div role="menuitem" class="on"><i data-move="a" id="x"></i></div>'],
    [
      "a checked menu item",
      '<div role="menuitemcheckbox" class="on"><i data-move="a" id="x"></i></div>',
    ],
    [
      "a choice of a menu",
      '<div role="menuitemradio" class="on"><i data-move="a" id="x"></i></div>',
    ],
    ["an option of a list", '<div role="option" class="on"><i data-move="a" id="x"></i></div>'],
    ["a tab", '<div role="tab" class="on"><i data-move="a" id="x"></i></div>'],
    [
      "a folding heading",
      '<details><summary class="on"><i data-move="a" id="x"></i></summary></details>',
    ],
    ["a badge", '<span data-slot="badge" class="on"><i data-move="a" id="x"></i></span>'],
    ["a marked group", '<div data-glass-group class="on"><i data-move="a" id="x"></i></div>'],
    [
      "the icon alone, inside a button",
      '<button class="on"><b data-glass-icon="p" class="on"><i data-move="a" id="x"></i></b></button>',
    ],
    [
      "a button inside a group, under the pointer",
      '<div data-glass-group class="on"><button class="on"><i data-move="a" id="x"></i></button></div>',
    ],
  ])("moves what is in %s under the pointer", (_name, html) => {
    document.body.innerHTML = html;
    expect(document.getElementById("x")?.matches(hovering())).toBe(true);
  });

  it.each([
    [
      "a group",
      '<div data-glass-group class="on"><button><i data-move="a" id="x"></i></button></div>',
    ],
    [
      "a row that is a button",
      '<div role="button" class="on"><button><i data-move="a" id="x"></i></button></div>',
    ],
    ["plain text", '<p class="on"><i data-move="a" id="x"></i></p>'],
  ])("leaves a button of its own inside %s alone", (_name, html) => {
    document.body.innerHTML = html;
    expect(document.getElementById("x")?.matches(hovering())).toBe(false);
  });

  it("only moves parts the drawings really have", () => {
    const missing = [...new Set(MOVES.map((m) => m.icon))].flatMap((icon) => {
      const svg = drawn(icon);
      return MOVES.filter((m) => m.icon === icon)
        .filter((m) => !svg.querySelector(`.glass-${icon}__${m.move}[data-move="${m.move}"]`))
        .map((m) => `${icon}: ${m.move}`);
    });
    expect(missing).toEqual([]);
  });

  it("moves a part of the glass in both of its masks, so the picture stays whole", () => {
    const svg = render(<PlusIcon />).container;
    expect(svg.querySelectorAll('mask [data-move="cross"]')).toHaveLength(2);
  });

  it("moves a part's shine along with it", () => {
    const svg = render(<ChartIcon />).container;
    expect(svg.querySelector('[data-part="glint"] [data-move="bar-2"]')).not.toBeNull();
  });

  it("names a tile and its shine apart, as only the tile changes its shape", () => {
    const svg = render(<DashboardIcon />).container;
    const tiles = [...svg.querySelectorAll('[data-move="tile-d"] > *')];
    expect(tiles.length).toBeGreaterThan(0);
    expect(tiles.map((tile) => tile.tagName)).toEqual(tiles.map(() => "rect"));
    expect(svg.querySelector('[data-part="glint"] [data-move="tile-d-shine"]')).not.toBeNull();
  });

  it("measures a line that draws itself as one length", () => {
    const svg = render(<NoteIcon />).container;
    const line = svg.querySelector('[data-move="line-1"] path');
    expect(line?.getAttribute("pathLength")).toBe("1");
  });

  it("stays still without a pointer to hover with, and for those who asked for less motion", () => {
    expect(css).toMatch(/@media \(hover: hover\) and \(prefers-reduced-motion: no-preference\)/);
  });

  it("has one spring factor, which every bounce is scaled by", () => {
    expect(css.match(/--glass-spring: [\d.]+;/g)).toHaveLength(1);
    const still = css
      .split("@keyframes ")
      .slice(1)
      .filter((frames) => !frames.includes("var(--glass-spring)"))
      .map((frames) => frames.slice(0, frames.indexOf(" ")));
    // A line being drawn, a cursor blinking and a wheel going round have no bounce in them.
    expect(still.sort()).toEqual(["glass-blink", "glass-draw", "glass-round"]);
    expect(css).toMatch(/cubic-bezier\([^;]*var\(--glass-spring\)/);
  });

  it("turns the settings cog calmly, by two teeth", () => {
    const cog = RULES.find(({ targets }) =>
      targets.some(({ icon, move }) => icon === "gear" && move === "front"),
    );
    expect(cog?.body).toContain("rotate(calc(var(--glass-on) * 90deg))");
  });

  it("floats the feather like a falling one", () => {
    const quill = RULES.find(({ targets }) =>
      targets.some(({ icon, move }) => icon === "feather" && move === "quill"),
    );
    expect(quill?.body).toContain("--glass-play: glass-drift 1.1s");
  });

  it("only moves where a page opts in", () => {
    const rules = css
      .replace(/\/\*[\s\S]*?\*\//g, "")
      // The spring factor alone moves nothing.
      .replace(/:where\(:root\) \{[^}]*\}/, "")
      .trim();
    expect(rules.startsWith("@media")).toBe(true);
    expect(rules).toMatch(/\{\s*\[data-glass-motion\] \{/);
  });
});
