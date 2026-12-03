import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BrandIcon } from "./brand-icon";

function iconOf(container: HTMLElement) {
  const svg = container.querySelector("svg");
  if (!svg) throw new Error("no icon was drawn");
  return svg;
}

/// Every colour a glass logo is painted with.
function colours(svg: SVGElement) {
  return new Set(
    [...svg.querySelectorAll("[fill], [stop-color]")]
      .flatMap((el) => [el.getAttribute("fill"), el.getAttribute("stop-color")])
      .filter((value): value is string => Boolean(value) && !value?.startsWith("url("))
      .map((value) => value.toLowerCase()),
  );
}

describe("BrandIcon", () => {
  it("draws the three systems with the icon pack's glass logos", () => {
    for (const brand of ["windows", "linux", "apple"] as const) {
      const { container } = render(<BrandIcon brand={brand} />);
      expect(iconOf(container).hasAttribute("data-glass-icon")).toBe(true);
    }
  });

  it("paints a logo in its brand colours, and in the text colour when it is not coloured", () => {
    const brand = render(<BrandIcon brand="windows" />);
    const mono = render(<BrandIcon brand="windows" colored={false} />);
    expect(colours(iconOf(brand.container))).not.toEqual(colours(iconOf(mono.container)));
    expect(colours(iconOf(mono.container))).toContain("currentcolor");
  });

  it("gives Apple's logo, which has no colour, a light and a dark surface", () => {
    const light = render(<BrandIcon brand="apple" theme="light" />);
    const dark = render(<BrandIcon brand="apple" theme="dark" />);
    expect(light.container.innerHTML).not.toBe(dark.container.innerHTML);
  });

  it("keeps the other marks in their brand colour", () => {
    const { container } = render(<BrandIcon brand="fedora" />);
    expect(container.querySelector("svg")?.getAttribute("style")).toContain("fill");
  });

  it("hides every mark from screen readers", () => {
    for (const brand of ["linux", "windows", "apple", "debian"] as const) {
      const { container } = render(<BrandIcon brand={brand} />);
      expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
    }
  });
});
