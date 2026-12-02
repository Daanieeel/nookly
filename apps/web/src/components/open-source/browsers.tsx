"use client";

import type { ComponentType } from "react";
import type { Locale } from "@/lib/i18n";
import type { PackSlug } from "@/lib/open-source";
import { GlassBrowser } from "./glass-browser";

/// The browser of each icon pack, by its slug. A new pack is an entry here.
const BROWSERS = {
  "glass-icons": GlassBrowser,
} satisfies Record<PackSlug, ComponentType<{ locale: Locale }>>;

export function PackBrowser({ slug, locale }: { slug: PackSlug; locale: Locale }) {
  const Browser = BROWSERS[slug];
  return <Browser locale={locale} />;
}
