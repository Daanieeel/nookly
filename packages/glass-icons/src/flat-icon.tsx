/// A drawing for small sizes: one colour, no filters. The front is solid with its details cut
/// out, and the back shape shows faintly behind it with a gap between them.

import type { Drawing } from "./glass-icon.tsx";
import { AREA, Parts } from "./parts.tsx";

const GAP = 2.4;
const BACK_OPACITY = 0.5;

export function FlatDrawing({
  id,
  drawing,
  paint,
}: {
  id: string;
  drawing: Pick<Drawing, "back" | "front" | "hole" | "mark" | "over" | "overWidth">;
  paint: string;
}) {
  const { back, front, hole, mark, over, overWidth } = drawing;
  const cut = Boolean(hole ?? mark);
  return (
    <>
      {cut && (
        <mask id={`${id}-cut`} maskUnits="userSpaceOnUse" {...AREA}>
          <Parts parts={front} paint="#fff" />
          {hole && <Parts parts={hole} paint="#000" />}
          {mark && <Parts parts={mark} paint="#000" />}
        </mask>
      )}
      {back.length > 0 && (
        <>
          <mask id={`${id}-clear`} maskUnits="userSpaceOnUse" {...AREA}>
            <rect {...AREA} fill="#fff" />
            <Parts parts={front} paint="#000" grow={GAP} />
          </mask>
          <g mask={`url(#${id}-clear)`}>
            <g opacity={BACK_OPACITY}>
              <Parts parts={back} paint={paint} />
            </g>
          </g>
        </>
      )}
      {cut ? (
        <rect {...AREA} fill={paint} mask={`url(#${id}-cut)`} />
      ) : (
        <Parts parts={front} paint={paint} />
      )}
      {over && (
        <path
          d={over}
          fill="none"
          stroke={paint}
          strokeWidth={overWidth ?? 2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </>
  );
}
