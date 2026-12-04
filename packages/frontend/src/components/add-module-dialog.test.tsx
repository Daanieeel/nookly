import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AddModuleDialog } from "#/components/add-module-dialog.tsx";
import { useNavStore } from "#/lib/store/nav.ts";
import { expectNoA11yViolations } from "#/test/axe.ts";
import { makeSpace } from "#/test/fixtures.ts";
import { renderWithProviders } from "#/test/render.tsx";
import { callsOf, mockCommand, mockCommandWith } from "#/test/tauri.ts";

const space = makeSpace({ id: "space-1", name: "Uni", color: "#3b82f6" });
const home = makeSpace({ id: "space-2", name: "Home", color: "#22c55e" });

beforeEach(() => {
  mockCommand("list_spaces", [space, home]);
  mockCommandWith("list_space_modules", (args) =>
    // SAFETY: `list_space_modules` is only ever invoked with `{ spaceId }`.
    (args as { spaceId: string }).spaceId === "space-2" ? ["recipes"] : ["notes", "tasks"],
  );
  mockCommand("add_space_module", null);
  useNavStore.setState({ view: { kind: "dashboard" }, activeSpaceId: null });
});

function setup() {
  const onOpenChange = vi.fn();
  const view = renderWithProviders(
    <AddModuleDialog space={space} open onOpenChange={onOpenChange} />,
  );
  return { ...view, onOpenChange };
}

const dialog = () => screen.findByRole("dialog", { name: "Add a module" });
const card = async (name: string) =>
  (await within(await dialog()).findByRole("heading", { name })).closest("article")!;

