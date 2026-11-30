import { readFileSync } from "node:fs";

describe("the moving mascot's loops", () => {
  // The library ships them already compiled, in a shape an older compiler made and the
  // installed worklets can't run: the app crashes at the first mascot. Tests draw the still
  // one, so only this notices. The app compiles the library's source itself.
  it("are compiled by the app, not shipped compiled", () => {
    const entry = readFileSync(require.resolve("@blobatar/react-native/animated"), "utf8");

    expect(entry).toContain("useFrameCallback");
    expect(entry).not.toContain("__workletHash");
  });
});
