import { type ReactNode, useContext, useId } from "react";
import { Badged, type Sign } from "./badge.tsx";
import { FlatDrawing } from "./flat-icon.tsx";
import {
  type GlassIcon,
  type GlassIconProps,
  GlassContext,
  IconFrame,
  ownProps,
} from "./frame.tsx";
import { type Hue, type Look, flatTint, hueFrom, lookFor } from "./palette.ts";
import { AREA, type Part, Parts } from "./parts.tsx";

/// How strong the glass is unless a caller asks for more or less: subtle, not showy.
const DEFAULT_STRENGTH = 0.25;

/// The smallest size, in pixels, at which the glass can still be told apart. Below it an icon
/// is drawn flat unless asked otherwise.
const GLASS_FROM = 18;

/// An icon's drawing on the 24 grid: a solid back shape and a pane of frosted glass over it.
export interface Drawing {
  name: string;
  hue: Hue;
  back: Part[];
  front: Part[];
  /// Cut out of the glass.
  hole?: Part[];
  /// Flat details on the glass.
  mark?: Part[];
  /// A line on top of the mark.
  over?: string;
  overWidth?: number;
  /// A sign in a round badge on the lower right corner.
  badge?: Sign;
  /// Where the glass catches the light.
  shine?: Part[];
  /// Drawn instead when flat, for the rare picture that has to say it more simply when small.
  flat?: Pick<Drawing, "back" | "front">;
}

const FILTER = {
  ...AREA,
  filterUnits: "userSpaceOnUse",
  colorInterpolationFilters: "sRGB",
} as const;

/// Everything a drawing points at, under ids of its own so no two copies share any.
function Definitions({ id, drawing, look }: { id: string; drawing: Drawing; look: Look }) {
  return (
    <defs>
      <linearGradient id={`${id}-back`} x1="0" y1="0" x2="0" y2="24" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor={look.back[0]} stopOpacity={look.backOpacity} />
        <stop offset=".85" stopColor={look.back[1]} stopOpacity={look.backOpacity} />
      </linearGradient>
      <linearGradient
        id={`${id}-glass`}
        x1="0"
        y1="2"
        x2="0"
        y2="23"
        gradientUnits="userSpaceOnUse"
      >
        <stop offset="0" stopColor={look.glass[0]} stopOpacity={look.glassOpacity[0]} />
        <stop offset="1" stopColor={look.glass[1]} stopOpacity={look.glassOpacity[1]} />
      </linearGradient>
      <filter id={`${id}-blur`} {...FILTER}>
        <feGaussianBlur stdDeviation="1.15" />
      </filter>
      <JellyFilter id={`${id}-jelly`} look={look} />
      <RimFilter id={`${id}-rim`} look={look} />
      <mask id={`${id}-inside`} maskUnits="userSpaceOnUse" {...AREA}>
        <Parts parts={drawing.front} paint="#fff" />
        {drawing.hole && <Parts parts={drawing.hole} paint="#000" />}
      </mask>
      <mask id={`${id}-outside`} maskUnits="userSpaceOnUse" {...AREA}>
        <rect {...AREA} fill="#fff" />
        <g mask={`url(#${id}-inside)`}>
          <rect {...AREA} fill="#000" />
        </g>
      </mask>
    </defs>
  );
}

/// Rounds the back shape off: shaded along the bottom, lit along the top.
function JellyFilter({ id, look }: { id: string; look: Look }) {
  return (
    <filter id={id} {...FILTER}>
      <feOffset in="SourceAlpha" dy="-1.6" result="up" />
      <feComposite in="SourceAlpha" in2="up" operator="out" />
      <feGaussianBlur stdDeviation=".6" result="bottom" />
      <feFlood floodColor={look.deep} floodOpacity={look.shade} />
      <feComposite in2="bottom" operator="in" />
      <feComposite in2="SourceAlpha" operator="in" result="shade" />
      <feOffset in="SourceAlpha" dy=".9" result="down" />
      <feComposite in="SourceAlpha" in2="down" operator="out" />
      <feGaussianBlur stdDeviation=".35" result="top" />
      <feFlood floodColor="#fff" floodOpacity={look.light} />
      <feComposite in2="top" operator="in" />
      <feComposite in2="SourceAlpha" operator="in" result="light" />
      <feMerge>
        <feMergeNode in="SourceGraphic" />
        <feMergeNode in="shade" />
        <feMergeNode in="light" />
      </feMerge>
    </filter>
  );
}

/// The edge of the glass pane, drawn from its outline alone.
function RimFilter({ id, look }: { id: string; look: Look }) {
  return (
    <filter id={id} {...FILTER}>
      <feMorphology in="SourceAlpha" operator="erode" radius=".45" result="inner" />
      <feComposite in="SourceAlpha" in2="inner" operator="out" result="outline" />
      <feFlood floodColor={look.edge} floodOpacity={look.edgeOpacity} />
      <feComposite in2="outline" operator="in" result="edge" />
      <feOffset in="SourceAlpha" dy="1" result="down" />
      <feComposite in="SourceAlpha" in2="down" operator="out" />
      <feGaussianBlur stdDeviation=".28" result="topBand" />
      <feFlood floodColor="#fff" floodOpacity={look.rimTop} />
      <feComposite in2="topBand" operator="in" />
      <feComposite in2="SourceAlpha" operator="in" result="top" />
      <feOffset in="SourceAlpha" dy="-1.5" result="up" />
      <feComposite in="SourceAlpha" in2="up" operator="out" />
      <feGaussianBlur stdDeviation=".55" result="bottomBand" />
      <feFlood floodColor="#fff" floodOpacity={look.rimBottom} />
      <feComposite in2="bottomBand" operator="in" />
      <feComposite in2="SourceAlpha" operator="in" result="bottom" />
      <feMerge>
        <feMergeNode in="edge" />
        <feMergeNode in="top" />
        <feMergeNode in="bottom" />
      </feMerge>
    </filter>
  );
}

