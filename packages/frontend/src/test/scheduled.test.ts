import { describe, expect, it, vi } from "vitest";
import { letScheduledWorkFinish } from "./scheduled.ts";

describe("the end of a test file", () => {
  it("waits for what a component put off by a tick, such as an editor closing itself", async () => {
    const closed = vi.fn();
    setTimeout(closed, 1);
    await letScheduledWorkFinish();
    expect(closed).toHaveBeenCalled();
  });

  it("waits in real time even where a test left the clock faked", async () => {
    vi.useFakeTimers();
    await letScheduledWorkFinish();
    expect(vi.isFakeTimers()).toBe(false);
  });
});
