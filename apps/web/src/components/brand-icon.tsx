"use client";

import { AppleLogoIcon, type GlassTheme, LinuxIcon, WindowsIcon } from "@nookly/glass-icons";
import { siAppstore, siDebian, siFedora, siUbuntu } from "simple-icons";
import { cn } from "@nookly/ui/lib/utils";
import { usePageTheme } from "./icons";

const MARKS = {
  appstore: siAppstore,
  debian: siDebian,
  fedora: siFedora,
  ubuntu: siUbuntu,
} as const;

/// The logos the icon pack draws itself, as glass.
const LOGOS = { apple: AppleLogoIcon, linux: LinuxIcon, windows: WindowsIcon } as const;

export type Brand = keyof typeof MARKS | keyof typeof LOGOS;

const isLogo = (brand: Brand): brand is keyof typeof LOGOS => brand in LOGOS;

/// An operating system's own mark, so a download is recognised at a glance. Windows, Linux
/// and Apple come from the icon pack, as glass in their brand colours (Apple's has none:
/// black on a light surface, white on a dark one). `colored={false}` draws them in the text
/// colour instead. `theme` is the surface they sit on, the page's own when it is not given.
export function BrandIcon({
  brand,
  size = 20,
  colored = true,
  theme,
  className,
}: {
  brand: Brand;
  size?: number;
  colored?: boolean;
  theme?: GlassTheme;
  className?: string;
}) {
  const pageTheme = usePageTheme();
  if (isLogo(brand)) {
    const Logo = LOGOS[brand];
    return (
      <Logo
        size={size}
        theme={theme ?? pageTheme}
        tone={colored ? "brand" : "neutral"}
        color={colored ? undefined : "currentColor"}
        effects={false}
        className={cn("shrink-0", className)}
      />
    );
  }
  const mark = MARKS[brand];
  const dark = mark.hex === "000000";
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width={size}
      height={size}
      className={cn("shrink-0", (dark || !colored) && "fill-current", className)}
      style={colored && !dark ? { fill: `#${mark.hex}` } : undefined}
    >
      <path d={mark.path} />
    </svg>
  );
}
