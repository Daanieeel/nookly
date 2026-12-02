import { describe, expect, it } from "vitest";
import { packagePage, pathFor } from "./i18n";

describe("the addresses of the open source pages", () => {
  it("list every package under /open-source, in each language", () => {
    expect(pathFor("en", "openSource")).toBe("/open-source");
    expect(pathFor("de", "openSource")).toBe("/de/open-source");
    expect(pathFor("en", packagePage("glass-icons"))).toBe("/open-source/glass-icons");
    expect(pathFor("de", packagePage("glass-icons"))).toBe("/de/open-source/glass-icons");
  });
});
