import {
  IconColumnInsertRight,
  IconColumnRemove,
  IconPin,
  IconPinnedOff,
  IconRowInsertBottom,
  IconRowRemove,
  IconTableOff,
  IconTableRow,
} from "#/components/icons.tsx";
import type { Editor } from "@tiptap/react";
import { type CSSProperties, useState } from "react";
import { Button } from "@nookly/ui/components/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@nookly/ui/components/tooltip";
import { useMeasureOnTransaction } from "./drag-overlays";
import { keepIfEqual } from "./pointer-frame";
import { pinState, togglePinnedColumn } from "./table-pinned-columns";

interface TableRect {
  top: number;
  left: number;
  /// What the pin button does for the column the caret is in.
  pin: "pin" | "unpin" | "none";
}

/// Small floating toolbar for the table the caret is currently inside (§ table
/// block) — Tiptap's table extension only exposes commands, no UI of its own.
/// Positioned by measuring the table's own DOM node rather than a bubble-menu
/// library, since it only ever needs to track one anchor (top-left of the
/// table) rather than an arbitrary selection range.
export function TableControls({ editor }: { editor: Editor | null }) {
  const [rect, setRect] = useState<TableRect | null>(null);

  // Measured at most once per frame, not synchronously on every keystroke; a
  // selection change also dispatches a transaction, so one listener covers both.
  useMeasureOnTransaction(editor, () => {
    if (!editor) return;
    const { $from } = editor.state.selection;
    for (let depth = $from.depth; depth >= 0; depth--) {
      if ($from.node(depth).type.name !== "table") continue;
      const dom = editor.view.nodeDOM($from.before(depth));
      const tableEl = dom instanceof HTMLElement ? dom.querySelector("table") : null;
      if (tableEl) {
        // The table's own box scrolls sideways with its content; its wrapper does not, so
        // the controls follow that and stay within reach.
        const tableBox = tableEl.getBoundingClientRect();
        const visibleBox = (tableEl.parentElement ?? tableEl).getBoundingClientRect();
        const editorBox = editor.view.dom.getBoundingClientRect();
        const next: TableRect = {
          top: tableBox.top - editorBox.top,
          left: visibleBox.left - editorBox.left,
          pin: pinState(editor),
        };
        setRect((prev) => keepIfEqual(prev, next));
      }
      return;
    }
    setRect(null);
  });

  if (!editor || !rect) return null;

  type TableButton = {
    icon: typeof IconRowInsertBottom;
    label: string;
    onClick: () => void;
    iconClassName: string;
  };

  const groups: TableButton[][] = [
    [
      {
        icon: IconRowInsertBottom,
        label: "Add row",
        onClick: () => editor.chain().focus().addRowAfter().run(),
        iconClassName: "text-positive",
      },
      {
        icon: IconColumnInsertRight,
        label: "Add column",
        onClick: () => editor.chain().focus().addColumnAfter().run(),
        iconClassName: "text-positive",
      },
    ],
    [
      {
        icon: IconTableRow,
        label: "Toggle header row",
        onClick: () => editor.chain().focus().toggleHeaderRow().run(),
        iconClassName: "text-muted-foreground",
      },
      ...(rect.pin === "none"
        ? []
        : [
            {
              icon: rect.pin === "unpin" ? IconPinnedOff : IconPin,
              label: rect.pin === "unpin" ? "Unpin column" : "Pin column",
              onClick: () => {
                togglePinnedColumn(editor);
                editor.view.focus();
              },
              iconClassName: "text-muted-foreground",
            },
          ]),
    ],
    [
      {
        icon: IconRowRemove,
        label: "Delete row",
        onClick: () => editor.chain().focus().deleteRow().run(),
        iconClassName: "text-destructive",
      },
      {
        icon: IconColumnRemove,
        label: "Delete column",
        onClick: () => editor.chain().focus().deleteColumn().run(),
        iconClassName: "text-destructive",
      },
      {
        icon: IconTableOff,
        label: "Delete table",
        onClick: () => editor.chain().focus().deleteTable().run(),
        iconClassName: "text-destructive",
      },
    ],
  ];

  return (
    <div
      className="absolute top-(--controls-top) left-(--controls-left) z-10 flex -translate-y-full items-center gap-3 rounded-md border border-border bg-popover p-0.5 shadow-sm"
      style={
        // SAFETY: both custom properties only ever receive pixel lengths built from
        // `rect`. `CSSProperties` just doesn't model custom properties.
        { "--controls-top": `${rect.top}px`, "--controls-left": `${rect.left}px` } as CSSProperties
      }
    >
      {groups.map((group, i) => (
        <div key={i} className="flex items-center gap-0.5">
          {group.map(({ icon: Icon, label, onClick, iconClassName }) => (
            <Tooltip key={label}>
              <TooltipTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-6"
                  aria-label={label}
                  onClick={onClick}
                >
                  <Icon size={14} className={iconClassName} />
                </Button>
              </TooltipTrigger>
              <TooltipContent>{label}</TooltipContent>
            </Tooltip>
          ))}
        </div>
      ))}
    </div>
  );
}
