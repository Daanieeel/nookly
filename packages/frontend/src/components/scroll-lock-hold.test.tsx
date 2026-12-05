import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@nookly/ui/components/dialog";
import { ScrollLockHold } from "@nookly/ui/components/scroll-lock-hold";

const lockStyle = () =>
  [...document.head.querySelectorAll("style")].filter((s) =>
    (s.textContent ?? "").includes("data-scroll-locked"),
  );

function Modal({ open }: { open: boolean }) {
  return (
    <Dialog open={open}>
      <DialogContent>
        <DialogTitle>T</DialogTitle>
        <DialogDescription>D</DialogDescription>
      </DialogContent>
    </Dialog>
  );
}

// A modal locks the page's scroll by adding a stylesheet and removing it again on close. The
// page is `overflow: hidden` and has no scroll bar to remove, so the lock changes nothing, yet
// taking a stylesheet out restyled every element: a tenth of a second on a long list, on each
// close. Held open, the stylesheet stays and a modal only counts up and down.
describe("ScrollLockHold", () => {
  afterEach(() => document.documentElement.removeAttribute("data-modal-overlay"));

  it("keeps the scroll lock stylesheet in the page while no modal is open", () => {
    const { unmount } = render(<ScrollLockHold />);
    expect(lockStyle()).toHaveLength(1);
    unmount();
    expect(lockStyle()).toHaveLength(0);
  });

  it("leaves the stylesheet in place when a modal opens and closes", async () => {
    const { rerender } = render(
      <>
        <ScrollLockHold />
        <Modal open={false} />
      </>,
    );
    const sheet = lockStyle()[0];
    rerender(
      <>
        <ScrollLockHold />
        <Modal open />
      </>,
    );
    expect(lockStyle()).toEqual([sheet]);
    rerender(
      <>
        <ScrollLockHold />
        <Modal open={false} />
      </>,
    );
    await act(() => new Promise<void>((r) => setTimeout(r, 0)));
    expect(lockStyle()).toEqual([sheet]);
    expect(document.body.hasAttribute("data-scroll-locked")).toBe(true);
  });

  it("does not make the body positioned, as the modal's own lock would", () => {
    render(<ScrollLockHold />);
    expect(lockStyle()[0]?.textContent).not.toContain("position: relative");
  });
});
