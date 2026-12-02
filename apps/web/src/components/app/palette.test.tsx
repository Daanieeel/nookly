import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { PaletteMock } from "./palette";

describe("PaletteMock", () => {
  // The palette sits far down the home page. Its first row is selected on load, and the
  // palette used to scroll that row into view, which dragged the visitor down the page.
  it("does not scroll the page when it loads", async () => {
    const scrollIntoView = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoView;
    render(<PaletteMock locale="en" />);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("keeps a first row selected so the palette looks live", () => {
    Element.prototype.scrollIntoView = vi.fn();
    const { container } = render(<PaletteMock locale="en" />);
    expect(container.querySelector("[cmdk-item][aria-selected=true]")).not.toBeNull();
  });

  it("moves the selection with the arrow keys", () => {
    Element.prototype.scrollIntoView = vi.fn();
    const { container } = render(<PaletteMock locale="en" />);
    const root = container.querySelector("[cmdk-root]")!;
    const before = container.querySelector("[cmdk-item][aria-selected=true]")?.textContent;
    fireEvent.keyDown(root, { key: "ArrowDown" });
    const after = container.querySelector("[cmdk-item][aria-selected=true]")?.textContent;
    expect(after).not.toBe(before);
  });
  const rows = (container: HTMLElement) =>
    [...container.querySelectorAll("[cmdk-item]")].map((item) => item.textContent ?? "");

  it("opens on the recents and the quick commands, as the app does", () => {
    Element.prototype.scrollIntoView = vi.fn();
    const { container } = render(<PaletteMock locale="en" />);
    expect(screen.getByPlaceholderText("Search, create, or jump anywhere…")).toBeInTheDocument();
    expect(screen.getByText("Recents")).toBeInTheDocument();
    expect(screen.getByText("Quick Commands")).toBeInTheDocument();
    expect(screen.getByText("in:")).toBeInTheDocument();
    expect(rows(container)).toHaveLength(8);
    expect(rows(container)[0]).toContain("Calculus lecture, 2 Dec");
    expect(rows(container)[0]).toContain("JOT-67");
    expect(rows(container)[0]).toContain("Studies");
  });

  it("lists every page of a type under its tab, and no commands", () => {
    Element.prototype.scrollIntoView = vi.fn();
    const { container } = render(<PaletteMock locale="en" />);
    fireEvent.click(screen.getByRole("tab", { name: "Tasks" }));
    expect(rows(container)).toHaveLength(2);
    expect(rows(container).every((row) => /TSK-/.test(row))).toBe(true);
    expect(screen.queryByText("Quick Commands")).not.toBeInTheDocument();
  });

  it("filters by what is typed, and says when nothing matches", () => {
    Element.prototype.scrollIntoView = vi.fn();
    const { container } = render(<PaletteMock locale="en" />);
    const box = screen.getByPlaceholderText("Search, create, or jump anywhere…");
    fireEvent.change(box, { target: { value: "series" } });
    expect(rows(container).some((row) => row.includes("Sequences and series"))).toBe(true);
    // The hint about filters only helps an empty box.
    expect(screen.queryByText("in:")).not.toBeInTheDocument();
    fireEvent.change(box, { target: { value: "zzzz" } });
    expect(screen.getByText("Nothing matches “zzzz”.")).toBeInTheDocument();
  });

  it("speaks German on the German page", () => {
    Element.prototype.scrollIntoView = vi.fn();
    render(<PaletteMock locale="de" />);
    expect(
      screen.getByPlaceholderText("Suchen, anlegen oder überallhin springen…"),
    ).toBeInTheDocument();
    expect(screen.getByText("Schnellbefehle")).toBeInTheDocument();
  });
});
