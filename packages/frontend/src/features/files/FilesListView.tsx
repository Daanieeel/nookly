import { qk } from "#/lib/query-keys.ts";
import {
  IconArrowUp,
  IconCategory,
  IconExternalLink,
  IconFile,
  IconFileUpload,
  IconInbox,
  IconLink,
  IconLock,
  IconPaperclip,
  IconRefresh,
  IconSchool,
  IconStack2,
  IconTag,
  IconWorld,
  IconX,
} from "@tabler/icons-react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useForm, useStore } from "@tanstack/react-form";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GroupedList } from "#/features/group-section.tsx";
import { z } from "zod";
import {
  type ActionStatus,
  StatusButtonContent,
  StatusIcon,
  useActionStatus,
} from "#/components/action-feedback.tsx";
import { contextTarget, entityTarget } from "#/components/context-menu/registry.ts";
import { EmptyState } from "#/components/empty-state.tsx";
import { EntityKeyCopyInline } from "#/components/entity-key.tsx";
import { type ActiveFilter, type FilterField, applyFilters } from "#/components/filter-menu.tsx";
import { ENTITY_FILTER_FIELDS, entityFilterValue } from "#/features/tasks/shared-view-defs.tsx";
import { hasVisibleErrors } from "#/components/form-field.tsx";
import { FLOATING_BAR_INPUT, FloatingBar } from "#/components/floating-bar.tsx";
import { Badge } from "@nookly/ui/components/badge";
import { Button } from "@nookly/ui/components/button";
import { ShortcutKbd } from "#/components/shortcut-kbd.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "@nookly/ui/components/tooltip";
import {
  hostOf,
  useCaptureScreenshot,
  useSpaceLabels,
} from "#/features/bookmarks/bookmark-model.ts";
import { useCreateShortcut } from "#/hooks/use-create-shortcut.ts";
import { LabelDot } from "#/components/label-chip.tsx";
import { createBookmark, fetchBookmarkMetadata } from "#/lib/api/bookmarks.ts";
import { convertEntity } from "#/lib/api/entities.ts";
import { officeThumbnail } from "#/lib/api/office.ts";
import {
  importFile,
  importFileFromUrl,
  listFiles,
  referenceFile,
  reindexMissingFiles,
  fileHasPassword,
} from "#/lib/api/files.ts";
import type { Entity, FileEntity } from "#/lib/api/types.ts";
import { EntityIcon } from "#/components/entity-icon.tsx";
import { formatShortDate } from "#/lib/datetime.ts";
import { localPath } from "#/lib/local-path.ts";
import { displayTitle } from "#/lib/entity-title.ts";
import { cn } from "@nookly/ui/lib/utils";
import { useFileDragOver } from "#/hooks/use-file-drag-over.ts";
import { FileDisplayMenu } from "./FileDisplayMenu";
import { FileDropOverlay } from "./FileDropOverlay";
import {
  FILE_KINDS,
  fileExtension,
  fileKind,
  officeFormat,
  filePath,
  isReference,
  isViewable,
} from "./file-kind";
import { FileTextMark } from "./file-text-status.tsx";
import {
  FILE_VIEW_PRESETS,
  describeFileDisplay,
  fileGroupDefs,
  isUnsorted,
  normalizeDisplay,
  orderFiles,
  readDisplay,
  writeDisplay,
} from "./file-model";
import { PickedLabels } from "./PickedLabels";
import { fileLabelOptions } from "./FileLabelChoice";
import { ViewDialog } from "#/features/views/ViewDialog.tsx";
import { serializeViewConfig } from "#/features/views/view-config.ts";
import { viewTarget } from "#/features/views/view-target.ts";
import { labelShelf } from "@nookly/shared/label-shelf";
import { ModuleViewHeader, NoMatchesNotice } from "#/components/module-view-header.tsx";
import { ViewPresetsButton } from "#/features/views/ViewPresetsButton.tsx";
import { useStarterViews } from "#/features/files/use-starter-views.ts";
import { useViewPage } from "#/features/views/use-view-page.ts";
import { STORAGE_KEYS } from "#/lib/storage-keys.ts";
import { useNavStore } from "#/lib/store/nav.ts";
import { WindowedFiles } from "./windowed-files";
import { useFileSearch } from "./use-file-search";
import { ListSearchInput } from "#/features/notes/list-table-shared.tsx";
import { ignoreError } from "#/lib/log.ts";

