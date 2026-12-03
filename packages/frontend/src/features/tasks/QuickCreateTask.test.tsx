import { act, screen, waitFor } from "@testing-library/react";
import { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { makeEntity, makeSpace, makeTask, STATUSES } from "#/test/fixtures.ts";
import { renderWithProviders } from "#/test/render.tsx";
import { freezeTime } from "#/test/time.ts";
import { calledCommands, callsOf, mockCommand, mockCommandWith } from "#/test/tauri.ts";
import { QuickCreateTask, type TaskDraft } from "./QuickCreateTask";
import type { Space } from "#/lib/api/types.ts";
import { statusKind } from "./task-model";
import { TasksDataContext, type TasksData } from "./task-controls";

const COURSE = makeEntity({ id: "course-1", type: "course", title: "Algebra", key: "CRS-1" });
const NOTE = makeEntity({ id: "note-1", type: "note", title: "Lecture notes", key: "NTE-1" });

const DATA: TasksData = {
  spaceId: "space-1",
  statuses: STATUSES,
  labels: [],
  statusById: new Map(STATUSES.map((s) => [s.id, s])),
  labelById: new Map(),
  kindOf: () => "unstarted",
};

function setup(
  draft: TaskDraft = {},
  data: TasksData = DATA,
  spaces: Space[] = [],
  pickSpace = false,
  onOpenChange: (open: boolean) => void = () => {},
) {
  mockCommand("list_entities", [COURSE, NOTE]);
  mockCommand("list_spaces", spaces);
  mockCommand("create_task", makeTask({}, { id: "task-new" }));
  mockCommand("create_relationship", {});
  mockCommand("update_task_status", null);
  mockCommand("list_tasks", []);
  mockCommand("list_tasks_all", []);
  const onCreated = vi.fn();
  const view = renderWithProviders(
    <TasksDataContext.Provider value={data}>
      <QuickCreateTask
        open
        draft={draft}
        onOpenChange={onOpenChange}
        onCreated={onCreated}
        spaces={pickSpace ? spaces : undefined}
        onSpaceChange={pickSpace ? () => {} : undefined}
      />
    </TasksDataContext.Provider>,
  );
  return { ...view, onCreated };
}

describe("QuickCreateTask related picker", () => {
  it("creates a task with no relationship by default", async () => {
    const { user, onCreated } = setup();
    await user.type(screen.getByRole("textbox", { name: "Task title" }), "Read chapter");
    await user.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(callsOf("create_relationship")).toEqual([]);
  });

  it("offers seven relative dates beside the calendar, with no search box", async () => {
    freezeTime("2026-03-11T12:00:00"); // a Wednesday
    const { user, onCreated } = setup();
    await user.type(screen.getByRole("textbox", { name: "Task title" }), "Read chapter");
    await user.click(screen.getByRole("button", { name: "Change Due Date" }));
    const labels = [
      "Today",
      "Tomorrow",
      "End of work week",
      "Next Monday",
      "In one week",
      "In two weeks",
      "In one month",
    ];
    for (const label of labels) expect(await screen.findByText(label)).toBeInTheDocument();
    expect(screen.queryByText("End of this month")).not.toBeInTheDocument();
    // Seven presets and the remove row fit without their own scrollbar: the list takes
    // the height the calendar sets instead of a cap.
    const list = screen.getByRole("listbox");
    expect(list.className).toContain("max-h-none");
    expect(list.className).toContain("overflow-visible");
    // The presets are a short list and a calendar: nothing to search.
    expect(screen.queryByPlaceholderText(/due date/i)).not.toBeInTheDocument();
    await user.click(screen.getByText("Next Monday"));
    await user.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(callsOf("create_task")[0]).toMatchObject({ dueDate: "2026-03-16" });
  });

  it.each([
    // Next month can be shorter.
    ["2026-01-31T12:00:00", "In one month", "2026-02-28"],
    ["2026-12-15T12:00:00", "In one month", "2027-01-15"],
  ])("handles month ends: %s %s", async (now, label, day) => {
    freezeTime(now);
    const { user, onCreated } = setup();
    await user.type(screen.getByRole("textbox", { name: "Task title" }), "Read chapter");
    await user.click(screen.getByRole("button", { name: "Change Due Date" }));
    await user.click(await screen.findByText(label));
    await user.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(callsOf("create_task")[0]).toMatchObject({ dueDate: day });
  });

  it("always shows Remove due date, disabled until there is a date to remove", async () => {
    freezeTime("2026-03-11T12:00:00");
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Change Due Date" }));
    expect(await screen.findByRole("option", { name: /Remove due date/ })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    await user.click(screen.getByText("Tomorrow"));
    await user.click(screen.getByRole("button", { name: "Change Due Date" }));
    expect(await screen.findByRole("option", { name: /Remove due date/ })).toHaveAttribute(
      "aria-disabled",
      "false",
    );
  });

  it("uses a compact calendar and evenly stretched presets so the popover is shorter", async () => {
    // jsdom has no layout: this pins the compact sizes (days 28px instead of 32px, tighter
    // rows) that take about 30px off the popover.
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Change Due Date" }));
    await screen.findByText("Tomorrow");
    expect(screen.getAllByRole("gridcell")[0].className).toContain("h-7");
    // The rows stretch evenly to the height the calendar sets, so no gap is left below.
    const option = screen.getByRole("option", { name: /Tomorrow/ });
    expect(option.className).toContain("flex-1");
    expect(option.closest("[cmdk-group]")!.className).toContain("flex-col");
    expect(screen.getByRole("listbox").className).toContain("flex-1");
    // A percentage height (the Command's default `size-full`) stops a flex item from
    // stretching to its row, so `h-auto` has to override it (checked in Chrome).
    expect(option.closest("[cmdk-root]")!.className).toContain("h-auto");
  });

  it.each([
    ["In two weeks", "2026-03-25"],
    ["In one month", "2026-04-11"],
  ])("picks %s", async (label, day) => {
    freezeTime("2026-03-11T12:00:00");
    const { user, onCreated } = setup();
    await user.type(screen.getByRole("textbox", { name: "Task title" }), "Read chapter");
    await user.click(screen.getByRole("button", { name: "Change Due Date" }));
    await user.click(await screen.findByText(label));
    await user.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(callsOf("create_task")[0]).toMatchObject({ dueDate: day });
  });

  it("clears every picked label from a Clear all row under the search box", async () => {
    const labels = [0, 1].map((i) => ({
      id: `label-${i}`,
      spaceId: "space-1",
      name: `Label ${i}`,
      color: "#64748b",
      createdAt: "2026-01-01T00:00:00Z",
      usageCount: 0,
    }));
    const data: TasksData = { ...DATA, labels, labelById: new Map(labels.map((l) => [l.id, l])) };
    mockCommand("attach_label", null);
    const { user, onCreated } = setup({}, data);
    await user.type(screen.getByRole("textbox", { name: "Task title" }), "Read chapter");
    await user.click(screen.getByRole("button", { name: "Change Labels" }));
    expect(screen.queryByRole("button", { name: "Clear all" })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("option", { name: /Label 0/ }));
    await user.click(screen.getByRole("option", { name: /Label 1/ }));
    // Outside the scrolling list, so it stays put like the search box.
    const clear = screen.getByRole("button", { name: "Clear all" });
    expect(screen.getByRole("listbox").contains(clear)).toBe(false);
    await user.click(clear);
    expect(screen.queryByRole("button", { name: "Clear all" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    await user.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(callsOf("attach_label")).toEqual([]);
  });

  it("colors the icon in the Space picker with the Space's color", async () => {
    // The select's own styles gray out any icon without a `text-` class of its own, so
    // the color has to sit on the icon itself, in the trigger and in the list.
    const spaces = [
      makeSpace({ id: "space-1", color: "#ff0000", icon: null }),
      makeSpace({ id: "space-2", name: "Work", color: "#00ff00", icon: null, position: 1 }),
    ];
    const { user } = setup({}, DATA, spaces, true);
    const trigger = await screen.findByRole("combobox", { name: "Space" });
    await waitFor(() => expect(trigger.querySelector("svg")).toBeTruthy());
    expect(trigger.querySelector("svg")!.getAttribute("class")).toContain("text-(--space-color)");
    await user.click(trigger);
    const option = await screen.findByRole("option", { name: /Work/ });
    expect(option.querySelector("svg")!.getAttribute("class")).toContain("text-(--space-color)");
  });

  it("starts in Backlog, however the statuses are ordered", async () => {
    const shuffled = [STATUSES[2], STATUSES[1], STATUSES[0], STATUSES[3], STATUSES[4]];
    const sorted = [...STATUSES];
    const data: TasksData = {
      ...DATA,
      statuses: shuffled,
      statusById: new Map(shuffled.map((s) => [s.id, s])),
      kindOf: (id) => statusKind(DATA.statusById.get(id)!, sorted),
    };
    setup({}, data);
    expect(screen.getByRole("button", { name: "Change Status" })).toHaveTextContent("Backlog");
  });

  it("keeps the status of the draft when the page around it renders again", async () => {
    // TanStack Form puts the options of every render back as the form's defaults, so
    // an opening that reset to other values lost them on the next render, and a task
    // made from a board column's "+" landed in Backlog (#358).
    mockCommand("list_entities", []);
    mockCommand("list_spaces", []);
    mockCommand("create_task", makeTask({}, { id: "task-new" }));
    mockCommand("update_task_status", null);
    mockCommand("list_tasks", []);
    mockCommand("list_tasks_all", []);
    const onCreated = vi.fn();
    const draft = { statusId: "doing" };
    let renderAgain = () => {};
    function Page() {
      const [, setTick] = useState(0);
      renderAgain = () => setTick((n) => n + 1);
      return (
        <TasksDataContext.Provider value={DATA}>
          <QuickCreateTask open draft={draft} onOpenChange={() => {}} onCreated={onCreated} />
        </TasksDataContext.Provider>
      );
    }
    const { user } = renderWithProviders(<Page />);
    act(() => renderAgain());
    expect(screen.getByRole("button", { name: "Change Status" })).toHaveTextContent("In Progress");
    await user.type(screen.getByRole("textbox", { name: "Task title" }), "Read chapter");
    act(() => renderAgain());
    expect(screen.getByRole("textbox", { name: "Task title" })).toHaveValue("Read chapter");
    await user.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(callsOf("update_task_status")).toEqual([
      expect.objectContaining({ entityId: "task-new", statusId: "doing" }),
    ]);
  });

  it.each(["Change Status", "Change Labels", "Change Due Date", "Change Related"])(
    "lets the %s popover scroll inside the dialog",
    async (trigger) => {
      // The dialog's scroll lock listens on the document and swallows wheel and touch
      // moves from anything outside the dialog, such as these popovers. They must stop
      // inside the popover so its list scrolls.
      const { user } = setup();
      await user.click(screen.getByRole("button", { name: trigger }));
      await waitFor(() =>
        expect(document.querySelector("[data-radix-popper-content-wrapper] > *")).toBeTruthy(),
      );
      const inner = document.querySelector("[data-radix-popper-content-wrapper] > *")!;
      for (const type of ["wheel", "touchmove"]) {
        const reachedDocument = vi.fn();
        document.addEventListener(type, reachedDocument);
        inner.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
        document.removeEventListener(type, reachedDocument);
        expect(reachedDocument, `${trigger} ${type}`).not.toHaveBeenCalled();
      }
    },
  );

  it("shows the Space's icon and color in the dialog header", async () => {
    setup({}, DATA, [makeSpace({ id: "space-1", color: "#ff0000", icon: "🚀" })]);
    const name = await screen.findByText("Home");
    const mark = name.parentElement!;
    expect(mark).toHaveTextContent("🚀");
    expect(mark.querySelector("[style*='--space-color: #ff0000']")).toBeTruthy();
  });

  it("relates the new task to the picked entity", async () => {
    const { user, onCreated } = setup();
    await user.type(screen.getByRole("textbox", { name: "Task title" }), "Read chapter");
    await user.click(screen.getByRole("button", { name: "Change Related" }));
    await user.click(await screen.findByRole("option", { name: /Lecture notes/ }));
    await user.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(callsOf("create_relationship")).toEqual([
      expect.objectContaining({
        fromEntityId: "task-new",
        toEntityId: "note-1",
        relationshipType: "relates-to",
      }),
    ]);
  });

  it("starts on the course of the draft", async () => {
    const { user, onCreated } = setup({ related: COURSE });
    expect(screen.getByRole("button", { name: "Change Related" })).toHaveTextContent("Algebra");
    await user.type(screen.getByRole("textbox", { name: "Task title" }), "Problem set");
    await user.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(callsOf("create_relationship")).toEqual([
      expect.objectContaining({ toEntityId: "course-1", relationshipType: "relates-to" }),
    ]);
  });

  it("can clear the prefilled course", async () => {
    const { user, onCreated } = setup({ related: COURSE });
    await user.type(screen.getByRole("textbox", { name: "Task title" }), "Problem set");
    await user.click(screen.getByRole("button", { name: "Clear Related" }));
    await user.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(callsOf("create_relationship")).toEqual([]);
  });
});

describe("QuickCreateTask description", () => {
  // ProseMirror asks the document what is under the pointer on a click; jsdom has no such lookup.
  beforeEach(() => {
    Object.assign(document, { elementFromPoint: () => null });
  });
  afterEach(() => {
    Reflect.deleteProperty(document, "elementFromPoint");
  });

  it("writes what was typed in the description as the blocks of the new task", async () => {
    mockCommand("create_block", {});
    const { user, onCreated } = setup();
    await user.type(screen.getByRole("textbox", { name: "Task title" }), "Read chapter");
    await user.click(screen.getByRole("textbox", { name: "Task description" }));
    await user.keyboard("Pages 10 to 20{Enter}Skip the exercises");
    await user.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(callsOf("create_block")).toEqual([
      expect.objectContaining({
        entityId: "task-new",
        blockType: "paragraph",
        content: "Pages 10 to 20",
      }),
      expect.objectContaining({
        entityId: "task-new",
        blockType: "paragraph",
        content: "Skip the exercises",
      }),
    ]);
  });

  it("writes no blocks when the description was left empty", async () => {
    mockCommand("create_block", {});
    const { user, onCreated } = setup();
    await user.type(screen.getByRole("textbox", { name: "Task title" }), "Read chapter");
    await user.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(callsOf("create_block")).toEqual([]);
  });

  it("turns a markdown shortcut in the description into a block", async () => {
    mockCommand("create_block", {});
    const { user, onCreated } = setup();
    await user.type(screen.getByRole("textbox", { name: "Task title" }), "Read chapter");
    await user.click(screen.getByRole("textbox", { name: "Task description" }));
    await user.keyboard("# Plan");
    await user.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(callsOf("create_block")).toEqual([
      expect.objectContaining({ blockType: "heading1", content: "Plan" }),
    ]);
  });

  it("creates with Cmd+Enter from the description, without a line break", async () => {
    mockCommand("create_block", {});
    const { user, onCreated } = setup();
    await user.type(screen.getByRole("textbox", { name: "Task title" }), "Read chapter");
    await user.click(screen.getByRole("textbox", { name: "Task description" }));
    await user.keyboard("Pages 10 to 20{Meta>}{Enter}{/Meta}");
    await waitFor(() => expect(onCreated).toHaveBeenCalled());
    expect(callsOf("create_block")).toEqual([
      expect.objectContaining({ content: "Pages 10 to 20" }),
    ]);
  });

  it("discards the task and reports the error when the description cannot be saved", async () => {
    mockCommandWith("create_block", () => {
      throw new Error("disk full");
    });
    mockCommand("soft_delete_entity", null);
    const { user, onCreated } = setup();
    await user.type(screen.getByRole("textbox", { name: "Task title" }), "Read chapter");
    await user.click(screen.getByRole("textbox", { name: "Task description" }));
    await user.keyboard("Pages 10 to 20");
    await user.click(screen.getByRole("button", { name: "Create task" }));
    await waitFor(() => expect(calledCommands()).toContain("soft_delete_entity"));
    expect(callsOf("soft_delete_entity")).toEqual([{ id: "task-new" }]);
    expect(onCreated).not.toHaveBeenCalled();
    expect(await screen.findByText("Couldn't create the task, try again")).toBeInTheDocument();
  });
});

describe("QuickCreateTask editor menus", () => {
  beforeEach(() => {
    Object.assign(document, { elementFromPoint: () => null });
  });
  afterEach(() => {
    Reflect.deleteProperty(document, "elementFromPoint");
  });

  it("closes on Escape pressed in the description, like in the title", async () => {
    const onOpenChange = vi.fn();
    const { user } = setup({}, DATA, [], false, onOpenChange);
    await user.click(screen.getByRole("textbox", { name: "Task description" }));
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("closes on Escape once the slash menu is closed", async () => {
    const onOpenChange = vi.fn();
    const { user } = setup({}, DATA, [], false, onOpenChange);
    await user.click(screen.getByRole("textbox", { name: "Task description" }));
    await user.keyboard("/");
    expect(document.querySelector("[data-editor-popup]")?.isConnected).toBe(true);
    await user.keyboard("{Escape}");
    expect(onOpenChange).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });
});
