import { describe, expect, it } from "vitest";
import { dictionary } from "@/content";
import { LOCALES } from "./i18n";
import { ICON_PACKS, installCommand, npmUrl, packBySlug } from "./open-source";

describe("the open source packages", () => {
  it("each have their text in every language", () => {
    for (const locale of LOCALES) {
      const texts = dictionary(locale).openSource.packs;
      for (const pack of ICON_PACKS) {
        expect(texts[pack.slug].name, `${locale} ${pack.slug}`).toBeTruthy();
        expect(texts[pack.slug].description, `${locale} ${pack.slug}`).toBeTruthy();
      }
    }
  });

  it("are found by their slug, and only by it", () => {
    expect(packBySlug("glass-icons")?.npm).toBe("@nookly/glass-icons");
    expect(packBySlug("pebble-icons")?.npm).toBe("@nookly/pebble-icons");
    expect(packBySlug("duotone-icons")?.npm).toBe("@nookly/duotone-icons");
    expect(packBySlug("nothing")).toBeUndefined();
  });

  it("install from npm under the scope the org owns", () => {
    for (const pack of ICON_PACKS) {
      expect(pack.npm.startsWith("@nookly/")).toBe(true);
      expect(installCommand(pack)).toBe(`npm install ${pack.npm}`);
      expect(npmUrl(pack)).toBe(`https://www.npmjs.com/package/${pack.npm}`);
    }
  });
});
