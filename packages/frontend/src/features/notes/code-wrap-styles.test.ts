import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(__dirname, "../../styles.css"), "utf8");

/// The declarations of the rule with this exact selector.
function rule(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  expect(start).toBeGreaterThan(-1);
  return css.slice(start, css.indexOf("}", start));
}

// tiptap sets `pre-wrap` on the code inline, and on every `pre` in a stylesheet outside any
// layer. Only an `!important` rule in our layer beats both.
describe("long lines in code blocks", () => {
  it("scroll sideways by default, over tiptap's pre-wrap", () => {
    expect(rule(".tiptap-content pre.code-block-body > [data-node-view-content]")).toMatch(
      /white-space:\s*pre\s*!important;/,
    );
  });

  it("wrap with the wrap class", () => {
    expect(
      rule(".tiptap-content pre.code-block-body > [data-node-view-content].code-wrap"),
    ).toMatch(/white-space:\s*pre-wrap\s*!important;/);
  });
});
