import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(process.cwd(), "src/app/globals.css"), "utf8");
const PACKS = ["glass", "pebble", "duotone"];

/// jsdom does not run the cascade, so this pins the text: the three packs' hover rules fight over
/// `animation`, and the aliases are what lets every one of them win with the right motion.
describe("the icon packs' hover motion", () => {
  it.each(PACKS)("lets the %s icons hand their motion to the other packs' names", (pack) => {
    const rule = css.match(
      new RegExp(`\\[data-${pack}-icon\\] \\[data-move\\],[^{]*\\{([^}]*)\\}`),
    );
    expect(rule, pack).not.toBeNull();
    for (const other of PACKS.filter((p) => p !== pack)) {
      expect(rule![1]).toContain(`--${other}-play: var(--${pack}-play)`);
      expect(rule![1]).toContain(`--${other}-shape: var(--${pack}-shape)`);
    }
  });
});
