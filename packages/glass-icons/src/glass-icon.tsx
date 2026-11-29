import { useContext, useId } from "react";
import { Badged, type Sign } from "./badge.tsx";
import {
  type GlassIcon,
  type GlassIconProps,
  GlassContext,
  IconFrame,
  ownProps,
} from "./frame.tsx";
import { type Hue, type Look, hueFrom, lookFor } from "./palette.ts";
import { AREA, type Part, Parts } from "./parts.tsx";

/// The size from which the light effects show.
const EFFECTS_FROM = 24;

/// How strong the glass is unless a caller asks for more or less: subtle, not showy.
const DEFAULT_STRENGTH = 0.25;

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
}

const FILTER = {
  ...AREA,
  filterUnits: "userSpaceOnUse",
  colorInterpolationFilters: "sRGB",
} as const;

/// Everything a drawing points at, under ids of its own so no two copies share any.
function Definitions({
  id,
  drawing,
  look,
  lit,
}: {
  id: string;
  drawing: Drawing;
  look: Look;
  lit: boolean;
}) {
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
      {lit && (
        <>
          <filter id={`${id}-blur`} {...FILTER}>
            <feGaussianBlur stdDeviation="1.15" />
          </filter>
          <JellyFilter id={`${id}-jelly`} look={look} />
          <RimFilter id={`${id}-rim`} look={look} />
        </>
      )}
      <mask id={`${id}-inside`} maskUnits="userSpaceOnUse" {...AREA}>
        <Parts parts={drawing.front} paint="#fff" />
        {drawing.hole && <Parts parts={drawing.hole} paint="#000" />}
        {look.cut && drawing.mark && <Parts parts={drawing.mark} paint="#000" />}
      </mask>
      <mask id={`${id}-outside`} maskUnits="userSpaceOnUse" {...AREA}>
        <rect {...AREA} fill="#fff" />
        <Parts parts={drawing.front} paint="#000" />
        {drawing.hole && <Parts parts={drawing.hole} paint="#fff" />}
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
function Back({ id, parts, lit }: { id: string; parts: Part[]; lit: boolean }) {
  const sheets = parts.some((part) => part.opacity !== undefined)
    ? parts.map((part) => [part])
    : [parts];
  return sheets.map((sheet, index) => (
    // A drawing never changes, so a sheet's place in it is its identity.
    // oxlint-disable-next-line react/no-array-index-key
    <g key={index} filter={lit ? `url(#${id}-jelly)` : undefined}>
      <Parts parts={sheet} paint={`url(#${id}-back)`} />
    </g>
  ));
}

function GlassDrawing({
  id,
  drawing,
  look,
  lit,
}: {
  id: string;
  drawing: Drawing;
  look: Look;
  lit: boolean;
}) {
  const back = <Back id={id} parts={drawing.back} lit={lit} />;
  return (
    <>
      <Definitions id={id} drawing={drawing} look={look} lit={lit} />
      <g mask={`url(#${id}-outside)`}>{back}</g>
      <g mask={`url(#${id}-inside)`}>
        <g filter={lit ? `url(#${id}-blur)` : undefined} opacity={look.frost}>
          {back}
        </g>
        <rect {...AREA} fill={`url(#${id}-glass)`} />
      </g>
      {lit && (
        <g data-part="rim" filter={`url(#${id}-rim)`}>
          <g mask={`url(#${id}-inside)`}>
            <rect {...AREA} fill="#000" />
          </g>
        </g>
      )}
      {drawing.shine && <Glint parts={drawing.shine} look={look} />}
      {!look.cut && drawing.mark && (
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

/// A drawing as glass, the same at every size.
function Picture({ drawing, ...props }: GlassIconProps & { drawing: Drawing }) {
  const defaults = useContext(GlassContext);
  // React's ids carry punctuation that `url(#…)` can't hold.
  const id = `glass-${useId().replace(/[^\w-]/g, "")}`;
  const { theme, tone, strength, effects, color, size = 24, ...svg } = ownProps(props);
  const own = (tone ?? defaults.tone ?? "neutral") === "color" ? drawing.hue : null;
  const surface = theme ?? defaults.theme ?? "light";

  const asked = color === "currentColor" ? color : hueFrom(color ?? "");
  const paint = color === undefined ? own : asked;
  const look = lookFor(paint, surface, strength ?? defaults.strength ?? DEFAULT_STRENGTH);
  // A size that is not a number, such as `1.5em`, counts as large.
  const lit =
    effects ?? defaults.effects ?? !(Number(String(size).replace(/px$/, "")) < EFFECTS_FROM);
  const picture = <GlassDrawing id={id} drawing={drawing} look={look} lit={lit} />;
  return (
    <IconFrame {...svg} size={size} name={drawing.name} data-glass-theme={surface}>
      {drawing.badge ? (
        <Badged id={id} badge={drawing.badge} paint={look.badge}>
          {picture}
        </Badged>
      ) : (
        picture
      )}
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
