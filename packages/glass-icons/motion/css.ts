/// Writes `motion.css` from the tables in `sets/`, so every rule has the same shape.

import { FRAMES, type Move, type Table } from "./kit.ts";
import { draw, performer } from "./shared.ts";
import { arrows } from "./sets/arrows.ts";
import { calendar } from "./sets/calendar.ts";
import { core } from "./sets/core.ts";
import { devices } from "./sets/devices.ts";
import { documents } from "./sets/documents.ts";
import { editor } from "./sets/editor.ts";
import { interfaceIcons } from "./sets/interface.ts";
import { symbols } from "./sets/symbols.ts";
import { world } from "./sets/world.ts";

/// The motion of every drawing, by its name.
export const MOTIONS: Table = {
  ...core,
  ...arrows,
  ...calendar,
  ...devices,
  ...documents,
  ...editor,
  ...interfaceIcons,
  ...symbols,
  ...world,
};

/// What every drawing that has such a part does with it: its badge pops, its strike is drawn.
function shared(): string[] {
  const badge = performer("badge", 0.55, [
    ["0%", {}],
    ["25%", { s: 0.5 }],
    ["58%", { r: 14, s: 1.3 }],
    ["80%", { r: -5, s: 0.94 }],
    ["100%", {}],
  ])("badge", { at: [17.6, 17.6], delay: 0.12 });
  return [badge, draw("strike", { delay: 0.08 })].map((moved) =>
    rule(['[data-glass-icon] [data-move="' + moved.parts[0] + '"]'], moved.lines),
  );
}

const rule = (selectors: string[], lines: string[]) =>
  `    ${selectors.join(",\n    ")} {\n${lines.map((line) => `      ${line};\n`).join("")}    }`;

/// The rules of the drawings. Parts that are told the same are told it in one rule. A part is
/// named by one class, so a page full of icons costs no more to style than without motion.
function rules(motions: [string, Move[]][]): string[] {
  const told = new Map<string, { selectors: string[]; lines: string[] }>();
  for (const [icon, moves] of motions) {
    for (const { parts, lines, child } of moves) {
      const key = lines.join("\n");
      const same = told.get(key) ?? { selectors: [], lines };
      for (const part of parts) {
        const inside = child ? ` > ${child}` : "";
        same.selectors.push(`.glass-${icon}__${part}${inside}`);
      }
      told.set(key, same);
    }
  }
  return [...told.values()].map(({ selectors, lines }) => rule(selectors, lines));
}

/// What a pointer can press, choose or pick up: the icons in it move with it.
const PRESSABLE = [
  "button",
  "a[href]",
  "summary",
  '[role="button"]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="option"]',
  '[role="tab"]',
  '[role="treeitem"]',
];
/// What else counts as one thing under the pointer.
const GROUPS = [...PRESSABLE, '[data-slot="badge"]', "[data-glass-group]"];
const list = (selectors: string[]) => `:is(${selectors.join(", ")})`;

const HEAD = `/* Small cartoon motions, one per icon: parts squash, stretch, hop or swing while the pointer
   is on the icon or on the button around it. Turn them on with \`data-glass-motion\` on any
   element around the icons, and mark a group that is no button with \`data-glass-group\`.

   Written by \`bun run motion\` from the tables in \`motion/\`. Don't edit it by hand.

   A rule names the part that moves. \`--glass-play\` is what it performs on the way in.
   \`--glass-on\` is 1 while hovered: a part that stays in its new pose reads it, and eases back
   once the pointer leaves. */

/* How much every bounce is exaggerated: the wind up, the squash and stretch and the overshoot.
   0 moves stiffly, 1 is the full cartoon, more is wilder. Set it here for every icon, or on
   any element for the icons inside it. */
:where(:root) {
  --glass-spring: 0.75;
}

@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  [data-glass-motion] {
    [data-move] {
      --glass-on: 0;
      transform-origin: 12px 12px;
      transition: transform 0.28s cubic-bezier(0.3, calc(1 + var(--glass-spring) * 0.6), 0.5, 1);
    }

    /* A button of its own inside what is hovered waits for the pointer itself. */
    ${list([...GROUPS, "[data-glass-icon]"])}:hover
      [data-move]:not(${list(GROUPS)}:hover ${list(PRESSABLE)}:not(:hover) *) {
      --glass-on: 1;
      transition: none;
      animation: var(--glass-play, none);

      /* A shape that changes its own size, not just how it is placed. */
      > rect {
        transition: none;
        animation: var(--glass-shape, none);
      }
    }
`;

export function motionCss(): string {
  const all = [...shared(), ...rules(Object.entries(MOTIONS))];
  return `${HEAD}\n${all.join("\n\n")}\n  }\n}\n\n${[...FRAMES.values()].join("\n\n")}\n`;
}
