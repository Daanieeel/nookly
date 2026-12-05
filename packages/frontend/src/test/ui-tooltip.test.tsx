import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  SidebarProvider,
  SidebarMenu,
  SidebarMenuItem,
  SidebarMenuButton,
} from "@nookly/ui/components/sidebar";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@nookly/ui/components/tooltip";

function Pair() {
  return (
    <>
      <Tooltip>
        <TooltipTrigger>First</TooltipTrigger>
        <TooltipContent>First tip</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger>Second</TooltipTrigger>
        <TooltipContent>Second tip</TooltipContent>
      </Tooltip>
    </>
  );
}

function hover(name: string, x = 0) {
  fireEvent.pointerMove(screen.getByRole("button", { name }), { clientX: x, clientY: 0 });
}

function leave(name: string, x = 0) {
  fireEvent.pointerLeave(screen.getByRole("button", { name }));
  fireEvent.pointerMove(document.body, { clientX: x, clientY: 0 });
}

function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

describe("Tooltip delay", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  function renderPair() {
    render(
      <TooltipProvider>
        <Pair />
      </TooltipProvider>,
    );
  }

  it("opens after 500ms of continuous hover, not before", () => {
    renderPair();
    hover("First");
    wait(499);
    expect(screen.queryByRole("tooltip")).toBeNull();
    wait(1);
    expect(screen.getByRole("tooltip")).toHaveTextContent("First tip");
  });

  it("does not open when the pointer leaves before 500ms", () => {
    renderPair();
    hover("First");
    wait(400);
    leave("First");
    wait(1000);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("closes as soon as the pointer leaves, so the one beside it can open", () => {
    renderPair();
    hover("First");
    wait(500);
    fireEvent.pointerLeave(screen.getByRole("button", { name: "First" }));
    expect(screen.queryByText("First tip")).toBeNull();
  });

  it("opens a tooltip next to the last one at once", () => {
    renderPair();
    hover("First");
    wait(500);
    expect(screen.getByRole("tooltip")).toHaveTextContent("First tip");
    leave("First", 20);
    wait(200);
    hover("Second", 80);
    wait(1);
    expect(screen.getAllByText("Second tip").length).toBeGreaterThan(0);
  });

  it("waits the full delay for a tooltip far from the last one", () => {
    renderPair();
    hover("First");
    wait(500);
    leave("First", 20);
    wait(200);
    // A real pointer crosses the screen in many small moves before it lands.
    fireEvent.pointerMove(document.body, { clientX: 500, clientY: 0 });
    hover("Second", 900);
    wait(499);
    expect(screen.queryByText("Second tip")).toBeNull();
    wait(1);
    expect(screen.getAllByText("Second tip").length).toBeGreaterThan(0);
  });

  it("waits the full delay once the pointer moved away from the last one and came back", () => {
    renderPair();
    hover("First");
    wait(500);
    leave("First", 20);
    fireEvent.pointerMove(document.body, { clientX: 900, clientY: 0 });
    hover("Second", 80);
    wait(499);
    expect(screen.queryByText("Second tip")).toBeNull();
    wait(1);
    expect(screen.getAllByText("Second tip").length).toBeGreaterThan(0);
  });

  it("waits the full delay again after the pointer rested for a while", () => {
    renderPair();
    hover("First");
    wait(500);
    leave("First", 20);
    wait(5000);
    hover("Second", 80);
    wait(499);
    expect(screen.queryByText("Second tip")).toBeNull();
    wait(1);
    expect(screen.getAllByText("Second tip").length).toBeGreaterThan(0);
  });

  it("delays tooltips inside the sidebar too", () => {
    // jsdom has no matchMedia, which the sidebar uses to tell a phone from a desktop.
    vi.stubGlobal("matchMedia", (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    render(
      <SidebarProvider defaultOpen={false}>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton tooltip="Notes tip">Notes</SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarProvider>,
    );
    hover("Notes");
    wait(499);
    expect(screen.queryByRole("tooltip")).toBeNull();
    wait(1);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Notes tip");
  });
});
