import { GlassIconProvider } from "@d_danieeel/glass-icons";
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SpaceIcon } from "#/components/sidebar/space-icon.tsx";
import { makeSpace } from "#/test/fixtures.ts";

const space = makeSpace({ id: "space-1", name: "University", color: "#a855f7", icon: null });

describe("a Space's folder", () => {
  // The app leaves the slow light effects out, except where they are large enough to see.
  it.each([
    [16, false],
    [24, true],
  ])("at %i pixels has its light effects: %s", (size, effects) => {
    const { container } = render(
      // As the app draws it, with the light effects off unless an icon asks.
      <GlassIconProvider effects={false}>
        <SpaceIcon space={space} size={size} />
      </GlassIconProvider>,
    );
    expect(container.querySelector("[data-glass-icon='folder'] filter") !== null).toBe(effects);
  });
});
