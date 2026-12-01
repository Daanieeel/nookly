import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests and the popovers' axe checks, in jsdom. `@/` is `src/`, as in tsconfig.json.
export default defineConfig({
  // tsconfig.json keeps JSX for Next to compile; the tests compile it themselves.
  oxc: { jsx: { runtime: "automatic" } },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    setupFiles: ["./src/test/setup.ts"],
    restoreMocks: true,
    // A shared CI runner can be many times slower than a laptop, and the tests that draw the
    // whole picture of the app take that long too: a test that works still ends as fast.
    testTimeout: process.env.CI ? 60_000 : 5_000,
  },
});
