import { act, fireEvent, screen, within } from "@testing-library/react";
import { useEffect } from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { ContextMenuHost } from "#/components/context-menu/context-menu-host.tsx";
import { tabGroups, useNavStore } from "#/lib/store/nav.ts";
import { expectNoA11yViolations } from "#/test/axe.ts";
import { renderWithProviders } from "#/test/render.tsx";
import { OtherGroupButton, SplitView, fitsSplit } from "./split-view.tsx";
import { TabBar, useTabInteractions } from "./tab-bar.tsx";
import { useTabGroupScope } from "./tab-group-scope.ts";
import "./tab-actions.tsx";

const initial = useNavStore.getState();

beforeEach(() => {
  useNavStore.setState(initial, true);
});

function ViewName() {
  const { view, focused } = useTabGroupScope();
  return <p>{`${view.kind}${focused ? " (focused)" : ""}`}</p>;
}

function Harness() {
  useTabInteractions();
  return (
    <>
      <SplitView renderGroup={() => <ViewName />} />
      <ContextMenuHost />
    </>
  );
}

const groups = () => tabGroups(useNavStore.getState());

function splitWithTrashOnTheRight() {
  act(() => {
    useNavStore.getState().splitRight();
    useNavStore.getState().setView({ kind: "trash" });
  });
}

