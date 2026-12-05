import {
  IconDots,
  IconNotes,
  IconPin,
  IconPinFilled,
  IconTopologyStar3,
  IconTrash,
} from "#/components/icons.tsx";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { type ActionStatus, StatusAnnouncer, StatusIcon } from "#/components/action-feedback.tsx";
import { FeedbackMenuItem } from "#/components/feedback-menu-item.tsx";
import { Button } from "@nookly/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@nookly/ui/components/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@nookly/ui/components/tooltip";
import {
  CopyPageMarkdownItem,
  ExportPageItem,
  PageExportMenu,
} from "#/features/notes/PageExportMenu.tsx";
import { RelationshipGraphPanel } from "#/features/relationships/RelationshipGraphPanel.tsx";
import { ExportPageDialog } from "#/features/page-export/ExportPageDialog.tsx";
import { ShareFileButton, ShareFileMenuItem } from "#/features/files/ShareFile.tsx";
import { ShareButton, ShareMenuSub } from "#/features/notes/SharePage.tsx";
import { SaveAnkiFileItem, SaveNooklyFileItem } from "#/features/portable/save-nookly-file.tsx";
import { refineJotIntoNote } from "#/features/notes/refine-jot.ts";
import { hasArchiveFormat, isPortableType } from "#/lib/api/portable.ts";
import type { Entity } from "#/lib/api/types.ts";
import { labelForType } from "#/lib/entity-title.ts";
import { cn } from "@nookly/ui/lib/utils";
import { ignoreError } from "#/lib/log.ts";

/// Export (pages only), Pin, and an overflow menu repeating both plus Move to Trash
/// (and, for Jots, Refine into New Note).
/// Pin's own success is the icon swapping state; pending and errors show on the
/// control that was used.
export function EntityActions({
  entity,
  exportable,
  pin,
  onTrash,
  className,
}: {
  entity: Entity;
  exportable: boolean;
  pin: { status: ActionStatus; toggle: () => Promise<void> };
  onTrash: () => void;
  className?: string;
}) {
  const queryClient = useQueryClient();
  const [menuOpen, setMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [graphOpen, setGraphOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);
  const noun = exportable ? "Page" : labelForType(entity.type);
  const pinLabel = entity.pinned ? `Unpin ${noun}` : `Pin ${noun}`;
  const pinIcon = (size: number, className?: string) =>
    entity.pinned ? (
      <IconPinFilled size={size} className={className} />
    ) : (
      <IconPin size={size} className={className} />
    );
  const pinError = entity.pinned ? "Couldn't unpin, try again" : "Couldn't pin, try again";

  return (
    <div className={cn("flex items-center gap-0.5", className)}>
      {exportable && <ShareButton entity={entity} />}
      {entity.type === "file" && <ShareFileButton entity={entity} />}
      {exportable && <PageExportMenu entity={entity} />}
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Show Relationship Graph"
            onClick={() => setGraphOpen(true)}
          >
            <IconTopologyStar3 size={15} />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Show Relationship Graph</TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={pin.status === "error" ? pinError : pinLabel}
            onClick={() => {
              if (pin.status !== "pending") void pin.toggle().catch(ignoreError("toggling a pin"));
            }}
          >
            {pin.status === "success" ? (
              pinIcon(15)
            ) : (
              <StatusIcon status={pin.status} idle={pinIcon(15)} size={15} />
            )}
          </Button>
        </TooltipTrigger>
        <TooltipContent>
          {pin.status === "error" ? pinError : entity.pinned ? "Unpin" : "Pin"}
        </TooltipContent>
      </Tooltip>
      <StatusAnnouncer message={pin.status === "error" ? pinError : null} />
      {/* Non-modal: a modal menu handing focus to the trash AlertDialog leaves
          `pointer-events: none` stuck on the body in Radix. */}
      <DropdownMenu modal={false} open={menuOpen} onOpenChange={setMenuOpen}>
        <Tooltip>
          <TooltipTrigger asChild>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" aria-label="More actions">
                <IconDots size={15} />
              </Button>
            </DropdownMenuTrigger>
          </TooltipTrigger>
          <TooltipContent>More actions</TooltipContent>
        </Tooltip>
        <DropdownMenuContent align="end">
          {entity.type === "jot" && (
            <>
              <FeedbackMenuItem
                icon={<IconNotes size={14} className="text-muted-foreground" />}
                label="Refine into New Note"
                successLabel="Note created"
                errorLabel="Couldn't create Note, try again"
                action={async () => {
                  await refineJotIntoNote(entity, queryClient);
                }}
                onDone={closeMenu}
              />
              <DropdownMenuSeparator />
            </>
          )}
          <FeedbackMenuItem
            icon={pinIcon(14, "text-muted-foreground")}
            label={pinLabel}
            successLabel={entity.pinned ? `${noun} pinned` : `${noun} unpinned`}
            errorLabel={pinError}
            action={pin.toggle}
            onDone={closeMenu}
          />
          {exportable && (
            <>
              <DropdownMenuSeparator />
              <CopyPageMarkdownItem entity={entity} />
              <ExportPageItem onSelect={() => setExporting(true)} />
              <SaveNooklyFileItem entity={entity} onDone={closeMenu} />
              <ShareMenuSub entity={entity} onDone={closeMenu} />
            </>
          )}
          {entity.type === "file" && <ShareFileMenuItem entity={entity} onDone={closeMenu} />}
          {!exportable && isPortableType(entity.type) && (
            <>
              <DropdownMenuSeparator />
              <SaveNooklyFileItem entity={entity} onDone={closeMenu} />
              {hasArchiveFormat(entity.type) && (
                <SaveAnkiFileItem entity={entity} onDone={closeMenu} />
              )}
            </>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem variant="destructive" onSelect={onTrash}>
            <IconTrash size={14} className="text-destructive" />
            Move {noun} to Trash
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {graphOpen && <RelationshipGraphPanel entity={entity} open onOpenChange={setGraphOpen} />}
      {exporting && <ExportPageDialog entity={entity} open onOpenChange={setExporting} />}
    </div>
  );
}
