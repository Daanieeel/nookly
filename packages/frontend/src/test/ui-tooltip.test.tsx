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

function hover(name: string) {
  fireEvent.pointerMove(screen.getByRole("button", { name }));
}

function leave(name: string) {
  fireEvent.pointerLeave(screen.getByRole("button", { name }));
  // Radix watches the pointer after it leaves, to tell a move onto the tip from one away.
  fireEvent.pointerMove(document.body, { clientX: 500, clientY: 500 });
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

  it("opens after 400ms of continuous hover, not before", () => {
    render(
      <TooltipProvider>
        <Pair />
      </TooltipProvider>,
    );
    hover("First");
    wait(399);
    expect(screen.queryByRole("tooltip")).toBeNull();
    wait(1);
    expect(screen.getByRole("tooltip")).toHaveTextContent("First tip");
  });

  it("does not open when the pointer leaves before 400ms", () => {
    render(
      <TooltipProvider>
        <Pair />
      </TooltipProvider>,
    );
    hover("First");
    wait(300);
    leave("First");
    wait(1000);
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("opens the next tooltip at once after one was shown", () => {
    render(
      <TooltipProvider>
        <Pair />
      </TooltipProvider>,
    );
    hover("First");
    wait(400);
    expect(screen.getByRole("tooltip")).toHaveTextContent("First tip");
    leave("First");
    wait(200);
    hover("Second");
    expect(screen.getAllByText("Second tip").length).toBeGreaterThan(0);
  });

  it("waits the full delay again after the pointer rested elsewhere", () => {
    render(
      <TooltipProvider>
        <Pair />
      </TooltipProvider>,
    );
    hover("First");
    wait(400);
    leave("First");
    wait(5000);
    hover("Second");
    wait(399);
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
    wait(399);
    expect(screen.queryByRole("tooltip")).toBeNull();
    wait(1);
    expect(screen.getByRole("tooltip")).toHaveTextContent("Notes tip");
  });
});