function Glint({ parts, look }: { parts: Part[]; look: Look }) {
  return (
    <g data-part="glint">
      {parts.map(
        (part) =>
          part.kind === "path" && (
            <path
              key={part.d}
              d={part.d}
              transform={part.transform}
              fill="none"
              stroke="#fff"
              strokeOpacity={look.glintOpacity}
              strokeWidth={look.glintWidth}
              strokeLinecap="round"
            />
          ),
      )}
    </g>
  );
}

/// The back shape, rounded off as one. See through sheets are each rounded off on their own,
/// so their edges show where they cross.
function Back({ id, parts }: { id: string; parts: Part[] }) {
  const sheets = parts.some((part) => part.opacity !== undefined)
    ? parts.map((part) => [part])
    : [parts];
  return sheets.map((sheet, index) => (
    // A drawing never changes, so a sheet's place in it is its identity.
    // oxlint-disable-next-line react/no-array-index-key
    <g key={index} filter={`url(#${id}-jelly)`}>
      <Parts parts={sheet} paint={`url(#${id}-back)`} />
    </g>
  ));
}

function GlassDrawing({ id, drawing, look }: { id: string; drawing: Drawing; look: Look }) {
  const back = <Back id={id} parts={drawing.back} />;
  return (
    <>
      <Definitions id={id} drawing={drawing} look={look} />
      <g mask={`url(#${id}-outside)`}>{back}</g>
      <g mask={`url(#${id}-inside)`}>
        <g filter={`url(#${id}-blur)`} opacity={look.frost}>
          {back}
        </g>
        <rect {...AREA} fill={`url(#${id}-glass)`} />
      </g>
      <g filter={`url(#${id}-rim)`}>
        <g mask={`url(#${id}-inside)`}>
          <rect {...AREA} fill="#000" />
        </g>
      </g>
      {drawing.shine && <Glint parts={drawing.shine} look={look} />}
      {drawing.mark && (
        <>
          <g transform="translate(0 .5)" opacity={look.markShadow}>
            <Parts parts={drawing.mark} paint="#000" />
          </g>
          <g data-part="mark">
            <Parts parts={drawing.mark} paint={look.mark} />
          </g>
        </>
      )}
      {drawing.over && (
        <path
          d={drawing.over}
          fill="none"
          stroke={look.over}
          strokeWidth={drawing.overWidth ?? 1.9}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </>
  );
}

/// A drawing as glass, or flat when it is too small for the glass to show.
function Picture({ drawing, ...props }: GlassIconProps & { drawing: Drawing }) {
  const defaults = useContext(GlassContext);
  // React's ids carry punctuation that `url(#…)` can't hold.
  const id = `glass-${useId().replace(/[^\w-]/g, "")}`;
  const { theme, tone, strength, color, variant = "auto", size = 24, ...svg } = ownProps(props);
  const own = (tone ?? defaults.tone ?? "neutral") === "color" ? drawing.hue : null;
  const surface = theme ?? defaults.theme ?? "light";

  const badged = (paint: string, picture: ReactNode) =>
    drawing.badge ? (
      <Badged id={id} badge={drawing.badge} paint={paint}>
        {picture}
      </Badged>
    ) : (
      picture
    );

  if (variant === "flat" || (variant === "auto" && Number(size) < GLASS_FROM)) {
    // A colour asked for is used exactly; the icon's own is matched to the large drawing.
    const tint = color === undefined && own ? flatTint(own, surface) : undefined;
    const fill = color ?? tint?.paint ?? "currentColor";
    return (
      <IconFrame {...svg} size={size} name={drawing.name} variant="flat">
        {badged(
          tint?.badge ?? fill,
          <FlatDrawing id={id} drawing={drawing.flat ?? drawing} paint={fill} details={tint} />,
        )}
      </IconFrame>
    );
  }

  const asked = color === "currentColor" ? color : hueFrom(color ?? "");
  const paint = color === undefined ? own : asked;
  const look = lookFor(paint, surface, strength ?? defaults.strength ?? DEFAULT_STRENGTH);
  return (
    <IconFrame {...svg} size={size} name={drawing.name} variant="glass" data-glass-theme={surface}>
      {badged(look.badge, <GlassDrawing id={id} drawing={drawing} look={look} />)}
    </IconFrame>
  );
}

export function createGlassIcon(drawing: Drawing): GlassIcon {
  function Icon(props: GlassIconProps) {
    return <Picture {...props} drawing={drawing} />;
  }
  Icon.displayName = `GlassIcon(${drawing.name})`;
  return Icon;
}