const NO_FILTERS: ActiveFilter[] = [];

/// What a file holds for a filter field: its kind, labels, courses, what it is attached to,
/// whether it is still unsorted, and the pinned and age fields every item has.
function fileFilterValue(f: FileEntity, fieldId: string): string | string[] {
  const shared = entityFilterValue(f.entity, fieldId);
  if (shared !== undefined) return shared;
  switch (fieldId) {
    case "labels":
      return f.labelIds;
    case "course":
      return f.courses.map((c) => c.id);
    case "attached":
      return f.attachedTo.map((e) => e.id);
    case "filing":
      return isUnsorted(f) ? "unsorted" : "sorted";
    default:
      return fileKind(f).id;
  }
}

/// One option per distinct entity across the files, by title.
function entityOptions(lists: Entity[][]): FilterField["options"] {
  const byId = new Map(lists.flat().map((e) => [e.id, e]));
  return [...byId.values()]
    .sort((a, b) =>
      displayTitle(a).localeCompare(displayTitle(b), undefined, { sensitivity: "base" }),
    )
    .map((e) => ({
      value: e.id,
      label: displayTitle(e),
      icon: <EntityIcon entity={e} size={14} />,
    }));
}

/// Marks items that just arrived for a moment, so a new file never appears silently.
function useFreshIds() {
  const [fresh, setFresh] = useState<Set<string>>(new Set());
  const mark = useCallback((ids: string[]) => {
    setFresh(new Set(ids));
    setTimeout(() => setFresh(new Set()), 2000);
  }, []);
  return [fresh, mark] as const;
}

