import type { SearchRequest } from "#/lib/api/search.ts";

/// Every React Query key in the app. Keys nest from broad to narrow, so invalidating a
/// `root` (or any shorter key) also refreshes everything built on it, e.g.
/// `qk.entities.bySpace(id)` is a prefix of `qk.entities.noteSummaries(id)`.
/// Never write a `queryKey` literal outside this file (`bun run lint:keys`).

/// `root` plus a per Space list, the shape most modules share.
function spaceList<const Name extends string>(name: Name) {
  return {
    root: [name] as const,
    bySpace: (spaceId: string) => [name, spaceId] as const,
  };
}

export const qk = {
  crashReport: ["crash-report"] as const,
  systemInfo: ["system-info"] as const,
  spaces: ["spaces"] as const,
  spaceModules: (spaceId: string) => ["space-modules", spaceId] as const,

  entities: {
    root: ["entities"] as const,
    all: ["entities", "all"] as const,
    trash: ["entities", "all", "trash"] as const,
    bySpace: (spaceId: string) => ["entities", spaceId] as const,
    noteSummaries: (spaceId: string) => ["entities", spaceId, "note-summaries"] as const,
    jotSummaries: (spaceId: string) => ["entities", spaceId, "jot-summaries"] as const,
  },
  entity: {
    root: ["entity"] as const,
    byId: (entityId: string | undefined) => ["entity", entityId] as const,
  },

  relationships: {
    of: (entityId: string | undefined) => ["relationships", entityId] as const,
    types: ["relationship-types"] as const,
  },
  labels: {
    ...spaceList("labels"),
    forSpaces: (spaceIds: string[]) => ["labels", "all", spaceIds] as const,
    ofEntityRoot: ["entity-labels"] as const,
    ofEntity: (entityId: string) => ["entity-labels", entityId] as const,
    idsForSpaces: (spaceIds: string[]) => ["entity-label-ids", "all", spaceIds] as const,
  },
  blocks: (entityId: string) => ["blocks", entityId] as const,
  blocksRoot: ["blocks"] as const,
  noteCodeLanguage: (entityId: string) => ["note-code-language", entityId] as const,
  pageMarkdown: (entityId: string) => ["page-markdown", entityId] as const,
  pageJson: (entityId: string) => ["page-json", entityId] as const,
  pageExport: (entityId: string) => ["page-export", entityId] as const,
  pageExportPreview: (entityId: string, options: string) =>
    ["page-export-preview", entityId, options] as const,
  mentioning: (entityId: string) => ["mentioning-entities", entityId] as const,
  search: (request: SearchRequest) => ["search", request] as const,
  searchRoot: ["search"] as const,
  entitiesByIds: (ids: string[]) => ["entities-by-ids", ids] as const,
  highlight: (language: string | null, text: string) => ["highlight", language, text] as const,

  tasks: {
    ...spaceList("tasks"),
    all: ["tasks", "all"] as const,
    byIdRoot: ["task"] as const,
    byId: (id: string) => ["task", id] as const,
    statuses: ["task-statuses"] as const,
    parentOf: (entityId: string | undefined) => ["task-parent", entityId] as const,
    subtasksRoot: ["subtasks"] as const,
    subtasks: (parentId: string | undefined) => ["subtasks", parentId] as const,
    subtaskProgressRoot: ["subtask-progress"] as const,
    subtaskProgress: (entityId: string) => ["subtask-progress", entityId] as const,
    dueToday: ["tasks-due-today"] as const,
    openDueOrOverdue: ["open-tasks-due-or-overdue"] as const,
    openDueOrOverdueList: ["open-tasks-due-or-overdue", "list"] as const,
  },

  sessions: {
    ...spaceList("sessions"),
    all: ["sessions", "all"] as const,
    today: ["sessions-today"] as const,
    todayBetween: (from: string, to: string) => ["sessions-today", "between", from, to] as const,
    pages: (entityId: string) => ["session-pages", entityId] as const,
  },
  calendarEntries: {
    ...spaceList("calendar-entries"),
    all: ["calendar-entries", "all"] as const,
  },
  moodle: {
    root: ["moodle"] as const,
    status: ["moodle", "status"] as const,
    signIn: ["moodle", "sign-in"] as const,
    courses: ["moodle", "courses"] as const,
    contents: (courseId: number) => ["moodle", "contents", courseId] as const,
    assignments: (courseId: number) => ["moodle", "assignments", courseId] as const,
    assignmentStatus: (assignmentId: number) =>
      ["moodle", "assignment-status", assignmentId] as const,
    grades: (courseId: number) => ["moodle", "grades", courseId] as const,
    forums: (courseId: number) => ["moodle", "forums", courseId] as const,
    discussions: (forumId: number) => ["moodle", "discussions", forumId] as const,
    posts: (discussionId: number) => ["moodle", "posts", discussionId] as const,
    pageText: (url: string) => ["moodle", "page-text", url] as const,
    image: (url: string) => ["moodle", "image", url] as const,
    localFile: (url: string, modified: number) => ["moodle", "local-file", url, modified] as const,
  },
  externalCalendars: {
    status: ["external-calendars", "status"] as const,
    events: ["external-calendars", "events"] as const,
    eventsBetween: (from: string, to: string) =>
      ["external-calendars", "events", from, to] as const,
  },

  assignments: {
    ...spaceList("assignments"),
    all: ["assignments-all"] as const,
  },
  courses: {
    ...spaceList("courses"),
    details: (courseId: string) => ["course-details", courseId] as const,
    notes: (courseId: string) => ["course-notes", courseId] as const,
    grades: (courseId: string, examsAt: number, assignmentsAt: number, relationshipsAt: number) =>
      ["course-grades", courseId, examsAt, assignmentsAt, relationshipsAt] as const,
  },
  semesters: {
    ...spaceList("semesters"),
    notes: (semesterId: string) => ["semester-notes", semesterId] as const,
  },
  gradeReport: spaceList("grade-report"),
  exams: {
    ...spaceList("exams"),
    all: ["exams-all"] as const,
  },
  decks: {
    ...spaceList("decks"),
    summaries: ["deck-summaries"] as const,
    summariesAll: ["deck-summaries", "all"] as const,
    summariesBySpace: (spaceId: string) => ["deck-summaries", spaceId] as const,
    cards: (deckId: string) => ["cards", deckId] as const,
    queue: (deckId: string) => ["study-queue", deckId] as const,
    stats: (deckId: string) => ["deck-stats", deckId] as const,
  },

  jots: {
    unrefined: ["unrefined-jots"] as const,
    unrefinedAll: ["unrefined-jots", "all"] as const,
    unrefinedList: (limit: number) => ["unrefined-jots", "all", "list", limit] as const,
  },

  bookmarks: {
    ...spaceList("bookmarks"),
    byId: (id: string | null) => ["bookmark", id] as const,
  },
  references: {
    /// What looking at the target now found, for a File that only points elsewhere.
    check: (id: string) => ["reference-check", id] as const,
  },
  files: {
    ...spaceList("files"),
    /// Nested under `bySpace`, so an import or a trash refreshes the hits too.
    search: (spaceId: string, query: string) => ["files", spaceId, "search", query] as const,
    byIdRoot: ["file"] as const,
    byId: (id: string | undefined) => ["file", id] as const,
    text: (id: string) => ["file-text", id] as const,
    shareBytes: (id: string, path: string | null) => ["file-share-bytes", id, path] as const,
    workbook: (id: string, src: string) => ["workbook", id, src] as const,
    hasPassword: (id: string, src: string) => ["file-has-password", id, src] as const,
    openWithApps: (id: string, path: string | null) => ["open-with-apps", id, path] as const,
    officePdf: ["office-pdf"] as const,
    officePdfOf: (id: string, path: string | null) => ["office-pdf", id, path] as const,
    officeThumbnailOf: (id: string, path: string | null) => ["office-thumbnail", id, path] as const,
    officeConverter: ["office-converter"] as const,
    libreofficeInstallOptions: ["libreoffice-install-options"] as const,
  },
  views: {
    ...spaceList("views"),
    byId: (id: string | undefined) => ["view", id] as const,
    byModule: (spaceId: string, module: string | null) => ["views", spaceId, module] as const,
  },
  recipes: {
    ...spaceList("recipes"),
    byId: (id: string) => ["recipe", id] as const,
    steps: (recipeId: string) => ["recipe-steps", recipeId] as const,
    ingredients: (recipeId: string) => ["recipe-ingredients", recipeId] as const,
    tags: ["recipe-tags"] as const,
  },

  sync: {
    root: ["sync"] as const,
    account: ["sync", "account"] as const,
    providers: (serverUrl: string) => ["sync", "providers", serverUrl] as const,
    sessions: ["sync", "sessions"] as const,
    security: ["sync", "security"] as const,
    signIn: ["sync", "sign-in"] as const,
    sharesByMe: ["sync", "shares", "outgoing"] as const,
    conflicts: ["sync", "conflicts"] as const,
    conflictViews: ["sync", "conflict-views"] as const,
    entityConflicts: (entityId: string, total: number) =>
      ["sync", "conflict-views", entityId, total] as const,
    role: (entityId: string) => ["sync", "role", entityId] as const,
    localData: () => ["sync", "local-data"] as const,
    unsent: () => ["sync", "unsent"] as const,
    missingFiles: () => ["sync", "missing-files"] as const,
  },
  backups: {
    root: ["backups"] as const,
    inFolder: (folder: string | null) => ["backups", folder] as const,
  },
  agentFiles: {
    dir: ["agent-files", "dir"] as const,
    list: ["agent-files", "list"] as const,
    folders: ["agent-files", "folders"] as const,
    file: (name: string) => ["agent-files", "file", name] as const,
  },
  aiApps: ["ai-apps"] as const,
  spellSuggestions: (word: string) => ["spell-suggestions", word] as const,
  localFile: (path: string) => ["local-file", path] as const,
  appVersion: ["app-version"] as const,
  appUpdate: ["app-update"] as const,
  cliInstallStatus: ["cli-install-status"] as const,
};
