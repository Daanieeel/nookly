/// A glass drawing as the phone shows it: the desktop's own picture (`@nookly/glass-icons`),
/// on the surface the system is in, taking the props the Tabler icons it replaces took
/// (`size`, `color`), so a screen swaps one for the other by its import alone.

import type { GlassIcon, GlassIconProps } from "@nookly/glass-icons/native";
import { type ReactNode, memo } from "react";
import { type ColorValue, useColorScheme } from "react-native";
import { z } from "zod";

export type IconProps = Omit<GlassIconProps, "theme" | "tone" | "strength" | "color"> & {
  /// A colour to tint the glass with. A system colour (`PlatformColor`) has no value to read,
  /// so it, like no colour at all, leaves the icon in its own grey.
  color?: ColorValue;
  /// Kept so a place written for a line icon still compiles. A glass icon has no stroke.
  stroke?: number;
  strokeWidth?: number;
};

/// A plain function, so a place that asks for fewer props can still take one.
export type Icon = (props: IconProps) => ReactNode;

/// `currentColor` is the web's, there is no text colour to inherit here, so it means the icon's
/// own grey.
const COLOR = z.string().refine((color) => color !== "currentColor");
const own = (color: ColorValue | undefined) => {
  const parsed = COLOR.safeParse(color);
  return parsed.success ? parsed.data : undefined;
};

/// The light effects of a large drawing are SVG filters, which the phone draws on its main
/// thread and waits for: a page of large icons freezes it, and the system ends the app for the
/// memory they take. They are left out unless a place asks for them (`effects`); the glass is
/// the same drawing, as it is below 24 points.
///
/// The drawing is what costs, so it alone is kept from drawing again for the same props.
export function glassIcon(Drawing: GlassIcon): Icon {
  const Still = memo(Drawing);
  function AppIcon({
    color,
    effects = false,
    stroke: _stroke,
    strokeWidth: _strokeWidth,
    ...props
  }: IconProps) {
    const scheme = useColorScheme();
    return (
      <Still
        {...props}
        effects={effects}
        color={own(color)}
        theme={scheme === "dark" ? "dark" : "light"}
      />
    );
  }
  AppIcon.displayName = Drawing.displayName;
  return AppIcon;
}
