/// What every icon shares, however it is drawn: its props, the provider's defaults and the
/// `<svg>` around the drawing.

import { type ComponentPropsWithoutRef, type FunctionComponent, createContext } from "react";
import { type ReactNode, useMemo } from "react";
import type { GlassTheme } from "./palette.ts";

export type GlassTone = "neutral" | "color";

export interface GlassOptions {
  /// The surface the icon sits on. Default `light`.
  theme?: GlassTheme;
  /// `neutral` is grey, `color` is the icon's own colour. Default `neutral`.
  tone?: GlassTone;
  /// How pronounced the glass is, from 0 to 1. Default 0.25.
  strength?: number;
  /// The light effects: soft blur, shading and a bright rim. They are slow to paint in a
  /// long list and too small to see in a small icon. Default: from 24 pixels up.
  effects?: boolean;
}

export interface GlassIconProps
  extends Omit<ComponentPropsWithoutRef<"svg">, "color" | "children">, GlassOptions {
  /// Width and height. Default 24.
  size?: number | string;
  /// Any hex colour (`#3b82f6`), or `currentColor` for the text colour around the icon, to
  /// draw it in whatever the tone is. Details of a `currentColor` icon are cut through.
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
  effects,
  children,
}: GlassOptions & { children: ReactNode }) {
  const options = useMemo(
    () => ({ theme, tone, strength, effects }),
    [theme, tone, strength, effects],
  );
  return <GlassContext.Provider value={options}>{children}</GlassContext.Provider>;
}

/// A copy of the props that can be taken apart, so an icon's own never reach the `<svg>`.
export const ownProps = ({ ...props }: GlassIconProps) => props;

export function IconFrame({
  name,
  size = 24,
  title,
  children,
  ...svg
}: Omit<ComponentPropsWithoutRef<"svg">, "color"> & {
  name: string;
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
      {...svg}
    >
      {title && <title>{title}</title>}
      {children}
    </svg>
  );
}
