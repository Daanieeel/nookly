import { useTabGroupScope } from "#/components/tab-group-scope.ts";
import { IconEye, IconRestore, IconTrashFilled } from "#/components/icons.tsx";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useRememberedScroll } from "#/hooks/use-remembered-scroll.ts";
import {
  StatusAnnouncer,
  StatusIcon,
  statusOf,
  useActionStatus,
} from "#/components/action-feedback.tsx";
import { entityTarget } from "#/components/context-menu/registry.ts";
import { EntityActions } from "#/components/entity-actions.tsx";
import { EntityKeyCopy } from "#/components/entity-key.tsx";
import { EntityIcon } from "#/components/entity-icon.tsx";
import { IconPicker } from "#/components/icon-picker.tsx";
import { RightSidebar } from "#/components/right-sidebar.tsx";
import { useTrashEntity } from "#/components/trash-entity.ts";
import { Button } from "@nookly/ui/components/button";
import { cn } from "@nookly/ui/lib/utils";
import { Tooltip, TooltipContent, TooltipTrigger } from "@nookly/ui/components/tooltip";
import { restoreEntity, updateEntity } from "#/lib/api/entities.ts";
import type { Entity } from "#/lib/api/types.ts";
import { labelForType } from "#/lib/entity-title.ts";
import { viewAfterTrash } from "#/lib/modules.ts";
import { ConflictBadge } from "#/features/sync/ConflictBadge.tsx";
import { useViewOnly } from "#/features/sync/view-only.ts";
import { useNavStore } from "#/lib/store/nav.ts";
import { sameView } from "#/lib/store/nav-actions.ts";
import { qk } from "#/lib/query-keys.ts";

