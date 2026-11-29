/// What every icon shares, however it is drawn: its props, the provider's defaults and the
/// `<svg>` around the drawing.

import { type ComponentPropsWithoutRef, type FunctionComponent, createContext } from "react";
import { type ReactNode, useMemo } from "react";
import type { GlassTheme } from "./palette.ts";

export type GlassTone = "neutral" | "color";

/// `auto` is glass from 18 pixels up and flat below.
export type GlassVariant = "auto" | "glass" | "flat";

export interface GlassOptions {
  /// The surface the icon sits on. Default `light`.
  theme?: GlassTheme;
  /// `neutral` is grey, `color` is the icon's own colour. Default `neutral`.
  tone?: GlassTone;
  /// How pronounced the glass is, from 0 to 1. Default 0.25.
  strength?: number;
}

export interface GlassIconProps
  extends Omit<ComponentPropsWithoutRef<"svg">, "color" | "children">, GlassOptions {
  /// Width and height. Default 24.
  size?: number | string;
  /// How to draw it. Default `auto`.
  variant?: GlassVariant;
  /// Any hex colour (`#3b82f6`), or `currentColor` for the text colour around the icon, to
  /// draw it in whatever the tone is.
  color?: string;
  /// Names the icon for screen readers. Without it the icon counts as decoration.
  title?: string;
}

export type GlassIcon = FunctionComponent<GlassIconProps>;

export const GlassContext = createContext<GlassOptions>({});

/// Sets how every icon inside looks, for instance following the app's theme. An icon's own
/// props win.
export function GlassIconProvider({
  theme,
  tone,
  strength,
  children,
}: GlassOptions & { children: ReactNode }) {
  const options = useMemo(() => ({ theme, tone, strength }), [theme, tone, strength]);
  return <GlassContext.Provider value={options}>{children}</GlassContext.Provider>;
}

/// A copy of the props that can be taken apart, so an icon's own never reach the `<svg>`.
export const ownProps = ({ ...props }: GlassIconProps) => props;

export function IconFrame({
  name,
  variant,
  size = 24,
  title,
  children,
  ...svg
}: Omit<ComponentPropsWithoutRef<"svg">, "color"> & {
  name: string;
  variant: "glass" | "flat";
  size?: number | string;
  title?: string;
}) {
  const named = Boolean(title ?? svg["aria-label"] ?? svg["aria-labelledby"]);
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      overflow="visible"
      focusable="false"
      aria-hidden={named ? undefined : true}
      role={named ? "img" : undefined}
      data-glass-icon={name}
      data-glass-variant={variant}
      {...svg}
    >
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}
