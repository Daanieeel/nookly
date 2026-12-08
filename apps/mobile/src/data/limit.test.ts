import { limited } from "./limit.ts";

describe("limited work", () => {
  it("runs no more than the limit at once and all of it in the end", async () => {
    const run = limited(2);
    let running = 0;
    let most = 0;
    const done = await Promise.all(
      Array.from({ length: 7 }, (_, i) =>
        run(async () => {
          running += 1;
          most = Math.max(most, running);
          await new Promise((resolve) => setTimeout(resolve, 5));
          running -= 1;
          return i;
        }),
      ),
    );
    expect(most).toBe(2);
    expect(done).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("goes on after work that fails", async () => {
    const run = limited(1);
    const failing = run(async () => {
      throw new Error("no picture");
    });
    const after = run(async () => "next");
    await expect(failing).rejects.toThrow("no picture");
    await expect(after).resolves.toBe("next");
  });
});
