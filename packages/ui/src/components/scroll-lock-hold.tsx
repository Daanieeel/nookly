import { RemoveScrollBar } from "react-remove-scroll-bar";

/// Keeps the stylesheet of every modal's scroll lock in the page for good.
///
/// A modal (a dialog, a menu, a select) locks the page's scroll with a stylesheet it adds when
/// it opens and takes out when it closes, and with a value on the body that every element
/// inherits. Nookly's page never scrolls, it has no scroll bar to remove, so the lock changes
/// nothing, but taking a stylesheet out restyles every element and a changed inherited value
/// does too: a tenth of a second each way on a long list, right as the animation starts. Held
/// here, once and for good, the stylesheet and the value stay put and a modal only counts the
/// lock up and down.
///
/// Render it once, near the root. Without `position: relative` on the body, which the modal's
/// own lock adds: nothing here is positioned against the body.
export function ScrollLockHold() {
  return <RemoveScrollBar noRelative />;
}
