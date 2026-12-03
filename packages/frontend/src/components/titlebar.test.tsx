import { screen } from "@testing-library/react";
import { mockWindows } from "@tauri-apps/api/mocks";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "#/test/axe.ts";
import { tabGroups, useNavStore } from "#/lib/store/nav.ts";
import { renderWithProviders } from "#/test/render.tsx";
import { mockCommand } from "#/test/tauri.ts";
import { useThemeStore } from "#/lib/theme.ts";
import { makeEntity, makeSpace } from "#/test/fixtures.ts";
import { Titlebar } from "./titlebar.tsx";

// The icons follow the theme, which asks the system when the app is set to follow it.
beforeEach(() => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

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

describe("Titlebar report an issue button", () => {
  beforeEach(() => {
    mockWindows("main");
    mockCommand("plugin:window|is_fullscreen", false);
    useNavStore.setState(useNavStore.getInitialState());
  });

  it("sits left of Settings and opens the Report an issue dialog", async () => {
    const { user } = renderWithProviders(<Titlebar />);
    const report = await screen.findByRole("button", { name: "Report an Issue" });
    const settings = screen.getByRole("button", { name: "Settings" });
    expect(
      report.compareDocumentPosition(settings) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    await user.click(report);
    expect(useNavStore.getState().newIssueOpen).toBe(true);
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

describe("Titlebar glass icons", () => {
  const space = makeSpace({ id: "space-1", name: "University", color: "#a855f7", icon: null });

  beforeEach(() => {
    mockWindows("main");
    mockCommand("plugin:window|is_fullscreen", false);
    mockCommand("list_spaces", [space]);
    useNavStore.setState(useNavStore.getInitialState());
  });

  const glassIn = (element: Element) =>
    [...element.querySelectorAll("svg[data-glass-icon]:not([data-text-icon])")].map((svg) =>
      svg.getAttribute("data-glass-icon"),
    );

  it.each([
    ["Go Back", "arrow-left"],
    ["Go Forward", "arrow-right"],
    [/^Search/, "search"],
    [/sync/i, "cloud-off"],
    ["Split", "columns"],
    ["Import", "file-import"],
    ["Settings", "gear"],
  ])("draws %s with its glass icon, large enough to read", async (name, icon) => {
    renderWithProviders(<Titlebar />);
    const button = await screen.findByRole("button", { name });
    expect(glassIn(button)).toEqual([icon]);
    // Small, so without the slow light effects.
    expect(button.querySelector("filter")).toBeNull();
    expect(button).toHaveClass("[&_svg[data-glass-icon]:not([data-text-icon])]:size-4.5");
  });

  it.each([
    ["dashboard", "Dashboard", "dashboard"],
    ["pinned", "Pinned", "pin"],
    ["tasks", "Tasks", "check-square"],
    ["assignments", "Assignments", "file-time"],
    ["trash", "Trash", "trash"],
  ] as const)("draws the %s crumb with the sidebar's icon", async (kind, label, icon) => {
    useNavStore.getState().setView({ kind });
    renderWithProviders(<Titlebar />);
    const crumb = (await screen.findByText(label)).closest("span.flex");
    expect(crumb && glassIn(crumb)).toEqual([icon]);
    expect(crumb).toHaveClass("[&_svg[data-glass-icon]:not([data-text-icon])]:size-4.5");
  });

  it("draws a module page's Space as a folder and its module as in the sidebar", async () => {
    useNavStore.getState().setView({ kind: "module", spaceId: space.id, module: "recipes" });
    const { container } = renderWithProviders(<Titlebar />);
    await screen.findByText("University");
    expect(glassIn(container)).toEqual(expect.arrayContaining(["folder", "pot"]));
  });

  it("draws an item without its own icon with its module's glass icon", async () => {
    mockCommand("get_entity", makeEntity({ id: "e1", type: "note", title: "Ideas", icon: null }));
    useNavStore.getState().setView({ kind: "entity", entityId: "e1", spaceId: space.id });
    renderWithProviders(<Titlebar />);
    const crumb = (await screen.findByText("Ideas")).closest("span.flex");
    expect(crumb && glassIn(crumb)).toEqual(["note"]);
  });

  it("keeps an item's own icon", async () => {
    mockCommand("get_entity", makeEntity({ id: "e1", type: "note", title: "Ideas", icon: "🌱" }));
    useNavStore.getState().setView({ kind: "entity", entityId: "e1", spaceId: space.id });
    renderWithProviders(<Titlebar />);
    const crumb = (await screen.findByText("Ideas")).closest("span.flex");
    expect(crumb).toHaveTextContent("🌱");
    expect(crumb && glassIn(crumb)).toEqual([]);
  });

  it("follows the theme on screen", async () => {
    useThemeStore.setState({ theme: "dark" });
    renderWithProviders(<Titlebar />);
    const settings = await screen.findByRole("button", { name: "Settings" });
    expect(settings.querySelector("svg")).toHaveAttribute("data-glass-theme", "dark");
  });
});
