/// A drawing for small sizes: no filters or gradients. The front is solid with its details cut
/// out, and the back shape shows faintly behind it with a gap between them. An icon in its own
/// colour has its details painted on instead, as the large one does.

import type { Drawing } from "./glass-icon.tsx";
import { AREA, Parts } from "./parts.tsx";

const GAP = 2.4;
const BACK_OPACITY = 0.5;

export function FlatDrawing({
  id,
  drawing,
  paint,
  details,
}: {
  id: string;
  drawing: Pick<Drawing, "back" | "front" | "hole" | "mark" | "over" | "overWidth">;
  paint: string;
  /// An icon's own colours. Without them all is in the one paint and the details are cut out.
  details?: { back: string; backOpacity: number; mark: string; over: string };
}) {
  const { back, front, hole, mark, over, overWidth } = drawing;
  const cutMark = details ? undefined : mark;
  const cut = Boolean(hole ?? cutMark);
  return (
    <>
      {cut && (
        <mask id={`${id}-cut`} maskUnits="userSpaceOnUse" {...AREA}>
          <Parts parts={front} paint="#fff" />
          {hole && <Parts parts={hole} paint="#000" />}
          {cutMark && <Parts parts={cutMark} paint="#000" />}
        </mask>
      )}
      {back.length > 0 && (
        <>
          <mask id={`${id}-clear`} maskUnits="userSpaceOnUse" {...AREA}>
            <rect {...AREA} fill="#fff" />
            <Parts parts={front} paint="#000" grow={GAP} />
          </mask>
          <g mask={`url(#${id}-clear)`}>
            <g opacity={details?.backOpacity ?? BACK_OPACITY}>
              <Parts parts={back} paint={details?.back ?? paint} />
            </g>
          </g>
        </>
      )}
      {cut ? (
        <rect {...AREA} fill={paint} mask={`url(#${id}-cut)`} />
      ) : (
        <Parts parts={front} paint={paint} />
      )}
      {details && mark && (
        <g data-part="mark">
          <Parts parts={mark} paint={details.mark} />
        </g>
      )}
      {over && (
        <path
          d={over}
          fill="none"
          stroke={details && mark ? details.over : paint}
          strokeWidth={overWidth ?? 2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}
    </>
  );
}
