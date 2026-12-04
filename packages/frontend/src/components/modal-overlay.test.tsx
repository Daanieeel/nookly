import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogTitle,
} from "@nookly/ui/components/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@nookly/ui/components/dialog";
import { ModalOverlayMark } from "@nookly/ui/components/modal-overlay-mark";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@nookly/ui/components/sheet";

const marked = () => document.documentElement.hasAttribute("data-modal-overlay");
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 0)));

// A modal makes Radix set `pointer-events: none` on the body, which every element inherits, so
// each open and close restyles the whole page. A dialog with an overlay covers the page anyway,
// so the stylesheet keeps the body at `auto` while this mark is on the document.
describe("modal overlay mark", () => {
  afterEach(() => document.documentElement.removeAttribute("data-modal-overlay"));

  it("is on the document while a dialog is open and off once it closed", async () => {
    const { rerender } = render(
      <Dialog open>
        <DialogContent>
          <DialogTitle>T</DialogTitle>
          <DialogDescription>D</DialogDescription>
        </DialogContent>
      </Dialog>,
    );
    expect(marked()).toBe(true);
    rerender(<Dialog open={false} />);
    await settle();
    expect(marked()).toBe(false);
  });

  it("covers alert dialogs and sheets", () => {
    const alert = render(
      <AlertDialog open>
        <AlertDialogContent>
          <AlertDialogTitle>T</AlertDialogTitle>
        </AlertDialogContent>
      </AlertDialog>,
    );
    expect(marked()).toBe(true);
    alert.unmount();
    const sheet = render(
      <Sheet open>
        <SheetContent>
          <SheetTitle>T</SheetTitle>
          <SheetDescription>D</SheetDescription>
        </SheetContent>
      </Sheet>,
    );
    expect(marked()).toBe(true);
    sheet.unmount();
  });

  it("is set by a modal that draws its own overlay", async () => {
    const { unmount } = render(<ModalOverlayMark />);
    expect(marked()).toBe(true);
    unmount();
    await settle();
    expect(marked()).toBe(false);
  });

  it("stays on until the last of two stacked dialogs closed", async () => {
    const both = (inner: boolean) => (
      <Dialog open>
        <DialogContent>
          <DialogTitle>Outer</DialogTitle>
          <DialogDescription>D</DialogDescription>
          <Dialog open={inner}>
            <DialogContent>
              <DialogTitle>Inner</DialogTitle>
              <DialogDescription>D</DialogDescription>
            </DialogContent>
          </Dialog>
        </DialogContent>
      </Dialog>
    );
    const { rerender } = render(both(true));
    rerender(both(false));
    await settle();
    expect(marked()).toBe(true);
  });
});
