/// <reference types="node" />
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Read from disk: the test run turns imported style sheets into empty modules.
const css = readFileSync(join(__dirname, "../../styles.css"), "utf8");

describe("the gray area around a toggle", () => {
  it("fades in and out", () => {
    expect(css).toMatch(
      /\n {2}\.toggle-bounds \{[^}]*opacity: 0;[^}]*transition: opacity 120ms ease;/,
    );
    expect(css).toMatch(
      /\n {2}\.toggle-bounds\[data-shown\] \{[^}]*opacity: 1;[^}]*transition-duration: 160ms;/,
    );
  });
});
