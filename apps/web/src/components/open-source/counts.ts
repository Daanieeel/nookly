import type { PackSlug } from "@/lib/open-source";

/// How many pictures each icon pack has. The pages are built on the server, which cannot load
/// the icons themselves, so the number is written here; `counts.test.ts` fails when a
/// release of the package changes it.
export const ICON_COUNT = {
  "glass-icons": 309,
  "pebble-icons": 309,
  "duotone-icons": 309,
} satisfies Record<PackSlug, number>;
