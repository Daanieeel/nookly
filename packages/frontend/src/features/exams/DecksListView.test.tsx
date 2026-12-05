import { screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { useNavStore } from "#/lib/store/nav.ts";
import { renderWithProviders } from "#/test/render.tsx";
import { mockCommand } from "#/test/tauri.ts";
import { DecksListView } from "./DecksListView.tsx";

beforeEach(() => {
  mockCommand("list_deck_summaries", []);
  mockCommand("list_exams", []);
  useNavStore.setState({ importOpen: false });
});

describe("the Import button of the decks page", () => {
  it("opens the import dialog, which takes Anki decks, next to New deck", async () => {
    const { user } = renderWithProviders(<DecksListView spaceId="space-1" />);
    const button = await screen.findByRole("button", { name: "Import" });
    expect(screen.getByRole("button", { name: "New deck" })).toBeInTheDocument();
    expect(useNavStore.getState().importOpen).toBe(false);
    await user.click(button);
    expect(useNavStore.getState().importOpen).toBe(true);
  });

  it("explains that it reads Anki decks on hover", async () => {
    const { user } = renderWithProviders(<DecksListView spaceId="space-1" />);
    await user.hover(await screen.findByRole("button", { name: "Import" }));
    expect(
      (await screen.findAllByText("Import a deck from Anki or a Nookly file")).length,
    ).toBeGreaterThan(0);
  });
});
