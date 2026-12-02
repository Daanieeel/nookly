import { describe, expect, it } from "vitest";
import { ICON_PACKS } from "@/lib/open-source";
import { ICON_COUNT } from "./counts";
import { GLASS_ICON_COUNT } from "./glass-families";

describe("the icon counts on the open source pages", () => {
  it("have a number for every pack", () => {
    expect(Object.keys(ICON_COUNT).toSorted()).toEqual(ICON_PACKS.map((p) => p.slug).toSorted());
  });

  it("match what the glass icons package really has", () => {
    expect(ICON_COUNT["glass-icons"]).toBe(GLASS_ICON_COUNT);
  });
});
