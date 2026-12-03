import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PackMotion } from "./pack-motion";

describe("the motion of the icon packs", () => {
  it("is switched on for the flat packs around the open source pages, and for them only", () => {
    const { container } = render(
      <PackMotion>
        <p>icons</p>
      </PackMotion>,
    );
    const around = container.firstElementChild!;
    expect(around.hasAttribute("data-pebble-motion")).toBe(true);
    expect(around.hasAttribute("data-duotone-motion")).toBe(true);
    expect(around.textContent).toBe("icons");
  });
});
