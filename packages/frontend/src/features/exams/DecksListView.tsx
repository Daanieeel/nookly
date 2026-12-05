import { PageHeader, PageHeaderActions, PageHeaderTitle } from "#/components/page-header.tsx";
import { qk } from "#/lib/query-keys.ts";
import {
  IconCalendarStats,
  IconCards,
  IconFileImport,
  IconPlayerPlayFilled,
  IconPlus,
} from "#/components/icons.tsx";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSpaceExams } from "#/features/courses/course-queries.ts";
import { differenceInCalendarDays, parseISO } from "date-fns";
import { motion, useReducedMotion } from "motion/react";
import { useCallback, useEffect, useRef, useState } from "react";
import { FieldError, StatusIcon, statusOf } from "#/components/action-feedback.tsx";
import { contextTarget, entityTarget } from "#/components/context-menu/registry.ts";
import { EmptyState } from "#/components/empty-state.tsx";
import { NoMatchesNotice } from "#/components/module-view-header.tsx";
import { Button } from "@nookly/ui/components/button";
import { Kbd } from "#/components/kbd.tsx";
import { ShortcutKbd } from "#/components/shortcut-kbd.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "@nookly/ui/components/tooltip";
import { useCreateShortcut } from "#/hooks/use-create-shortcut.ts";
import { createDeck, listDeckSummaries } from "#/lib/api/decks.ts";
import {
  type ActiveFilter,
  type FilterField,
  FilterMenu,
  applyFilters,
} from "#/components/filter-menu.tsx";
import { ENTITY_FILTER_FIELDS, entityFilterValue } from "#/features/tasks/shared-view-defs.tsx";
import type { DeckSummary, Exam } from "#/lib/api/types.ts";
import { displayTitle } from "#/lib/entity-title.ts";
import { useNavStore } from "#/lib/store/nav.ts";
import { cn } from "@nookly/ui/lib/utils";
import { formatInterval, requestStudy, studyCount } from "./deck/deck-data";
import { DeckStack, STATE_TONE } from "./deck/index-card";

/// The Exam filter's value for a deck that prepares for none.
const NO_EXAM = "none";

