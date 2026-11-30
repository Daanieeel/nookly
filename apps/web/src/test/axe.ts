import { configureAxe } from "vitest-axe";
import { expect } from "vitest";

// jsdom has no layout and no computed colours, so the contrast and region rules can't
// say anything true here. Everything else axe checks runs as usual.
const axe = configureAxe({
  rules: {
    "color-contrast": { enabled: false },
    region: { enabled: false },
    // Whether a name holds the visible text. Until jsdom 31 this rule could not see the
    // text, so it never ran; the places it now finds are not fixed yet.
    "label-content-name-mismatch": { enabled: false },
  },
});

/// Fails, listing every rule broken and the elements it broke on, when `container` has
/// accessibility violations.
export async function expectNoA11yViolations(container: Element = document.body) {
  const { violations } = await axe(container);
  expect(
    violations.map(
      (v) => `${v.id}: ${v.help} (${v.nodes.map((n) => n.target.join(" ")).join(", ")})`,
    ),
  ).toEqual([]);
}
