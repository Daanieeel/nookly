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
  IconChevronRight,
  IconDatabase,
  IconDots,
  IconFeather,
  IconFile,
  IconLayoutGrid,
  IconLayoutSidebar,
  IconListNumbers,
  IconMarkdown,
  IconNotes,
  IconRoute,
  IconSettings,
  IconTerminal2,
  type Icon,
} from "#/components/icons.tsx";
import { NewEntityDialog } from "#/components/new-entity-dialog.tsx";
import { useNavStore } from "#/lib/store/nav.ts";
import { useAppVersion } from "#/lib/updater.ts";
import { Button } from "@nookly/ui/components/button";
import { DialogDescription, DialogTitle } from "@nookly/ui/components/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@nookly/ui/components/select";
import { cn } from "@nookly/ui/lib/utils";
import { ChoicePill, TextPill } from "./IssuePills.tsx";
import {
  AREAS,
  DATA_AFFECTED,
  EMPTY_DRAFT,
  type IssueDraft,
  type IssueKind,
  detectOs,
  issueUrl,
  missingField,
} from "./issue-draft.ts";

/// A bug reads red and a feature green, in the picker and in the list.
const KINDS: { kind: IssueKind; label: string; icon: Icon; tone: string }[] = [
  { kind: "bug", label: "Bug report", icon: IconAlertTriangle, tone: "text-destructive" },
  { kind: "feature", label: "Feature request", icon: IconBulb, tone: "text-positive" },
];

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

const TEXT_INPUT =
  "w-full bg-transparent px-4 text-sm outline-none placeholder:text-muted-foreground/60";

/// Report a bug or suggest a feature: a title, a markdown body and the same questions the
/// GitHub issue forms ask. Nothing is sent from here. Continue opens the matching form on
/// GitHub with every answer filled in, and the person submits it there.
export function NewIssueDialog() {
  const open = useNavStore((s) => s.newIssueOpen);
  const setOpen = useNavStore((s) => s.setNewIssueOpen);
  const version = useAppVersion();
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
    const url = issueUrl(draft, { version, os: detectOs(navigator.userAgent) });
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
      <div className="flex items-center gap-2 px-4 pt-4 text-sm text-muted-foreground">
        <Select
          value={draft.kind}
          onValueChange={(value) => {
            const picked = KINDS.find((k) => k.kind === value);
            if (picked) set({ kind: picked.kind });
          }}
        >
          <SelectTrigger className="w-auto" aria-label="Type">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {KINDS.map(({ kind, label, icon: KindIcon, tone }) => (
              <SelectItem key={kind} value={kind}>
                {/* The colour sits on this wrapper, as the primitives take no colour of their own. */}
                <span className={cn("flex items-center gap-2", tone)}>
                  <KindIcon size={16} className="text-current" />
                  {label}
                </span>
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <IconChevronRight size={14} />
        <span className="text-foreground">
          <DialogTitle className="text-sm font-normal">New GitHub issue</DialogTitle>
        </span>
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
              selected={draft.dataAffected ? [draft.dataAffected] : []}
              onChange={([dataAffected]) => set({ dataAffected: dataAffected ?? null })}
              invalid={shown?.field === "dataAffected"}
            />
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
