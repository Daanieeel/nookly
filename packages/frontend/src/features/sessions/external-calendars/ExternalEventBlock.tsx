import {
  IconBrandApple,
  IconBrandGoogle,
  IconClock,
  IconMapPin,
  IconSchool,
  type Icon as AppIcon,
} from "#/components/icons.tsx";
import type { CSSProperties, ReactNode } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@nookly/ui/components/popover";
import type { CalendarProvider, ExternalEvent } from "#/lib/api/externalCalendars.ts";
import { formatDate, formatShortDate, formatTime } from "#/lib/datetime.ts";
import { cn } from "@nookly/ui/lib/utils";
import { type BlockPosition, safeColor } from "./overlay-layout";

export const PROVIDER_LABELS = {
  google: "Google Calendar",
  icloud: "iCloud",
  moodle: "Moodle",
} satisfies Record<CalendarProvider, string>;

const PROVIDER_ICONS = {
  google: IconBrandGoogle,
  icloud: IconBrandApple,
  moodle: IconSchool,
} satisfies Record<CalendarProvider, AppIcon>;

export function ProviderIcon({
  provider,
  size = 12,
}: {
  provider: CalendarProvider;
  size?: number;
}) {
  const Icon = PROVIDER_ICONS[provider];
  return <Icon size={size} className="shrink-0" />;
}

/// A timed external event on the week grid. Dashed and muted next to the solid
/// Session blocks, so it never reads as part of course tracking. It is not an
/// entity: clicking only shows read only details.
export function ExternalEventBlock({
  event,
  position,
  dimmed,
}: {
  event: ExternalEvent;
  position: BlockPosition;
  /// Faded, for what the page the grid sits on is not about.
  dimmed?: boolean;
}) {
  const color = safeColor(event.color);
  return (
    <ExternalEventPopover event={event}>
      <button
        type="button"
        data-calendar-item
        aria-label={`${event.title || "Busy"}, from ${PROVIDER_LABELS[event.provider]}`}
        className={cn(
          "absolute top-(--occ-top) z-10 left-(--occ-left) flex h-(--occ-height) w-(--occ-width) flex-col items-stretch justify-start overflow-hidden rounded-md border border-dashed border-(--ext-color) bg-(--ext-color)/10 px-1.5 py-1 text-left text-xs text-muted-foreground opacity-80 transition-opacity hover:opacity-100 data-[state=open]:opacity-100",
          dimmed && "opacity-40",
        )}
        // SAFETY: the `--occ-*` vars are plain pixel or `calc()` lengths computed
        // from the event's own times and column, and `--ext-color` is a hex color
        // checked by `safeColor` (or a token var); per event values can't be
        // static classes.
        style={
          {
            "--occ-top": `${position.top}px`,
            "--occ-height": `${position.height}px`,
            "--occ-left": position.left,
            "--occ-width": position.width,
            "--ext-color": color,
          } as CSSProperties
        }
      >
        <span className="block truncate font-medium">{event.title || "Busy"}</span>
        {!event.allDay && (
          <span className="block truncate opacity-80">
            {formatTime(event.start)} to {formatTime(event.end)}
          </span>
        )}
      </button>
    </ExternalEventPopover>
  );
}

/// An external event as one line: all day events under the day headers, and
/// every external event in a month cell, where `showTime` prefixes timed ones.
export function ExternalEventChip({
  event,
  showTime = false,
  dimmed,
}: {
  event: ExternalEvent;
  showTime?: boolean;
  /// Faded, for what the page the grid sits on is not about.
  dimmed?: boolean;
}) {
  const color = safeColor(event.color);
  return (
    <ExternalEventPopover event={event}>
      <button
        type="button"
        data-calendar-item
        aria-label={`${event.title || "Busy"}, ${event.allDay ? "all day" : formatTime(event.start)}, from ${PROVIDER_LABELS[event.provider]}`}
        className={cn(
          "flex h-5 w-full shrink-0 min-w-0 items-center gap-1 rounded-sm border border-dashed border-(--ext-color) bg-(--ext-color)/10 px-1 text-left text-xs text-muted-foreground opacity-80 transition-opacity hover:opacity-100 data-[state=open]:opacity-100",
          dimmed && "opacity-40",
        )}
        // SAFETY: `--ext-color` is a hex color checked by `safeColor`, or a token var.
        style={{ "--ext-color": color } as CSSProperties}
      >
        {showTime && !event.allDay && (
          <span className="shrink-0 tabular-nums">{formatTime(event.start)}</span>
        )}
        <span className="truncate">{event.title || "Busy"}</span>
      </button>
    </ExternalEventPopover>
  );
}

function ExternalEventPopover({ event, children }: { event: ExternalEvent; children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent align="start" className="flex w-72 flex-col gap-2 p-3 text-sm">
        <span className="font-medium wrap-break-word">{event.title || "Busy"}</span>
        <span className="flex items-start gap-2 text-muted-foreground">
          <IconClock size={14} className="mt-0.5 shrink-0" />
          <span>{describeTime(event)}</span>
        </span>
        {event.location && (
          <span className="flex items-start gap-2 text-muted-foreground">
            <IconMapPin size={14} className="mt-0.5 shrink-0" />
            <span className="wrap-break-word">{event.location}</span>
          </span>
        )}
        <span className="flex items-center gap-2 text-muted-foreground">
          <span
            className="ml-1 size-2 shrink-0 rounded-full bg-(--ext-color)"
            // SAFETY: `--ext-color` is a hex color checked by `safeColor`, or a token var.
            style={{ "--ext-color": safeColor(event.color) } as CSSProperties}
          />
          <span className="truncate">{event.calendarName}</span>
        </span>
        <span className="flex items-center gap-1.5 border-t border-border pt-2 text-xs text-muted-foreground">
          <ProviderIcon provider={event.provider} />
          From {PROVIDER_LABELS[event.provider]}
        </span>
      </PopoverContent>
    </Popover>
  );
}

function describeTime(event: ExternalEvent): string {
  if (event.allDay) {
    const last = lastDay(event.end);
    return last === event.start
      ? `${formatDate(event.start)}, all day`
      : `${formatShortDate(event.start)} to ${formatShortDate(last)}, all day`;
  }
  const sameDay = formatDate(event.start) === formatDate(event.end);
  return sameDay
    ? `${formatDate(event.start)}, ${formatTime(event.start)} to ${formatTime(event.end)}`
    : `${formatShortDate(event.start)} ${formatTime(event.start)} to ${formatShortDate(event.end)} ${formatTime(event.end)}`;
}

/// The last day an all day event covers; its `end` is exclusive.
function lastDay(end: string): string {
  const [y, m, d] = end.split("-").map(Number);
  const date = new Date(Date.UTC(y, m - 1, d - 1));
  return date.toISOString().slice(0, 10);
}
