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
