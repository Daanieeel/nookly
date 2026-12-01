import { vi } from "vitest";

/// Waits for what was put off by a tick before a test file ends. An editor closes itself a
/// moment after it leaves the screen, and needs the window to still be there; on a busy machine
/// the window could be gone first, which failed the whole run.
export function letScheduledWorkFinish() {
  vi.useRealTimers();
  return new Promise<void>((done) => setTimeout(done, 5));
}
