import type { PackSlug } from "@/lib/open-source";

/// How many pictures each icon pack has. The pages are built on the server, which cannot load
/// the icons themselves, so the number is written here; `counts.test.ts` fails when a
/// release of the package changes it.
export const ICON_COUNT = {
  "glass-icons": 356,
  "pebble-icons": 356,
  "duotone-icons": 356,
} satisfies Record<PackSlug, number>;
