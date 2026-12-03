"use client";

import { useMemo } from "react";
import { type Dictionary, dictionary } from "@/content";
import type { Locale } from "@/lib/i18n";
import { type PackSlug, packBySlug } from "@/lib/open-source";
import { browserFamilies } from "./browser-families";
import type { Families } from "./families";
import { IconBrowser, type PackAdapter } from "./icon-browser";

/// The colors a visitor can try the icons in. The packs draw in the text color around them
/// unless they are given one.
const COLORS = {
  text: undefined,
  blue: "#3b82f6",
  green: "#16a34a",
  red: "#ef4444",
} satisfies Record<keyof Dictionary["openSource"]["browser"]["colors"], string | undefined>;

/// The browser of a pack of flat icons, the pebble and the duotone ones: they are drawn in one
/// color, so the visitor chooses the ground they sit on and that color.
export function PlainBrowser({
  locale,
  slug,
  families,
}: {
  locale: Locale;
  slug: PackSlug;
  families: Families;
}) {
  const text = dictionary(locale).openSource.browser;
  const adapter = useMemo<PackAdapter>(
    () => ({
      module: packBySlug(slug)!.npm,
      families: browserFamilies(families, text),
      sizes: [16, 20, 24, 32, 48],
      initialSize: 32,
      options: [
        {
          id: "surface",
          label: text.surface,
          initial: "auto",
          values: [
            { value: "auto", label: text.surfaces.auto },
            { value: "light", label: text.surfaces.light },
            { value: "dark", label: text.surfaces.dark },
          ],
        },
        {
          id: "color",
          label: text.color,
          initial: "text",
          values: Object.entries(text.colors).map(([value, label]) => ({ value, label })),
        },
      ],
      wrap: (_options, children) => children,
      surface: (options) =>
        options.surface === "dark" ? "dark" : options.surface === "light" ? "light" : "auto",
      tint: (options) => Object.entries(COLORS).find(([id]) => id === options.color)?.[1],
    }),
    [slug, families, text],
  );

  return <IconBrowser adapter={adapter} text={text} />;
}
