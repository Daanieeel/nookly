"use client";

import { siAppstore, siDebian, siFedora, siUbuntu } from "simple-icons";
import { type Os, OsLogo } from "@nookly/ui/components/os-logo";
import { cn } from "@nookly/ui/lib/utils";

const MARKS = {
  appstore: siAppstore,
  debian: siDebian,
  fedora: siFedora,
  ubuntu: siUbuntu,
} as const;

export type Brand = keyof typeof MARKS | Os;

const isMark = (brand: Brand): brand is keyof typeof MARKS => brand in MARKS;

/// An operating system's own mark, so a download is recognised at a glance. Windows, Linux
/// and Apple are the shared system logos (see `OsLogo` for their colours). `colored={false}`
/// draws a mark in the text colour instead.
export function BrandIcon({
  brand,
  size = 20,
  colored = true,
  className,
}: {
  brand: Brand;
  size?: number;
  colored?: boolean;
  className?: string;
}) {
  if (!isMark(brand)) {
    return (
      <OsLogo os={brand} size={size} colored={colored} className={cn("shrink-0", className)} />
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
