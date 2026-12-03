import { act, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { CHANGELOG_URL } from "#/lib/changelog.ts";
import { MAX_RELEASES } from "#/lib/releases.ts";
import { preferences } from "#/lib/preferences.ts";
import { STORAGE_KEYS } from "#/lib/storage-keys.ts";
import { displayText } from "#/lib/shortcuts.ts";
import { useNavStore } from "#/lib/store/nav.ts";
import { expectNoA11yViolations } from "#/test/axe.ts";
import { renderWithProviders } from "#/test/render.tsx";
import { callsOf, mockCommand } from "#/test/tauri.ts";
import { WhatsNewDialog } from "./WhatsNewDialog.tsx";

const CHANGELOG = `# Changelog

## 0.30.2 (2026-09-01)

### Changed

- An older change from the changelog

## 0.20.0 (2026-05-01)

### Added

- Only in the changelog
`;

const NOTES = {
  versions: [
    {
      version: "0.31.10",
      date: "2026-10-10",
      title: "Pages travel now",
      summary: "Bring pages in and send them out.",
      highlights: [
        {
          title: "Import a page",
          description: "Drop in a page and **check it** first.",
          icon: "file-import",
          tag: "New",
          shortcuts: ["Mod+I"],
        },
        { title: "Relate in steps", description: "Type, how, which.", tag: "Improved" },
        {
          title: "Two sides",
          description: "Either way works.",
          shortcuts: ["Mod+Shift+ArrowLeft", "Mod+Shift+ArrowRight"],
        },
      ],
      more: {
        Improved: ["Wide tables scroll sideways.", "Paste plain text with `Mod+Shift+V`."],
        Fixed: ["A crash is gone."],
      },
    },
    {
      version: "0.30.2",
      date: "2026-09-01",
      title: "An older release",
      summary: "Nothing to see here.",
      highlights: [{ title: "Older highlight", description: "From before." }],
      more: {},
    },
  ],
};

function open(version: string) {
  mockCommand("plugin:app|version", version);
  mockCommand("plugin:opener|open_url", null);
  const view = renderWithProviders(<WhatsNewDialog notes={NOTES} changelog={CHANGELOG} />);
  act(() => useNavStore.getState().setWhatsNewOpen(true));
  return view;
}

beforeEach(() => {
  preferences.remove(STORAGE_KEYS.whatsNewSince);
  useNavStore.setState({ whatsNewOpen: false, whatsNewHistory: false });
});

describe("WhatsNewDialog", () => {
  it("shows the version that is running with its date, headline and summary", async () => {
    open("0.31.10");
    expect(await screen.findByRole("dialog", { name: /What.s new in 0\.31\.10/ })).toBeTruthy();
    expect(screen.getByText(/2026/)).toBeTruthy();
    expect(await screen.findByText("Pages travel now")).toBeTruthy();
    expect(await screen.findByText("Bring pages in and send them out.")).toBeTruthy();
  });

  it("leaves out the headline box for a version without a title and summary", async () => {
    mockCommand("plugin:app|version", "0.31.11");
    mockCommand("plugin:opener|open_url", null);
    const bare = {
      versions: [
        {
          version: "0.31.11",
          date: "2026-10-11",
          highlights: [],
          more: { Improved: ["Only a small line."] },
        },
      ],
    };
    renderWithProviders(<WhatsNewDialog notes={bare} changelog={CHANGELOG} />);
    act(() => useNavStore.getState().setWhatsNewOpen(true));
    expect(await screen.findByText("Only a small line.")).toBeTruthy();
    const dialog = screen.getByRole("dialog");
    expect(dialog.querySelector("section.bg-accent\\/50")).toBeNull();
    expect(within(dialog).queryByRole("heading", { level: 3, name: /./ })?.textContent).toBe(
      "Improved",
    );
  });

  it("shows the highlights as cards with a tag and an icon, and the shortcut as keys", async () => {
    open("0.31.10");
    const card = (await screen.findByText("Import a page")).closest("li");
    if (!(card instanceof HTMLElement)) throw new Error("the card is missing");
    expect(within(card).getByText("New")).toBeTruthy();
    // New is positive (green), Improved is primary (blue).
    expect(within(card).getByText("New").className).toContain("--color-solid-positive");
    expect(card.querySelector("svg")).not.toBeNull();
    // The shortcut is drawn as keys, not as text in a sentence.
    expect(card.querySelectorAll("kbd").length).toBeGreaterThanOrEqual(2);
    expect(
      within(await screen.findByText("Relate in steps").then((t) => t.closest("li")!)).getByText(
        "Improved",
      ),
    ).toBeTruthy();
  });

  it("shows every shortcut of a highlight as its own set of keys", async () => {
    open("0.31.10");
    const card = (await screen.findByText("Two sides")).closest("li");
    if (!(card instanceof HTMLElement)) throw new Error("the card is missing");
    const sets = card.querySelectorAll('[data-slot="kbd-group"]');
    expect(sets).toHaveLength(2);
    for (const set of sets) expect(set.querySelectorAll("kbd").length).toBeGreaterThanOrEqual(2);
  });

  it("draws the descriptions with their formatting", async () => {
    open("0.31.10");
    expect(await screen.findByText("check it", { selector: "strong" })).toBeTruthy();
  });

  it("shows a shortcut written in code the way this system writes it", async () => {
    open("0.31.10");
    expect(await screen.findByText(displayText("Mod+Shift+V"), { selector: "code" })).toBeTruthy();
  });

  it("lists the smaller changes under their headings", async () => {
    open("0.31.10");
    expect(await screen.findByText("Improved", { selector: "h3" })).toBeTruthy();
    expect(screen.getByText("Fixed", { selector: "h3" })).toBeTruthy();
    expect(await screen.findByText("Wide tables scroll sideways.")).toBeTruthy();
    expect(await screen.findByText("A crash is gone.")).toBeTruthy();
  });

  it("shows only the current version, never an older one", async () => {
    open("0.31.10");
    await screen.findByText("Pages travel now");
    expect(screen.queryByText("An older release")).toBeNull();
    expect(screen.queryByText("Older highlight")).toBeNull();
  });

  it("shows the older version's own notes when that is the one running", async () => {
    open("0.30.2");
    expect(await screen.findByText("Older highlight")).toBeTruthy();
    expect(screen.queryByText("Import a page")).toBeNull();
  });

  it("falls back to the changelog for a version that has no highlights written", async () => {
    open("0.20.0");
    expect(await screen.findByText("Only in the changelog")).toBeTruthy();
    expect(screen.queryByText("Pages travel now")).toBeNull();
  });

  it("opens the full changelog on GitHub", async () => {
    const { user } = open("0.31.10");
    await user.click(await screen.findByRole("button", { name: "See full changelog" }));
    await waitFor(() => expect(callsOf("plugin:opener|open_url")).toHaveLength(1));
    expect(callsOf("plugin:opener|open_url")[0]).toMatchObject({ url: CHANGELOG_URL });
  });

  it("says there are no notes yet for a version without any, and still links the rest", async () => {
    open("9.9.9");
    expect(await screen.findByText(/no notes for this version/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: "See full changelog" })).toBeTruthy();
  });

  it("has no extra Close button, only the one in the corner", async () => {
    open("0.31.10");
    await screen.findByText("Pages travel now");
    expect(screen.getAllByRole("button", { name: "Close" })).toHaveLength(1);
  });

  it("is wide", async () => {
    open("0.31.10");
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveClass("max-w-2xl");
  });

  it("fills the whole footer with its own background, the button centred in it", async () => {
    open("0.31.10");
    const button = await screen.findByRole("button", { name: "See full changelog" });
    const footer = button.parentElement;
    if (!footer) throw new Error("the footer is missing");
    // The footer is the dialog's direct child, so no padded wrapper leaves a band of the
    // dialog behind it, and it cancels the negative margins made for padded dialogs.
    expect(footer.parentElement).toBe(screen.getByRole("dialog"));
    expect(footer).toHaveClass("m-0");
  });

  it("lists the highlights as compact rows in one column, not as big cards", async () => {
    open("0.31.10");
    const row = (await screen.findByText("Import a page")).closest("li");
    const list = row?.parentElement;
    expect(list?.className).toContain("divide-y");
    expect(list?.className).not.toContain("grid");
    expect(row?.className).not.toMatch(/\bp-[3-9]\b|rounded-xl|border\b/);
    // The title, its tag and its keys share one line.
    const head = (await screen.findByText("Import a page")).parentElement;
    if (!head) throw new Error("the title row is missing");
    expect(within(head).getByText("New")).toBeTruthy();
    expect(head.querySelectorAll("kbd").length).toBeGreaterThanOrEqual(2);
  });

  it("closes with Escape", async () => {
    const { user } = open("0.31.10");
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(useNavStore.getState().whatsNewOpen).toBe(false);
  });

  it("has no accessibility violations", async () => {
    open("0.31.10");
    await screen.findByText("Import a page");
    await expectNoA11yViolations();
  });

  describe("after a jump over several versions", () => {
    it("shows every release since the one last seen, newest first, each under its version", async () => {
      preferences.set(STORAGE_KEYS.whatsNewSince, "0.20.0");
      open("0.31.10");
      expect(await screen.findByRole("dialog", { name: /What.s new since 0\.20\.0/ })).toBeTruthy();
      expect(await screen.findByText("Pages travel now")).toBeTruthy();
      expect(await screen.findByText("An older release")).toBeTruthy();
      const headings = screen
        .getAllByRole("heading", { name: /^Version / })
        .map((h) => h.textContent);
      expect(headings).toEqual([
        expect.stringContaining("0.31.10"),
        expect.stringContaining("0.30.2"),
      ]);
    });

    it("leaves out the version that was last seen", async () => {
      preferences.set(STORAGE_KEYS.whatsNewSince, "0.30.2");
      open("0.31.10");
      await screen.findByText("Pages travel now");
      expect(screen.queryByText("An older release")).toBeNull();
      // One release: no version headings, the dialog reads as it does for a single version.
      expect(screen.queryAllByRole("heading", { name: /^Version / })).toHaveLength(0);
      expect(screen.getByRole("dialog", { name: /What.s new in 0\.31\.10/ })).toBeTruthy();
    });

    it("shows a release that is only in the changelog, as its bullet points", async () => {
      const text = `${CHANGELOG}
## 0.31.5 (2026-09-20)

### Fixed

- Written only in the changelog
`;
      preferences.set(STORAGE_KEYS.whatsNewSince, "0.30.2");
      mockCommand("plugin:app|version", "0.31.10");
      renderWithProviders(<WhatsNewDialog notes={NOTES} changelog={text} />);
      act(() => useNavStore.getState().setWhatsNewOpen(true));
      expect(await screen.findByText("Pages travel now")).toBeTruthy();
      expect(await screen.findByText("Written only in the changelog")).toBeTruthy();
    });

    it("stops after a great many releases and points at the full changelog", async () => {
      const total = MAX_RELEASES + 3;
      const entry = (n: number) => ({
        version: `0.${total - n}.0`,
        date: "2026-01-01",
        title: `Release ${total - n}`,
        summary: "S",
        highlights: [],
        more: {},
      });
      const many = { versions: Array.from({ length: total }, (_, i) => entry(i)) };
      preferences.set(STORAGE_KEYS.whatsNewSince, "0.0.1");
      mockCommand("plugin:app|version", `0.${total}.0`);
      renderWithProviders(<WhatsNewDialog notes={many} changelog="" />);
      act(() => useNavStore.getState().setWhatsNewOpen(true));
      expect(await screen.findByText(`Release ${total}`)).toBeTruthy();
      expect(screen.getAllByRole("heading", { name: /^Version / })).toHaveLength(MAX_RELEASES);
      expect(screen.getByText(/and 3 earlier versions/)).toBeTruthy();
    });

    it("ignores a last seen version that is not older than the running one", async () => {
      preferences.set(STORAGE_KEYS.whatsNewSince, "0.31.10");
      open("0.31.10");
      expect(await screen.findByRole("dialog", { name: /What.s new in 0\.31\.10/ })).toBeTruthy();
      expect(await screen.findByText("Pages travel now")).toBeTruthy();
    });

    it("has no accessibility violations with several releases", async () => {
      preferences.set(STORAGE_KEYS.whatsNewSince, "0.20.0");
      open("0.31.10");
      await screen.findByText("An older release");
      await expectNoA11yViolations();
    });
  });
});

