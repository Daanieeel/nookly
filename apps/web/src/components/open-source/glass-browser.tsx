"use client";

import { type ReactNode, useMemo } from "react";
import { GlassIconProvider, type GlassTheme } from "@nookly/glass-icons";
import { dictionary } from "@/content";
import { usePageTheme } from "@/components/icons";
import type { Locale } from "@/lib/i18n";
import { ICON_PACKS } from "@/lib/open-source";
import { GLASS_FAMILIES } from "./glass-families";
import { type BrowserFamily, IconBrowser, type PackAdapter } from "./icon-browser";

/// The glass, drawn on the surface and in the colors the visitor picks. The size still
/// decides the light effects, as it does in an app.
function GlassLooks({
  surface,
  tone,
  children,
}: {
  surface: string;
  tone: string;
  children: ReactNode;
}) {
  const page = usePageTheme();
  const theme: GlassTheme = surface === "auto" ? page : surface === "dark" ? "dark" : "light";
  return (
    <GlassIconProvider theme={theme} tone={tone === "color" ? "color" : "neutral"}>
      {children}
    </GlassIconProvider>
  );
}

/// The glass icons' pictures, in the browser of the open source page.
export function GlassBrowser({ locale }: { locale: Locale }) {
  const text = dictionary(locale).openSource.browser;
  const adapter = useMemo<PackAdapter>(() => {
    const families: BrowserFamily[] = GLASS_FAMILIES.map((family) => ({
      id: family.id,
      label: text.families[family.id],
      icons: Object.entries(family.drawings).map(([name, Icon]) => ({ name, Icon })),
    }));
    return {
      module: ICON_PACKS[0].npm,
      families,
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
          id: "tone",
          label: text.tone,
          initial: "neutral",
          values: [
            { value: "neutral", label: text.tones.neutral },
            { value: "color", label: text.tones.color },
          ],
        },
      ],
      wrap: (options, children) => (
        <GlassLooks surface={options.surface ?? "auto"} tone={options.tone ?? "neutral"}>
          {children}
        </GlassLooks>
      ),
      surface: (options) =>
        options.surface === "dark" ? "dark" : options.surface === "light" ? "light" : "auto",
    };
  }, [text]);

  return <IconBrowser adapter={adapter} text={text} />;
}