/// Every deck as a pile on the desk. Decks with cards to study come first, the
/// ones prepping for the nearest exam leading; caught up decks follow by name.
export function DecksListView({ spaceId }: { spaceId: string }) {
  const [creating, setCreating] = useState(false);
  const { data: decks = [], isPending } = useQuery({
    queryKey: qk.decks.summariesBySpace(spaceId),
    queryFn: () => listDeckSummaries(spaceId),
  });
  const { data: exams = [] } = useSpaceExams(spaceId);
  const examOf = new Map(exams.map((e) => [e.entity.id, e]));

  const startCreate = useCallback(() => setCreating(true), []);
  useCreateShortcut(startCreate);

  const [filters, setFilters] = useState<ActiveFilter[]>([]);
  const usedExams = exams.filter((e) => decks.some((d) => d.examId === e.entity.id));
  const filterFields: FilterField[] = [
    {
      id: "exam",
      label: "Exam",
      icon: IconCalendarStats,
      options: [
        ...usedExams.map((e) => ({ value: e.entity.id, label: displayTitle(e.entity) })),
        { value: NO_EXAM, label: "No exam" },
      ],
    },
    {
      id: "study",
      label: "Cards to study",
      icon: IconCards,
      options: [
        { value: "ready", label: "Ready to study" },
        { value: "done", label: "All caught up" },
      ],
    },
    ...ENTITY_FILTER_FIELDS,
  ];
  const shown = applyFilters(
    decks,
    filters,
    (deck, fieldId) =>
      entityFilterValue(deck.entity, fieldId) ??
      (fieldId === "study"
        ? studyCount(deck.stats) > 0
          ? "ready"
          : "done"
        : (deck.examId ?? NO_EXAM)),
  );

  const examDate = (deck: DeckSummary) =>
    (deck.examId && examOf.get(deck.examId)?.examDate) || "9999-12-31";
  const ready = shown
    .filter((d) => studyCount(d.stats) > 0)
    .sort(
      (a, b) => examDate(a).localeCompare(examDate(b)) || studyCount(b.stats) - studyCount(a.stats),
    );
  const caughtUp = shown
    .filter((d) => studyCount(d.stats) === 0)
    .sort((a, b) => displayTitle(a.entity).localeCompare(displayTitle(b.entity)));

  return (
    <div
      className="flex h-full min-h-0 flex-col"
      {...contextTarget("module-view", { spaceId, createLabel: "New Deck", create: startCreate })}
    >
      <PageHeader>
        <PageHeaderTitle icon={IconCards}>Decks</PageHeaderTitle>
        <PageHeaderActions>
          <div className="min-w-0 flex-1">
            <FilterMenu fields={filterFields} filters={filters} onFiltersChange={setFilters} />
          </div>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="secondary"
                size="sm"
                className="gap-1.5"
                onClick={() => useNavStore.getState().setImportOpen(true)}
              >
                <IconFileImport />
                Import
              </Button>
            </TooltipTrigger>
            <TooltipContent>Import a deck from Anki or a Nookly file</TooltipContent>
          </Tooltip>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button variant="default" size="sm" className="gap-1.5" onClick={startCreate}>
                <IconPlus />
                New deck
              </Button>
            </TooltipTrigger>
            <TooltipContent className="flex items-center gap-2">
              Create a deck <ShortcutKbd name="create" />
            </TooltipContent>
          </Tooltip>
        </PageHeaderActions>
      </PageHeader>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="flex w-full flex-col gap-8 p-6">
          {!isPending && decks.length === 0 && !creating ? (
            <EmptyState
              icon={IconCards}
              title="No decks yet"
              description="Press C to add one. Name it, then start writing cards."
              action={{ label: "New deck", onClick: startCreate }}
            />
          ) : shown.length === 0 && !creating ? (
            <NoMatchesNotice text="No decks match these filters." onClear={() => setFilters([])} />
          ) : (
            <>
              <DeckSection label="Ready to study" decks={ready} examOf={examOf}>
                {creating && <NewDeckTile spaceId={spaceId} onDone={() => setCreating(false)} />}
              </DeckSection>
              <DeckSection label="All caught up" decks={caughtUp} examOf={examOf} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DeckSection({
  label,
  decks,
  examOf,
  children,
}: {
  label: string;
  decks: DeckSummary[];
  examOf: Map<string, Exam>;
  children?: React.ReactNode;
}) {
  if (decks.length === 0 && !children) return null;
  return (
    <section aria-label={label} className="flex flex-col gap-3">
      <h2 className="flex items-baseline gap-2 text-xs font-medium text-muted-foreground">
        {label}
        <span className="font-normal tabular-nums">{decks.length}</span>
      </h2>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(15rem,1fr))] gap-3">
        {children}
        {decks.map((deck) => (
          <DeckTile
            key={deck.entity.id}
            deck={deck}
            exam={deck.examId ? examOf.get(deck.examId) : undefined}
          />
        ))}
      </div>
    </section>
  );
}

function DeckTile({ deck, exam }: { deck: DeckSummary; exam: Exam | undefined }) {
  const openEntity = useNavStore((s) => s.openEntity);
  const { entity, stats } = deck;
  const toStudy = studyCount(stats);
  const open = () => openEntity(entity.id, entity.spaceId);
  return (
    <div data-glass-group="" className="group relative" {...entityTarget(entity)}>
      <button
        type="button"
        onClick={open}
        aria-label={`Open ${displayTitle(entity)}`}
        className="flex w-full flex-col gap-3 rounded-lg border border-border bg-card p-4 text-left transition-colors outline-none hover:bg-accent/40 focus-ring"
      >
        <div className="flex items-start justify-between gap-3">
          <DeckStack count={stats.total} size="sm" className="mt-1" />
          {toStudy === 0 && (
            <span className="text-xs text-muted-foreground">
              {stats.nextDueAt ? `next in ${formatInterval(stats.nextDueAt)}` : "No cards due"}
            </span>
          )}
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <span className="truncate text-sm font-medium">{displayTitle(entity)}</span>
          {exam && <ExamLine exam={exam} />}
        </div>
        <DeckCounts stats={stats} />
      </button>
      {toStudy > 0 && (
        <span className="absolute top-3 right-3">
          <StudyButton deck={deck} />
        </span>
      )}
    </div>
  );
}

/// The new, learning and due card counts, in the Anki colors.
export function DeckCounts({ stats }: { stats: DeckSummary["stats"] }) {
  const counts = [
    { group: "new", value: stats.new, label: "new" },
    { group: "learning", value: stats.learning, label: "learning" },
    { group: "review", value: stats.due, label: "due" },
  ] as const;
  return (
    <div className="flex flex-nowrap items-center gap-3 text-xs tabular-nums whitespace-nowrap">
      {counts.map((c) => (
        <span
          key={c.group}
          className={cn(
            "flex items-center gap-1",
            c.value > 0 ? STATE_TONE[c.group] : "text-muted-foreground/60",
          )}
        >
          <span className="font-medium">{c.value}</span>
          {/* Bare numbers where a container is too narrow for the words, still read aloud. */}
          <span className="text-muted-foreground @max-[13rem]:sr-only">{c.label}</span>
        </span>
      ))}
    </div>
  );
}

/// Opens the deck straight into a study session.
export function StudyButton({ deck, className }: { deck: DeckSummary; className?: string }) {
  const openEntity = useNavStore((s) => s.openEntity);
  const { entity } = deck;
  const toStudy = studyCount(deck.stats);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          size="sm"
          className={className}
          aria-label={`Study ${toStudy} cards of ${displayTitle(entity)}`}
          onClick={() => {
            requestStudy(entity.id);
            openEntity(entity.id, entity.spaceId);
          }}
        >
          <IconPlayerPlayFilled />
          {toStudy}
        </Button>
      </TooltipTrigger>
      <TooltipContent>Study Now</TooltipContent>
    </Tooltip>
  );
}

/// The Exam a deck prepares for, with how close it is.
export function ExamLine({ exam }: { exam: Exam }) {
  const days = exam.examDate ? differenceInCalendarDays(parseISO(exam.examDate), new Date()) : null;
  const when =
    days === null || days < 0
      ? null
      : days === 0
        ? "today"
        : days === 1
          ? "tomorrow"
          : `in ${days} days`;
  return (
    <span className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground">
      <IconCalendarStats size={12} className="shrink-0" />
      <span className="truncate">{displayTitle(exam.entity)}</span>
      {when && (
        <span className={cn("shrink-0", days !== null && days <= 7 && "text-caution")}>{when}</span>
      )}
    </span>
  );
}

/// A blank deck in the grid, named in place. Enter creates it and opens it onto
/// the writing desk; Escape puts it away.
function NewDeckTile({ spaceId, onDone }: { spaceId: string; onDone: () => void }) {
  const queryClient = useQueryClient();
  const openEntity = useNavStore((s) => s.openEntity);
  const reduceMotion = useReducedMotion();
  const [title, setTitle] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => inputRef.current?.focus(), []);

  const create = useMutation({
    mutationFn: () => createDeck(spaceId, title.trim(), null),
    onSuccess: async (deck) => {
      await queryClient.invalidateQueries({ queryKey: qk.decks.summariesBySpace(spaceId) });
      onDone();
      openEntity(deck.id, spaceId);
    },
  });

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      className={cn(
        "flex flex-col gap-3 rounded-lg border border-dashed bg-card p-4",
        create.isError ? "border-destructive" : "border-border",
      )}
    >
      <div className="flex items-center justify-between">
        <DeckStack count={0} size="sm" className="mt-1" />
        <StatusIcon status={statusOf(create)} idle={null} />
      </div>
      <input
        ref={inputRef}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") onDone();
          if (e.key === "Enter" && title.trim() && !create.isPending) {
            e.preventDefault();
            create.mutate();
          }
        }}
        onBlur={() => !title.trim() && onDone()}
        placeholder="Deck name"
        aria-label="New deck name"
        aria-invalid={create.isError || undefined}
        className="min-w-0 bg-transparent text-sm font-medium outline-none placeholder:text-muted-foreground/60"
      />
      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Kbd>Enter</Kbd> to create, then write its cards
      </span>
      <FieldError message={create.isError && "Couldn't create the deck, press Enter to retry"} />
    </motion.div>
  );
}
