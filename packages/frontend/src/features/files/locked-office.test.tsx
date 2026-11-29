import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "#/test/axe.ts";
import { makeFile } from "#/test/fixtures.ts";
import { renderWithProviders } from "#/test/render.tsx";
import {
  callsOf,
  installTauriMock,
  mockCommand,
  mockCommandWith,
  uninstallTauriMock,
} from "#/test/tauri.ts";
import type { FileEntity } from "#/lib/api/types.ts";
import { OfficeViewer } from "./office-viewers.tsx";

beforeEach(installTauriMock);
afterEach(() => {
  cleanup();
  uninstallTauriMock();
});

const viewer = (textState: FileEntity["textState"] = "locked") => (
  <OfficeViewer
    file={makeFile({ textState }, { id: "a", title: "Budget" })}
    src="asset://budget.pptx"
    format="convert"
    name="budget.pptx"
    fallback={(hint) => <p>{hint ?? "Open it elsewhere"}</p>}
  />
);

describe("an Office file with a password", () => {
  it("asks for it", async () => {
    mockCommand("file_has_password", true);
    renderWithProviders(viewer());
    expect(await screen.findByText("This file has a password")).toBeTruthy();
    await expectNoA11yViolations();
  });

  it("sends the password to open it, and says when it is wrong", async () => {
    mockCommand("file_has_password", true);
    mockCommandWith("open_locked_file", () => {
      throw { kind: "InvalidInput", message: "Wrong password" };
    });
    const { user } = renderWithProviders(viewer());

    await user.type(await screen.findByLabelText("Password"), "guess{Enter}");

    expect(await screen.findByText("Wrong password")).toBeTruthy();
    expect(callsOf("open_locked_file")).toEqual([{ entityId: "a", password: "guess" }]);
  });

  it("shows the file once it is open", async () => {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:unlocked" }));
    URL.revokeObjectURL = () => {};
    mockCommand("file_has_password", true);
    mockCommand("open_locked_file", new ArrayBuffer(8));
    const { user } = renderWithProviders(viewer());

    await user.type(await screen.findByLabelText("Password"), "secret{Enter}");

    await waitFor(() => expect(screen.queryByText("This file has a password")).toBeNull());
  });

  it("says to open it elsewhere when Nookly cannot open that kind", async () => {
    mockCommand("file_has_password", false);
    renderWithProviders(viewer());
    expect(
      await screen.findByText("This file has a password. Open it in its own app."),
    ).toBeTruthy();
  });
});