describe("split view", () => {
  it("shows one group like before, with no landmarks or divider", () => {
    renderWithProviders(<Harness />);
    expect(screen.getByText("dashboard (focused)")).toBeInTheDocument();
    expect(screen.queryByRole("region")).toBeNull();
    expect(screen.queryByRole("separator")).toBeNull();
  });

  it("renders each group's own view in its own landmark", () => {
    renderWithProviders(<Harness />);
    splitWithTrashOnTheRight();
    const left = screen.getByRole("region", { name: "Left Group" });
    const right = screen.getByRole("region", { name: "Right Group" });
    expect(within(left).getByText("dashboard")).toBeInTheDocument();
    expect(within(right).getByText("trash (focused)")).toBeInTheDocument();
  });

  it("focuses the group pressed in", () => {
    renderWithProviders(<Harness />);
    splitWithTrashOnTheRight();
    fireEvent.pointerDown(screen.getByText("dashboard"));
    expect(useNavStore.getState().focusedGroupId).toBe(groups()[0].id);
    expect(useNavStore.getState().view).toEqual({ kind: "dashboard" });
  });

  it("follows the pointer while dragging the divider without redrawing the pages", () => {
    let renders = 0;
    function Page() {
      renders++;
      return <p>page</p>;
    }
    renderWithProviders(<SplitView renderGroup={() => <Page />} />);
    splitWithTrashOnTheRight();
    const divider = screen.getByRole("separator", { name: "Resize Groups" });
    // SAFETY: the divider always sits inside the split's container.
    const container = divider.parentElement as HTMLElement;
    // SAFETY: the drag only reads `left` and `width` of the box.
    container.getBoundingClientRect = () => ({ left: 0, width: 2000 }) as DOMRect;
    divider.setPointerCapture = () => {};
    const before = renders;
    fireEvent.pointerDown(divider, { pointerId: 1, clientX: 1000 });
    fireEvent.pointerMove(divider, { pointerId: 1, clientX: 600 });
    const left = screen.getByRole("region", { name: "Left Group" });
    expect(left.style.getPropertyValue("--pane-width")).toBe("30%");
    fireEvent.pointerMove(divider, { pointerId: 1, clientX: 1300 });
    expect(left.style.getPropertyValue("--pane-width")).toBe("65%");
    // The share goes on the left group alone, and as a property that is not inherited (see
    // `@property --pane-width`): a custom property on the container would be inherited, and
    // every element of both pages restyled on each move of the pointer.
    expect(container.style.getPropertyValue("--group-share")).toBe("");
    expect(renders).toBe(before);
    expect(useNavStore.getState().splitRatio).toBe(0.5);
    fireEvent.pointerUp(divider, { pointerId: 1 });
    expect(useNavStore.getState().splitRatio).toBeCloseTo(0.65);
    expect(left.style.getPropertyValue("--pane-width")).toBe("65%");
    expect(divider).toHaveAttribute("aria-valuenow", "65");
  });

  it("resizes with the arrow keys and resets on double click", () => {
    renderWithProviders(<Harness />);
    splitWithTrashOnTheRight();
    const divider = screen.getByRole("separator", { name: "Resize Groups" });
    expect(divider).toHaveAttribute("aria-valuenow", "50");
    fireEvent.keyDown(divider, { key: "ArrowRight" });
    expect(useNavStore.getState().splitRatio).toBeCloseTo(0.52);
    fireEvent.keyDown(divider, { key: "End" });
    expect(divider).toHaveAttribute("aria-valuenow", "80");
    fireEvent.keyDown(divider, { key: "Home" });
    expect(useNavStore.getState().splitRatio).toBe(0.2);
    fireEvent.doubleClick(divider);
    expect(useNavStore.getState().splitRatio).toBe(0.5);
  });

  it("gives each group's tab bar room above and below, even with the sidebar collapsed", () => {
    renderWithProviders(<Harness />);
    splitWithTrashOnTheRight();
    for (const name of ["Left Group Tabs", "Right Group Tabs"]) {
      const bar = screen.getByRole("tablist", { name }).parentElement;
      expect(bar?.className).toMatch(/collapsed\]\]\/app:pt-1/);
    }
  });

  it("keeps the outer edge of each group's tab bar off the window edge with the sidebar collapsed", () => {
    renderWithProviders(<Harness />);
    splitWithTrashOnTheRight();
    const left = screen.getByRole("tablist", { name: "Left Group Tabs" }).parentElement;
    const right = screen.getByRole("tablist", { name: "Right Group Tabs" }).parentElement;
    expect(left?.className).toMatch(/collapsed\]\]\/app:pl-1/);
    expect(right?.className).toMatch(/collapsed\]\]\/app:pr-1/);
  });

  it("shows only the focused group while zoomed, and both again after", () => {
    renderWithProviders(<Harness />);
    splitWithTrashOnTheRight();
    act(() => useNavStore.getState().toggleGroupZoom());
    expect(screen.queryByRole("region", { name: "Left Group" })).toBeNull();
    expect(screen.queryByRole("separator")).toBeNull();
    expect(screen.getByText("trash (focused)")).toBeInTheDocument();
    act(() => useNavStore.getState().toggleGroupZoom());
    expect(screen.getByRole("region", { name: "Left Group" })).toBeInTheDocument();
    expect(screen.getByRole("separator")).toBeInTheDocument();
  });

  it("keeps the focused group's page mounted while zooming, so it does not reload", () => {
    const events: string[] = [];
    function Page() {
      const { view } = useTabGroupScope();
      useEffect(() => {
        events.push(`mount ${view.kind}`);
        return () => void events.push(`unmount ${view.kind}`);
      }, [view.kind]);
      return <p>{view.kind}</p>;
    }
    renderWithProviders(<SplitView renderGroup={() => <Page />} />);
    splitWithTrashOnTheRight();
    events.length = 0;
    act(() => useNavStore.getState().toggleGroupZoom());
    act(() => useNavStore.getState().toggleGroupZoom());
    expect(events.filter((e) => e.endsWith("trash"))).toEqual([]);
  });

  it("marks the side of the group the switch button shows, in its icon", () => {
    renderWithProviders(<OtherGroupButton />);
    expect(screen.queryByRole("button", { name: /Show (Left|Right) Group/ })).toBeNull();
    act(() => useNavStore.getState().splitRight());
    // The right group is focused, so the button shows the left one.
    expect(
      screen.getByRole("button", { name: "Show Left Group" }).querySelector("[data-side]"),
    ).toHaveAttribute("data-side", "left");
    act(() => useNavStore.getState().focusGroupAt(0));
    expect(
      screen.getByRole("button", { name: "Show Right Group" }).querySelector("[data-side]"),
    ).toHaveAttribute("data-side", "right");
  });

  it("has no axe violations while split", async () => {
    renderWithProviders(<Harness />);
    splitWithTrashOnTheRight();
    await expectNoA11yViolations();
  });

  it("collapses to the focused group in a narrow window", () => {
    expect(fitsSplit(1200)).toBe(true);
    expect(fitsSplit(600)).toBe(false);
  });
});

