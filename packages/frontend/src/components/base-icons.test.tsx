import { GlassIconProvider, SparklesIcon } from "@d_danieeel/glass-icons";
import { Checkbox } from "@nookly/ui/components/checkbox";
import { ComingSoon } from "@nookly/ui/components/coming-soon";
import { Dialog, DialogContent, DialogTitle } from "@nookly/ui/components/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
} from "@nookly/ui/components/dropdown-menu";
import { NumberInput } from "@nookly/ui/components/number-input";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "#/test/render.tsx";

/// The drawings inside an element, and the colour each is painted in.
const drawn = (element: Element) =>
  [...element.querySelectorAll("svg")].map((svg) => [
    svg.getAttribute("data-glass-icon"),
    svg.querySelector("linearGradient stop")?.getAttribute("stop-color"),
    // Small, so without the slow light effects.
    ...(svg.querySelector("filter") ? ["effects"] : []),
  ]);

describe("the shared base components' icons", () => {
  it("keeps the light effects on the large icon of an empty page", () => {
    const { container } = renderWithProviders(
      <GlassIconProvider effects={false}>
        <ComingSoon title="Calendar sync" icon={SparklesIcon} />
      </GlassIconProvider>,
    );
    expect(container.querySelector("[data-glass-icon='sparkles'] filter")).not.toBeNull();
  });

  it("ticks a checkbox with the app's check and dash", () => {
    renderWithProviders(
      <>
        <Checkbox aria-label="All" checked />
        <Checkbox aria-label="Some" checked="indeterminate" />
      </>,
    );
    expect(drawn(screen.getByRole("checkbox", { name: "All" }))).toEqual([
      ["check", "currentColor"],
    ]);
    expect(drawn(screen.getByRole("checkbox", { name: "Some" }))).toEqual([
      ["minus", "currentColor"],
    ]);
  });

  it("closes a dialog with the app's cross", () => {
    renderWithProviders(
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Title</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    expect(drawn(screen.getByRole("button", { name: "Close" }))).toEqual([
      ["close", "currentColor"],
    ]);
  });

  it("marks the chosen menu entry with the app's dot", () => {
    renderWithProviders(
      <DropdownMenu open>
        <DropdownMenuContent>
          <DropdownMenuRadioGroup value="a">
            <DropdownMenuRadioItem value="a">First</DropdownMenuRadioItem>
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>,
    );
    expect(drawn(screen.getByRole("menuitemradio", { name: "First" }))).toEqual([
      ["dot", "currentColor"],
    ]);
  });

  it("steps a number with the app's minus and plus", () => {
    renderWithProviders(<NumberInput aria-label="count" value={1} onChange={() => {}} />);
    expect(drawn(screen.getByRole("button", { name: "Decrease count" }))).toEqual([
      ["minus", "currentColor"],
    ]);
    expect(drawn(screen.getByRole("button", { name: "Increase count" }))).toEqual([
      ["plus", "currentColor"],
    ]);
  });
});
