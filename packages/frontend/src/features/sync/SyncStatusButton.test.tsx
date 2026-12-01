import type { SyncStatus } from "@nookly/shared/sync";
import { act, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { expectNoA11yViolations } from "#/test/axe.ts";
import { renderWithProviders } from "#/test/render.tsx";
import { useNavStore } from "#/lib/store/nav.ts";
import { SyncStatusButton, syncSummary } from "./SyncStatusButton.tsx";
import { useAccountDialog } from "./account-dialog-store.ts";
import { syncRuntime } from "./sync-instance.ts";

const ADA = {
  id: "00000000-0000-4000-8000-000000000001",
  username: "ada",
  email: null,
  emailVerified: false,
  createdAt: "",
  termsVersion: null,
};

const status = (patch: Partial<SyncStatus>): SyncStatus => ({
  state: "idle",
  pending: 0,
  conflicts: 0,
  parked: 0,
  held: 0,
  lastSyncedAt: null,
  error: null,
  live: true,
  lastChangedAt: null,
  ...patch,
});

afterEach(() => {
  act(() => {
    syncRuntime.store.setState({
      user: null,
      status: status({ state: "off" }),
      migration: null,
      files: null,
    });
    useAccountDialog.getState().close();
    useNavStore.getState().setSettingsOpen(false);
  });
});

describe("the sync status", () => {
  it("offers to sign in while this device doesn't sync", async () => {
    const { user } = renderWithProviders(<SyncStatusButton />);
    const button = screen.getByRole("button", { name: "Not syncing. Sign in to sync." });
    await expectNoA11yViolations();
    await user.click(button);
    expect(useAccountDialog.getState().open).toBe(true);
  });

  it("says synced, syncing, offline with what waits, and conflicts, quietly", () => {
    const signedIn = (s: Partial<SyncStatus>) => ({
      user: ADA,
      status: status(s),
      migration: null,
      files: null,
    });
    expect(syncSummary(signedIn({ state: "idle" })).label).toBe("Synced");
    // Rounds went through but the live channel is down: changes from other devices only
    // arrive on the next round, so it does not claim to be in step.
    expect(syncSummary(signedIn({ state: "idle", live: false })).label).toBe(
      "Synced, but not live. Changes from your other devices may take a minute.",
    );
    expect(syncSummary(signedIn({ state: "syncing" })).label).toBe("Syncing");
    expect(syncSummary(signedIn({ state: "offline", pending: 3 })).label).toBe(
      "Offline. 3 changes wait to sync.",
    );
    expect(syncSummary(signedIn({ state: "idle", conflicts: 2 })).label).toBe(
      "2 changes need a look",
    );
    expect(syncSummary(signedIn({ state: "error", error: "Server down" })).label).toBe(
      "Sync stopped: Server down",
    );
  });

  it("says that a change couldn't sync, and that it is safe", () => {
    const summary = syncSummary({
      user: ADA,
      status: status({ state: "idle", pending: 1, held: 1 }),
      migration: null,
      files: null,
    });
    expect(summary).toMatchObject({
      label: "1 change couldn't sync yet. It's saved on this computer and Nookly keeps trying.",
      tone: "text-caution",
      opens: "settings",
    });
  });

  it("draws the state in the icon: crossed out cloud without an account, a loading cloud, a storm offline, a check when synced", () => {
    const iconOf = (name: string) => screen.getByRole("button", { name }).querySelector("svg");
    const drawing = (name: string) => iconOf(name)?.getAttribute("data-glass-icon");
    const { unmount } = renderWithProviders(<SyncStatusButton />);
    // Gray, not an alarm: nothing is connected, and that is allowed.
    expect(drawing("Not syncing. Sign in to sync.")).toBe("cloud-off");
    expect(iconOf("Not syncing. Sign in to sync.")).toHaveClass("text-muted-foreground");
    unmount();

    act(() => syncRuntime.store.setState({ user: ADA, status: status({ state: "syncing" }) }));
    const syncing = renderWithProviders(<SyncStatusButton />);
    const loading = screen.getByRole("button", { name: "Syncing" });
    expect(loading.querySelector("svg")).toHaveAttribute("data-glass-icon", "cloud");
    // A spinner turns inside the cloud while it works.
    expect(loading.querySelector(".animate-spin")).not.toBeNull();
    syncing.unmount();

    act(() => syncRuntime.store.setState({ status: status({ state: "offline", pending: 1 }) }));
    const offline = renderWithProviders(<SyncStatusButton />);
    expect(drawing("Offline. 1 change waits to sync.")).toBe("cloud-storm");
    offline.unmount();

    act(() => syncRuntime.store.setState({ status: status({ state: "idle" }) }));
    renderWithProviders(<SyncStatusButton />);
    expect(drawing("Synced")).toBe("cloud-check");
  });

  it("is grey while all is well, and takes the state's colour when something needs a look", () => {
    const stops = (name: string) =>
      [...screen.getByRole("button", { name }).querySelectorAll("linearGradient stop")].map(
        (stop) => stop.getAttribute("stop-color"),
      );
    act(() => syncRuntime.store.setState({ user: ADA, status: status({ state: "idle" }) }));
    const quiet = renderWithProviders(<SyncStatusButton />);
    expect(stops("Synced")).not.toContain("currentColor");
    quiet.unmount();

    act(() => syncRuntime.store.setState({ status: status({ conflicts: 1 }) }));
    renderWithProviders(<SyncStatusButton />);
    const icon = screen.getByRole("button", { name: "1 change needs a look" }).querySelector("svg");
    expect(icon).toHaveAttribute("data-glass-icon", "warning");
    expect(icon).toHaveClass("text-caution");
    expect(new Set(stops("1 change needs a look"))).toEqual(new Set(["currentColor"]));
  });

  it("opens Account in Settings once signed in", async () => {
    act(() => syncRuntime.store.setState({ user: ADA, status: status({ state: "idle" }) }));
    const { user } = renderWithProviders(<SyncStatusButton />);
    await user.click(screen.getByRole("button", { name: "Synced" }));
    expect(useNavStore.getState().settingsOpen).toBe(true);
  });

  it("turns green for two seconds after a sync that moved changes, not on every check", () => {
    vi.useFakeTimers();
    act(() => syncRuntime.store.setState({ user: ADA, status: status({ lastChangedAt: 1000 }) }));
    renderWithProviders(<SyncStatusButton />);
    const icon = () => screen.getByRole("button", { name: "Synced" }).querySelector("svg");
    // What was already synced when it appeared is old news.
    expect(icon()).not.toHaveClass("text-positive");
    act(() =>
      syncRuntime.store.setState({ status: status({ lastSyncedAt: 5000, lastChangedAt: 1000 }) }),
    );
    expect(icon()).not.toHaveClass("text-positive");
    act(() => syncRuntime.store.setState({ status: status({ lastChangedAt: 6000 }) }));
    expect(icon()).toHaveClass("text-positive");
    act(() => vi.advanceTimersByTime(2100));
    expect(icon()).not.toHaveClass("text-positive");
    vi.useRealTimers();
  });
});