describe("split view shortcuts", () => {
  it("splits right and focuses either group", async () => {
    const { user } = renderWithProviders(<Harness />);
    await user.keyboard("{Control>}{Alt>}{Shift>}{ArrowRight}{/Shift}{/Alt}{/Control}");
    expect(groups()).toHaveLength(2);
    expect(useNavStore.getState().focusedGroupId).toBe(groups()[1].id);
    await user.keyboard("{Control>}1{/Control}");
    expect(useNavStore.getState().focusedGroupId).toBe(groups()[0].id);
    await user.keyboard("{Control>}2{/Control}");
    expect(useNavStore.getState().focusedGroupId).toBe(groups()[1].id);
  });

  it("splits left with keys that exist on a German keyboard", async () => {
    const { user } = renderWithProviders(<Harness />);
    await user.keyboard("{Control>}{Alt>}{Shift>}{ArrowLeft}{/Shift}{/Alt}{/Control}");
    expect(groups()).toHaveLength(2);
    expect(useNavStore.getState().focusedGroupId).toBe(groups()[0].id);
  });

  it("zooms the focused group with Mod+Shift+Enter and brings the other back", async () => {
    const { user } = renderWithProviders(<Harness />);
    splitWithTrashOnTheRight();
    await user.keyboard("{Control>}{Shift>}{Enter}{/Shift}{/Control}");
    expect(useNavStore.getState().groupZoomed).toBe(true);
    await user.keyboard("{Control>}{Shift>}{Enter}{/Shift}{/Control}");
    expect(useNavStore.getState().groupZoomed).toBe(false);
  });

  it("opens a new tab in the focused group", async () => {
    const { user } = renderWithProviders(<Harness />);
    splitWithTrashOnTheRight();
    await user.keyboard("{Control>}t{/Control}");
    expect(groups().map((g) => g.tabs.length)).toEqual([1, 2]);
  });
});

describe("the tab menu", () => {
  function TabMenuHarness() {
    return (
      <>
        <TabBar groupId={useNavStore.getState().focusedGroupId} />
        <ContextMenuHost />
      </>
    );
  }

  it("splits a tab to the right", async () => {
    const { user } = renderWithProviders(<TabMenuHarness />);
    fireEvent.contextMenu(screen.getByRole("tab"));
    await user.click(await screen.findByRole("menuitem", { name: /Split Right/ }));
    expect(groups()).toHaveLength(2);
  });

  it("moves a tab to the other group, the keyboard way to drag it there", async () => {
    act(() => useNavStore.getState().openInNewTab({ kind: "trash" }));
    const { user } = renderWithProviders(<TabMenuHarness />);
    fireEvent.contextMenu(screen.getAllByRole("tab")[1]);
    await user.click(await screen.findByRole("menuitem", { name: /Move to Right Group/ }));
    expect(groups().map((g) => g.tabs.map((t) => t.view.kind))).toEqual([["dashboard"], ["trash"]]);
  });

  it("offers Zoom Group only while split, and Show Both Groups once zoomed", async () => {
    const { user } = renderWithProviders(<TabMenuHarness />);
    fireEvent.contextMenu(screen.getByRole("tab"));
    expect(await screen.findByRole("menuitem", { name: /Split Right/ })).toBeInTheDocument();
    expect(screen.queryByRole("menuitem", { name: /Zoom Group/ })).toBeNull();
    await user.keyboard("{Escape}");
    act(() => useNavStore.getState().splitRight());
    fireEvent.contextMenu(screen.getAllByRole("tab")[0]);
    await user.click(await screen.findByRole("menuitem", { name: /Zoom Group/ }));
    expect(useNavStore.getState().groupZoomed).toBe(true);
    fireEvent.contextMenu(screen.getAllByRole("tab")[0]);
    await user.click(await screen.findByRole("menuitem", { name: /Show Both Groups/ }));
    expect(useNavStore.getState().groupZoomed).toBe(false);
  });

  it("has no axe violations with the split items open", async () => {
    renderWithProviders(<TabMenuHarness />);
    fireEvent.contextMenu(screen.getByRole("tab"));
    await screen.findByRole("menuitem", { name: /Split Right/ });
    await expectNoA11yViolations();
  });
});