/// "example.com/x" gets its scheme; anything that isn't a web address is null.
function webUrl(text: string): string | null {
  const raw = text.trim();
  if (!/^(https?:\/\/)?[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/i.test(raw)) return null;
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

type Added =
  | { kind: "files"; files: FileEntity[]; fromLink: boolean }
  | { kind: "webpage"; url: string };

/// What the bar offers after a link: a webpage to save as a Bookmark, or a
/// downloaded file the viewer can't show, which may be better as a Bookmark.
type Offer = { kind: "webpage"; url: string } | { kind: "unviewable"; file: FileEntity };

/// Files like Finder's icon view: a grid of type tinted tiles by default, a dense
/// list as the alternative. Dropping files anywhere on the window is the main way
/// in; the floating bar takes a link or a path, or opens the file picker.
const textSchema = z.object({ text: z.string().trim().min(1, "Paste a link or file path") });

export function FilesListView({ spaceId, viewId }: { spaceId: string; viewId?: string }) {
  const queryClient = useQueryClient();
  const openEntity = useNavStore((s) => s.openEntity);
  const inputRef = useRef<HTMLInputElement>(null);
  const { display, setDisplay, filters, setFilters, query, setQuery, view, dirty, save, discard } =
    useViewPage({
      spaceId,
      module: "files",
      viewId,
      readDisplay,
      normalizeDisplay,
      remember: writeDisplay,
      filtersKey: STORAGE_KEYS.filesFilters,
      defaultFilters: NO_FILTERS,
    });
  useStarterViews(spaceId);
  const { ids: hitIds } = useFileSearch(spaceId, query);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [offer, setOffer] = useState<Offer | null>(null);
  const [fresh, markFresh] = useFreshIds();
  const form = useForm({
    defaultValues: { text: "" },
    validators: { onChange: textSchema },
    onSubmit: ({ value }) => {
      if (!addFromText.isPending) addFromText.mutate(value.text);
    },
  });
  const emptyError = useStore(form.store, (state) =>
    hasVisibleErrors(state) ? "Paste a link or file path" : null,
  );

  const { data: files = [], isPending } = useQuery({
    queryKey: qk.files.bySpace(spaceId),
    queryFn: () => listFiles(spaceId),
  });
  const labels = useSpaceLabels(spaceId);
  const { over, dragProps } = useFileDragOver();

  const imported = (created: FileEntity[]) => {
    markFresh(created.map((f) => f.entity.id));
    return queryClient.invalidateQueries({ queryKey: qk.files.bySpace(spaceId) });
  };
  const pickAndImport = useMutation({
    mutationFn: async () => {
      const selected = await open({ multiple: true, directory: false });
      if (!selected) return null;
      const paths = Array.isArray(selected) ? selected : [selected];
      return Promise.all(paths.map((path) => importFile(spaceId, path)));
    },
    onSuccess: (created) => created && imported(created),
  });
  /// A typed path imports that file; a link downloads what's behind it, unless
  /// it's a webpage, which is offered as a Bookmark instead.
  const addFromText = useMutation({
    mutationFn: async (value: string): Promise<Added> => {
      const path = await localPath(value);
      // A typed path is referenced where it is; copying it in is one click later.
      if (path)
        return { kind: "files", files: [await referenceFile(spaceId, path)], fromLink: false };
      const url = webUrl(value);
      if (!url) throw new Error("that's neither a link nor a file path");
      const result = await importFileFromUrl(spaceId, url);
      return result.kind === "file"
        ? { kind: "files", files: [result.file], fromLink: true }
        : { kind: "webpage", url };
    },
    onSuccess: async (added) => {
      if (added.kind === "webpage") {
        setOffer({ kind: "webpage", url: added.url });
        return;
      }
      form.reset();
      await imported(added.files);
      const [file] = added.files;
      if (added.fromLink && file && !isViewable(file)) setOffer({ kind: "unviewable", file });
    },
  });
  const capture = useCaptureScreenshot(spaceId);
  /// A webpage becomes a new Bookmark; an unviewable download converts in place,
  /// keeping its id, labels and relationships.
  const saveBookmark = useMutation({
    mutationFn: async (target: Offer) => {
      const id =
        target.kind === "webpage"
          ? (await createBookmark(spaceId, target.url)).entity.id
          : (await convertEntity(target.file.entity.id, "bookmark")).id;
      const url = target.kind === "webpage" ? target.url : (target.file.url ?? "");
      fetchBookmarkMetadata(id, url)
        .catch(ignoreError("a files list step"))
        .finally(() => capture.mutate(id));
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: qk.bookmarks.bySpace(spaceId) });
      void queryClient.invalidateQueries({ queryKey: qk.files.bySpace(spaceId) });
      form.reset();
      // The check shows on the bar for a moment before it returns to the field.
      setTimeout(() => {
        setOffer(null);
        saveBookmark.reset();
      }, 2000);
    },
  });

  /// Asks for every File without search text to be read again: the header's "Reindex"
  /// button, shown while a File could not be read.
  const reindexMissing = useMutation({
    mutationFn: () => reindexMissingFiles(spaceId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: qk.files.bySpace(spaceId) }),
  });
  const reindexStatus = useActionStatus(reindexMissing);

  const pickStatusRaw = useActionStatus(pickAndImport);
  // A cancelled native open dialog resolves `null`: back to rest, not success.
  const pickStatus: ActionStatus =
    pickStatusRaw === "success" && pickAndImport.data === null ? "idle" : pickStatusRaw;
  const addStatus = useActionStatus(addFromText);
  const bookmarkStatus = useActionStatus(saveBookmark);

  const startImport = useCallback(() => {
    if (!pickAndImport.isPending) pickAndImport.mutate();
  }, [pickAndImport]);
  useCreateShortcut(startImport);

  const dismissOffer = () => {
    setOffer(null);
    addFromText.reset();
    requestAnimationFrame(() => inputRef.current?.focus());
  };

  const filterFields = useMemo<FilterField[]>(() => {
    const present = new Set(files.map((f) => fileKind(f).id));
    const usedLabels = labels.filter((l) => files.some((f) => f.labelIds.includes(l.id)));
    return [
      {
        id: "kind",
        label: "Kind",
        icon: IconCategory,
        options: FILE_KINDS.filter((k) => present.has(k.id)).map((k) => ({
          value: k.id,
          label: k.label,
          icon: <k.icon size={14} className={k.tone} />,
        })),
      },
      {
        id: "labels",
        label: "Labels",
        icon: IconTag,
        options: usedLabels.map((l) => ({
          value: l.id,
          label: l.name,
          icon: <LabelDot label={l} />,
        })),
      },
      {
        id: "course",
        label: "Course",
        icon: IconSchool,
        options: entityOptions(files.map((f) => f.courses)),
      },
      {
        id: "attached",
        label: "Attached to",
        icon: IconPaperclip,
        options: entityOptions(files.map((f) => f.attachedTo)),
      },
      {
        id: "filing",
        label: "Filing",
        icon: IconInbox,
        options: [
          { value: "unsorted", label: "Unsorted" },
          { value: "sorted", label: "In a course or labelled" },
        ],
      },
      ...ENTITY_FILTER_FIELDS,
    ];
  }, [files, labels]);

  const labelName = (id: string) => labels.find((l) => l.id === id)?.name ?? "";
  const shelf = labelShelf(files, (f) => f.labelIds, display.shelf, labelName);
  const labelOptions = useMemo(() => fileLabelOptions(files, labels), [files, labels]);
  const [viewDialogOpen, setViewDialogOpen] = useState(false);
  const filtered = applyFilters(shelf.shown, filters, fileFilterValue);
  // A search lists its hits best match first, whatever the display orders by.
  const visible = hitIds
    ? hitIds.flatMap((id) => filtered.find((f) => f.entity.id === id) ?? [])
    : orderFiles(filtered, display.ordering);
  const defs = fileGroupDefs(display.grouping, labels, files);
  const openFile = (f: FileEntity) => openEntity(f.entity.id, spaceId);

  const renderItems = (items: FileEntity[]) => (
    <WindowedFiles
      items={items}
      layout={display.layout}
      renderItem={(f) =>
        display.layout === "grid" ? (
          <FileTile
            key={f.entity.id}
            file={f}
            fresh={fresh.has(f.entity.id)}
            onOpen={() => openFile(f)}
          />
        ) : (
          <FileRow
            key={f.entity.id}
            file={f}
            fresh={fresh.has(f.entity.id)}
            onOpen={() => openFile(f)}
          />
        )
      }
    />
  );

  const addError = addFromText.isError
    ? `Couldn't add it: ${addFromText.error.message}`
    : saveBookmark.isError
      ? `Couldn't save the bookmark: ${saveBookmark.error.message}`
      : null;

  return (
    <div
      className="relative flex h-full min-h-0 flex-col"
      {...dragProps}
      {...contextTarget("module-view", {
        spaceId,
        createLabel: "Import a File…",
        create: startImport,
      })}
    >
      {over && <FileDropOverlay label="Drop to import files" />}
      <ModuleViewHeader
        icon={IconFile}
        title="Files"
        view={view}
        viewMenu
        presets={null}
        toolbar={
          <>
            <ListSearchInput
              query={query}
              onQueryChange={setQuery}
              placeholder="Search files"
              ariaLabel="Search files by name, content and label"
            />
            <div className="ml-auto flex items-center gap-1">
              {(reindexStatus !== "idle" || files.some((f) => f.textState === "failed")) && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="shrink-0 gap-1.5"
                      disabled={reindexMissing.isPending}
                      onClick={() => reindexStatus === "idle" && reindexMissing.mutate()}
                    >
                      <StatusButtonContent
                        status={reindexStatus}
                        icon={<IconRefresh />}
                        label="Reindex"
                        successLabel="Reading again"
                        errorLabel="Couldn't reindex, try again"
                      />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>Read files without search text again</TooltipContent>
                </Tooltip>
              )}
              {!view && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Button
                      type="button"
                      variant="ghost"
                      size="iconSm"
                      aria-label="New view"
                      className="shrink-0"
                      onClick={() => setViewDialogOpen(true)}
                    >
                      <IconStack2 />
                    </Button>
                  </TooltipTrigger>
                  <TooltipContent>
                    Name a View of some labels, with this page's filters
                  </TooltipContent>
                </Tooltip>
              )}
              <ViewPresetsButton
                spaceId={spaceId}
                module="files"
                compact
                presets={FILE_VIEW_PRESETS}
                fields={filterFields}
                describeDisplay={describeFileDisplay}
              />
            </div>
          </>
        }
        displayMenu={<FileDisplayMenu display={display} onChange={setDisplay} />}
        create={{ label: "Choose files", tooltip: "Import files", onClick: startImport }}
        filterFields={filterFields}
        filters={filters}
        onFiltersChange={setFilters}
        dirty={dirty}
        save={save}
        onDiscard={discard}
        spaceId={spaceId}
        module="files"
        display={display}
        query={query}
      />
      <PickedLabels
        picked={display.shelf}
        labels={labels}
        options={labelOptions}
        onPick={(next) => setDisplay({ ...display, shelf: next })}
        showsFiles={shelf.shown.length > 0}
      />
      <ViewDialog
        open={viewDialogOpen}
        onOpenChange={setViewDialogOpen}
        spaceId={spaceId}
        module="files"
        labels={{
          options: labelOptions,
          picked: display.shelf,
          configFor: (picked) => serializeViewConfig(filters, { ...display, shelf: picked }, query),
        }}
        onSaved={(created) =>
          useNavStore.getState().setView(viewTarget("files", spaceId, created.id))
        }
      />

      {!isPending && files.length === 0 ? (
        <div className="p-6">
          <EmptyState
            icon={IconFileUpload}
            title="No files yet"
            description="Choose files to import, or paste a link to a file below. Nookly keeps its own copy."
            action={{ label: "Choose files", onClick: startImport }}
          />
        </div>
      ) : visible.length === 0 ? (
        <NoMatchesNotice
          text="No files match these filters."
          onClear={() => {
            setFilters([]);
            setQuery("");
            setDisplay({ ...display, shelf: [] });
          }}
        />
      ) : (
        <GroupedList
          items={visible}
          defs={defs}
          allName="All files"
          collapsed={collapsed}
          setCollapsed={setCollapsed}
          renderItems={renderItems}
        />
      )}

      {offer ? (
        <FloatingBar
          onSubmit={() => bookmarkStatus === "idle" && saveBookmark.mutate(offer)}
          failed={saveBookmark.isError}
        >
          {offer.kind === "webpage" ? (
            <>
              <IconWorld size={16} className="shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate text-sm" title={offer.url}>
                <span className="font-medium">{hostOf(offer.url)}</span>
                <span className="text-muted-foreground"> is a webpage, not a file.</span>
              </span>
            </>
          ) : (
            <>
              <StatusIcon status="success" idle={null} />
              <span className="min-w-0 flex-1 truncate text-sm" title={offer.file.url ?? undefined}>
                <span className="font-medium">{displayTitle(offer.file.entity)}</span>
                <span className="text-muted-foreground"> added, but it can't be shown here.</span>
              </span>
            </>
          )}
          <Button type="submit" variant="secondary" size="sm" className="shrink-0">
            <StatusButtonContent
              status={bookmarkStatus}
              label={offer.kind === "webpage" ? "Save as Bookmark" : "Convert to Bookmark"}
              successLabel="Saved to Bookmarks"
              errorLabel="Couldn't save, try again"
            />
          </Button>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="iconSm"
                aria-label={offer.kind === "webpage" ? "Dismiss" : "Keep as File"}
                onClick={dismissOffer}
              >
                <IconX />
              </Button>
            </TooltipTrigger>
            <TooltipContent>{offer.kind === "webpage" ? "Dismiss" : "Keep as File"}</TooltipContent>
          </Tooltip>
        </FloatingBar>
      ) : (
        <FloatingBar
          onSubmit={() => void form.handleSubmit()}
          failed={addError !== null || emptyError !== null}
        >
          <IconLink size={16} className="shrink-0 text-muted-foreground" />
          <form.Field name="text">
            {(field) => (
              <input
                ref={inputRef}
                placeholder="Paste a link or file path"
                aria-label={addError ?? emptyError ?? "Link or file path"}
                aria-invalid={addError !== null || emptyError !== null || undefined}
                title={addError ?? emptyError ?? undefined}
                value={field.state.value}
                onBlur={field.handleBlur}
                onChange={(e) => {
                  field.handleChange(e.target.value);
                  if (addFromText.isError) addFromText.reset();
                }}
                onKeyDown={(e) => e.key === "Escape" && e.currentTarget.blur()}
                className={FLOATING_BAR_INPUT}
              />
            )}
          </form.Field>
          <form.Subscribe selector={hasVisibleErrors}>
            {(blocked) => (
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    type="submit"
                    variant="ghost"
                    size="iconSm"
                    disabled={blocked}
                    aria-label={addError ? "Couldn't add, try again" : "Add File"}
                  >
                    <StatusIcon status={addStatus} idle={<IconArrowUp />} />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>{addError ?? emptyError ?? "Add File"}</TooltipContent>
              </Tooltip>
            )}
          </form.Subscribe>
          <span className="shrink-0 text-xs text-muted-foreground">or</span>
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="shrink-0 gap-1.5"
                onClick={startImport}
              >
                <StatusButtonContent
                  status={pickStatus}
                  icon={<IconFileUpload />}
                  label="Choose Files"
                  successLabel="Imported"
                  errorLabel="Couldn't import, try again"
                />
              </Button>
            </TooltipTrigger>
            <TooltipContent className="flex items-center gap-2">
              Choose files to import <ShortcutKbd name="create" />
            </TooltipContent>
          </Tooltip>
        </FloatingBar>
      )}
    </div>
  );
}

