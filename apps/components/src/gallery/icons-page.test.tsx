import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as library from "@d_danieeel/glass-icons";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { GalleryShell } from "@/components/gallery-shell";
import { IconsPage } from "@/components/icons-page";
import { ICON_FAMILIES } from "./icon-families";

const EXPORTED = Object.keys(library)
  .filter((name) => name.endsWith("Icon"))
  .toSorted();

// Every icon is drawn at four sizes, which takes jsdom a while.
const SLOW = 60_000;

const tiles = (container: HTMLElement) => [...container.querySelectorAll("figure")];

const names = (container: HTMLElement) =>
  tiles(container).map((tile) => tile.querySelector("figcaption")?.textContent);

/// How a tile's icon is drawn at each of its sizes.
const drawn = (container: HTMLElement, name: string) =>
  [
    ...(tiles(container)
      .find((tile) => tile.querySelector("figcaption")?.textContent === name)
      ?.querySelectorAll("svg") ?? []),
  ].map((svg) => {
    const effects = svg.querySelector("filter") !== null;
    for (const node of svg.querySelectorAll("filter, [data-part='rim']")) node.remove();
    for (const node of svg.querySelectorAll("[filter]")) node.removeAttribute("filter");
    return {
      width: svg.getAttribute("width"),
      effects,
      picture: svg.innerHTML.replace(/glass-\w+?-/g, ""),
    };
  });

const filterFor = (value: string) =>
  fireEvent.change(screen.getByRole("searchbox", { name: "Filter icons" }), {
    target: { value },
  });

describe("icon families", () => {
  it("hold every icon of the package, each once", () => {
    const listed = ICON_FAMILIES.flatMap((family) => family.icons.map((icon) => icon.name));
    expect(listed.toSorted()).toEqual(EXPORTED);
  });
});

describe("icons page", () => {
  it(
    "shows every icon by name",
    () => {
      const { container } = render(<IconsPage />);
      expect(names(container).toSorted()).toEqual(EXPORTED);
      expect(screen.getByText(`${EXPORTED.length} of ${EXPORTED.length}`)).toBeInTheDocument();
    },
    SLOW,
  );

  it(
    "draws each icon at every size as one picture, symbols too",
    () => {
      const { container } = render(<IconsPage />);
      for (const name of ["TrashIcon", "PlusIcon"]) {
        const tile = drawn(container, name);
        expect(tile.map((icon) => icon.width)).toEqual(["48", "20", "16", "14"]);
        expect(tile.map((icon) => icon.effects)).toEqual([true, false, false, false]);
        expect(new Set(tile.map((icon) => icon.picture)).size).toBe(1);
      }
    },
    SLOW,
  );

  it(
    "sets a tile's icons in motion when the tile is hovered",
    () => {
      const { container } = render(<IconsPage />);
      expect(tiles(container).every((tile) => tile.hasAttribute("data-glass-group"))).toBe(true);
      const read = (path: string) => readFileSync(join(process.cwd(), path), "utf8");
      expect(read("src/app/layout.tsx")).toMatch(/<html[^>]*\sdata-glass-motion/);
      expect(read("src/app/globals.css")).toContain(
        '@import "@d_danieeel/glass-icons/motion.css";',
      );
    },
    SLOW,
  );

  it(
    "filters by name, spaces and capitals aside",
    () => {
      const { container } = render(<IconsPage />);

      filterFor("calendar CLOCK");
      expect(names(container)).toEqual(["CalendarClockIcon"]);
      // Only the family it is in keeps its heading.
      expect(
        screen.getByRole("heading", { level: 2, name: "Sidebar and titlebar" }),
      ).toBeInTheDocument();
      expect(screen.queryByRole("heading", { level: 2, name: "Arrows" })).not.toBeInTheDocument();

      // The drawing's own name finds it too.
      filterFor("star-outline");
      expect(names(container)).toEqual(["StarIcon"]);

      filterFor("no such icon");
      expect(names(container)).toEqual([]);
      expect(screen.getByText("Nothing matches “no such icon”.")).toBeInTheDocument();
    },
    SLOW,
  );

  it(
    "draws the glass for the theme on screen",
    async () => {
      const { container } = render(<IconsPage />);
      filterFor("TrashIcon");
      const surface = () => container.querySelector("figure svg")?.getAttribute("data-glass-theme");
      expect(surface()).toBe("light");

      fireEvent.click(screen.getByRole("button", { name: "Toggle theme" }));
      await waitFor(() => expect(surface()).toBe("dark"));
      document.documentElement.classList.remove("dark");
    },
    SLOW,
  );

  it(
    "leads to the components, and they lead here",
    () => {
      const { unmount } = render(<GalleryShell />);
      expect(screen.getByRole("link", { name: "Icons" })).toHaveAttribute("href", "/icons");
      unmount();

      render(<IconsPage />);
      expect(screen.getByRole("link", { name: "Components" })).toHaveAttribute("href", "/");
    },
    SLOW,
  );
});
