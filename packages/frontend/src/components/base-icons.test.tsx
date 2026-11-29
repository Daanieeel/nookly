import { Checkbox } from "@nookly/ui/components/checkbox";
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

/// The drawings inside an element. All of these are sized by class names, so each has to ask
/// for the flat look, or its default size would draw it as glass.
const drawn = (element: Element) =>
  [...element.querySelectorAll("svg")].map((svg) => [
    svg.getAttribute("data-glass-icon"),
    svg.getAttribute("data-glass-variant"),
  ]);

describe("the shared base components' icons", () => {
  it("ticks a checkbox with the app's check and dash", () => {
    renderWithProviders(
      <>
        <Checkbox aria-label="All" checked />
        <Checkbox aria-label="Some" checked="indeterminate" />
      </>,
    );
    expect(drawn(screen.getByRole("checkbox", { name: "All" }))).toEqual([["check", "flat"]]);
    expect(drawn(screen.getByRole("checkbox", { name: "Some" }))).toEqual([["minus", "flat"]]);
  });

  it("closes a dialog with the app's cross", () => {
    renderWithProviders(
      <Dialog open>
        <DialogContent aria-describedby={undefined}>
          <DialogTitle>Title</DialogTitle>
        </DialogContent>
      </Dialog>,
    );
    expect(drawn(screen.getByRole("button", { name: "Close" }))).toEqual([["close", "flat"]]);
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
    expect(drawn(screen.getByRole("menuitemradio", { name: "First" }))).toEqual([["dot", "flat"]]);
  });

  it("steps a number with the app's minus and plus", () => {
    renderWithProviders(<NumberInput aria-label="count" value={1} onChange={() => {}} />);
    expect(drawn(screen.getByRole("button", { name: "Decrease count" }))).toEqual([
      ["minus", "flat"],
    ]);
    expect(drawn(screen.getByRole("button", { name: "Increase count" }))).toEqual([
      ["plus", "flat"],
    ]);
  });
});
