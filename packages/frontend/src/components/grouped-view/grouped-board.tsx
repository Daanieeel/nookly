import {
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DraggableAttributes,
  type DraggableSyntheticListeners,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  IconCaretDownFilled,
  IconCaretRightFilled,
  IconEyeOff,
  IconPlus,
} from "#/components/icons.tsx";
import { type ReactNode, useEffect, useRef, useState } from "react";
import type { ContextTargetProps } from "#/components/context-menu/registry.ts";
import { Button } from "@nookly/ui/components/button";
import { Popover, PopoverContent, PopoverTrigger } from "@nookly/ui/components/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@nookly/ui/components/tooltip";
import { cn } from "@nookly/ui/lib/utils";
import { useTabScroll } from "#/hooks/use-tab-scroll.ts";
import { type ViewGroup, isCollapsed, moveRowFocus, toggleId } from "./grouping";

/// What a card needs to become the drag handle: spread onto its open button.
export interface CardDrag {
  ref: (element: HTMLElement | null) => void;
  listeners: DraggableSyntheticListeners;
  attributes: DraggableAttributes;
  isDragging: boolean;
  /// Cursor classes for the handle: a grab hand when the card can be dragged.
  cursorClass: string;
}

interface BoardProps<T> {
  /// The columns. With sub-groups, each sub-group becomes a swimlane.
  groups: ViewGroup<T>[];
  getKey: (item: T) => string;
  renderCard: (item: T, drag: CardDrag) => ReactNode;
  /// The card following the pointer while dragging.
  renderOverlay: (item: T) => ReactNode;
  draggable: boolean;
  /// `from` is the cell the card was picked up in, since an item can sit in several.
  onMove?: (
    item: T,
    columnId: string,
    laneId: string | null,
    from: { columnId: string; laneId: string | null },
  ) => void;
  onCreateIn?: (group: ViewGroup<T>, lane: ViewGroup<T> | null) => (() => void) | undefined;
  createLabel?: (name: string) => string;
  /// A column's context menu target.
  columnProps?: (group: ViewGroup<T>) => ContextTargetProps | undefined;
  /// Ids of the columns not shown. Together with `onHiddenColumnsChange` this gives each
  /// header a Hide button and the board a chip that brings hidden columns back.
  hiddenColumns?: string[];
  onHiddenColumnsChange?: (ids: string[]) => void;
  /// Set by `GroupedBoard` for its columns: hides one.
  onHide?: (group: ViewGroup<T>) => void;
}

/// Linear style board: one column per group with cards. With sub-grouping, a row
/// of column headers sits on top and every sub-group is a collapsible swimlane
/// holding one cell per column. Cards drag between cells when `draggable`.
export function GroupedBoard<T>(allProps: BoardProps<T>) {
  const { renderOverlay, onMove, hiddenColumns = [], onHiddenColumnsChange } = allProps;
  const hidden = allProps.groups.filter((g) => hiddenColumns.includes(g.id));
  // The columns on screen; `groups` from here on never holds a hidden one.
  const props: BoardProps<T> = {
    ...allProps,
    groups: allProps.groups.filter((g) => !hiddenColumns.includes(g.id)),
    onHide: onHiddenColumnsChange
      ? (group: ViewGroup<T>) => onHiddenColumnsChange([...hiddenColumns, group.id])
      : undefined,
  };
  const { groups } = props;
  const [active, setActive] = useState<T | null>(null);
  // A few pixels of travel before a drag starts, so a plain click still opens the card.
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  function handleDragEnd(event: DragEndEvent) {
    setActive(null);
    const item: T | undefined = event.active.data.current?.item;
    const from = event.active.data.current?.from;
    const columnId: string | undefined = event.over?.data.current?.columnId;
    const laneId: string | null = event.over?.data.current?.laneId ?? null;
    if (item !== undefined && columnId !== undefined) onMove?.(item, columnId, laneId, from);
  }

  // The pointer sits over other elements mid drag, so the hand goes on the page.
  const dragging = active !== null;
  useEffect(() => {
    if (!dragging) return;
    document.body.classList.add("cursor-grabbing");
    return () => document.body.classList.remove("cursor-grabbing");
  }, [dragging]);

  const lanes = groups[0]?.subgroups;
  return (
    <DndContext
      sensors={sensors}
      onDragStart={(event) => setActive(event.active.data.current?.item ?? null)}
      onDragEnd={handleDragEnd}
      onDragCancel={() => setActive(null)}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        {hidden.length > 0 && onHiddenColumnsChange && (
          <HiddenColumns
            hidden={hidden}
            onShow={(ids) => onHiddenColumnsChange(hiddenColumns.filter((id) => !ids.includes(id)))}
          />
        )}
        {lanes ? <LaneBoard {...props} lanes={lanes} /> : <ColumnBoard {...props} />}
      </div>
      <DragOverlay dropAnimation={null}>{active !== null && renderOverlay(active)}</DragOverlay>
    </DndContext>
  );
}

