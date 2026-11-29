import { qk } from "#/lib/query-keys.ts";
import { IconNotes, IconPin, IconPlus } from "#/components/icons.tsx";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  type ColumnDef,
  functionalUpdate,
  type SortingState,
  type Updater,
  useTable,
} from "@tanstack/react-table";
import { useEffect, useMemo, useState } from "react";
import { StatusButtonContent, statusOf } from "#/components/action-feedback.tsx";
import { contextTarget } from "#/components/context-menu/registry.ts";
import type { DataTableGroup } from "#/components/data-table/data-table.tsx";
import {} from "#/components/data-table/data-table-column-header.tsx";
import { EmptyState } from "#/components/empty-state.tsx";
import { EntityIcon } from "#/components/entity-icon.tsx";
import { type ActiveFilter } from "#/components/filter-menu.tsx";
import { ScrollingListPage } from "#/components/scrolling-list-page.tsx";
import { useQuickFilters } from "#/lib/quick-filters.ts";
import { NoMatchesNotice } from "#/components/module-view-header.tsx";
import { Button } from "@nookly/ui/components/button";
import {} from "@nookly/ui/components/input";
import { listLabels } from "#/lib/api/labels.ts";
import { createNote, listNoteSummaries } from "#/lib/api/notes.ts";
import type { Label, PageSummary } from "#/lib/api/types.ts";
import { displayTitle } from "#/lib/entity-title.ts";
import {} from "#/lib/relative-time.ts";
import {} from "#/lib/entity-key.ts";
import { STORAGE_KEYS } from "#/lib/storage-keys.ts";
import { useNavStore } from "#/lib/store/nav.ts";
import { type DataTableFeatures, dataTableFeatures } from "#/lib/table-features.ts";
import {
  editedColumn,
  labelsColumn,
  ListFilterToolbar,
  PageSummaryTable,
  matchesQuery,
  readStoredSorting,
  titleColumn,
  writeStoredSorting,
} from "./list-table-shared";
import { keyColumn } from "./key-column";
import { noteFilterFields, passesNoteFilters } from "./note-filters";
import { type NoteGroupBy, NOTE_GROUP_BYS } from "@nookly/shared/note-groups";
import { groupNotes, noteGroupId, PINNED_GROUP } from "./note-groups";
import { ContinueStrip, GroupedNotes } from "./NotesBrowse";
import {
  NOTES_LAYOUTS,
  NOTE_PROPERTIES,
  NotesDisplayMenu,
  type NoteProperty,
  type NotesDisplay,
  type NotesLayout,
} from "./NotesDisplayMenu";
import { notePreviewText } from "./note-preview";
import {} from "#/lib/datetime.ts";
import { preferences } from "#/lib/preferences.ts";
import { useCreateShortcut } from "#/hooks/use-create-shortcut.ts";

function courseFilter(courseId: string | undefined): ActiveFilter[] {
  return courseId ? [{ fieldId: "course", operator: "is", values: [courseId] }] : [];
}

const readLayout = (): NotesLayout => {
  const stored = preferences.get(STORAGE_KEYS.notesLayout);
  return NOTES_LAYOUTS.find((layout) => layout === stored) ?? "cards";
};

/// The properties left out, as saved; anything that is not a property is dropped.
const readHidden = (): NoteProperty[] => {
  try {
    const stored: unknown = JSON.parse(preferences.get(STORAGE_KEYS.notesHidden) ?? "[]");
    return NOTE_PROPERTIES.map((p) => p.id).filter(
      (id) => Array.isArray(stored) && stored.includes(id),
    );
  } catch {
    return [];
  }
};

const readGroupBy = (): NoteGroupBy => {
  const stored = preferences.get(STORAGE_KEYS.notesGroupBy);
  return NOTE_GROUP_BYS.find((g) => g.id === stored)?.id ?? "course";
};

const readDisplay = (): NotesDisplay => ({
  layout: readLayout(),
  groupBy: readGroupBy(),
  hidden: readHidden(),
  showContinue: preferences.get(STORAGE_KEYS.notesContinue) !== "off",
});

export interface NoteRow {
  summary: PageSummary;
  title: string;
  preview: string;
  labels: Label[];
}