describe("WhatsNewDialog history", () => {
  // Every line of notes used to mount a whole note editor, which made this dialog slow to open.
  it("draws the notes without a note editor", async () => {
    mockCommand("plugin:app|version", "0.31.10");
    renderWithProviders(<WhatsNewDialog notes={NOTES} changelog={CHANGELOG} />);
    act(() => useNavStore.getState().setWhatsNewOpen(true, true));
    await screen.findByText("Pages travel now");
    expect(document.querySelector(".ProseMirror")).toBeNull();
  });

  it("lists every written up version when opened from Settings, whatever was last seen", async () => {
    preferences.set(STORAGE_KEYS.whatsNewSince, "0.31.9");
    mockCommand("plugin:app|version", "0.31.10");
    renderWithProviders(<WhatsNewDialog notes={NOTES} changelog={CHANGELOG} />);
    act(() => useNavStore.getState().setWhatsNewOpen(true, true));
    expect(await screen.findByRole("dialog", { name: "What's new history" })).toBeTruthy();
    expect(await screen.findByText("Pages travel now")).toBeTruthy();
    expect(screen.getByText("An older release")).toBeTruthy();
    expect(screen.queryByText("An older change from the changelog")).toBeNull();
  });

  it("says the newest version it lists, not the running one, when that has no entry yet", async () => {
    mockCommand("plugin:app|version", "0.31.12");
    renderWithProviders(<WhatsNewDialog notes={NOTES} changelog={CHANGELOG} />);
    act(() => useNavStore.getState().setWhatsNewOpen(true, true));
    expect(await screen.findByText("Every version, up to 0.31.10")).toBeTruthy();
  });

  it("is back to the difference since the last seen version when opened from the card", async () => {
    useNavStore.getState().setWhatsNewOpen(true, true);
    useNavStore.getState().setWhatsNewOpen(false);
    preferences.set(STORAGE_KEYS.whatsNewSince, "0.30.2");
    mockCommand("plugin:app|version", "0.31.10");
    renderWithProviders(<WhatsNewDialog notes={NOTES} changelog={CHANGELOG} />);
    act(() => useNavStore.getState().setWhatsNewOpen(true));
    expect(await screen.findByRole("dialog", { name: /What.s new in 0\.31\.10/ })).toBeTruthy();
    expect(screen.queryByText("An older release")).toBeNull();
  });
});
