import { CopyButton } from "@nookly/ui/components/copy-button";
import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderWithProviders } from "#/test/render.tsx";

describe("the copy button", () => {
  it("draws the app's own icons, before and after copying", async () => {
    const { user } = renderWithProviders(<CopyButton value="x" aria-label="Copy" />);
    const button = screen.getByRole("button", { name: "Copy" });
    const icon = () => button.querySelector("svg");

    expect(icon()).toHaveAttribute("data-glass-icon", "copy");
    expect(icon()).toHaveAttribute("data-glass-variant", "flat");
    expect(icon()).toHaveClass("size-3.5");

    await user.click(button);
    expect(icon()).toHaveAttribute("data-glass-icon", "check");
    expect(icon()).toHaveAttribute("data-glass-variant", "flat");
    // The export menu turns its label green by looking for this class.
    expect(icon()).toHaveClass("text-positive", "size-3.5");
  });
});
