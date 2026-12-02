import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TooltipProvider } from "@nookly/ui/components/tooltip";
import { framesFor, HeroStage, TOUR, type Variant } from "./stage";

function show(locale: "en" | "de" = "en") {
  return render(
    <TooltipProvider>
      <HeroStage locale={locale} />
    </TooltipProvider>,
  );
}

function view(container: HTMLElement) {
  return container.querySelector("[data-stage-window]")?.getAttribute("data-view");
}

/// Runs the clock until the tour shows `target`, a step at a time, and fails if it never does.
function advanceUntil(container: HTMLElement, target: string) {
  for (let i = 0; i < 200 && view(container) !== target; i++) {
    act(() => {
      vi.advanceTimersByTime(100);
    });
  }
  expect(view(container)).toBe(target);
}

/// A whole tour draws four devices again for every step: more than the usual limit allows
/// on a machine that is running every other test at the same time.
const WHOLE_TOUR = { timeout: 60_000 };

describe("HeroStage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    Reflect.deleteProperty(window, "matchMedia");
  });

  it("opens on the Dashboard", () => {
    const { container } = show();
    expect(view(container)).toBe("dashboard");
    // The phone, both iPads and the desktop are all drawn; CSS shows the one that fits.
    expect(screen.getAllByText("Good evening, Maya!")).toHaveLength(4);
  });

  it("clicks through the app's features in order, then starts over", WHOLE_TOUR, () => {
    const { container } = show();
    for (const stop of TOUR) advanceUntil(container, stop.view);
    expect(view(container)).toBe("dashboard");
    advanceUntil(container, TOUR[0]!.view);
  });

  it("plays for about twenty seconds on every layout", () => {
    const variants: Variant[] = ["phone", "tablet", "landscape", "desktop"];
    for (const variant of variants) {
      const total = framesFor(variant).reduce((sum, frame) => sum + frame.ms, 0);
      expect(total, variant).toBeGreaterThan(14_000);
      expect(total, variant).toBeLessThanOrEqual(22_000);
    }
  });

  it("lists the Study Space's modules in the sidebar the way the app does", () => {
    const { container } = show();
    const sidebar = container.querySelector('[data-variant="desktop"] aside');
    const labels = [...(sidebar?.querySelectorAll("[data-glass-group]") ?? [])].map(
      (row) => row.querySelector(".truncate")?.textContent ?? row.textContent?.trim(),
    );
    const modules = labels.slice(labels.indexOf("Study") + 1, labels.indexOf("Study") + 13);
    expect(modules).toEqual([
      "Tasks",
      "Notes",
      "Jots",
      "Courses",
      "Semesters",
      "Sessions",
      "Exams",
      "Grades",
      "Decks",
      "Assignments",
      "Files",
      "Bookmarks",
    ]);
  });

  it("marks the page it shows as active in the sidebar and the titlebar", () => {
    const { container } = show();
    advanceUntil(container, "tasks");
    const active = container.querySelector("[data-tour-target][data-active=true]");
    expect(active?.getAttribute("data-tour-target")).toBe("tasks");
    expect(container.querySelector("[data-breadcrumb]")?.textContent).toContain("Tasks");
  });

  it("opens the command palette over the page", () => {
    const { container } = show();
    advanceUntil(container, "palette");
    expect(container.querySelector("[cmdk-root]")).not.toBeNull();
  });

  it("opens a recent note from the palette, the way the app's Search does", () => {
    const { container } = show();
    advanceUntil(container, "palette");
    expect(container.querySelector('[cmdk-item][data-value="recent-NOT-16"]')).not.toBeNull();
    advanceUntil(container, "note");
    expect(container.querySelector("[cmdk-root]")).toBeNull();
    expect(container.querySelector("[data-breadcrumb]")?.textContent).toContain(
      "Sorting algorithms cheat sheet",
    );
  });

  it("moves the macOS arrow on the desktop, and shows the hand over what it clicks", () => {
    const { container } = show();
    const cursor = () =>
      container
        .querySelector('[data-variant="desktop"] [data-cursor]')
        ?.getAttribute("data-cursor");
    act(() => {
      vi.advanceTimersByTime(2300);
    });
    expect(cursor()).toBe("arrow");
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(cursor()).toBe("hand");
  });

  it("draws the cursors in the page, so a click never shows a broken image while one loads", () => {
    const { container } = show();
    const cursor = container.querySelector('[data-variant="desktop"] [data-cursor]');
    expect(cursor?.querySelector("img")).toBeNull();
    expect(cursor?.querySelectorAll("svg")).toHaveLength(2);
  });

  it("keeps the window the same height on every page", WHOLE_TOUR, () => {
    const { container } = show();
    const height = () =>
      container.querySelector("[data-stage-window]")?.className.match(/h-\[\d+px\]/g);
    const first = height();
    for (const stop of TOUR) {
      advanceUntil(container, stop.view);
      expect(height()).toEqual(first);
    }
  });

  it("stops where it is when paused, and goes on when played", () => {
    const { container } = show();
    fireEvent.click(screen.getByRole("button", { name: "Pause the demo" }));
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(view(container)).toBe("dashboard");
    fireEvent.click(screen.getByRole("button", { name: "Play the demo" }));
    advanceUntil(container, "tasks");
  });

  it("holds still on the Dashboard when the visitor prefers reduced motion", () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: (query: string) => ({
        matches: query.includes("reduce"),
        media: query,
        onchange: null,
        addListener: () => {},
        removeListener: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => false,
      }),
    });
    const { container } = show();
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(view(container)).toBe("dashboard");
    expect(screen.getByRole("button", { name: "Play the demo" })).toBeInTheDocument();
  });

  it("hides the app from screen readers and keeps it out of the tab order", () => {
    const { container } = show();
    const app = container.querySelector("[data-stage-window]");
    expect(app?.getAttribute("aria-hidden")).toBe("true");
    const tabbable = app?.querySelectorAll(
      'a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    expect([...(tabbable ?? [])]).toEqual([]);
  });

  // The picture of the app is the part of the page with the most icons, and they move when
  // pointed at, as in the app. An `inert` page cannot be pointed at.
  it("can be pointed at, so its icons move as they do in the app", () => {
    const { container } = show();
    expect(container.querySelector("[data-stage-window]")?.hasAttribute("inert")).toBe(false);
  });

  it("marks what the drawn pointer rests on as hovered, so its icons move, and lets go when it leaves", () => {
    const { container } = show();
    const row = () =>
      container.querySelector('[data-variant="desktop"] [data-tour-target="tasks"]');
    expect(row()).not.toHaveAttribute("data-sim-hover");
    advanceUntil(container, "tasks");
    expect(row()).toHaveAttribute("data-sim-hover");
    advanceUntil(container, "palette");
    expect(row()).not.toHaveAttribute("data-sim-hover");
  });

  it("moves a sidebar row's icon while the pointer is anywhere on the row", () => {
    const { container } = show();
    const rows = [...container.querySelectorAll("[data-stage-window] [data-tour-target]")].filter(
      (el) => el.querySelector("svg[data-glass-icon]"),
    );
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row).toHaveAttribute("data-glass-group");
  });
});
