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

export { MODULE_LABELS } from "@nookly/shared/modules";

export const MODULE_DESCRIPTIONS = {
  tasks: "Track to-dos on a board or list, grouped by status.",
  notes: "Write freeform pages with headings, lists, and blocks.",
  jots: "Capture quick thoughts and refine them into Notes later.",
  courses: "Organize a course into semesters and materials.",
  semesters: "Group courses by term and see what's in each one.",
  sessions: "Plan study or work sessions with reusable templates.",
  calendar: "Add one-off or recurring personal calendar entries.",
  exams: "Count down to exams and study for them with flash cards.",
  decks: "Write flash cards and study them with spaced repetition.",
  assignments: "Track assignments with due dates and progress.",
  files: "Keep reference files and documents in one place.",
  bookmarks: "Save links you want to come back to.",
  recipes: "Track recipes with ingredients and steps.",
  grades: "See your grades and averages by course and semester.",
  moodle: "Read your Moodle courses, assignments, grades and announcements.",
} satisfies Record<ModuleKey, string>;

/// What a module gives you, three plain lines for the preview of the module gallery. A new
/// module has to say so here before it can be added, like it does for its description.
export const MODULE_FEATURES = {
  tasks: [
    "A board with a column per status, or a list or table",
    "Start and due dates, labels and statuses of your own",
    "Group by status, label or date",
  ],
  notes: [
    "Blocks for text, tables, code, formulas and diagrams",
    "Type a slash to add any block",
    "Link a note to anything else in Nookly",
  ],
  jots: [
    "A blank page ready the moment you need it",
    "Made for fast capture, like in a lecture",
    "Refine a jot into a note when you have time",
  ],
  courses: [
    "Each course with its sessions, exams and assignments on one page",
    "Link sequels and prequels",
    "A course grade worked out from its exams and assignments",
  ],
  semesters: [
    "Group your courses by term",
    "See which semester is current",
    "An average for every semester",
  ],
  sessions: [
    "A weekly timetable you can click or drag to fill",
    "Classes that repeat, with changes for a single day",
    "Cancel or move one class without touching the rest",
  ],
  calendar: [
    "Events for one day or on repeat",
    "Seen beside your classes and exams",
    "Click a day to add something to it",
  ],
  exams: [
    "A countdown to every exam",
    "Tasks, notes and decks attached to each one",
    "Room, time, weight and grade in one place",
  ],
  decks: [
    "Cards written with formulas and pictures",
    "Study with spaced repetition and rate each card",
    "File a deck under the exam it is for",
  ],
  assignments: [
    "Due dates and status first",
    "Tie a due date to one class of the course",
    "An optional grade and weight",
  ],
  files: [
    "Keep a file in Nookly or point to where it lives",
    "Search names and contents",
    "Attach a file to any note, course or task",
  ],
  bookmarks: [
    "Paste a link and get a preview card",
    "A grid with the icon, title and picture of each page",
    "Link a bookmark to your notes",
  ],
  recipes: [
    "Ingredients and steps for every recipe",
    "Tags to find the right one",
    "Link a recipe to a note or a task",
  ],
  grades: [
    "Averages per course and per semester",
    "Reads the grades on your exams and assignments",
    "Nothing to enter twice",
  ],
  moodle: [
    "Read your courses, assignments and grades",
    "Download files and open them in Nookly",
    "Read only, nothing changes on Moodle",
  ],
} satisfies Record<ModuleKey, [string, string, string]>;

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

/// The sections the module picker sorts modules into, in the order it shows them. A new module
/// has to pick one in `MODULE_SECTION_OF`, so the picker never lists it loose.
export const MODULE_SECTIONS = [
  { key: "plan", label: "Write and plan" },
  { key: "study", label: "Study" },
  { key: "collect", label: "Collect" },
] as const;

export type ModuleSection = (typeof MODULE_SECTIONS)[number]["key"];

export const MODULE_SECTION_OF = {
  notes: "plan",
  jots: "plan",
  tasks: "plan",
  calendar: "plan",
  courses: "study",
  semesters: "study",
  sessions: "study",
  assignments: "study",
  exams: "study",
  decks: "study",
  grades: "study",
  moodle: "study",
  files: "collect",
  bookmarks: "collect",
  recipes: "collect",
} satisfies Record<ModuleKey, ModuleSection>;

/// `keys` sorted into the sections of the picker, each in the order it was given, and without
/// the sections that have none of them.
export function sectionModules(keys: ModuleKey[]) {
  return MODULE_SECTIONS.map((section) => ({
    ...section,
    keys: keys.filter((key) => MODULE_SECTION_OF[key] === section.key),
  })).filter((section) => section.keys.length > 0);
}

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
