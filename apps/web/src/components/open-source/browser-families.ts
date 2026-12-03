import type { Dictionary } from "@/content";
import { FAMILY_IDS, type Families } from "./families";
import type { BrowserFamily } from "./icon-browser";

/// A pack's drawings as the browser's families, named in the visitor's language.
export function browserFamilies(
  families: Families,
  text: Dictionary["openSource"]["browser"],
): BrowserFamily[] {
  return FAMILY_IDS.map((id) => ({
    id,
    label: text.families[id],
    icons: Object.entries(families[id]).map(([name, Icon]) => ({ name, Icon })),
  }));
}
