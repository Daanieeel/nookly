import { act, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useNavStore } from "#/lib/store/nav.ts";
import { expectNoA11yViolations } from "#/test/axe.ts";
import { renderWithProviders } from "#/test/render.tsx";
import { callsOf, mockCommand } from "#/test/tauri.ts";
import { NewIssueDialog } from "./NewIssueDialog.tsx";

function openedUrl(): URL {
  const [call] = callsOf("plugin:opener|open_url");
  const url = call && "url" in call ? call.url : "";
  return new URL(String(url));
}

function setup() {
  mockCommand("plugin:opener|open_url", null);
  mockCommand("plugin:app|version", "1.3.4");
  mockCommand("system_info", { os: "macOS", osVersion: "macOS 15.1" });
  useNavStore.getState().setNewIssueOpen(true);
  return renderWithProviders(<NewIssueDialog />);
}

beforeEach(() => {
  // The logos follow the theme, which asks the system when the app is set to follow it.
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  act(() => useNavStore.getState().setNewIssueOpen(false));
});

describe("NewIssueDialog", () => {
  it("asks for what the bug report form requires before it opens GitHub", async () => {
    const { user } = setup();
    await user.click(await screen.findByRole("button", { name: "Continue on GitHub" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Add a title");

    await user.type(screen.getByRole("textbox", { name: "Issue title" }), "Notes do not open");
    await user.click(screen.getByRole("button", { name: "Continue on GitHub" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Describe what happened");

    await user.type(screen.getByRole("textbox", { name: "What happened" }), "An error shows.");
    await user.click(screen.getByRole("button", { name: "Continue on GitHub" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Add the steps to reproduce");
    expect(callsOf("plugin:opener|open_url")).toEqual([]);
  });

  it("opens the bug report form with every answer in it, then closes", async () => {
    const { user } = setup();
    await user.type(
      await screen.findByRole("textbox", { name: "Issue title" }),
      "Notes do not open",
    );
    await user.type(screen.getByRole("textbox", { name: "What happened" }), "An error shows.");
    await user.click(screen.getByRole("button", { name: "Change Steps to reproduce" }));
    await user.type(screen.getByRole("textbox", { name: /Steps to reproduce/ }), "1. Open Notes");
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Change Data affected" }));
    await user.click(screen.getByRole("button", { name: "No" }));
    // The version and system are found out by Nookly, shown but not editable.
    expect(await screen.findByText("Nookly 1.3.4")).toBeVisible();
    const system = await screen.findByText("macOS 15.1");
    expect(system).toBeVisible();
    // Beside the logo of the system it found, not a generic computer.
    expect(system.parentElement?.querySelector("svg[data-glass-icon]")).not.toBeNull();
    expect(screen.queryByRole("button", { name: /Nookly 1.3.4/ })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Continue on GitHub" }));

    await waitFor(() => expect(callsOf("plugin:opener|open_url")).toHaveLength(1));
    const url = openedUrl();
    expect(url.searchParams.get("os")).toBe("macOS");
    expect(url.searchParams.get("os-version")).toBe("macOS 15.1");
    expect(url.searchParams.get("template")).toBe("bug_report.yml");
    expect(url.searchParams.get("title")).toBe("Notes do not open");
    expect(url.searchParams.get("what-happened")).toBe("An error shows.");
    expect(url.searchParams.get("steps")).toBe("1. Open Notes");
    expect(url.searchParams.get("data-affected")).toBe("No");
    expect(url.searchParams.get("version")).toBe("1.3.4");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("switches to the feature request questions", async () => {
    const { user } = setup();
    await user.click(await screen.findByRole("button", { name: "Change Type" }));
    await user.click(await screen.findByRole("button", { name: "Feature request" }));
    expect(screen.queryByRole("button", { name: "Change Steps to reproduce" })).toBeNull();

    await user.type(screen.getByRole("textbox", { name: "Issue title" }), "Dark calendar");
    await user.type(screen.getByRole("textbox", { name: "Problem" }), "Too bright.");
    await user.click(screen.getByRole("button", { name: "Change Proposed solution" }));
    await user.type(screen.getByRole("textbox", { name: /Proposed solution/ }), "A dark theme.");
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Change Area" }));
    await user.type(screen.getByPlaceholderText("Search area…"), "cal");
    expect(screen.queryByRole("option", { name: "Notes" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("option", { name: "Calendar" }));
    await user.clear(screen.getByPlaceholderText("Search area…"));
    await user.click(screen.getByRole("option", { name: "Settings" }));
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Continue on GitHub" }));

    await waitFor(() => expect(callsOf("plugin:opener|open_url")).toHaveLength(1));
    const url = openedUrl();
    expect(url.searchParams.get("template")).toBe("feature_request.yml");
    expect(url.searchParams.get("problem")).toBe("Too bright.");
    expect(url.searchParams.get("solution")).toBe("A dark theme.");
    expect(url.searchParams.get("module")).toBe("Calendar, Settings");
  });

  it("starts empty the next time it opens", async () => {
    const { user } = setup();
    await user.type(await screen.findByRole("textbox", { name: "Issue title" }), "Draft");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    act(() => useNavStore.getState().setNewIssueOpen(true));
    expect(await screen.findByRole("textbox", { name: "Issue title" })).toHaveValue("");
  });

  it("has no axe violations", async () => {
    setup();
    await screen.findByRole("dialog");
    await expectNoA11yViolations(document.body);
  });
});