/// "PDF · Sep 24", or the provider for a cloud link.
function fileMeta(file: FileEntity): string {
  const kind = fileKind(file);
  const ext = fileExtension(file);
  const label = kind.id === "other" && ext ? ext.toUpperCase() : kind.label;
  const where = isReference(file) ? " · On disk" : "";
  return `${label} · ${formatShortDate(file.entity.createdAt)}${where}`;
}

const PdfThumb = lazy(() => import("./pdf-thumb.tsx"));

function Thumbnail({
  file,
  path,
  onError,
}: {
  file: FileEntity;
  path: string;
  /// No picture could be made; `locked` when a password is the reason.
  onError: (locked: boolean) => void;
}) {
  const kind = fileKind(file);
  const src = convertFileSrc(path);
  if (kind.id === "image") {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={() => onError(false)}
        className="size-full object-cover"
      />
    );
  }
  if (officeFormat(file) !== null) {
    return <OfficeThumb file={file} src={src} onError={onError} />;
  }
  if (kind.id === "video") {
    return (
      <video
        src={`${src}#t=0.1`}
        preload="metadata"
        muted
        onError={() => onError(false)}
        className="size-full object-cover"
      />
    );
  }
  if (kind.id === "pdf") {
    return (
      <div className="size-full overflow-hidden bg-white">
        <Suspense fallback={null}>
          <PdfThumb src={src} onError={onError} />
        </Suspense>
      </div>
    );
  }
  return null;
}

