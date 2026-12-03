"use client";

import type { ComponentType } from "react";
import type { Locale } from "@/lib/i18n";
import type { PackSlug } from "@/lib/open-source";
import { DUOTONE_FAMILIES } from "./duotone-families";
import { GlassBrowser } from "./glass-browser";
import { PEBBLE_FAMILIES } from "./pebble-families";
import { PlainBrowser } from "./plain-browser";

/// The browser of each icon pack, by its slug. A new pack is an entry here.
const BROWSERS = {
  "glass-icons": GlassBrowser,
  "pebble-icons": ({ locale }) => (
    <PlainBrowser locale={locale} slug="pebble-icons" families={PEBBLE_FAMILIES} />
  ),
  "duotone-icons": ({ locale }) => (
    <PlainBrowser locale={locale} slug="duotone-icons" families={DUOTONE_FAMILIES} />
  ),
} satisfies Record<PackSlug, ComponentType<{ locale: Locale }>>;

export function PackBrowser({ slug, locale }: { slug: PackSlug; locale: Locale }) {
  const Browser = BROWSERS[slug];
  return <Browser locale={locale} />;
}
