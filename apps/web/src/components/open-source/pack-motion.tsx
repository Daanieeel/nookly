import type { ReactNode } from "react";
// The hover motions of the flat packs, like the glass icons' own. They are big stylesheets, so
// only the open source pages, which draw these icons, carry them.
import "@nookly/duotone-icons/motion.css";
import "@nookly/pebble-icons/motion.css";

/// Lets the pebble and duotone icons inside move when hovered. The glass icons' motion is on
/// for the whole page.
export function PackMotion({ children }: { children: ReactNode }) {
  return (
    <div data-pebble-motion="" data-duotone-motion="" className="contents">
      {children}
    </div>
  );
}