/// Quick Look's rendering, which only exists on macOS: elsewhere the tile keeps its icon.
/// A File with a password keeps it too, as Quick Look draws it as a huge padlock.
function OfficeThumb({
  file,
  src,
  onError,
}: {
  file: FileEntity;
  src: string;
  onError: (locked: boolean) => void;
}) {
  const password = useQuery({
    queryKey: qk.files.hasPassword(file.entity.id, src),
    queryFn: () => fileHasPassword(file.entity.id),
    staleTime: Infinity,
    retry: false,
  });
  const locked = password.data === true;
  const { data, isError, isSuccess } = useQuery({
    queryKey: qk.files.officeThumbnailOf(file.entity.id, filePath(file)),
    queryFn: () => officeThumbnail(file.entity.id),
    enabled: !locked && !password.isPending,
    staleTime: Infinity,
    retry: false,
  });
  const failed = isError || (isSuccess && !data);
  useEffect(() => {
    if (locked || failed) onError(locked);
  }, [locked, failed, onError]);
  if (!data) return null;
  return (
    <img
      src={convertFileSrc(data)}
      alt=""
      loading="lazy"
      onError={() => onError(false)}
      className="size-full object-cover object-top"
    />
  );
}

function hasThumbnail(file: FileEntity): boolean {
  return (
    (["image", "video", "pdf"].includes(fileKind(file).id) || officeFormat(file) !== null) &&
    filePath(file) !== null
  );
}

