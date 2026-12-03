import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  AREAS,
  DATA_AFFECTED,
  type IssueDraft,
  MAX_URL_LENGTH,
  OPERATING_SYSTEMS,
  detectOs,
  issueUrl,
  missingField,
} from "./issue-draft.ts";

const template = (name: string) =>
  readFileSync(resolve(__dirname, "../../../../../.github/ISSUE_TEMPLATE", name), "utf8");

const bug: IssueDraft = {
  kind: "bug",
  title: "Notes do not open",
  body: "Opening a note shows an error.",
  steps: "1. Open Notes",
  dataAffected: "No",
  solution: "",
  alternatives: "",
  areas: [],
  version: "",
  os: "",
  osVersion: "",
  extra: "",
};

const feature: IssueDraft = {
  kind: "feature",
  title: "Dark mode for the calendar",
  body: "The calendar is too bright at night.",
  steps: "",
  dataAffected: null,
  solution: "A darker calendar theme.",
  alternatives: "Lowering the screen brightness.",
  areas: ["Calendar", "Settings"],
  version: "",
  os: "",
  osVersion: "",
  extra: "",
};

function params(url: string) {
  const parsed = new URL(url);
  return { path: parsed.origin + parsed.pathname, query: parsed.searchParams };
}

describe("issueUrl", () => {
  it("opens the bug report form with every answer in its field", () => {
    const { path, query } = params(issueUrl(bug, { version: "1.3.4", os: "macOS" }));
    expect(path).toBe("https://github.com/Daanieeel/nookly/issues/new");
    expect(Object.fromEntries(query)).toEqual({
      template: "bug_report.yml",
      title: "Notes do not open",
      "what-happened": "Opening a note shows an error.",
      steps: "1. Open Notes",
      "data-affected": "No",
      version: "1.3.4",
      os: "macOS",
    });
  });

  it("sends what the person changed in place of what Nookly knows", () => {
    const draft = { ...bug, version: "1.2.0", os: "Windows", osVersion: "11 24H2", extra: "Log" };
    const { query } = params(issueUrl(draft, { version: "1.3.4", os: "macOS" }));
    expect(query.get("version")).toBe("1.2.0");
    expect(query.get("os")).toBe("Windows");
    expect(query.get("os-version")).toBe("11 24H2");
    expect(query.get("extra")).toBe("Log");
  });

  it("opens the feature request form, areas joined for the multiple choice", () => {
    const { query } = params(issueUrl(feature, { version: "1.3.4", os: "macOS" }));
    expect(Object.fromEntries(query)).toEqual({
      template: "feature_request.yml",
      title: "Dark mode for the calendar",
      problem: "The calendar is too bright at night.",
      solution: "A darker calendar theme.",
      alternatives: "Lowering the screen brightness.",
      module: "Calendar, Settings",
    });
  });

  it("leaves out what is empty so GitHub asks for it", () => {
    const { query } = params(issueUrl({ ...bug, dataAffected: null }, { os: "Linux" }));
    expect(query.has("data-affected")).toBe(false);
    expect(query.has("version")).toBe(false);
  });
});

describe("missingField", () => {
  it("asks for what the bug report form requires", () => {
    expect(missingField(bug)).toBeNull();
    expect(missingField({ ...bug, title: "  " })?.field).toBe("title");
    expect(missingField({ ...bug, body: "" })?.field).toBe("body");
    expect(missingField({ ...bug, steps: "" })?.field).toBe("steps");
    expect(missingField({ ...bug, dataAffected: null })?.field).toBe("dataAffected");
  });

  it("asks for what the feature request form requires", () => {
    expect(missingField(feature)).toBeNull();
    expect(missingField({ ...feature, solution: "" })?.field).toBe("solution");
    // Alternatives and areas are optional on GitHub too.
    expect(missingField({ ...feature, alternatives: "", areas: [] })).toBeNull();
  });

  it("refuses text GitHub's link cannot carry, rather than cutting it", () => {
    const long = { ...bug, body: "x".repeat(MAX_URL_LENGTH) };
    expect(missingField(long)?.field).toBe("body");
  });
});

describe("detectOs", () => {
  it("names the system the way the bug report form lists it", () => {
    expect(detectOs("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("macOS");
    expect(detectOs("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("Windows");
    expect(detectOs("Mozilla/5.0 (X11; Linux x86_64)")).toBe("Linux");
  });
});

describe("the GitHub issue forms", () => {
  it("still have the fields and options the dialog fills in", () => {
    const bugForm = template("bug_report.yml");
    for (const id of [
      "what-happened",
      "steps",
      "data-affected",
      "version",
      "os",
      "os-version",
      "extra",
    ]) {
      expect(bugForm).toContain(`id: ${id}`);
    }
    // GitHub cannot fill a dropdown from a link, so these are text fields that name the options.
    expect(bugForm).not.toContain("type: dropdown");
    for (const option of DATA_AFFECTED) expect(bugForm).toContain(option);
    for (const os of OPERATING_SYSTEMS) expect(bugForm).toContain(os);

    const featureForm = template("feature_request.yml");
    expect(featureForm).not.toContain("type: dropdown");
    for (const id of ["problem", "solution", "alternatives", "module", "extra"]) {
      expect(featureForm).toContain(`id: ${id}`);
    }
    for (const area of AREAS) expect(featureForm).toContain(area);
  });
});
