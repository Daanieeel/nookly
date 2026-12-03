"use client";

import { type ReactNode, useMemo } from "react";
import { GlassIconProvider, type GlassTheme } from "@nookly/glass-icons";
import { dictionary } from "@/content";
import { usePageTheme } from "@/components/icons";
import type { Locale } from "@/lib/i18n";
import { ICON_PACKS } from "@/lib/open-source";
import { GLASS_FAMILIES } from "./glass-families";
import { IconBrowser, type PackAdapter } from "./icon-browser";
import { browserFamilies } from "./browser-families";

/// The glass, drawn on the surface and in the colors the visitor picks. The light effects are
/// blur filters, which the browser paints again for every icon on every scroll: the one big
/// picture has them, the three hundred small ones in the grid do not.
function GlassLooks({
  surface,
  tone,
  detail,
  children,
}: {
  surface: string;
  tone: string;
  detail: boolean;
  children: ReactNode;
}) {
  const page = usePageTheme();
  const theme: GlassTheme = surface === "auto" ? page : surface === "dark" ? "dark" : "light";
  return (
    <GlassIconProvider
      theme={theme}
      tone={tone === "color" || tone === "brand" ? tone : "neutral"}
      effects={detail ? undefined : false}
    >
      {children}
    </GlassIconProvider>
  );
}

/// The glass icons' pictures, in the browser of the open source page.
export function GlassBrowser({ locale }: { locale: Locale }) {
  const text = dictionary(locale).openSource.browser;
  const adapter = useMemo<PackAdapter>(() => {
    return {
      module: ICON_PACKS[0].npm,
      families: browserFamilies(GLASS_FAMILIES, text),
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
            { value: "brand", label: text.tones.brand },
          ],
        },
      ],
      wrap: (options, children, detail) => (
        <GlassLooks
          surface={options.surface ?? "auto"}
          tone={options.tone ?? "neutral"}
          detail={detail}
        >
          {children}
        </GlassLooks>
      ),
      surface: (options) =>
        options.surface === "dark" ? "dark" : options.surface === "light" ? "light" : "auto",
    };
  }, [text]);

  return <IconBrowser adapter={adapter} text={text} />;
}
