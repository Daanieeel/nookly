const ISSUES_NEW_URL = "https://github.com/Daanieeel/nookly/issues/new";

/// GitHub refuses a link much longer than this, so a longer report cannot be handed over.
export const MAX_URL_LENGTH = 7500;

export type IssueKind = "bug" | "feature";

/// The options of the bug report form's "Was any of your data lost" question
/// (`.github/ISSUE_TEMPLATE/bug_report.yml`).
export const DATA_AFFECTED = ["No", "Yes", "Not sure"] as const;

/// The options of the feature request form's "Area" question
/// (`.github/ISSUE_TEMPLATE/feature_request.yml`).
export const AREAS = [
  "Bookmarks",
  "Calendar",
  "CLI",
  "Exams and decks",
  "Files",
  "Jots",
  "Markdown editor",
  "Navigation and UI",
  "Notes",
  "Settings",
  "Tasks",
  "Other",
] as const;

/// What the person typed. `body` is "What happened" on a bug and "Problem" on a feature.
export interface IssueDraft {
  kind: IssueKind;
  title: string;
  body: string;
  steps: string;
  dataAffected: string | null;
  solution: string;
  alternatives: string;
  areas: string[];
  /// Left empty, the version and system Nookly runs on are used.
  version: string;
  os: string;
  osVersion: string;
  /// "Screenshots, logs or other context" on a bug, "Additional context" on a feature.
  extra: string;
}

export const OPERATING_SYSTEMS = ["macOS", "Windows", "Linux"] as const;

export const EMPTY_DRAFT: IssueDraft = {
  kind: "bug",
  title: "",
  body: "",
  steps: "",
  dataAffected: null,
  solution: "",
  alternatives: "",
  areas: [],
  version: "",
  os: "",
  osVersion: "",
  extra: "",
};

/// What Nookly already knows, so the person does not have to look it up.
export interface IssueContext {
  version?: string;
  os: string;
}

export type IssueField = "title" | "body" | "steps" | "dataAffected" | "solution";

/// The system as the bug report form names it.
export function detectOs(userAgent: string): string {
  if (userAgent.includes("Mac")) return "macOS";
  if (userAgent.includes("Windows")) return "Windows";
  return "Linux";
}

/// A new GitHub issue on the matching issue form, every answer in its field. The person
/// reads it there and submits it themselves.
export function issueUrl(draft: IssueDraft, context: IssueContext): string {
  const fields: Record<string, string | undefined> =
    draft.kind === "bug"
      ? {
          template: "bug_report.yml",
          title: draft.title.trim(),
          "what-happened": draft.body.trim(),
          steps: draft.steps.trim(),
          "data-affected": draft.dataAffected ?? undefined,
          version: draft.version.trim() || context.version,
          os: draft.os || context.os,
          "os-version": draft.osVersion.trim(),
          extra: draft.extra.trim(),
        }
      : {
          template: "feature_request.yml",
          title: draft.title.trim(),
          problem: draft.body.trim(),
          solution: draft.solution.trim(),
          alternatives: draft.alternatives.trim(),
          module: draft.areas.join(", "),
          extra: draft.extra.trim(),
        };
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(fields)) {
    if (value) query.set(name, value);
  }
  return `${ISSUES_NEW_URL}?${query.toString()}`;
}

/// The first answer the issue form requires that is still missing, or null when the draft
/// can be handed over.
export function missingField(draft: IssueDraft): { field: IssueField; message: string } | null {
  const bug = draft.kind === "bug";
  if (!draft.title.trim()) return { field: "title", message: "Add a title" };
  if (!draft.body.trim()) {
    return { field: "body", message: bug ? "Describe what happened" : "Describe the problem" };
  }
  if (bug && !draft.steps.trim()) return { field: "steps", message: "Add the steps to reproduce" };
  if (bug && !draft.dataAffected) {
    return { field: "dataAffected", message: "Say if any data was affected" };
  }
  if (!bug && !draft.solution.trim()) return { field: "solution", message: "Describe your idea" };
  if (issueUrl(draft, { os: "macOS", version: "0.0.0" }).length > MAX_URL_LENGTH) {
    return { field: "body", message: "Too long to send to GitHub, shorten it" };
  }
  return null;
}
