/// <reference types="node" />
import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ProgressiveBlur } from "./progressive-blur";

// Read from disk: the test run turns imported style sheets into empty modules.
const css = readFileSync(join(__dirname, "../../styles.css"), "utf8");

/// The declarations of the rule with exactly this selector.
const rule = (selector: string) =>
  new RegExp(`\\n${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")} \\{([^}]*)\\}`).exec(
    css,
  )?.[1] ?? "";

function blur() {
  const { container } = render(<ProgressiveBlur />);
  const element = container.firstElementChild;
  if (!element) throw new Error("the blur is missing");
  return element;
}

describe("the blur behind the Space switcher", () => {
  // The bug: the fade reached 40px above the switcher and covered the last row of the
  // list, which stopped right at the switcher.
  it("reaches only a little above the switcher", () => {
    expect(blur().className).toContain("-top-3");
    expect(blur().className).not.toContain("-top-10");
  });

  // The bug: it was tinted like a card, which the sidebar no longer is, so a box of another
  // colour with rounded corners showed at the bottom of the window.
  it("is tinted with the colour the sidebar sits on", () => {
    const steps = [...blur().children].map((step) => step.className);
    expect(steps).not.toHaveLength(0);
    for (const step of steps) {
      expect(step).toMatch(/(^|\s)bg-\(--sidebar-surface\)\/(1|3|6|10)(\s|$)/);
    }
  });

  it("has corners only where the sidebar has a panel of its own", () => {
    expect(blur().className).toContain("rounded-b-(--sidebar-surface-radius)");
    expect(blur().className).not.toContain("rounded-b-lg");
  });

  it("takes the window's colour in place, and the panel's slid over the page", () => {
    const placed = rule('[data-slot="sidebar-container"]');
    expect(placed).toContain("--sidebar-surface: var(--background)");
    expect(placed).toContain("--sidebar-surface-radius: 0px");
    const peeking = rule('[data-slot="sidebar-container"][data-peek]');
    expect(peeking).toContain("--sidebar-surface: var(--popover)");
    expect(peeking).toContain("--sidebar-surface-radius: calc(var(--radius-lg) - 1px)");
  });

  // In a narrow window the sidebar is a sheet in the sidebar's own colour.
  it("takes the sidebar's colour everywhere else", () => {
    expect(rule('[data-slot="sidebar"]')).toContain("--sidebar-surface: var(--sidebar)");
  });
});