describe("the page cards", () => {
  // A card shadow side by side left WebKit painting the right group blank after a layout shift
  // such as hiding the sidebar, and again blank after the next one.
  it("draw no shadow while two groups sit side by side", () => {
    const card = (root: ParentNode) => root.querySelector<HTMLElement>(".bg-card");
    const { unmount } = renderWithProviders(<Harness />);
    expect(card(document)).toHaveClass("shadow-md");
    unmount();
    splitWithTrashOnTheRight();
    renderWithProviders(<Harness />);
    for (const name of ["Left Group", "Right Group"]) {
      const pane = card(screen.getByRole("region", { name }));
      expect(pane).toHaveClass("shadow-none");
      expect(pane).not.toHaveClass("shadow-md");
    }
  });
});

describe("dropping a dragged tab on a tab bar", () => {
  const dataTransfer = () => ({ setData: () => {}, effectAllowed: "move", dropEffect: "move" });

  function dragOnto(from: HTMLElement, to: HTMLElement) {
    const source = from.closest("[data-tab]");
    const target = to.closest("[data-tab]");
    if (!source || !target) throw new Error("tab not found");
    fireEvent.dragStart(source, { dataTransfer: dataTransfer() });
    fireEvent.dragOver(target, { dataTransfer: dataTransfer() });
    fireEvent.drop(target, { dataTransfer: dataTransfer() });
    // The dragged tab left its bar, so the browser never reports the end of the drag to it.
  }

  it("ends the drag, so no group is left under an invisible drop zone", () => {
    act(() => {
      useNavStore.getState().openInNewTab({ kind: "trash" });
      useNavStore.getState().openInNewTab({ kind: "calendar" });
      useNavStore.getState().splitRight();
    });
    renderWithProviders(<Harness />);
    const left = screen.getByRole("region", { name: "Left Group" });
    const right = screen.getByRole("region", { name: "Right Group" });
    // Moving the right group's tab to the left group dropped on a tab, as when dragged there.
    dragOnto(within(right).getByRole("tab"), within(left).getAllByRole("tab")[0]);
    expect(groups()).toHaveLength(1);
    expect(useNavStore.getState().draggingTabId).toBeNull();
    expect(document.querySelector(".border-dashed")).toBeNull();
  });

  it("keeps a group's drop zone inside that group", () => {
    act(() => {
      useNavStore.getState().openInNewTab({ kind: "trash" });
      useNavStore.getState().splitRight();
    });
    renderWithProviders(<Harness />);
    const left = screen.getByRole("region", { name: "Left Group" });
    const right = screen.getByRole("region", { name: "Right Group" });
    act(() => useNavStore.getState().setDraggingTabId(groups()[1].tabs[0].id));
    // The zone is positioned against its group, never the whole split.
    expect(left).toHaveClass("relative");
    expect(left.querySelector(".border-dashed")).not.toBeNull();
    expect(right.querySelector(".border-dashed")).toBeNull();
  });
});