/// The tile of a File with a password: a large lock, yellow while the File still waits
/// for it.
function LockedPreview({ file, waits }: { file: FileEntity; waits: boolean }) {
  const kind = fileKind(file);
  return (
    <>
      <div className="file-thumb-cutout absolute inset-0 flex items-center justify-center rounded-md border border-border/60 bg-muted/40">
        <span
          role="img"
          aria-label="Has a password"
          className={cn(
            "flex size-14 items-center justify-center rounded-2xl",
            waits ? "bg-caution/15 text-caution" : "bg-foreground/10 text-foreground",
          )}
        >
          <IconLock size={30} stroke={1.75} aria-hidden />
        </span>
      </div>
      <kind.icon
        size={20}
        stroke={2.25}
        className={cn("absolute right-0.5 bottom-0.5", kind.tone)}
      />
    </>
  );
}

function FilePreview({ file }: { file: FileEntity }) {
  const kind = fileKind(file);
  const ext = fileExtension(file);
  const path = filePath(file);
  const [broken, setBroken] = useState<{ locked: boolean } | null>(null);
  const onThumbError = useCallback((locked: boolean) => setBroken({ locked }), []);
  const waits = file.textState === "locked";
  if (waits || broken?.locked) return <LockedPreview file={file} waits={waits} />;
  if (path && hasThumbnail(file) && !broken) {
    return (
      <>
        <div className="file-thumb-cutout absolute inset-0 overflow-hidden rounded-md border border-border/60">
          <Thumbnail file={file} path={path} onError={onThumbError} />
        </div>
        <kind.icon
          size={20}
          stroke={2.25}
          className={cn("absolute right-0.5 bottom-0.5", kind.tone)}
        />
      </>
    );
  }
  return (
    <div className="absolute inset-0 flex items-center justify-center rounded-md border border-border/60 bg-muted/40">
      <kind.icon size={36} stroke={1.5} className={kind.tone} />
      {ext && (
        <Badge variant="secondary" className="absolute bottom-1.5 left-1.5 uppercase">
          {ext}
        </Badge>
      )}
    </div>
  );
}

