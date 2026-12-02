import type { Locale } from "@/lib/i18n";

/// What the rest of the landing page's pictures show: the command line and the synced devices.
/// The app's own pages take their sample data from `stage.ts`.
const en = {
  terminal: {
    prompt: "~/nookly",
    lines: [
      { kind: "cmd", text: "nookly cli moodle_assignment list --course 4211" },
      { kind: "out", text: '[{ "name": "Sheet 6 (Series)", "dueDate": 1795474740 }]' },
      {
        kind: "cmd",
        text: 'nookly cli assignment create --space $STUDIES --title "Sheet 6 (Series)" --field courseId=CRS-2 --field dueDate=2026-11-23',
      },
      {
        kind: "out",
        text: '{ "key": "ASG-26", "status": "not_started", "dueDate": "2026-11-23" }',
      },
      { kind: "note", text: "✓ Added to Calculus, due Monday" },
    ],
  },
  devices: { server: "sync.nookly.work" },
};

const de: typeof en = {
  terminal: {
    prompt: "~/nookly",
    lines: [
      { kind: "cmd", text: "nookly cli moodle_assignment list --course 4211" },
      { kind: "out", text: '[{ "name": "Blatt 6 (Reihen)", "dueDate": 1795474740 }]' },
      {
        kind: "cmd",
        text: 'nookly cli assignment create --space $STUDIUM --title "Blatt 6 (Reihen)" --field courseId=CRS-2 --field dueDate=2026-11-23',
      },
      {
        kind: "out",
        text: '{ "key": "ASG-26", "status": "not_started", "dueDate": "2026-11-23" }',
      },
      { kind: "note", text: "✓ In Analysis angelegt, fällig Montag" },
    ],
  },
  devices: { server: "sync.nookly.work" },
};

export type Samples = typeof en;

export function samples(locale: Locale): Samples {
  return locale === "de" ? de : en;
}
