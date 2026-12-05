import { AppleLogoIcon, type GlassIcon, LinuxIcon, WindowsIcon } from "@nookly/glass-icons";
import { useQuery } from "@tanstack/react-query";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useRef, useState } from "react";
import { FieldError } from "#/components/action-feedback.tsx";
import {
  IconAlertTriangle,
  IconBrandGithub,
  IconBookmark,
  IconBulb,
  IconCalendar,
  IconCards,
  IconChecklist,
  IconCircleCheck,
  IconDeviceDesktop,
  IconDatabase,
  IconDots,
  IconFeather,
  IconFile,
  IconLayoutGrid,
  IconInfoCircle,
  IconLayoutSidebar,
  IconListNumbers,
  IconMarkdown,
  IconNotes,
  IconPaperclip,
  IconRoute,
  IconSettings,
  IconTag,
  IconTerminal2,
  type Icon,
} from "#/components/icons.tsx";
import { NewEntityDialog } from "#/components/new-entity-dialog.tsx";
import { systemInfo } from "#/lib/api/system-info.ts";
import { qk } from "#/lib/query-keys.ts";
import { useIsDark } from "#/lib/theme.ts";
import { useNavStore } from "#/lib/store/nav.ts";
import { useAppVersion } from "#/lib/updater.ts";
import { Button } from "@nookly/ui/components/button";
import { DialogDescription, DialogTitle } from "@nookly/ui/components/dialog";
import { cn } from "@nookly/ui/lib/utils";
import { ChoicePill, InfoPill, TextPill } from "./IssuePills.tsx";
import {
  AREAS,
  DATA_AFFECTED,
  EMPTY_DRAFT,
  type IssueDraft,
  type IssueKind,
  detectOs,
  issueUrl,
  missingField,
} from "@nookly/shared/issue-draft";

/// The type chip: a bug reads red and a feature green.
const KIND_LABELS = { bug: "Bug report", feature: "Feature request" } satisfies Record<
  IssueKind,
  string
>;
const KIND_OPTIONS = [KIND_LABELS.bug, KIND_LABELS.feature];
const KIND_ICONS = {
  [KIND_LABELS.bug]: IconAlertTriangle,
  [KIND_LABELS.feature]: IconBulb,
};
const KIND_TONES = {
  [KIND_LABELS.bug]: "text-destructive",
  [KIND_LABELS.feature]: "text-positive",
};

/// What "data affected" looks like: no harm reads green, harm red, unknown amber.
const DATA_ICONS = {
  No: IconCircleCheck,
  Yes: IconAlertTriangle,
  "Not sure": IconInfoCircle,
};
const DATA_TONES = { No: "text-positive", Yes: "text-destructive", "Not sure": "text-caution" };
const DATA_PILL_LABELS = {
  No: "No data affected",
  Yes: "Data affected",
  "Not sure": "Data affected?",
};

/// The icons the app gives the same things elsewhere: a module's icon for its area.
const AREA_ICONS = {
  Bookmarks: IconBookmark,
  Calendar: IconCalendar,
  CLI: IconTerminal2,
  "Exams and decks": IconCards,
  Files: IconFile,
  Jots: IconFeather,
  "Markdown editor": IconMarkdown,
  "Navigation and UI": IconLayoutSidebar,
  Notes: IconNotes,
  Settings: IconSettings,
  Tasks: IconChecklist,
  Other: IconDots,
} satisfies Record<(typeof AREAS)[number], Icon>;

const SYSTEM_LOGOS = new Map<string, GlassIcon>([
  ["macOS", AppleLogoIcon],
  ["Windows", WindowsIcon],
  ["Linux", LinuxIcon],
]);

/// The detected system's own logo in its brand colours.
function SystemLogo({ os }: { os: string }) {
  const dark = useIsDark();
  const Logo = SYSTEM_LOGOS.get(os);
  if (!Logo) return <IconDeviceDesktop size={14} className="shrink-0" />;
  return (
    <Logo
      size={14}
      theme={dark ? "dark" : "light"}
      tone="brand"
      effects={false}
      className="shrink-0"
    />
  );
}

const TEXT_INPUT =
  "w-full bg-transparent px-4 text-sm outline-none placeholder:text-muted-foreground/60";

