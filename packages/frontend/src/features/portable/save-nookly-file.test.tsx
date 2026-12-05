import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { notify } from "#/components/notify.tsx";
import { EntityActions } from "#/components/entity-actions.tsx";
import { makeEntity } from "#/test/fixtures.ts";
import { renderWithProviders } from "#/test/render.tsx";
import { callsOf, mockCommand } from "#/test/tauri.ts";
import {
  ANKI_FILE_LABEL,
  nooklyFileLabel,
  nooklyFileNoun,
  saveAnkiFile,
  saveNooklyFile,
} from "./save-nookly-file.tsx";

describe("the names of a Nookly file", () => {
  it.each([
    ["note", "Page"],
    ["jot", "Page"],
    ["task", "Task"],
    ["index_card_deck", "Deck"],
    ["assignment", "Assignment"],
    ["course", "File"],
  ])("a %s is a %s", (type, noun) => {
    expect(nooklyFileNoun(type)).toBe(noun);
    expect(nooklyFileLabel(type)).toBe(`Export as Nookly ${noun} (.json)`);
  });
});

describe("saveNooklyFile", () => {
  it("writes the entity to the path chosen, named after it without characters a file cannot hold", async () => {
    mockCommand("plugin:dialog|save", "/tmp/Plan.nookly.json");
    mockCommand("export_entity_json", null);
    const task = makeEntity({ id: "t1", type: "task", title: "Plan: week 3?" });
    expect(await saveNooklyFile(task)).toBe(true);
    expect(callsOf("plugin:dialog|save")[0]).toMatchObject({
      options: { defaultPath: "Plan week 3.nookly.json" },
    });
    expect(callsOf("export_entity_json")[0]).toEqual({
      entityId: "t1",
      path: "/tmp/Plan.nookly.json",
    });
  });

  it("warns with the names of the files that could not go in the file", async () => {
    mockCommand("plugin:dialog|save", "/tmp/Plan.nookly.json");
    mockCommand("export_entity_json", ["cell.png", "clip.mp4"]);
    const warning = vi.spyOn(notify, "warning");
    expect(await saveNooklyFile(makeEntity({ id: "t1", type: "note", title: "Plan" }))).toBe(true);
    expect(warning).toHaveBeenCalledWith("2 files could not be included", {
      description: "cell.png, clip.mp4 became text because the file is missing or unreadable.",
    });
  });

  it("writes nothing when the save dialog is cancelled", async () => {
    mockCommand("plugin:dialog|save", null);
    mockCommand("export_entity_json", null);
    expect(await saveNooklyFile(makeEntity({ type: "task" }))).toBe(false);
    expect(callsOf("export_entity_json")).toHaveLength(0);
  });
});

function setup(entity: ReturnType<typeof makeEntity>, exportable = false) {
  return renderWithProviders(
    <EntityActions
      entity={entity}
      exportable={exportable}
      pin={{ status: "idle", toggle: async () => {} }}
      onTrash={() => {}}
    />,
  );
}

describe("export in the more actions menu of other things", () => {
  it.each([
    ["task", "Export as Nookly Task (.json)"],
    ["index_card_deck", "Export as Nookly Deck (.json)"],
    ["assignment", "Export as Nookly Assignment (.json)"],
  ])("a %s offers %s", async (type, label) => {
    mockCommand("plugin:dialog|save", "/tmp/x.nookly.json");
    mockCommand("export_entity_json", null);
    const entity = makeEntity({ id: "e1", type, title: "Thing" });
    const { user } = setup(entity);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await user.click(await screen.findByRole("menuitem", { name: label }));
    await waitFor(() => expect(callsOf("export_entity_json")).toHaveLength(1));
    expect(callsOf("export_entity_json")[0]).toEqual({
      entityId: "e1",
      path: "/tmp/x.nookly.json",
    });
  });

  it("is not offered for a type with no file format", async () => {
    const { user } = setup(makeEntity({ type: "course", title: "Physics" }));
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await screen.findByRole("menuitem", { name: /Pin/ });
    expect(screen.queryByRole("menuitem", { name: /Export as Nookly/ })).toBeNull();
  });

  it("is offered once on a page, in its export group, not twice", async () => {
    const { user } = setup(makeEntity({ type: "note", title: "N" }), true);
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await screen.findByRole("menuitem", { name: /Export as Nookly Page/ });
    expect(screen.getAllByRole("menuitem", { name: /Export as Nookly/ })).toHaveLength(1);
  });
});

describe("saveAnkiFile", () => {
  it("writes the deck as an Anki package at the path chosen", async () => {
    mockCommand("plugin:dialog|save", "/tmp/Cells.apkg");
    mockCommand("export_entity_archive", []);
    const deck = makeEntity({ id: "d1", type: "index_card_deck", title: "Cells: part 1" });
    expect(await saveAnkiFile(deck)).toBe(true);
    expect(callsOf("plugin:dialog|save")[0]).toMatchObject({
      options: {
        defaultPath: "Cells part 1.apkg",
        filters: [{ name: "Anki deck", extensions: ["apkg"] }],
      },
    });
    expect(callsOf("export_entity_archive")[0]).toEqual({
      entityId: "d1",
      path: "/tmp/Cells.apkg",
    });
    expect(callsOf("export_entity_json")).toHaveLength(0);
  });

  it("warns with the names of the files that could not go in the package", async () => {
    mockCommand("plugin:dialog|save", "/tmp/Cells.apkg");
    mockCommand("export_entity_archive", ["cell.png"]);
    const warning = vi.spyOn(notify, "warning");
    await saveAnkiFile(makeEntity({ id: "d1", type: "index_card_deck", title: "Cells" }));
    expect(warning).toHaveBeenCalledWith("1 file could not be included", {
      description: "cell.png became text because the file is missing or unreadable.",
    });
  });

  it("writes nothing when the save dialog is cancelled", async () => {
    mockCommand("plugin:dialog|save", null);
    mockCommand("export_entity_archive", []);
    expect(await saveAnkiFile(makeEntity({ type: "index_card_deck" }))).toBe(false);
    expect(callsOf("export_entity_archive")).toHaveLength(0);
  });
});

describe("export for Anki in the more actions menu", () => {
  it("is offered for a deck next to the Nookly file, and saves an Anki package", async () => {
    mockCommand("plugin:dialog|save", "/tmp/Deck.apkg");
    mockCommand("export_entity_archive", []);
    const { user } = setup(makeEntity({ id: "d1", type: "index_card_deck", title: "Deck" }));
    await user.click(screen.getByRole("button", { name: "More actions" }));
    expect(
      await screen.findByRole("menuitem", { name: "Export as Nookly Deck (.json)" }),
    ).toBeVisible();
    await user.click(screen.getByRole("menuitem", { name: ANKI_FILE_LABEL }));
    await waitFor(() => expect(callsOf("export_entity_archive")).toHaveLength(1));
  });

  it.each(["task", "assignment", "course"])("is not offered for a %s", async (type) => {
    const { user } = setup(makeEntity({ type, title: "Thing" }));
    await user.click(screen.getByRole("button", { name: "More actions" }));
    await screen.findByRole("menuitem", { name: /Pin/ });
    expect(screen.queryByRole("menuitem", { name: ANKI_FILE_LABEL })).toBeNull();
  });
});
