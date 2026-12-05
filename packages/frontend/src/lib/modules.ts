import {
  IconBook2,
  IconBookmark,
  IconCalendarClock,
  IconCalendarEvent,
  IconCalendarGrid,
  IconCards,
  IconChalkboard,
  IconChecklist,
  IconFileTime,
  IconFeather,
  IconFile,
  IconNotes,
  IconReportAnalytics,
  IconSchool,
  IconToolsKitchen2,
} from "#/components/icons.tsx";
import type { Icon as AppIcon } from "#/components/icons.tsx";
import type { Entity } from "#/lib/api/types.ts";
import { type ModuleKey, MODULE_KEYS, type View } from "#/lib/store/nav.ts";

export { MODULE_KEYS };
export type { ModuleKey };

export {
  MODULE_DESCRIPTIONS,
  MODULE_FEATURES,
  MODULE_LABELS,
  MODULE_SECTIONS,
  MODULE_SECTION_OF,
  sectionModules,
  type ModuleSection,
} from "@nookly/shared/modules";

/// A color of its own for each module, which its picture and its checks in the module gallery
/// are drawn in, so no two cards look alike.
export const MODULE_COLORS = {
  tasks: "#3b82f6",
  notes: "#f59e0b",
  jots: "#eab308",
  courses: "#8b5cf6",
  semesters: "#a855f7",
  sessions: "#06b6d4",
  calendar: "#ef4444",
  exams: "#f43f5e",
  decks: "#ec4899",
  assignments: "#6366f1",
  files: "#64748b",
  bookmarks: "#14b8a6",
  recipes: "#65a30d",
  grades: "#22c55e",
  moodle: "#f97316",
} satisfies Record<ModuleKey, string>;

export const MODULE_ICONS = {
  tasks: IconChecklist,
  notes: IconNotes,
  jots: IconFeather,
  courses: IconBook2,
  semesters: IconCalendarGrid,
  sessions: IconChalkboard,
  calendar: IconCalendarEvent,
  exams: IconCalendarClock,
  decks: IconCards,
  assignments: IconFileTime,
  files: IconFile,
  bookmarks: IconBookmark,
  recipes: IconToolsKitchen2,
  grades: IconReportAnalytics,
  moodle: IconSchool,
} satisfies Record<ModuleKey, AppIcon>;

import { MODULE_ENTITY_TYPES } from "@nookly/shared/modules";

export { MODULE_ENTITY_TYPES };

/// Modules that ride along with another module rather than being offered on
/// their own in the sidebar's "+" picker — e.g. Semesters only exists to
/// organize Courses, so it's added the moment Courses is (explicitly, or by
/// creating a first course/semester) and never shown as a separate choice.
export const MODULE_PASSENGERS = new Map<ModuleKey, ModuleKey[]>([["courses", ["semesters"]]]);

import { moduleForEntityType } from "@nookly/shared/modules";

export { moduleForEntityType };

/// Where to land after trashing the entity being viewed: its module's list, e.g.
/// the Tasks board for a Task, or the Dashboard when it has no module.
export function viewAfterTrash(entity: Entity): View {
  const module = moduleForEntityType(entity.type);
  return module ? { kind: "module", spaceId: entity.spaceId, module } : { kind: "dashboard" };
}
