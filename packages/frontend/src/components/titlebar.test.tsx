import { screen } from "@testing-library/react";
import { mockWindows } from "@tauri-apps/api/mocks";
import { beforeEach, describe, expect, it } from "vitest";
import { expectNoA11yViolations } from "#/test/axe.ts";
import { tabGroups, useNavStore } from "#/lib/store/nav.ts";
import { renderWithProviders } from "#/test/render.tsx";
import { mockCommand } from "#/test/tauri.ts";
import { Titlebar } from "./titlebar.tsx";

// jsdom does no layout, so these pin the classes that keep the titlebar inside the window:
// the breadcrumbs give way (and truncate) while the buttons on the right never shrink or
// push past the edge.
describe("Titlebar overflow", () => {
  beforeEach(() => {
    mockWindows("main");
    mockCommand("plugin:window|is_fullscreen", false);
    useNavStore.getState().setView({ kind: "assignments" });
  });

  it("lets the breadcrumbs shrink instead of pushing the buttons out", async () => {
    renderWithProviders(<Titlebar />);
    const crumb = (await screen.findByText("Assignments")).closest("span.flex");
    if (!(crumb instanceof HTMLElement)) throw new Error("the crumb is missing");
    const group = crumb.parentElement;
    if (!(group instanceof HTMLElement)) throw new Error("the breadcrumb group is missing");
    expect(group.className).toContain("min-w-0");
    expect(group.className).not.toContain("shrink-0");
    expect(crumb.className).not.toMatch(/(^|\s)shrink-0/);
  });

  it("keeps the buttons on the right at full size", async () => {
    renderWithProviders(<Titlebar />);
    const settings = await screen.findByRole("button", { name: "Settings" });
    expect(settings.parentElement?.className ?? "").toContain("shrink-0");
    expect(screen.getByRole("button", { name: /Commands/ }).parentElement?.className).toContain(
      "shrink-0",
    );
  });
});

describe("Titlebar spacing", () => {
  beforeEach(() => {
    mockWindows("main");
    mockCommand("plugin:window|is_fullscreen", false);
  });

  // A 28px button in a 44px bar sits 8px from the top and bottom.
  it("leaves as much room right of the last button as above and below it", async () => {
    renderWithProviders(<Titlebar />);
    const settings = await screen.findByRole("button", { name: "Settings" });
    const bar = settings.closest("[data-tauri-drag-region]");
    expect(bar?.className).toMatch(/(^|\s)h-11(\s|$)/);
    expect(bar?.className).toMatch(/(^|\s)pr-2(\s|$)/);
  });
});

describe("Titlebar split button", () => {
  beforeEach(() => {
    mockWindows("main");
    mockCommand("plugin:window|is_fullscreen", false);
    useNavStore.setState(useNavStore.getInitialState());
  });

  it("sits left of Import and offers Split Left and Split Right", async () => {
    const { user } = renderWithProviders(<Titlebar />);
    const split = await screen.findByRole("button", { name: "Split" });
    const importButton = screen.getByRole("button", { name: "Import" });
    expect(
      split.compareDocumentPosition(importButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await user.click(split);
    expect(await screen.findByRole("button", { name: /^Split Left/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Split Right/ })).toBeInTheDocument();
  });

  it("puts the sync status left of Import, with the other quiet buttons", async () => {
    renderWithProviders(<Titlebar />);
    const sync = await screen.findByRole("button", { name: /sync/i });
    const importButton = screen.getByRole("button", { name: "Import" });
    expect(
      sync.compareDocumentPosition(importButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("puts the sync status before Split", async () => {
    renderWithProviders(<Titlebar />);
    const sync = await screen.findByRole("button", { name: /sync/i });
    const split = screen.getByRole("button", { name: "Split" });
    expect(sync.compareDocumentPosition(split) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("splits to the chosen side and closes the popover", async () => {
    const { user } = renderWithProviders(<Titlebar />);
    await user.click(await screen.findByRole("button", { name: "Split" }));
    await user.click(await screen.findByRole("button", { name: /^Split Left/ }));
    const state = useNavStore.getState();
    expect(tabGroups(state)).toHaveLength(2);
    expect(state.focusedGroupId).toBe(tabGroups(state)[0].id);
    expect(screen.queryByRole("button", { name: /^Split Left/ })).not.toBeInTheDocument();
  });

  it("is an accessible popover", async () => {
    const { user } = renderWithProviders(<Titlebar />);
    await user.click(await screen.findByRole("button", { name: "Split" }));
    await screen.findByRole("button", { name: /^Split Left/ });
    await expectNoA11yViolations();
  });
});
