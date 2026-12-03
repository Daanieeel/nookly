import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@nookly/ui/components/tooltip";
import { GLASS_ICON_COUNT } from "./glass-families";
import { GlassBrowser } from "./glass-browser";

const SLOW = 20_000;

function show(locale: "en" | "de" = "en") {
  return render(
    <TooltipProvider>
      <GlassBrowser locale={locale} />
    </TooltipProvider>,
  );
}

const tiles = (container: HTMLElement) =>
  [...container.querySelectorAll("ul button")].map((tile) => tile.textContent ?? "");

describe("the glass icon browser", () => {
  const writeText = vi.fn(async (_text: string) => {});
  beforeEach(() => {
    writeText.mockClear();
    Object.assign(navigator, { clipboard: { writeText } });
  });

  it(
    "draws every icon of the package",
    () => {
      const { container } = show();
      expect(tiles(container)).toHaveLength(GLASS_ICON_COUNT);
    },
    SLOW,
  );

  it(
    "draws the grid without blur filters, which the browser repaints for every icon on every scroll, and the big picture with them",
    () => {
      const { container } = show();
      expect(container.querySelectorAll("ul filter")).toHaveLength(0);
      fireEvent.click(
        within(container.querySelector("ul")!).getByRole("button", { name: /^Trash$/ }),
      );
      expect(container.querySelector("aside filter")).not.toBeNull();
    },
    SLOW,
  );

  it(
    "finds icons by the words in their names, in any order or case",
    () => {
      const { container } = show();
      fireEvent.change(screen.getByRole("searchbox", { name: "Search icons" }), {
        target: { value: "CLOCK calendar" },
      });
      expect(tiles(container)).toContain("CalendarClock");
      expect(tiles(container).every((name) => /calendar|clock/i.test(name))).toBe(true);
      expect(screen.getByText("1 icon", { exact: false })).toBeInTheDocument();
    },
    SLOW,
  );

  it(
    "says so when nothing matches",
    () => {
      show();
      fireEvent.change(screen.getByRole("searchbox", { name: "Search icons" }), {
        target: { value: "zzzz" },
      });
      expect(screen.getByText("No icon matches “zzzz”.")).toBeInTheDocument();
    },
    SLOW,
  );

  it(
    "narrows to one family and back",
    () => {
      const { container } = show();
      const family = screen.getByRole("group", { name: "Family" });
      fireEvent.click(within(family).getByRole("button", { name: /^Arrows/ }));
      expect(tiles(container).length).toBeLessThan(GLASS_ICON_COUNT);
      expect(tiles(container)).toContain("ArrowAutofitWidth");
      fireEvent.click(within(family).getByRole("button", { name: /^All/ }));
      expect(tiles(container)).toHaveLength(GLASS_ICON_COUNT);
    },
    SLOW,
  );

  it(
    "draws the icons at the chosen size",
    () => {
      const { container } = show();
      const widths = () =>
        new Set([...container.querySelectorAll("ul svg")].map((s) => s.getAttribute("width")));
      expect(widths()).toEqual(new Set(["32"]));
      fireEvent.mouseDown(screen.getByRole("tab", { name: "16" }), { button: 0 });
      fireEvent.click(screen.getByRole("tab", { name: "16" }));
      expect(widths()).toEqual(new Set(["16"]));
    },
    SLOW,
  );

  it(
    "opens an icon for its code, and copies the name, the import and the drawing",
    async () => {
      const { container } = show();
      expect(screen.getByText("Pick an icon to see how to use it.")).toBeInTheDocument();
      fireEvent.click(
        within(container.querySelector("ul")!).getByRole("button", { name: /^Trash$/ }),
      );
      expect(screen.getByRole("complementary")).toHaveTextContent(
        'import { TrashIcon } from "@nookly/glass-icons";',
      );

      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy name" })));
      expect(writeText).toHaveBeenLastCalledWith("TrashIcon");
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy import" })));
      expect(writeText.mock.calls.at(-1)?.[0]).toContain(
        'import { TrashIcon } from "@nookly/glass-icons"',
      );
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy SVG" })));
      const svg = String(writeText.mock.calls.at(-1)?.[0]);
      expect(svg.startsWith("<svg")).toBe(true);
      // The pack's own styling hooks do not belong in a file of the drawing.
      expect(svg).not.toContain("data-glass");
    },
    SLOW,
  );

  it(
    "speaks German on the German page",
    () => {
      show("de");
      expect(screen.getByRole("searchbox", { name: "Icons suchen" })).toBeInTheDocument();
    },
    SLOW,
  );
});