describe("the module gallery", () => {
  it("says which Space the module goes to", async () => {
    setup();
    const root = within(await dialog());
    expect(root.getByText("Uni")).toBeInTheDocument();
  });

  it("lays the modules out as cards, sorted into sections", async () => {
    setup();
    await dialog();
    for (const [section, module] of [
      ["Write and plan", "Jots"],
      ["Study", "Decks"],
      ["Collect", "Bookmarks"],
    ] as const) {
      const group = screen.getByRole("region", { name: section });
      expect(within(group).getByRole("heading", { name: module })).toBeInTheDocument();
    }
  });

  it("shows a module the Space has already as added, and offers the others", async () => {
    setup();
    const notes = within(await card("Notes"));
    expect(notes.getByText("Added")).toBeInTheDocument();
    expect(notes.queryByRole("button", { name: /^Add Notes/ })).toBeNull();
    expect(
      within(await card("Decks")).getByRole("button", { name: "Add Decks to Uni" }),
    ).toBeEnabled();
  });

  it("keeps modules that come along with another one off the shelf", async () => {
    setup();
    await dialog();
    expect(screen.queryByRole("heading", { name: "Semesters" })).toBeNull();
  });

  it("filters by category", async () => {
    const { user } = setup();
    await dialog();
    await user.click(screen.getByRole("button", { name: /^Study/ }));
    expect(screen.queryByRole("region", { name: "Collect" })).toBeNull();
    expect(screen.getByRole("region", { name: "Study" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Study/ })).toHaveAttribute("aria-current", "true");
  });

  it("finds a module by what it does, not only by its name", async () => {
    const { user } = setup();
    await dialog();
    await user.type(screen.getByRole("searchbox", { name: "Search modules" }), "spaced repetition");
    expect(screen.getByRole("heading", { name: "Decks" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Bookmarks" })).toBeNull();
  });

  it("says when nothing matches the search", async () => {
    const { user } = setup();
    await dialog();
    await user.type(screen.getByRole("searchbox", { name: "Search modules" }), "zzz");
    expect(screen.getByText("No module matches “zzz”.")).toBeInTheDocument();
  });

  it("has the search field ready to type in", async () => {
    setup();
    await dialog();
    expect(screen.getByRole("searchbox", { name: "Search modules" })).toHaveFocus();
  });
});

describe("the Space the module goes to", () => {
  async function pickHome() {
    const view = setup();
    await dialog();
    await view.user.click(screen.getByRole("button", { name: "Space to add to" }));
    await view.user.click(await screen.findByRole("option", { name: "Home" }));
    return view;
  }

  it("starts on the Space it was opened for, and can be pointed at another", async () => {
    const { user } = setup();
    await dialog();
    const field = screen.getByRole("button", { name: "Space to add to" });
    expect(field).toHaveTextContent("Uni");
    await user.click(field);
    expect(await screen.findByRole("option", { name: "Home" })).toBeInTheDocument();
  });

  it("shows what the chosen Space has already", async () => {
    await pickHome();
    await vi.waitFor(async () =>
      expect(within(await card("Recipes")).getByText("Added")).toBeInTheDocument(),
    );
    expect(
      within(await card("Notes")).getByRole("button", { name: "Add Notes to Home" }),
    ).toBeEnabled();
  });

  it("adds to the chosen Space", async () => {
    const { user } = await pickHome();
    await vi.waitFor(async () =>
      expect(within(await card("Recipes")).getByText("Added")).toBeInTheDocument(),
    );
    await user.click(
      within(await card("Notes")).getByRole("button", { name: "Add Notes to Home" }),
    );
    await vi.waitFor(() =>
      expect(callsOf("add_space_module")).toContainEqual({
        spaceId: "space-2",
        moduleKey: "notes",
      }),
    );
    expect(useNavStore.getState().view).toEqual({
      kind: "module",
      spaceId: "space-2",
      module: "notes",
    });
  });
});

describe("a module's page", () => {
  async function openDecks() {
    const view = setup();
    await view.user.click(within(await card("Decks")).getByRole("button", { name: "Decks" }));
    return view;
  }

  it("says what the module gives you", async () => {
    await openDecks();
    const page = screen.getByRole("region", { name: "Decks" });
    expect(within(page).getByText("What you get")).toBeInTheDocument();
    expect(
      within(page).getByText("Study with spaced repetition and rate each card"),
    ).toBeInTheDocument();
  });

  it("says what comes along with it", async () => {
    const { user } = setup();
    await user.click(within(await card("Courses")).getByRole("button", { name: "Courses" }));
    expect(screen.getByText("Comes with Semesters.")).toBeInTheDocument();
  });

  it("goes back to the gallery with its button and with Escape, which does not close the dialog", async () => {
    const { user, onOpenChange } = await openDecks();
    await user.click(screen.getByRole("button", { name: "All modules" }));
    expect(await card("Decks")).toBeInTheDocument();

    await user.click(within(await card("Decks")).getByRole("button", { name: "Decks" }));
    await user.keyboard("{Escape}");
    expect(await card("Decks")).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("adds the module from its page", async () => {
    const { user } = await openDecks();
    const page = screen.getByRole("region", { name: "Decks" });
    await user.click(within(page).getByRole("button", { name: "Add Decks to Uni" }));
    await vi.waitFor(() =>
      expect(callsOf("add_space_module")).toContainEqual({
        spaceId: "space-1",
        moduleKey: "decks",
      }),
    );
  });
});

describe("adding a module", () => {
  it("adds it from its card, opens it and closes the gallery", async () => {
    const { user, onOpenChange } = setup();
    await user.click(within(await card("Decks")).getByRole("button", { name: "Add Decks to Uni" }));
    await vi.waitFor(() =>
      expect(callsOf("add_space_module")).toContainEqual({
        spaceId: "space-1",
        moduleKey: "decks",
      }),
    );
    await vi.waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(useNavStore.getState().view).toEqual({
      kind: "module",
      spaceId: "space-1",
      module: "decks",
    });
  });

  it("adds a module together with the one that comes along with it", async () => {
    const { user } = setup();
    await user.click(
      within(await card("Courses")).getByRole("button", { name: "Add Courses to Uni" }),
    );
    await vi.waitFor(() =>
      expect(callsOf("add_space_module")).toEqual([
        { spaceId: "space-1", moduleKey: "courses" },
        { spaceId: "space-1", moduleKey: "semesters" },
      ]),
    );
  });

  it("stays open and says so on the button when it fails", async () => {
    mockCommandWith("add_space_module", () => {
      throw new Error("no");
    });
    const { user, onOpenChange } = setup();
    await user.click(within(await card("Decks")).getByRole("button", { name: "Add Decks to Uni" }));
    // Once as the button's own text, once for screen readers.
    await vi.waitFor(async () =>
      expect(within(await card("Decks")).getAllByText("Couldn't add, try again")).toHaveLength(2),
    );
    expect(onOpenChange).not.toHaveBeenCalled();
  });
});

describe("the gallery's accessibility", () => {
  it("has no violations", async () => {
    setup();
    await dialog();
    await expectNoA11yViolations();
  });

  it("has none on a module's page either", async () => {
    const { user } = setup();
    await user.click(within(await card("Decks")).getByRole("button", { name: "Decks" }));
    await expectNoA11yViolations();
  });
});