/// The table rows of Notes, each with its title, preview and the labels it carries.
export function toNoteRows(summaries: PageSummary[], spaceLabels: Label[]): NoteRow[] {
  const labelsById = new Map(spaceLabels.map((l) => [l.id, l]));
  return summaries.map((summary) => ({
    summary,
    title: displayTitle(summary.entity),
    preview: notePreviewText(summary.preview, summary.entity.title),
    labels: summary.labelIds.flatMap((id) => labelsById.get(id) ?? []),
  }));
}

const readSorting = () => readStoredSorting(STORAGE_KEYS.notesSort);
const writeSorting = (sorting: SortingState) => writeStoredSorting(STORAGE_KEYS.notesSort, sorting);

export const noteColumns: ColumnDef<DataTableFeatures, NoteRow>[] = [
  keyColumn<NoteRow>(),
  titleColumn<NoteRow>(TitleCell),
  {
    id: "preview",
    accessorFn: (row) => row.preview,
    header: "Preview",
    cell: ({ row }) =>
      row.original.preview ? (
        <span className="block truncate text-muted-foreground">{row.original.preview}</span>
      ) : (
        <span className="text-muted-foreground/60 italic">Nothing written yet</span>
      ),
    enableSorting: false,
    meta: { label: "Preview", width: "fill", hideBelow: "md" },
  },
  labelsColumn<NoteRow>(),
  editedColumn<NoteRow>(),
];

