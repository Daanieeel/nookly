import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@nookly/ui/components/tooltip";
import { DUOTONE_FAMILIES, DUOTONE_ICON_COUNT } from "./duotone-families";
import { PEBBLE_FAMILIES, PEBBLE_ICON_COUNT } from "./pebble-families";
import { PlainBrowser } from "./plain-browser";

const SLOW = 20_000;

const PACKS = [
  { slug: "pebble-icons", families: PEBBLE_FAMILIES, count: PEBBLE_ICON_COUNT },
  { slug: "duotone-icons", families: DUOTONE_FAMILIES, count: DUOTONE_ICON_COUNT },
] as const;

const tiles = (container: HTMLElement) =>
  [...container.querySelectorAll("ul button")].map((tile) => tile.textContent ?? "");

describe.each(PACKS)("the $slug browser", ({ slug, families, count }) => {
  const writeText = vi.fn(async (_text: string) => {});
  beforeEach(() => {
    writeText.mockClear();
    Object.assign(navigator, { clipboard: { writeText } });
  });

  const show = (locale: "en" | "de" = "en") =>
    render(
      <TooltipProvider>
        <PlainBrowser locale={locale} slug={slug} families={families} />
      </TooltipProvider>,
    );

  it(
    "draws every icon of the package",
    () => {
      const { container } = show();
      expect(tiles(container)).toHaveLength(count);
      expect(count).toBeGreaterThan(0);
    },
    SLOW,
  );

  it(
    "finds icons by the words in their names",
    () => {
      const { container } = show();
      fireEvent.change(screen.getByRole("searchbox", { name: "Search icons" }), {
        target: { value: "calendar clock" },
      });
      expect(tiles(container)).toContain("CalendarClock");
    },
    SLOW,
  );

  it(
    "tries the icons in a color of the visitor's choice",
    () => {
      const { container } = show();
      const colored = () => container.querySelector<HTMLElement>("ul span[style]");
      expect(colored()).toBeNull();
      fireEvent.mouseDown(screen.getByRole("tab", { name: "Blue" }), { button: 0 });
      fireEvent.click(screen.getByRole("tab", { name: "Blue" }));
      expect(colored()?.style.color).toBe("rgb(59, 130, 246)");
    },
    SLOW,
  );

  it(
    "opens an icon for its code, and copies the drawing without the pack's own attributes",
    async () => {
      const { container } = show();
      fireEvent.click(
        within(container.querySelector("ul")!).getByRole("button", { name: /^Trash$/ }),
      );
      expect(screen.getByRole("complementary")).toHaveTextContent(
        `import { TrashIcon } from "@nookly/${slug}";`,
      );
      await act(async () => fireEvent.click(screen.getByRole("button", { name: "Copy SVG" })));
      const svg = String(writeText.mock.calls.at(-1)?.[0]);
      expect(svg.startsWith("<svg")).toBe(true);
      expect(svg).not.toMatch(/data-(pebble|duotone|glass)/);
    },
    SLOW,
  );

  it(
    "speaks German on the German page",
    () => {
      show("de");
      expect(screen.getByRole("searchbox", { name: "Icons suchen" })).toBeInTheDocument();
      expect(screen.getByRole("tab", { name: "Blau" })).toBeInTheDocument();
    },
    SLOW,
  );
});
