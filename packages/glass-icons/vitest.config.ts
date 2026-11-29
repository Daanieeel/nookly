import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.tsx"],
    restoreMocks: true,
    // Drawing the whole set takes seconds on a slow build machine.
    testTimeout: process.env.CI ? 20_000 : 5_000,
  },
});
