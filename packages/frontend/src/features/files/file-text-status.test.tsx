import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { expectNoA11yViolations } from "#/test/axe.ts";
import { makeFile } from "#/test/fixtures.ts";
import type { FileEntity } from "#/lib/api/types.ts";
import { renderWithProviders } from "#/test/render.tsx";
import { callsOf, installTauriMock, mockCommand, uninstallTauriMock } from "#/test/tauri.ts";
import { FileTextRow } from "./file-text-status.tsx";

beforeEach(installTauriMock);
afterEach(() => {
  cleanup();
  uninstallTauriMock();
});

const file = (textState: FileEntity["textState"]) =>
  makeFile({ textState }, { id: "a", title: "Scan" });

describe("the file page's search row", () => {
  it.each([
    ["searchable", "Searchable"],
    ["noText", "No text found"],
    ["waiting", "Waiting"],
    ["locked", "Needs a password"],
  ] as const)("says %s without anything to press", (state, label) => {
    renderWithProviders(<FileTextRow file={file(state)} />);
    expect(screen.getByText(label)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("is not there for a file with nothing to read", () => {
    renderWithProviders(<FileTextRow file={file(null)} />);
    expect(screen.queryByText("Search")).toBeNull();
  });

  it("keeps its label beside the first line, above Try Again", () => {
    renderWithProviders(<FileTextRow file={file("failed")} />);
    expect(screen.getByText("Search").parentElement).toHaveClass("items-start");
  });

  it("offers Try Again for a file that could not be read", async () => {
    mockCommand("retry_file_text", file("waiting"));
    const { user } = renderWithProviders(<FileTextRow file={file("failed")} />);
    expect(screen.getByText("Could not read this file")).toBeInTheDocument();
    await expectNoA11yViolations();

    await user.click(screen.getByRole("button", { name: "Try Again" }));

    await waitFor(() => expect(callsOf("retry_file_text")).toEqual([{ entityId: "a" }]));
  });
});
