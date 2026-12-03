import { describe, expect, it } from "vitest";
import { ICON_PACKS } from "@/lib/open-source";
import { ICON_COUNT } from "./counts";
import { DUOTONE_FAMILIES, DUOTONE_ICON_COUNT } from "./duotone-families";
import { GLASS_FAMILIES, GLASS_ICON_COUNT } from "./glass-families";
import { PEBBLE_FAMILIES, PEBBLE_ICON_COUNT } from "./pebble-families";

describe("the brand logos", () => {
  it("are in every pack's browser, as a family of their own", () => {
    for (const families of [GLASS_FAMILIES, PEBBLE_FAMILIES, DUOTONE_FAMILIES]) {
      expect(Object.keys(families.brands).toSorted()).toEqual([
        "AppleLogoIcon",
        "LinuxIcon",
        "WindowsIcon",
      ]);
    }
  });
});

describe("the icon counts on the open source pages", () => {
  it("have a number for every pack", () => {
    expect(Object.keys(ICON_COUNT).toSorted()).toEqual(ICON_PACKS.map((p) => p.slug).toSorted());
  });

  it("match what the packages really have", () => {
    expect(ICON_COUNT["glass-icons"]).toBe(GLASS_ICON_COUNT);
    expect(ICON_COUNT["pebble-icons"]).toBe(PEBBLE_ICON_COUNT);
    expect(ICON_COUNT["duotone-icons"]).toBe(DUOTONE_ICON_COUNT);
  });
});