/// Report a bug or suggest a feature: a title, a markdown body and the same questions the
/// GitHub issue forms ask. Nothing is sent from here. Continue opens the matching form on
/// GitHub with every answer filled in, and the person submits it there.
export function NewIssueDialog() {
  const open = useNavStore((s) => s.newIssueOpen);
  const setOpen = useNavStore((s) => s.setNewIssueOpen);
  const version = useAppVersion();
  const { data: detected } = useQuery({
    queryKey: qk.systemInfo,
    queryFn: systemInfo,
    staleTime: Infinity,
    retry: false,
  });
  // The webview's own guess stands in until the system has answered, or when it cannot.
  const system = detected ?? { os: detectOs(navigator.userAgent), osVersion: null };
  const titleRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<IssueDraft>(EMPTY_DRAFT);
  const [attempted, setAttempted] = useState(false);
  const [failed, setFailed] = useState(false);

  const bug = draft.kind === "bug";
  const missing = missingField(draft);
  const shown = attempted ? missing : null;
  const set = (change: Partial<IssueDraft>) => {
    setDraft((current) => ({ ...current, ...change }));
    setFailed(false);
  };

  function handleOpenChange(next: boolean) {
    setOpen(next);
    if (!next) {
      setDraft(EMPTY_DRAFT);
      setAttempted(false);
      setFailed(false);
    }
  }

  function submit() {
    setAttempted(true);
    if (missing) return;
    const url = issueUrl(draft, { version, os: system.os, osVersion: system.osVersion });
    openUrl(url).then(
      () => handleOpenChange(false),
      () => setFailed(true),
    );
  }

  return (
    <NewEntityDialog
      open={open}
      onOpenChange={handleOpenChange}
      titleRef={titleRef}
      onSubmit={submit}
    >
      <div className="px-4 pt-4 pr-12">
        <DialogTitle className="flex items-center gap-2 text-sm font-medium">
          <IconBrandGithub size={16} className="text-muted-foreground" />
          New GitHub issue
        </DialogTitle>
        <DialogDescription className="sr-only">
          Write what you found or what you would like, then continue on GitHub to send it.
        </DialogDescription>
      </div>

      <input
        ref={titleRef}
        value={draft.title}
        onChange={(e) => set({ title: e.target.value })}
        placeholder="Issue title"
        aria-label="Issue title"
        aria-invalid={shown?.field === "title" || undefined}
        className={cn(TEXT_INPUT, "pt-4 pb-3 text-lg font-medium")}
      />

      <div className="max-h-64 min-h-18 overflow-y-auto pb-3">
        <textarea
          value={draft.body}
          onChange={(e) => set({ body: e.target.value })}
          placeholder={
            bug
              ? "What happened, and what did you expect? Markdown works."
              : "What are you trying to do, and what gets in the way? Markdown works."
          }
          aria-label={bug ? "What happened" : "Problem"}
          aria-invalid={shown?.field === "body" || undefined}
          className={cn(TEXT_INPUT, "field-sizing-content min-h-18 resize-none py-0")}
        />
      </div>

      <div className="flex flex-wrap items-center gap-1.5 px-4 pb-4">
        <ChoicePill
          icon={<IconAlertTriangle size={14} className="shrink-0" />}
          label="Type"
          options={KIND_OPTIONS}
          selected={[KIND_LABELS[draft.kind]]}
          onChange={([picked]) => {
            if (picked) set({ kind: picked === KIND_LABELS.feature ? "feature" : "bug" });
          }}
          icons={KIND_ICONS}
          tones={KIND_TONES}
        />
        {bug ? (
          <>
            <TextPill
              icon={<IconListNumbers size={14} className="shrink-0" />}
              label="Steps to reproduce"
              placeholder={"1. Open the Notes module\n2. Create a new note\n3. See the problem"}
              value={draft.steps}
              onChange={(steps) => set({ steps })}
              invalid={shown?.field === "steps"}
            />
            <ChoicePill
              icon={<IconDatabase size={14} className="shrink-0" />}
              label="Data affected"
              options={DATA_AFFECTED}
              icons={DATA_ICONS}
              tones={DATA_TONES}
              pillLabels={DATA_PILL_LABELS}
              selected={draft.dataAffected ? [draft.dataAffected] : []}
              onChange={([dataAffected]) => set({ dataAffected: dataAffected ?? null })}
              invalid={shown?.field === "dataAffected"}
            />
            <TextPill
              icon={<IconPaperclip size={14} className="shrink-0" />}
              label="Logs or other context"
              placeholder="Paste any relevant output or other context."
              value={draft.extra}
              onChange={(extra) => set({ extra })}
            />
            {/* A line break: what Nookly found out by itself wraps onto the next line. */}
            <div className="h-0 basis-full" />
            <InfoPill
              icon={<IconTag size={14} className="shrink-0" />}
              label={`Nookly ${version ?? ""}`.trim()}
            />
            <InfoPill icon={<SystemLogo os={system.os} />} label={system.osVersion ?? system.os} />
          </>
        ) : (
          <>
            <TextPill
              icon={<IconBulb size={14} className="shrink-0" />}
              label="Proposed solution"
              placeholder="How would you like it to work?"
              value={draft.solution}
              onChange={(solution) => set({ solution })}
              invalid={shown?.field === "solution"}
            />
            <TextPill
              icon={<IconRoute size={14} className="shrink-0" />}
              label="Alternatives"
              placeholder="Other approaches or workarounds you have tried."
              value={draft.alternatives}
              onChange={(alternatives) => set({ alternatives })}
            />
            <ChoicePill
              icon={<IconLayoutGrid size={14} className="shrink-0" />}
              label="Area"
              options={AREAS}
              icons={AREA_ICONS}
              searchable
              selected={draft.areas}
              onChange={(areas) => set({ areas })}
              multiple
            />
          </>
        )}
      </div>

      <div className="flex items-center gap-3 border-t border-border px-4 py-3">
        <div className="mr-auto">
          <FieldError
            message={(shown && shown.message) || (failed && "Couldn't open GitHub, try again")}
          />
        </div>
        <span className="text-xs text-muted-foreground">Opens on GitHub to review</span>
        <Button type="submit" size="sm">
          <IconBrandGithub size={14} />
          Continue on GitHub
        </Button>
      </div>
    </NewEntityDialog>
  );
}