/// "N hidden columns": a small chip above the board that lists them and shows them again.
function HiddenColumns<T>({
  hidden,
  onShow,
}: {
  hidden: ViewGroup<T>[];
  onShow: (ids: string[]) => void;
}) {
  const label = `${hidden.length} hidden ${hidden.length === 1 ? "column" : "columns"}`;
  return (
    <div className="flex shrink-0 justify-end px-3 pt-2">
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="sm" aria-label={label} className="h-7 gap-1.5 text-xs">
            <IconEyeOff size={14} />
            {label}
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" aria-label="Hidden columns" className="w-64 p-1">
          <ul className="flex flex-col">
            {hidden.map((group) => (
              <li key={group.id} className="flex h-8 items-center gap-2 pr-1 pl-2 text-sm">
                {group.icon}
                <span className="min-w-0 flex-1 truncate">{group.name}</span>
                <span className="text-muted-foreground tabular-nums">{group.items.length}</span>
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-6 px-2 text-xs"
                  aria-label={`Show ${group.name}`}
                  onClick={() => onShow([group.id])}
                >
                  Show
                </Button>
              </li>
            ))}
          </ul>
          {hidden.length > 1 && (
            <Button
              variant="ghost"
              size="sm"
              className="mt-1 h-7 w-full justify-start text-xs"
              onClick={() => onShow(hidden.map((g) => g.id))}
            >
              Show All Columns
            </Button>
          )}
        </PopoverContent>
      </Popover>
    </div>
  );
}

/// Without sub-groups: full height columns, each scrolling on its own.
function ColumnBoard<T>(props: BoardProps<T>) {
  const { groups, onCreateIn, columnProps, onHide } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  useTabScroll(scrollRef, "board");
  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- only forwards arrow keys between the card buttons inside
    <div
      ref={scrollRef}
      className="flex min-h-0 flex-1 gap-3 overflow-x-auto p-3"
      onKeyDown={moveRowFocus}
    >
      {groups.map((group) => {
        const onCreate = onCreateIn?.(group, null);
        return (
          <Cell
            key={group.id}
            {...props}
            columnId={group.id}
            laneId={null}
            items={group.items}
            onCreate={onCreate}
            name={group.name}
            className="flex w-80 shrink-0 flex-col rounded-lg"
            extra={columnProps?.(group)}
            header={
              <ColumnHeader
                group={group}
                count={group.items.length}
                onCreate={onCreate}
                onHide={onHide}
                createLabel={props.createLabel}
              />
            }
            bodyClassName="min-h-0 flex-1 overflow-y-auto"
          />
        );
      })}
    </div>
  );
}

