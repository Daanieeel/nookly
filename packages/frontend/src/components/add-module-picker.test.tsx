import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AddModulePicker } from "#/components/add-module-picker.tsx";
import { MODULE_KEYS, type ModuleKey } from "#/lib/modules.ts";
import { expectNoA11yViolations } from "#/test/axe.ts";
import { renderWithProviders } from "#/test/render.tsx";

function setup(moduleKeys: ModuleKey[] = MODULE_KEYS.filter((key) => key !== "semesters")) {
  const onSelect = vi.fn(async () => {});
  const onAdded = vi.fn();
  const onBack = vi.fn();
  const view = renderWithProviders(
    <AddModulePicker
      spaceName="Uni"
      moduleKeys={moduleKeys}
      onSelect={onSelect}
      onAdded={onAdded}
      onBack={onBack}
    />,
  );
  return { ...view, onSelect, onAdded, onBack };
}

describe("the module picker", () => {
  it("says which Space the module goes to", () => {
    setup();
    expect(screen.getByText("Add to")).toBeInTheDocument();
    expect(screen.getByText("Uni")).toBeInTheDocument();
  });

  it("sorts the modules into sections, so a long list stays easy to scan", () => {
    setup();
    const sections = ["Write and plan", "Study", "Collect"].map((name) =>
      screen.getByRole("group", { name }),
    );
    expect(within(sections[0]!).getByText("Notes")).toBeInTheDocument();
    expect(within(sections[1]!).getByText("Decks")).toBeInTheDocument();
    expect(within(sections[2]!).getByText("Bookmarks")).toBeInTheDocument();
    expect(within(sections[0]!).queryByText("Decks")).toBeNull();
  });

  it("leaves out a section that has nothing left to add", () => {
    setup(["recipes"]);
    expect(screen.queryByText("Study")).toBeNull();
    expect(screen.queryByText("Write and plan")).toBeNull();
    expect(screen.getByText("Collect")).toBeInTheDocument();
  });

  it("finds a module by what it does, not only by its name", async () => {
    const { user } = setup();
    await user.type(screen.getByPlaceholderText("Search modules…"), "flash");
    expect(screen.getByText("Decks")).toBeInTheDocument();
    expect(screen.queryByText("Notes")).toBeNull();
  });

  it("says when nothing matches the search", async () => {
    const { user } = setup();
    await user.type(screen.getByPlaceholderText("Search modules…"), "zzz");
    expect(screen.getByText("No module matches “zzz”.")).toBeInTheDocument();
  });

  it("says when every module is already there, with no search to type in", () => {
    setup([]);
    expect(screen.getByText("Every module is already in Uni.")).toBeInTheDocument();
    expect(screen.queryByPlaceholderText("Search modules…")).toBeNull();
  });

  it("adds the picked module and tells its owner once it went through", async () => {
    const { user, onSelect, onAdded } = setup();
    await user.click(screen.getByText("Decks"));
    expect(onSelect).toHaveBeenCalledWith("decks");
    await vi.waitFor(() => expect(onAdded).toHaveBeenCalled());
  });

  it("adds the highlighted module with Enter", async () => {
    const { user, onSelect } = setup();
    await user.type(screen.getByPlaceholderText("Search modules…"), "bookmark{Enter}");
    expect(onSelect).toHaveBeenCalledWith("bookmarks");
  });

  it("has a way back to the menu", async () => {
    const { user, onBack } = setup();
    await user.click(screen.getByRole("button", { name: "Back" }));
    expect(onBack).toHaveBeenCalled();
  });

  it("has the search field ready to type in", () => {
    setup();
    expect(screen.getByPlaceholderText("Search modules…")).toHaveFocus();
  });

  it("has no accessibility violations", async () => {
    setup();
    await expectNoA11yViolations();
  });
});
