import { useModalOverlay } from "@nookly/ui/lib/modal-overlay";

/// Draws nothing. Put it in the portal of a modal that has its own overlay over the whole
/// window, so the body keeps its pointer events while it is mounted (see `useModalOverlay`).
/// The dialog, alert dialog and sheet of the kit do this themselves.
export function ModalOverlayMark() {
  useModalOverlay();
  return null;
}