/// With sub-groups: shared column headers on top, then one swimlane per
/// sub-group that holds anything.
function LaneBoard<T>(props: BoardProps<T> & { lanes: ViewGroup<T>[] }) {
  const { groups, lanes, onCreateIn, columnProps, onHide } = props;
  const [toggled, setToggled] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);
  useTabScroll(scrollRef, "board");
  const cell = (group: ViewGroup<T>, laneId: string) =>
    group.subgroups?.find((s) => s.id === laneId);
  const laneCount = (laneId: string) =>
    groups.reduce((sum, g) => sum + (cell(g, laneId)?.items.length ?? 0), 0);

  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- only forwards arrow keys between the card buttons inside
    <div ref={scrollRef} className="min-h-0 flex-1 overflow-auto pb-3" onKeyDown={moveRowFocus}>
      <div className="flex w-max min-w-full flex-col">
        <div className="sticky top-0 z-20 flex gap-3 bg-card px-3 pt-3">
          {groups.map((group) => (
            <div key={group.id} className="w-80 shrink-0 rounded-lg bg-foreground/3">
              <ColumnHeader
                group={group}
                count={group.items.length}
                onCreate={onCreateIn?.(group, null)}
                onHide={onHide}
                createLabel={props.createLabel}
              />
            </div>
          ))}
        </div>
        {lanes
          .filter((lane) => laneCount(lane.id) > 0)
          .map((lane) => {
            const collapsed = isCollapsed(toggled, lane.id, lane.defaultCollapsed);
            return (
              <section key={lane.id} aria-label={lane.name} className="flex flex-col">
                <div className="sticky left-0 flex h-10 w-fit items-center px-3 pt-2">
                  <button
                    type="button"
                    aria-expanded={!collapsed}
                    onClick={() => setToggled((prev) => toggleId(prev, lane.id))}
                    className="flex h-7 cursor-pointer items-center gap-2 rounded-md px-2 text-sm hover:bg-accent/60"
                  >
                    {collapsed ? (
                      <IconCaretRightFilled size={10} className="text-muted-foreground" />
                    ) : (
                      <IconCaretDownFilled size={10} className="text-muted-foreground" />
                    )}
                    {lane.icon}
                    <span className="font-medium">{lane.name}</span>
                    <span className="text-muted-foreground tabular-nums">{laneCount(lane.id)}</span>
                  </button>
                </div>
                {!collapsed && (
                  <div className="flex gap-3 px-3">
                    {groups.map((group) => {
                      const sub = cell(group, lane.id);
                      return (
                        <Cell
                          key={group.id}
                          {...props}
                          columnId={group.id}
                          laneId={lane.id}
                          items={sub?.items ?? []}
                          onCreate={sub ? onCreateIn?.(group, sub) : undefined}
                          name={`${group.name}, ${lane.name}`}
                          className="w-80 shrink-0 rounded-lg"
                          extra={columnProps?.(group)}
                          bodyClassName="min-h-12 pt-2"
                        />
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
      </div>
    </div>
  );
}

function ColumnHeader<T>({
  group,
  count,
  onCreate,
  onHide,
  createLabel,
}: {
  group: ViewGroup<T>;
  count: number;
  onCreate: (() => void) | undefined;
  onHide: ((group: ViewGroup<T>) => void) | undefined;
  createLabel?: (name: string) => string;
}) {
  const label = createLabel?.(group.name) ?? `New in ${group.name}`;
  return (
    <header
      data-glass-group=""
      className="group/col flex h-10 shrink-0 items-center gap-2 pr-1.5 pl-3"
    >
      {group.icon}
      <span className="truncate text-sm font-medium">{group.name}</span>
      <span className="text-sm text-muted-foreground tabular-nums">{count}</span>
      <span className="ml-auto flex items-center">
        {onHide && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={`Hide ${group.name}`}
                onClick={() => onHide(group)}
                className="flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 group-hover/col:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100"
              >
                <IconEyeOff size={14} />
              </button>
            </TooltipTrigger>
            <TooltipContent>Hide Column</TooltipContent>
          </Tooltip>
        )}
        {onCreate && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                type="button"
                aria-label={label}
                onClick={onCreate}
                className="flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 group-hover/col:opacity-100 hover:bg-accent hover:text-foreground focus-visible:opacity-100"
              >
                <IconPlus size={14} />
              </button>
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
          </Tooltip>
        )}
      </span>
    </header>
  );
}

/// A drop target holding cards: a whole column, or one column of a swimlane.
function Cell<T>({
  columnId,
  laneId,
  items,
  name,
  header,
  className,
  bodyClassName,
  extra,
  onCreate,
  getKey,
  renderCard,
  draggable,
  createLabel,
}: BoardProps<T> & {
  columnId: string;
  laneId: string | null;
  items: T[];
  name: string;
  header?: ReactNode;
  className?: string;
  bodyClassName?: string;
  extra?: ContextTargetProps;
  onCreate: (() => void) | undefined;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `${columnId}/${laneId ?? ""}`,
    data: { columnId, laneId },
    disabled: !draggable,
  });
  return (
    <section
      ref={setNodeRef}
      aria-label={name}
      className={cn(
        "group/lane bg-foreground/3 transition-colors",
        isOver && "bg-foreground/6",
        className,
      )}
      {...extra}
    >
      {header}
      <div className={cn("flex flex-col gap-2 px-2 pb-2", bodyClassName)}>
        {items.map((item) => (
          <DraggableCard
            key={getKey(item)}
            item={item}
            id={`${getKey(item)}/${columnId}/${laneId ?? ""}`}
            from={{ columnId, laneId }}
            draggable={draggable}
            renderCard={renderCard}
          />
        ))}
        {onCreate && (
          <button
            type="button"
            onClick={onCreate}
            aria-label={createLabel?.(name) ?? `New in ${name}`}
            className="flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-muted-foreground opacity-0 transition-opacity group-hover/lane:opacity-100 hover:bg-foreground/5 hover:text-foreground focus-visible:opacity-100"
          >
            <IconPlus size={14} />
          </button>
        )}
      </div>
    </section>
  );
}

function DraggableCard<T>({
  item,
  id,
  from,
  draggable,
  renderCard,
}: {
  item: T;
  /// Unique per place, since an item can sit in several groups.
  id: string;
  from: { columnId: string; laneId: string | null };
  draggable: boolean;
  renderCard: (item: T, drag: CardDrag) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id,
    data: { item, from },
    disabled: !draggable,
  });
  return renderCard(item, {
    ref: setNodeRef,
    listeners,
    attributes,
    isDragging,
    cursorClass: draggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
  });
}
