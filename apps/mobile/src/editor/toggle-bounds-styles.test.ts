import { readFileSync } from "node:fs";
import path from "node:path";

/// The stylesheet lives in the editor's web view component, which Jest cannot load alone.
const source = readFileSync(path.join(__dirname, "PageEditorDom.tsx"), "utf8");

describe("the gray area around a toggle on the phone", () => {
  it("fades in and out with the phone's own fades", () => {
    expect(source).toMatch(
      /\.toggle-bounds \{[^}]*opacity: 0; transition: opacity \$\{FADE\.out\}ms ease;/,
    );
    expect(source).toMatch(
      /\.toggle-bounds\[data-shown\] \{ opacity: 1; transition-duration: \$\{FADE\.in\}ms; \}/,
    );
  });
});