export function EntityDetailLayout({
  entity,
  headerExtra,
  exportable = false,
  bodyOverlay,
  sidebar,
  scrollKey,
  scrollReady = true,
  flush = false,
  children,
}: {
  entity: Entity;
  /// Adds the Markdown export actions; only page entities (Notes, Jots) render markdown.
  exportable?: boolean;
  /// Small, optional content rendered after the title — e.g. the Semester page's "Current" badge. Nothing else in the
  /// header varies per entity type (Course page convention).
  headerExtra?: React.ReactNode;
  /// Floats over the scrolling body, e.g. a page's section navigator. Gets the
  /// body's scroll container, since the body scrolls rather than the window.
  bodyOverlay?: (scrollContainer: React.RefObject<HTMLDivElement | null>) => React.ReactNode;
  /// Type specific sections at the top of the right sidebar, e.g. a Task's properties.
  sidebar?: React.ReactNode;
  /// Keeps the body's scroll position across tabs, under this key. Off when unset.
  scrollKey?: string;
  /// Holds the restore back until the body is tall enough to scroll to it.
  scrollReady?: boolean;
  /// Drops the margin around the body, for content that fills it, like a file.
  flush?: boolean;
  children: React.ReactNode;
}) {
  const queryClient = useQueryClient();
  const setView = useNavStore((s) => s.setView);
  const [title, setTitle] = useState(entity.title);
  const trash = useTrashEntity();
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const isDeleted = !!entity.deletedAt;
  const viewOnly = useViewOnly(entity.id, entity.spaceId);
  // A tab keeps where each of its pages was scrolled, unless the page keys it itself.
  const { tabId } = useTabGroupScope();
  useRememberedScroll(bodyRef, scrollKey ?? `tab:${tabId}:${entity.id}`, scrollReady);

  useEffect(() => setTitle(entity.title), [entity.id, entity.title]);
  // A fresh page opens with an empty title, so land the cursor there to type. Only on
  // open (keyed by id), never again while the user is typing into the body.
  useEffect(() => {
    if (!entity.title.trim() && !entity.deletedAt) titleRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entity.id]);

  const rename = useMutation({
    mutationFn: (newTitle: string) => updateEntity(entity.id, { title: newTitle }),
    onSuccess: () => {
      return queryClient.invalidateQueries({ queryKey: qk.entity.byId(entity.id) });
    },
  });
  const togglePin = useMutation({
    mutationFn: () => updateEntity(entity.id, { pinned: !entity.pinned }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.entity.byId(entity.id) }),
  });
  const setIcon = useMutation({
    mutationFn: (icon: string | null) => updateEntity(entity.id, { icon: icon ?? "" }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.entity.byId(entity.id) }),
  });
  const pinStatus = useActionStatus(togglePin);
  const renameFailed = rename.isError;
  const iconFailed = setIcon.isError;

  const actions = (className?: string) => (
    <EntityActions
      entity={entity}
      exportable={exportable}
      pin={{
        status: pinStatus,
        toggle: async () => {
          await togglePin.mutateAsync();
        },
      }}
      onTrash={() => {
        // Undo takes the user back to the page they left, unless they went elsewhere since.
        const before = useNavStore.getState().view;
        const after = viewAfterTrash(entity);
        void trash(entity, {
          onTrashed: () => setView(after),
          onUndone: () => {
            if (sameView(useNavStore.getState().view, after)) setView(before);
          },
        });
      }}
      className={className}
    />
  );

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col">
      {isDeleted && <TrashedBanner entity={entity} />}
      {viewOnly && !isDeleted && (
        <div className="flex shrink-0 items-center gap-1.5 border-b border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
          <IconEye size={14} />
          Shared with you to view. Only its owner can change it.
        </div>
      )}
      <div
        className={`flex min-h-0 min-w-0 flex-1 ${isDeleted ? "opacity-50" : ""}`}
        inert={isDeleted || undefined}
      >
        {/* Clipped so a floating `bodyOverlay` can never make the page itself scroll. */}
        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-clip">
          <div
            className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2"
            {...entityTarget(entity)}
          >
            <IconPicker
              value={entity.icon}
              onChange={(icon) => setIcon.mutate(icon)}
              trigger={
                <button
                  type="button"
                  disabled={viewOnly}
                  title={iconFailed ? "Couldn't change icon, try again" : "Change icon"}
                  className="flex size-6 shrink-0 items-center justify-center rounded-sm hover:bg-accent"
                >
                  <StatusIcon
                    status={iconFailed ? "error" : "idle"}
                    size={17}
                    idle={
                      <EntityIcon
                        entity={entity}
                        size={17}
                        className="shrink-0 text-muted-foreground"
                      />
                    }
                  />
                </button>
              }
            />
            <EntityKeyCopy entityKey={entity.key} />
            <input
              ref={titleRef}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onBlur={() => title.trim() && title !== entity.title && rename.mutate(title.trim())}
              onKeyDown={(e) => {
                // Title first, content right after: Enter hands the cursor to the body.
                if (e.key !== "Enter" || e.nativeEvent.isComposing) return;
                const body = bodyRef.current?.querySelector<HTMLElement>(
                  "[contenteditable='true']",
                );
                if (!body) return;
                e.preventDefault();
                body.focus();
              }}
              placeholder={`Untitled ${labelForType(entity.type)}`}
              disabled={isDeleted || viewOnly}
              aria-invalid={renameFailed || undefined}
              className="min-w-0 flex-1 truncate bg-transparent font-heading text-base font-medium outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
            />
            {renameFailed && (
              <Tooltip>
                <TooltipTrigger asChild>
                  <span
                    className="flex shrink-0"
                    aria-label="Couldn't rename, leave the title to retry"
                  >
                    <StatusIcon status="error" idle={null} size={15} />
                  </span>
                </TooltipTrigger>
                <TooltipContent>Couldn't rename, leave the title to retry</TooltipContent>
              </Tooltip>
            )}
            <StatusAnnouncer
              message={
                renameFailed ? "Couldn't rename" : iconFailed ? "Couldn't change icon" : null
              }
            />
            {headerExtra}
            <ConflictBadge entityId={entity.id} />
            {/* The right sidebar hosts these at `lg` and up; below that it's hidden. */}
            {actions("@3xl:hidden")}
          </div>
          <div
            ref={bodyRef}
            className={cn("min-h-0 min-w-0 flex-1 overflow-y-auto", !flush && "p-4")}
          >
            {children}
          </div>
          {bodyOverlay?.(bodyRef)}
        </div>
        <RightSidebar entity={entity} actions={actions}>
          {sidebar}
        </RightSidebar>
      </div>
    </div>
  );
}

/// Shown above a trashed entity's page, with the one action that undoes it.
function TrashedBanner({ entity }: { entity: Entity }) {
  const queryClient = useQueryClient();
  const restore = useMutation({
    mutationFn: () => restoreEntity(entity.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.entity.byId(entity.id) }),
  });
  const restoreStatus = statusOf(restore);
  return (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
      <span className="flex items-center gap-1.5">
        <IconTrashFilled size={14} />
        This {labelForType(entity.type)} is in Trash. All fields are read-only until restored.
      </span>
      <Button variant="secondary" size="sm" onClick={() => !restore.isPending && restore.mutate()}>
        <StatusIcon status={restoreStatus} idle={<IconRestore size={14} />} />
        {restoreStatus === "error" ? "Couldn't restore, try again" : "Restore"}
      </Button>
      <StatusAnnouncer message={restoreStatus === "error" ? "Couldn't restore" : null} />
    </div>
  );
}
