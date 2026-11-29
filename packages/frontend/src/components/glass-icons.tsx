import {
  BookIcon,
  BookmarkIcon,
  CalendarClockIcon,
  CalendarGridIcon,
  CalendarIcon,
  CardsIcon,
  ChartIcon,
  CheckSquareIcon,
  ClipboardCheckIcon,
  FeatherIcon,
  FileIcon,
  type GlassIcon,
  GlassIconProvider,
  GraduationCapIcon,
  NoteIcon,
  PotIcon,
  ScreenIcon,
  StackIcon,
} from "@d_danieeel/glass-icons";
import type { ReactNode } from "react";
import { EntityIcon } from "#/components/entity-icon.tsx";
import type { Entity } from "#/lib/api/types.ts";
import { type ModuleKey, moduleForEntityType } from "#/lib/modules.ts";
import { useIsDark } from "#/lib/theme.ts";

/// The sidebar's and the titlebar's drawing of each module. Everywhere else keeps
/// `MODULE_ICONS`. A glass icon fills its box less than a line icon does, so it is drawn
/// larger: `size-5` in the sidebar's rows, `size-4.5` in the titlebar.
export const MODULE_GLASS_ICONS = {
  tasks: CheckSquareIcon,
  notes: NoteIcon,
  jots: FeatherIcon,
  courses: BookIcon,
  semesters: CalendarGridIcon,
  sessions: ScreenIcon,
  calendar: CalendarIcon,
  exams: CalendarClockIcon,
  decks: CardsIcon,
  assignments: ClipboardCheckIcon,
  files: FileIcon,
  bookmarks: BookmarkIcon,
  recipes: PotIcon,
  grades: ChartIcon,
  moodle: GraduationCapIcon,
} satisfies Record<ModuleKey, GlassIcon>;

/// An item's icon: the one chosen for it, else its module's glass icon.
export function GlassEntityIcon({ entity }: { entity: Pick<Entity, "type" | "icon"> }) {
  if (entity.icon) return <EntityIcon entity={entity} size={14} />;
  const module = moduleForEntityType(entity.type);
  if (module) {
    const Icon = MODULE_GLASS_ICONS[module];
    return <Icon />;
  }
  return entity.type === "view" ? <StackIcon /> : <FileIcon />;
}

/// Draws glass icons for the theme on screen, in grey. Only a Space's own icon and a sync
/// state that needs a look carry a color. `tone="color"` would give every icon its own.
/// The light effects are left out: the app's icons are small, and long lists of them would
/// be slow to paint.
export function GlassIconLooks({ children }: { children: ReactNode }) {
  const dark = useIsDark();
  return (
    <GlassIconProvider theme={dark ? "dark" : "light"} tone="neutral" effects={false}>
      {children}
    </GlassIconProvider>
  );
}
