import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BrandIcon } from "./brand-icon";

function iconOf(container: HTMLElement) {
  const svg = container.querySelector("svg");
  if (!svg) throw new Error("no icon was drawn");
  return svg;
}

describe("BrandIcon", () => {
  it("draws the three systems with the shared system logos", () => {
    for (const [brand, os] of [
      ["windows", "windows"],
      ["linux", "linux"],
      ["apple", "apple"],
    ] as const) {
      const { container } = render(<BrandIcon brand={brand} />);
      expect(iconOf(container).getAttribute("data-os-logo")).toBe(os);
    }
  });

  it("paints Windows in its blue, and in the text colour when it is not coloured", () => {
    const brand = render(<BrandIcon brand="windows" />);
    const mono = render(<BrandIcon brand="windows" colored={false} />);
    expect(iconOf(brand.container).getAttribute("fill")).toBe("#0078d4");
    expect(iconOf(mono.container).getAttribute("fill")).toBe("currentColor");
  });

  it("draws Apple's and Linux's logos in the text colour, so they fit any surface", () => {
    for (const brand of ["apple", "linux"] as const) {
      const { container } = render(<BrandIcon brand={brand} />);
      expect(iconOf(container).getAttribute("fill")).toBe("currentColor");
    }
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
