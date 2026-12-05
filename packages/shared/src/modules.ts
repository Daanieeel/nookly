/// Nookly's modules as people see them, the same on every client: their keys, names,
/// and the entity types each one holds. Icons are named by their Tabler icon, which
/// each client draws from its own Tabler package.

export const MODULE_KEYS = [
  "tasks",
  "notes",
  "jots",
  "courses",
  "semesters",
  "sessions",
  "calendar",
  "exams",
  "decks",
  "assignments",
  "files",
  "bookmarks",
  "recipes",
  "grades",
  "moodle",
] as const;

export type ModuleKey = (typeof MODULE_KEYS)[number];

export const MODULE_LABELS = {
  tasks: "Tasks",
  notes: "Notes",
  jots: "Jots",
  courses: "Courses",
  semesters: "Semesters",
  sessions: "Sessions",
  calendar: "Calendar",
  exams: "Exams",
  decks: "Decks",
  assignments: "Assignments",
  files: "Files",
  bookmarks: "Bookmarks",
  recipes: "Recipes",
  grades: "Grades",
  moodle: "Moodle",
} satisfies Record<ModuleKey, string>;

/// Which entity `type`s belong to each module, like `module_keys_for_entity_type` on
/// the desktop (a test checks the two against each other).
export const MODULE_ENTITY_TYPES = {
  tasks: ["task", "sub_task"],
  notes: ["note"],
  jots: ["jot"],
  courses: ["course", "course_notes"],
  semesters: ["semester"],
  sessions: ["session", "session_template"],
  calendar: ["calendar_entry", "calendar_entry_template"],
  exams: ["exam"],
  decks: ["index_card_deck"],
  assignments: ["assignment"],
  files: ["file"],
  bookmarks: ["bookmark"],
  recipes: ["recipe"],
  // A report on Exams and Assignments, with no entities of its own.
  grades: [],
  // A read only view of the person's Moodle site, with no entities of its own.
  moodle: [],
} satisfies Record<ModuleKey, string[]>;

export function isModuleKey(key: string): key is ModuleKey {
  return MODULE_KEYS.some((k) => k === key);
}

export function moduleForEntityType(type: string): ModuleKey | undefined {
  return MODULE_KEYS.find((key) => MODULE_ENTITY_TYPES[key].some((t: string) => t === type));
}

/// What removing a module takes with it (`removal_group` on the desktop): a module and
/// its passengers. Empty for a key that can't be removed on its own.
export function removalGroup(key: string): ModuleKey[] {
  if (key === "courses") return ["courses", "semesters"];
  if (key === "semesters") return [];
  return isModuleKey(key) ? [key] : [];
}

/// Modules that come along when `key` is added and stay when it is removed.
export function moduleCompanions(key: string): ModuleKey[] {
  return key === "exams" || key === "assignments" ? ["grades"] : [];
}

/// What each module is, in a line, for the picker that adds one.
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
