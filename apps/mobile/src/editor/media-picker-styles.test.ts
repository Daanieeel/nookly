import { readFileSync } from "node:fs";
import path from "node:path";

/// The stylesheet lives in the editor's web view component, which Jest cannot load alone.
const source = readFileSync(path.join(__dirname, "PageEditorDom.tsx"), "utf8");

describe("the empty media block's choices on the phone", () => {
  it("share each row evenly when they wrap", () => {
    expect(source).toMatch(/\.mb-action \{ flex: 1 0 auto; \}/);
  });

  it("have squircle corners where the web view draws them", () => {
    expect(source).toMatch(
      /@supports \(corner-shape: superellipse\(1\.6\)\) \{ \.mb-action, \.mb-go, \.mb-url \{ corner-shape: superellipse\(1\.6\); \} \}/,
    );
  });
});
