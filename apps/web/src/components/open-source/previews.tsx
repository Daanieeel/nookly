"use client";

import type { ComponentType } from "react";
import {
  BellIcon,
  CalendarIcon,
  ChartIcon,
  CheckSquareIcon,
  FolderIcon,
  NoteIcon,
  StarIcon,
  TrashIcon,
} from "@nookly/glass-icons";
import {
  BellIcon as DuotoneBell,
  CalendarIcon as DuotoneCalendar,
  ChartIcon as DuotoneChart,
  CheckSquareIcon as DuotoneCheckSquare,
  FolderIcon as DuotoneFolder,
  NoteIcon as DuotoneNote,
  StarIcon as DuotoneStar,
  TrashIcon as DuotoneTrash,
} from "@nookly/duotone-icons";
import {
  BellIcon as PebbleBell,
  CalendarIcon as PebbleCalendar,
  ChartIcon as PebbleChart,
  CheckSquareIcon as PebbleCheckSquare,
  FolderIcon as PebbleFolder,
  NoteIcon as PebbleNote,
  StarIcon as PebbleStar,
  TrashIcon as PebbleTrash,
} from "@nookly/pebble-icons";
import type { PackSlug } from "@/lib/open-source";

/// A handful of a pack's pictures for its card, which set them in motion while the pointer is
/// on the card.
const PREVIEWS = {
  "glass-icons": [
    CalendarIcon,
    NoteIcon,
    CheckSquareIcon,
    FolderIcon,
    BellIcon,
    ChartIcon,
    StarIcon,
    TrashIcon,
  ],
  "pebble-icons": [
    PebbleCalendar,
    PebbleNote,
    PebbleCheckSquare,
    PebbleFolder,
    PebbleBell,
    PebbleChart,
    PebbleStar,
    PebbleTrash,
  ],
  "duotone-icons": [
    DuotoneCalendar,
    DuotoneNote,
    DuotoneCheckSquare,
    DuotoneFolder,
    DuotoneBell,
    DuotoneChart,
    DuotoneStar,
    DuotoneTrash,
  ],
} satisfies Record<PackSlug, ComponentType<{ size?: number }>[]>;

export function PackPreview({ slug }: { slug: PackSlug }) {
  return (
    <div aria-hidden className="flex flex-wrap items-center gap-3">
      {PREVIEWS[slug].map((Icon, index) => (
        <Icon key={index} size={32} />
      ))}
    </div>
  );
}

/// The first picture of a pack, small, to mark it in a menu.
export function PackGlyph({ slug, size = 20 }: { slug: PackSlug; size?: number }) {
  const Icon = PREVIEWS[slug][0]!;
  return <Icon size={size} />;
}