/// Notes as a data table (docs/skills/data-tables.md, client mode): every Note of this
/// Space is already in memory, so search, sorting and filtering all run locally.
/// Global cross Space search stays in Cmd+K.
export function NotesListView({
  spaceId,
  filterCourseId,
}: {
  spaceId: string;
  /// A Course page's "Show more" lands here with this, applied as a regular Course filter.
  filterCourseId?: string;
}) {
  const queryClient = useQueryClient();
  const openEntity = useNavStore((s) => s.openEntity);
  const [query, setQuery] = useState("");
  const [filters, setFilters] = useState<ActiveFilter[]>(() => courseFilter(filterCourseId));
  useEffect(() => setFilters(courseFilter(filterCourseId)), [filterCourseId]);
  const quick = useQuickFilters(`${STORAGE_KEYS.notesQuickFilters}:${spaceId}`);
  const [sorting, setSorting] = useState<SortingState>(readSorting);
  const [display, setDisplay] = useState<NotesDisplay>(readDisplay);
  const { layout } = display;

  // Nested under ["entities", spaceId] so every rename/pin/trash invalidation refreshes it.
  const { data: summaries = [], isPending } = useQuery({
    queryKey: qk.entities.noteSummaries(spaceId),
    queryFn: () => listNoteSummaries(spaceId),
  });
  const { data: spaceLabels = [] } = useQuery({
    queryKey: qk.labels.bySpace(spaceId),
    queryFn: () => listLabels(spaceId),
  });

  const create = useMutation({
    // Empty title so the canvas opens with the title field focused and ready to type.
    mutationFn: () => createNote(spaceId, ""),
    onSuccess: (entity) => {
      queryClient.invalidateQueries({ queryKey: qk.entities.bySpace(spaceId) });
      openEntity(entity.id, spaceId);
    },
  });
  const createStatus = statusOf(create);
  const startNote = () => !create.isPending && create.mutate();
  useCreateShortcut(startNote);

  const rows = useMemo(() => toNoteRows(summaries, spaceLabels), [summaries, spaceLabels]);

  const filterFields = useMemo(() => noteFilterFields(rows, spaceLabels), [rows, spaceLabels]);

  // Time windows ("Past 7 days") are measured from the latest load, not every render.
  const now = useMemo(() => Date.now(), [summaries]);
  const needle = query.trim().toLowerCase();
  const data = useMemo(
    () => rows.filter((r) => matchesQuery(r, needle, query) && passesNoteFilters(r, filters, now)),
    [rows, needle, filters, now],
  );

  const onSortingChange = (updater: Updater<SortingState>) => {
    const next = functionalUpdate(updater, sorting);
    setSorting(next);
    writeSorting(next);
  };

  const shownColumns = useMemo(
    () => noteColumns.filter((column) => !display.hidden.some((id) => id === column.id)),
    [display.hidden],
  );
  const table = useTable({
    features: dataTableFeatures,
    columns: shownColumns,
    data,
    getRowId: (row) => row.summary.entity.id,
    state: { sorting },
    onSortingChange,
    enableMultiSort: false,
  });

  // The table takes the same groups as the cards.
  const noteGroups = groupNotes(data, display.groupBy);
  const groups: DataTableGroup<NoteRow>[] | undefined =
    noteGroups.length > 1 || noteGroups[0]?.id === PINNED_GROUP
      ? noteGroups.map((g) => ({
          id: g.id,
          label:
            g.id === PINNED_GROUP ? (
              <span className="flex items-center gap-1.5">
                <IconPin size={12} />
                Pinned
              </span>
            ) : (
              g.name
            ),
          match: (r) => noteGroupId(r, display.groupBy) === g.id,
        }))
      : undefined;
  const browsing = !needle && filters.length === 0;

  if (!isPending && rows.length === 0) {
    return (
      <div
        className="flex w-full flex-col gap-4 p-6"
        {...contextTarget("module-view", { spaceId, createLabel: "New Note", create: startNote })}
      >
        <h1 className="text-lg font-semibold">Notes</h1>
        <EmptyState
          icon={IconNotes}
          title="No notes in this Space yet"
          description="Anything worth writing down belongs here. Start one and it shows up in this table."
          action={{
            label: create.isError ? "Couldn't create note, try again" : "New Note",
            onClick: startNote,
          }}
        />
      </div>
    );
  }

  return (
    <ScrollingListPage
      ready={!isPending}
      {...contextTarget("module-view", { spaceId, createLabel: "New Note", create: startNote })}
      top={
        <>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="mr-auto flex items-baseline gap-2 text-lg font-semibold">
              Notes
              <span className="text-sm font-normal text-muted-foreground tabular-nums">
                {rows.length}
              </span>
            </h1>
            <Button
              variant={createStatus === "error" ? "destructive" : "default"}
              size="sm"
              className="gap-1.5"
              onClick={startNote}
            >
              <StatusButtonContent
                status={createStatus}
                icon={<IconPlus size={14} />}
                label="New Note"
                errorLabel="Couldn't create note, try again"
              />
            </Button>
          </div>

          <ListFilterToolbar
            query={query}
            onQueryChange={setQuery}
            placeholder="Filter notes"
            ariaLabel="Filter notes in this Space"
            fields={filterFields}
            filters={filters}
            onFiltersChange={setFilters}
            quick={quick}
            display={
              <NotesDisplayMenu
                display={display}
                onChange={(next) => {
                  setDisplay(next);
                  preferences.set(STORAGE_KEYS.notesLayout, next.layout);
                  preferences.set(STORAGE_KEYS.notesGroupBy, next.groupBy);
                  preferences.set(STORAGE_KEYS.notesContinue, next.showContinue ? "on" : "off");
                  preferences.set(STORAGE_KEYS.notesHidden, JSON.stringify(next.hidden));
                }}
              />
            }
          />
        </>
      }
    >
      {data.length > 0 ? (
        layout === "table" ? (
          <PageSummaryTable table={table} spaceId={spaceId} scrollX={false} groups={groups} />
        ) : (
          <>
            {browsing && display.showContinue && (
              <ContinueStrip rows={data} hidden={display.hidden} />
            )}
            <GroupedNotes
              rows={data}
              layout={layout}
              groupBy={display.groupBy}
              hidden={display.hidden}
            />
          </>
        )
      ) : (
        !isPending && (
          <NoMatchesNotice
            text="No notes match this filter."
            onClear={() => {
              setQuery("");
              setFilters([]);
            }}
          />
        )
      )}
    </ScrollingListPage>
  );
}

function TitleCell({ row }: { row: NoteRow }) {
  return (
    <div className="flex min-w-0 items-start gap-2">
      <EntityIcon
        entity={row.summary.entity}
        size={16}
        className="mt-0.5 shrink-0 text-muted-foreground"
      />
      <div className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{row.title}</span>
        {/* The preview column is hidden at narrow widths, so the title carries it instead. */}
        {row.preview && (
          <span className="truncate text-xs text-muted-foreground @lg:hidden">{row.preview}</span>
        )}
      </div>
    </div>
  );
}
