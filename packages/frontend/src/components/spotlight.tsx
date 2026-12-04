import * as DialogPrimitive from "@radix-ui/react-dialog";
import { IconBolt, IconFolder, IconSearch } from "#/components/icons.tsx";
import { Command } from "cmdk";
import type { ComponentProps, CSSProperties, ReactNode, Ref } from "react";
import { EntityIcon, renderIconValue } from "#/components/entity-icon.tsx";
import { EntityKey } from "#/components/entity-key-label.tsx";
import { DialogPortal } from "@nookly/ui/components/dialog";
import { ModalOverlayMark } from "@nookly/ui/components/modal-overlay-mark";
import { Kbd } from "#/components/kbd.tsx";
import type { Space } from "#/lib/api/types.ts";
import type { TextSegment } from "#/lib/search-results.ts";
import { cn } from "@nookly/ui/lib/utils";

/// The frame of the palette and the quick switcher: a roomy, rounded card. The dialog
/// places it on the screen, and the website's picture of the palette sits it in the page.
export const SPOTLIGHT_PANEL =
  "flex flex-col overflow-hidden rounded-2xl border border-border/70 bg-popover text-popover-foreground shadow-2xl";

/// The list inside the frame, with the quiet group headings of the palette.
export function SpotlightSurface({ className, ...props }: ComponentProps<typeof Command>) {
  return (
    <Command
      className={cn(
        "flex min-h-0 flex-col",
        "**:[[cmdk-group-heading]]:px-3 **:[[cmdk-group-heading]]:pt-2 **:[[cmdk-group-heading]]:pb-1",
        "**:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
}

/// Shared shell for the Cmd+K palette and the Cmd+P quick switcher: a floating,
/// Spotlight style overlay over a softly blurred backdrop. Deliberately roomier
/// than the dense working surfaces, since it's a focused, momentary overlay.
export function SpotlightDialog({
  open,
  onOpenChange,
  title,
  dirty,
  onClear,
  value,
  onValueChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /// Screen reader name for the dialog.
  title: string;
  /// Whether a query or filters are set. While dirty, Escape clears them via
  /// `onClear` instead of closing; the next Escape closes.
  dirty: boolean;
  onClear: () => void;
  /// The highlighted item, when the caller needs to read or set it.
  value?: string;
  onValueChange?: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <ModalOverlayMark />
        <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/30 backdrop-blur-xs data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=closed]:animate-out data-[state=closed]:fade-out-0" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          // Selecting a result navigates away; handing focus back to the
          // trigger would pull it off the page that just opened.
          onCloseAutoFocus={(e) => e.preventDefault()}
          onEscapeKeyDown={(e) => {
            if (!dirty) return;
            e.preventDefault();
            onClear();
          }}
          className={cn(
            SPOTLIGHT_PANEL,
            "fixed top-[14vh] left-1/2 z-50 w-[min(48rem,calc(100vw-2rem))] -translate-x-1/2 outline-none",
            "duration-150 data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95",
            "data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95",
          )}
        >
          <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>
          <SpotlightSurface
            shouldFilter={false}
            loop
            value={value}
            onValueChange={onValueChange}
            label={title}
          >
            {children}
          </SpotlightSurface>
        </DialogPrimitive.Content>
      </DialogPortal>
    </DialogPrimitive.Root>
  );
}

export function SpotlightInput({
  ref,
  before,
  ...props
}: ComponentProps<typeof Command.Input> & {
  ref?: Ref<HTMLInputElement>;
  /// Filter chips and the like, shown ahead of the typed text.
  before?: ReactNode;
}) {
  return (
    <div className="flex items-center gap-3 border-b border-border/70 px-5">
      <IconSearch size={20} className="shrink-0 text-muted-foreground" />
      {before}
      <Command.Input
        ref={ref}
        className="h-16 min-w-0 flex-1 bg-transparent text-lg outline-none placeholder:text-muted-foreground/70"
        {...props}
      />
      <Kbd>esc</Kbd>
    </div>
  );
}

export function SpotlightList({
  className,
  children,
}: {
  className?: string;
  children: ReactNode;
}) {
  return (
    <Command.List
      className={cn(
        "max-h-[min(30rem,56vh)] scroll-py-2 overflow-y-auto overscroll-contain p-2",
        className,
      )}
    >
      {children}
    </Command.List>
  );
}

/// A titled section of the list.
export const SpotlightGroup = Command.Group;

export function SpotlightEmpty({ children }: { children: ReactNode }) {
  return (
    <Command.Empty className="px-4 py-10 text-center text-sm text-muted-foreground">
      {children}
    </Command.Empty>
  );
}

export function SpotlightItem({ className, ...props }: ComponentProps<typeof Command.Item>) {
  return (
    <Command.Item
      className={cn(
        "flex min-h-8 cursor-pointer items-center gap-2.5 rounded-md px-3 py-1.5 text-sm outline-none",
        "data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground",
        className,
      )}
      {...props}
    />
  );
}

/// A Space's own icon in its accent color (the one sanctioned colored icon).
/// The color class lives on the icon itself, not just this wrapping span:
/// `Select`'s primitive forces any `svg` with no `text-*` class of its own to
/// `text-muted-foreground` (its default styling for chevrons etc.), which
/// would otherwise override an inherited color when this renders inside one.
export function SpaceGlyph({
  space,
  size,
}: {
  space: Pick<Space, "color" | "icon">;
  size: number;
}) {
  return (
    <span
      className="flex shrink-0 items-center text-(--space-color)"
      // SAFETY: `--space-color` only ever receives `space.color`, a plain hex
      // string — `CSSProperties` just doesn't model custom properties.
      style={{ "--space-color": space.color } as CSSProperties}
    >
      {space.icon ? (
        renderIconValue(space.icon, size, "text-(--space-color)")
      ) : (
        <IconFolder size={size} className="text-(--space-color)" />
      )}
    </span>
  );
}

/// Renders text with its matched parts emphasized.
export function Highlighted({ segments }: { segments: TextSegment[] }) {
  return segments.map((segment, i) =>
    segment.match ? (
      <mark key={i} className="rounded-xs bg-primary/15 text-foreground">
        {segment.text}
      </mark>
    ) : (
      <span key={i}>{segment.text}</span>
    ),
  );
}

/// Keyboard hints along the bottom edge, plus an optional hint on the right
/// (e.g. the sibling overlay's shortcut).
export function SpotlightFooter({
  hints,
  aside,
  asideClassName,
}: {
  hints?: ReactNode;
  aside?: ReactNode;
  asideClassName?: string;
}) {
  return (
    <div className="flex items-center gap-4 whitespace-nowrap border-t border-border/70 px-4 py-2.5 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5">
        <Kbd>↵</Kbd>
        Open
      </span>
      {hints}
      {aside && (
        <span className={cn("ml-auto flex items-center gap-1.5", asideClassName)}>{aside}</span>
      )}
    </div>
  );
}

/// Leading glyph for every quick action row, so "create a Task" never reads like "open an
/// existing Task".
export function ActionGlyph() {
  return (
    <span className="flex size-5 shrink-0 items-center justify-center rounded-sm bg-primary/10 text-primary">
      <IconBolt size={12} />
    </span>
  );
}

/// A Space's name in its own icon and color, on the right of a result.
export function SpaceChip({ space }: { space: Pick<Space, "name" | "color" | "icon"> }) {
  return (
    <span className="flex max-w-36 shrink-0 items-center gap-1.5 rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
      <SpaceGlyph space={space} size={12} />
      <span className="truncate">{space.name}</span>
    </span>
  );
}

/// What a result shows inside its row: the type icon, the title, the entity key, a Space
/// chip, and under the title the line of text that matched when the match was in the body.
export function SpotlightResultBody({
  entity,
  title,
  snippet,
  space,
}: {
  entity: { type: string; icon: string | null; key: string };
  title: ReactNode;
  snippet?: ReactNode;
  space?: Pick<Space, "name" | "color" | "icon">;
}) {
  return (
    <>
      <EntityIcon entity={entity} size={16} className="shrink-0 text-muted-foreground" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate">{title}</span>
        {snippet && <span className="truncate text-xs text-muted-foreground">{snippet}</span>}
      </span>
      <EntityKey entityKey={entity.key} />
      {space && <SpaceChip space={space} />}
    </>
  );
}

/// The result types under the box. Tab inside the box cycles them, so they stay out of the
/// focus order.
export function SpotlightTabs({
  labels,
  index,
  onChange,
  className,
}: {
  labels: string[];
  index: number;
  onChange: (index: number) => void;
  className?: string;
}) {
  return (
    <div
      role="tablist"
      aria-label="Result type"
      className={cn("flex gap-1 overflow-x-auto border-b border-border/70 px-4 py-2", className)}
    >
      {labels.map((label, i) => (
        <button
          key={label}
          type="button"
          role="tab"
          tabIndex={-1}
          aria-selected={i === index}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChange(i)}
          className={cn(
            "shrink-0 rounded-md px-2.5 py-1 text-xs",
            i === index
              ? "bg-accent text-accent-foreground"
              : "text-muted-foreground hover:bg-muted hover:text-foreground",
          )}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

/// A quiet line of help between the sections of the list.
export function SpotlightHint({ children }: { children: ReactNode }) {
  return <p className="px-3 py-2 text-xs text-muted-foreground">{children}</p>;
}

/// The line under the recents that teaches the two filters.
export function SpotlightFilterHints() {
  return (
    <SpotlightHint>
      Type <Kbd>in:</Kbd> to search one Space, or <Kbd>#</Kbd> to filter by label.
    </SpotlightHint>
  );
}