function OpenLinkButton({
  url,
  variant = "ghost",
  className,
}: {
  url: string;
  variant?: "ghost" | "secondary";
  className?: string;
}) {
  return (
    <span className={cn("relative flex", className)}>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant={variant}
            size="iconSm"
            aria-label="Open Link"
            onClick={() => openUrl(url)}
            className="size-6"
          >
            <IconExternalLink />
          </Button>
        </TooltipTrigger>
        <TooltipContent>Open Link</TooltipContent>
      </Tooltip>
    </span>
  );
}

export function FileTile({
  file,
  fresh,
  onOpen,
}: {
  file: FileEntity;
  fresh: boolean;
  onOpen: () => void;
}) {
  const title = displayTitle(file.entity);
  return (
    <li
      className={cn(
        "group relative flex flex-col gap-2 rounded-lg p-1.5 transition-colors focus-within:bg-accent/50 hover:bg-accent/40",
        fresh && "bg-primary/5 ring-1 ring-primary/40",
      )}
      {...entityTarget(file.entity, file)}
    >
      <button
        type="button"
        aria-label={`Open ${title}`}
        onClick={onOpen}
        className="absolute inset-0 cursor-pointer rounded-lg outline-none"
      />
      <div className="pointer-events-none relative aspect-4/3 rounded-md">
        <FilePreview file={file} />
      </div>
      <div className="pointer-events-none relative flex min-w-0 flex-col gap-0.5 px-0.5">
        <span className="truncate text-sm">{title}</span>
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-xs text-muted-foreground">{fileMeta(file)}</span>
          <FileTextMark file={file} onOpen={onOpen} />
        </span>
      </div>
      {file.url && (
        <OpenLinkButton
          url={file.url}
          variant="secondary"
          className="absolute top-2.5 right-2.5 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100"
        />
      )}
    </li>
  );
}

export function FileRow({
  file,
  fresh,
  onOpen,
}: {
  file: FileEntity;
  fresh: boolean;
  onOpen: () => void;
}) {
  const title = displayTitle(file.entity);
  const kind = fileKind(file);
  return (
    <div
      className={cn(
        "relative flex h-11 items-center gap-3 border-b border-border/60 px-4 transition-colors focus-within:bg-accent/50 hover:bg-accent/40",
        fresh && "bg-primary/5",
      )}
      {...entityTarget(file.entity, file)}
    >
      <button
        type="button"
        data-task-row
        aria-label={`Open ${title}`}
        onClick={onOpen}
        className="absolute inset-0 cursor-pointer outline-none"
      />
      <kind.icon size={16} className={cn("pointer-events-none relative shrink-0", kind.tone)} />
      <span className="relative hidden w-20 shrink-0 @sm:flex">
        <EntityKeyCopyInline entityKey={file.entity.key} className="-ml-1" />
      </span>
      <span className="pointer-events-none relative min-w-0 flex-1 truncate text-sm">{title}</span>
      <span className="pointer-events-none relative flex w-4 shrink-0 justify-center">
        <FileTextMark file={file} onOpen={onOpen} />
      </span>
      <span className="pointer-events-none relative w-28 shrink-0 truncate text-xs text-muted-foreground @max-lg:hidden">
        {kind.label}
      </span>
      <span className="pointer-events-none relative w-20 shrink-0 text-right text-xs text-muted-foreground tabular-nums">
        {formatShortDate(file.entity.createdAt)}
      </span>
      <span className="relative flex w-6 shrink-0 justify-end">
        {file.url && <OpenLinkButton url={file.url} />}
      </span>
    </div>
  );
}
