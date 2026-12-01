/// The round badge that carries a sign (add, remove, warning) on an icon.

import type { ReactNode } from "react";
import { AREA, Movable } from "./parts.tsx";

export interface Sign {
  /// A line on the 24 grid, cut out of the badge.
  sign: string;
  width?: number;
}

/// In the lower right corner. The picture keeps clear of a wider circle, which leaves a gap.
const BADGE = { cx: 17.6, cy: 17.6, r: 6.2 };
const CLEAR = 8.4;

export function Badged({
  icon,
  id,
  badge: { sign, width = 2.5 },
  paint,
  children,
}: {
  icon: string;
  id: string;
  badge: Sign;
  paint: string;
  children: ReactNode;
}) {
  return (
    <>
      <mask id={`${id}-clear-badge`} maskUnits="userSpaceOnUse" {...AREA}>
        <rect {...AREA} fill="#fff" />
        <circle cx={BADGE.cx} cy={BADGE.cy} r={CLEAR} fill="#000" />
      </mask>
      <mask id={`${id}-sign`} maskUnits="userSpaceOnUse" {...AREA}>
        <rect {...AREA} fill="#fff" />
        <path
          d={sign}
          fill="#000"
          stroke="#000"
          strokeWidth={width}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </mask>
      <g mask={`url(#${id}-clear-badge)`}>{children}</g>
      <Movable icon={icon} move="badge">
        <g data-part="badge" mask={`url(#${id}-sign)`}>
          <circle {...BADGE} fill={paint} />
        </g>
      </Movable>
    </>
  );
}
