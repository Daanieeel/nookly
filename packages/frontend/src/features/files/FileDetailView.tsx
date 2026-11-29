import { qk } from "#/lib/query-keys.ts";
import {
  IconAppWindow,
  IconBookmark,
  IconChevronRight,
  IconDots,
  IconCopy,
  IconDownload,
  IconLoader2,
  IconExternalLink,
  IconFileUpload,
  IconFolderOpen,
  IconMapPin,
} from "@tabler/icons-react";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { openUrl } from "@tauri-apps/plugin-opener";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, createContext, useContext, useState } from "react";
import {
  type ActionStatus,
  StatusButtonContent,
  statusOf,
  useActionStatus,
} from "#/components/action-feedback.tsx";
import { Calendar } from "#/components/date-input.tsx";
import { EntityDetailLayout } from "#/components/entity-detail-layout.tsx";
import { PROPERTY_VALUE, PropertyRow } from "#/components/property-row.tsx";
import { Button } from "@nookly/ui/components/button";
import { CopyButton } from "@nookly/ui/components/copy-button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@nookly/ui/components/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@nookly/ui/components/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@nookly/ui/components/popover";
import { PendingIcon } from "#/features/tasks/task-properties.tsx";
import { convertEntity } from "#/lib/api/entities.ts";
import {
  copyFileIntoStorage,
  listOpenWithApps,
  openFileWith,
  downloadLinkedFile,
  getFile,
  locateFile,
  openFile,
  replaceFile,
  revealFile,
  setFileAddedAt,
  unlockFileText,
} from "#/lib/api/files.ts";
import type { Entity, FileEntity, ReferenceStatus } from "#/lib/api/types.ts";
import { formatDate } from "#/lib/datetime.ts";
import { focusBlockIn, useNavStore } from "#/lib/store/nav.ts";
import { useTabGroupScope } from "#/components/tab-group-scope.ts";
import { MarkdownViewer } from "./MarkdownViewer.tsx";
import { syncRuntime, useSyncState } from "#/features/sync/sync-instance.ts";
import { saveFileCopy } from "./share-file.ts";
import { FileTextRow } from "./file-text-status.tsx";
import { fileViewerThemeClass, useFileViewerIsDark } from "#/lib/file-viewer-theme.ts";
import { displayTitle } from "#/lib/entity-title.ts";
import { ignoreError } from "#/lib/log.ts";
import { cn } from "@nookly/ui/lib/utils";
import { HighlightedCode, codeLanguage } from "./code-viewer";
import { PdfViewer } from "./pdf-viewer";
import { OfficeViewer } from "./office-viewers";
import {
  TEXT_EXTENSIONS,
  fileExtension,
  fileKind,
  filePath,
  isDownloading,
  isLinkOnly,
  isReference,
  officeFormat,
  pointsAtFile,
} from "./file-kind";

import { CrashFallback, ErrorBoundary } from "#/components/error-boundary.tsx";
import { ReferenceStateBadge } from "#/features/references/ReferenceStateBadge.tsx";
import { useReferenceCheck } from "#/features/references/use-reference-check.ts";
import { canLocate } from "#/lib/reference-state.ts";
import { refreshDatabaseData } from "#/lib/refresh-data.ts";

const REVEAL_LABEL = navigator.userAgent.includes("Mac") ? "Reveal in Finder" : "Show in Folder";

const MAX_TEXT_BYTES = 1_000_000;

/// A file's page: the file itself fills the body, its properties and
/// relationships sit in the right sidebar.
export function FileDetailView({ entity }: { entity: Entity }) {
  const { data: file } = useQuery({
    queryKey: qk.files.byId(entity.id),
    queryFn: () => getFile(entity.id),
  });
  // A page asked for by a mention of it, handed back once the viewer has gone there.
  const { groupId } = useTabGroupScope();
  const page = useNavStore((s) => {
    const focus = focusBlockIn(s, groupId);
    return focus?.entityId === entity.id ? focus.page : undefined;
  });
  const clearFocusBlock = useNavStore((s) => s.clearFocusBlock);

  return (
    <EntityDetailLayout
      entity={entity}
      sidebar={file && <FileProperties file={file} />}
      scrollKey={`file:${entity.id}`}
      scrollReady={!!file}
      flush
    >
      {file ? (
        <ErrorBoundary
          resetKeys={[file.entity.id, filePath(file)]}
          fallback={(reset) => <CrashFallback reset={reset} what="this file" />}
        >
          <FileViewer file={file} initialPage={page} onInitialPageShown={clearFocusBlock} />
        </ErrorBoundary>
      ) : (
        <div className="size-full p-4">
          <div className="size-full animate-pulse rounded-lg bg-muted/40" />
        </div>
      )}
    </EntityDetailLayout>
  );
}

/// What the placeholder offers instead of its own buttons, which work on a File of the Space:
/// a page that shows a file Nookly doesn't hold, such as one of a Moodle course, says here what
/// can be done with it.
export const PlaceholderActionsContext = createContext<((file: FileEntity) => ReactNode) | null>(
  null,
);

/// The file itself, drawn for what kind of file it is.
export function FileViewer({
  file,
  initialPage,
  onInitialPageShown = () => {},
}: {
  file: FileEntity;
  initialPage?: number;
  onInitialPageShown?: () => void;
}) {
  const kind = fileKind(file);
  const ext = fileExtension(file);
  const path = filePath(file);
  const src = path ? convertFileSrc(path) : null;
  const name = file.originalFilename ?? displayTitle(file.entity);

  if (!src && isDownloading(file)) return <Downloading />;
  const status = file.reference?.status;
  if (pointsAtFile(file) && status && status.state !== "available") {
    return <FileUnreachable file={file} status={status} />;
  }
  if (!src) return <LinkOnly file={file} />;
  const office = officeFormat(file);
  if (office) {
    return (
      <OfficeViewer
        file={file}
        src={src}
        format={office}
        name={name}
        fallback={(hint) => <Placeholder file={file} hint={hint} />}
        initialPage={initialPage}
        onInitialPageShown={onInitialPageShown}
      />
    );
  }
  if (kind.id === "image") {
    return (
      <div className="flex size-full items-center justify-center">
        <img src={src} alt={name} className="max-h-full max-w-full rounded-md object-contain" />
      </div>
    );
  }
  if (kind.id === "pdf") {
    return (
      <PdfViewer
        src={src}
        name={name}
        onUnlocked={(password) =>
          void unlockFileText(file.entity.id, password).catch(ignoreError("reading a locked file"))
        }
        initialPage={initialPage}
        onInitialPageShown={onInitialPageShown}
      />
    );
  }
  if (kind.id === "video") {
    return (
      <div className="flex size-full items-center justify-center">
        {/* oxlint-disable-next-line jsx-a11y/media-has-caption -- a user's own video, no captions to offer */}
        <video src={src} controls preload="metadata" className="max-h-full max-w-full rounded-md" />
      </div>
    );
  }
  if (kind.id === "audio") {
    return (
      <Placeholder file={file}>
        {/* oxlint-disable-next-line jsx-a11y/media-has-caption -- a user's own recording, no captions to offer */}
        <audio src={src} controls preload="metadata" className="w-full max-w-md" />
      </Placeholder>
    );
  }
  if (ext === "md") return <MarkdownFileViewer file={file} src={src} />;
  if (ext && TEXT_EXTENSIONS.has(ext)) {
    return <TextViewer file={file} src={src} />;
  }
  return <Placeholder file={file} />;
}

/// The file's text, unless it is too big to preview.
function useFileText(file: FileEntity, src: string) {
  return useQuery({
    queryKey: qk.files.text(file.entity.id),
    queryFn: async () => {
      const response = await fetch(src);
      const blob = await response.blob();
      if (blob.size > MAX_TEXT_BYTES) throw new Error("too large to preview");
      return blob.text();
    },
  });
}

/// Copies the file's text. Sticks to the top right of the viewer while a long file scrolls.
function CopyContentButton({ text }: { text: string }) {
  return (
    <div className="pointer-events-none sticky top-0 z-10 flex h-0 justify-end pt-2 pr-2">
      <Tooltip>
        <TooltipTrigger asChild>
          <CopyButton
            value={text}
            aria-label="Copy content"
            className="pointer-events-auto flex size-7 items-center justify-center rounded-md border border-border bg-card text-muted-foreground shadow-sm hover:bg-accent hover:text-foreground"
          />
        </TooltipTrigger>
        <TooltipContent>Copy content</TooltipContent>
      </Tooltip>
    </div>
  );
}

/// Markdown drawn like a Note, dark by default like raw text.
export function MarkdownFileViewer({ file, src }: { file: FileEntity; src: string }) {
  const { data: text, isError } = useFileText(file, src);
  const isDark = useFileViewerIsDark("text");
  if (isError) return <Placeholder file={file} />;
  return (
    <div className="relative min-h-full">
      {text !== undefined && <CopyContentButton text={text} />}
      <div
        className={cn(
          "min-h-full bg-background p-12 text-foreground",
          fileViewerThemeClass(isDark),
          text === undefined && "animate-pulse",
        )}
      >
        {text !== undefined && <MarkdownViewer text={text} spaceId={file.entity.spaceId} />}
      </div>
    </div>
  );
}

function TextViewer({ file, src }: { file: FileEntity; src: string }) {
  const { data: text, isError } = useFileText(file, src);
  // Code and raw text draw dark by default.
  const isDark = useFileViewerIsDark(fileKind(file).id === "code" ? "code" : "text");
  if (isError) return <Placeholder file={file} />;
  return (
    <div className="relative min-h-full">
      {text !== undefined && <CopyContentButton text={text} />}
      <TextBody file={file} text={text} isDark={isDark} />
    </div>
  );
}

function TextBody({
  file,
  text,
  isDark,
}: {
  file: FileEntity;
  text: string | undefined;
  isDark: boolean;
}) {
  return (
    <pre
      className={cn(
        "min-h-full bg-muted/30 p-4 font-mono text-xs/relaxed",
        // The background and token colors above all draw from
        // Tailwind's tokens, so this scopes them to the file viewer's own
        // theme instead of the app's — `file-viewer-theme.ts`.
        fileViewerThemeClass(isDark),
        // Code keeps its lines: long ones scroll sideways instead of wrapping.
        wrapsLines(file) ? "wrap-break-word whitespace-pre-wrap" : "overflow-x-auto whitespace-pre",
        text === undefined && "animate-pulse",
      )}
    >
      {text !== undefined && (
        <HighlightedCode text={text} language={codeLanguage(fileExtension(file))} />
      )}
    </pre>
  );
}

/// Turns the File into a Bookmark of its link and shows it in the details sheet.
function useConvertToBookmark(file: FileEntity) {
  const queryClient = useQueryClient();
  const { entity } = file;
  return useMutation({
    mutationFn: () => convertEntity(entity.id, "bookmark"),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.files.bySpace(entity.spaceId) }),
        queryClient.invalidateQueries({ queryKey: qk.bookmarks.bySpace(entity.spaceId) }),
        // The entity route sees the new type and hands over to the sheet.
        queryClient.invalidateQueries({ queryKey: qk.entity.byId(entity.id) }),
      ]),
  });
}

function ConvertButton({
  file,
  emphasis = false,
  className,
}: {
  file: FileEntity;
  emphasis?: boolean;
  className?: string;
}) {
  const convert = useConvertToBookmark(file);
  const status = useActionStatus(convert, { revertErrors: true });
  return (
    <Button
      variant={emphasis ? "secondary" : "ghost"}
      size="sm"
      className={cn("gap-1.5", className)}
      onClick={() => !convert.isPending && convert.mutate()}
    >
      <StatusButtonContent
        status={status}
        icon={<IconBookmark />}
        label="Convert to Bookmark"
        successLabel="Converted"
        errorLabel="Couldn't convert, try again"
      />
    </Button>
  );
}

function useDownloadLocalCopy(file: FileEntity) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => downloadLinkedFile(file.entity.id),
    onSuccess: (result) =>
      result.kind === "file" &&
      Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.files.byId(file.entity.id) }),
        queryClient.invalidateQueries({ queryKey: qk.files.bySpace(file.entity.spaceId) }),
      ]),
  });
}

/// A File from another device whose contents are coming down from the account.
/// Sync downloads them in the background; the view updates when they land.
function Downloading() {
  const files = useSyncState((state) => state.files);
  const retry = useMutation({ mutationFn: () => syncRuntime.syncNow() });
  return (
    <div className="flex size-full flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-border p-6 text-center">
      <IconLoader2 size={24} className="animate-spin text-muted-foreground" />
      <p className="text-sm font-medium">Downloading from your account</p>
      {files?.lastError && (
        <p className="max-w-sm text-xs text-caution">Trying again: {files.lastError}</p>
      )}
      <Button variant="secondary" size="sm" onClick={() => retry.mutate()}>
        <StatusButtonContent
          status={statusOf(retry)}
          icon={<IconDownload />}
          label="Try Now"
          errorLabel="Couldn't reach the server"
        />
      </Button>
    </div>
  );
}

/// A File from before links were downloaded: fetch the file behind it, or, when
/// it's a webpage, make it the Bookmark it really is.
function LinkOnly({ file }: { file: FileEntity }) {
  const kind = fileKind(file);
  const download = useDownloadLocalCopy(file);
  const isWebpage = download.data?.kind === "webpage";
  const downloadStatus = useActionStatus(download, { revertErrors: true });
  return (
    <div className="flex size-full flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-border p-6 text-center">
      <div className="flex size-16 items-center justify-center rounded-xl bg-muted/60">
        <kind.icon size={32} stroke={1.5} className={kind.tone} />
      </div>
      <div className="flex max-w-full flex-col gap-1">
        <p className="text-sm font-medium">
          {isWebpage ? "This link is a webpage, not a file" : "Only a link so far"}
        </p>
        <p className="truncate text-xs text-muted-foreground">{file.url}</p>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-1">
        {!isWebpage && (
          <Button
            variant="secondary"
            size="sm"
            className="gap-1.5"
            onClick={() => !download.isPending && download.mutate()}
          >
            <StatusButtonContent
              status={downloadStatus}
              icon={<IconDownload />}
              label="Copy into Nookly"
              successLabel="Copied"
              errorLabel="Couldn't copy, is the link still there?"
            />
          </Button>
        )}
        <ConvertButton file={file} emphasis={isWebpage} />
        <OpenButton file={file} />
      </div>
    </div>
  );
}

/// For files the app can't show itself: the kind, the name, and the way to open
/// it elsewhere. One that came from a link can also become a Bookmark.
function Placeholder({
  file,
  hint,
  children,
}: {
  file: FileEntity;
  /// Replaces the default "open in their own app" line, e.g. how to get a preview.
  hint?: string;
  children?: React.ReactNode;
}) {
  const kind = fileKind(file);
  const name = file.originalFilename ?? displayTitle(file.entity);
  const actions = useContext(PlaceholderActionsContext);
  return (
    <div className="flex size-full flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-border p-6 text-center">
      <div className="flex size-16 items-center justify-center rounded-xl bg-muted/60">
        <kind.icon size={32} stroke={1.5} className={kind.tone} />
      </div>
      <div className="flex max-w-full flex-col gap-1">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="truncate text-xs text-muted-foreground">
          {hint ?? `${kind.label} files open in their own app`}
        </p>
      </div>
      {children}
      {actions ? (
        actions(file)
      ) : (
        <div className="flex flex-col items-center gap-1">
          <OpenButton file={file} variant="secondary" />
          {filePath(file) && <OpenInMenu file={file} side="bottom" />}
          {file.url && <ConvertButton file={file} />}
        </div>
      )}
    </div>
  );
}

function OpenButton({
  file,
  variant = "ghost",
  className,
}: {
  file: FileEntity;
  variant?: "ghost" | "secondary";
  className?: string;
}) {
  const kind = fileKind(file);
  const linkOnly = isLinkOnly(file);
  const label = !linkOnly ? "Open" : kind.id === "link" ? "Open Link" : `Open in ${kind.label}`;
  return (
    <Button
      variant={variant}
      size="sm"
      className={cn("gap-1.5", className)}
      onClick={() => {
        if (filePath(file)) void openFile(file.entity.id);
        else if (file.url) void openUrl(file.url);
      }}
    >
      <IconExternalLink />
      {label}
    </Button>
  );
}

function FileProperties({ file }: { file: FileEntity }) {
  const kind = fileKind(file);
  const queryClient = useQueryClient();
  const { entity } = file;
  const setAdded = useMutation({
    mutationFn: (day: string) => setFileAddedAt(entity.id, day),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.files.byId(entity.id) }),
        queryClient.invalidateQueries({ queryKey: qk.files.bySpace(entity.spaceId) }),
      ]),
  });
  const saveCopy = useMutation({
    mutationFn: () => saveFileCopy(file),
  });
  const saveStatusRaw = useActionStatus(saveCopy, { revertErrors: true });
  // A cancelled save dialog resolves `null`: back to rest, not success.
  const saveStatus = saveStatusRaw === "success" && saveCopy.data === null ? "idle" : saveStatusRaw;

  return (
    <section aria-label="Properties" className="flex flex-col gap-0.5">
      <PropertyRow label="Kind">
        <Value>
          <kind.icon size={14} className={cn("shrink-0", kind.tone)} />
          <span className="truncate">{kind.label}</span>
        </Value>
      </PropertyRow>
      {file.originalFilename && (
        <PropertyRow label="File name">
          <Value title={file.originalFilename}>
            <span className="truncate">{file.originalFilename}</span>
          </Value>
        </PropertyRow>
      )}
      {file.url && (
        <PropertyRow label="Source">
          <Value title={file.url}>
            <span className="truncate">{hostOf(file.url)}</span>
          </Value>
        </PropertyRow>
      )}
      {isReference(file) && file.sourcePath && (
        <PropertyRow label="Location">
          <Value title={file.sourcePath}>
            <span className="truncate">On disk, not copied</span>
          </Value>
        </PropertyRow>
      )}
      <FileStateRow file={file} />
      <FileTextRow file={file} />
      <PropertyRow label="Added">
        <AddedDatePicker
          value={file.entity.createdAt.slice(0, 10)}
          onSelect={(day) => setAdded.mutate(day)}
        >
          <button
            type="button"
            aria-label={
              setAdded.isError ? "Couldn't set added date, try again" : "Change Added Date"
            }
            className={cn(PROPERTY_VALUE, setAdded.isError && "text-destructive")}
          >
            <PendingIcon pending={setAdded.isPending} failed={setAdded.isError} idle={null} />
            <span className="truncate">{formatDate(file.entity.createdAt)}</span>
          </button>
        </AddedDatePicker>
      </PropertyRow>

      <FileActions file={file} saveStatus={saveStatus} saveCopy={() => saveCopy.mutate()} />
    </section>
  );
}

/// What can be done with the file, in three groups: see it, sort out where it lives, change or
/// export it. A group with nothing to offer takes no space, so the divider only sits between
/// groups that are there.
function FileActions({
  file,
  saveStatus,
  saveCopy,
}: {
  file: FileEntity;
  saveStatus: ActionStatus;
  saveCopy: () => void;
}) {
  const onDisk = Boolean(filePath(file));
  const locate = pointsAtFile(file) && canLocate(file.reference?.status);
  const groups: { id: string; present: boolean; items: ReactNode }[] = [
    {
      id: "open",
      present: true,
      items: (
        <>
          <OpenButton file={file} className="justify-start" />
          {onDisk && <OpenInMenu file={file} />}
          {onDisk && (
            <Button
              variant="ghost"
              size="sm"
              className="justify-start gap-1.5"
              onClick={() => void revealFile(file.entity.id)}
            >
              <IconFolderOpen />
              {REVEAL_LABEL}
            </Button>
          )}
        </>
      ),
    },
    {
      id: "where",
      present: locate || isReference(file) || isLinkOnly(file) || Boolean(file.url),
      items: (
        <>
          {locate && <LocateFileButton file={file} className="justify-start" />}
          {isReference(file) && <CopyIntoStorageButton file={file} />}
          {isLinkOnly(file) && <DownloadButton file={file} />}
          {file.url && <ConvertButton file={file} className="justify-start" />}
        </>
      ),
    },
    {
      id: "change",
      present: true,
      items: (
        <>
          <ReplaceButton file={file} />
          {onDisk && (
            <Button
              variant="ghost"
              size="sm"
              className="justify-start gap-1.5"
              onClick={() => saveStatus !== "pending" && saveCopy()}
            >
              <StatusButtonContent
                status={saveStatus}
                icon={<IconDownload />}
                label="Save a Copy…"
                successLabel="Saved"
                errorLabel="Couldn't save, try again"
              />
            </Button>
          )}
        </>
      ),
    },
  ];
  const shown = groups.filter((group) => group.present);
  return (
    <div className="mt-2 flex flex-col gap-0.5">
      {shown.map((group, index) => (
        <div key={group.id} className="flex flex-col gap-0.5">
          {index > 0 && <hr className="my-1 border-border" />}
          {group.items}
        </div>
      ))}
    </div>
  );
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/// A single day picker for the "Added" property: unlike a due date, it's never
/// unset, so there's no remove option or presets, just the calendar.
function AddedDatePicker({
  value,
  onSelect,
  children,
}: {
  value: string;
  onSelect: (day: string) => void;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  function choose(day: string) {
    setOpen(false);
    if (day !== value) onSelect(day);
  }
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>{children}</PopoverTrigger>
      <PopoverContent className="w-auto p-2" align="start">
        <Calendar value={value} onSelect={choose} />
      </PopoverContent>
    </Popover>
  );
}

function Value({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <span title={title} className="flex h-7 min-w-0 items-center gap-2 px-2 text-sm">
      {children}
    </span>
  );
}

function DownloadButton({ file }: { file: FileEntity }) {
  const download = useDownloadLocalCopy(file);
  const webpage = download.data?.kind === "webpage";
  const status = useActionStatus(download, { revertErrors: true });
  return (
    <Button
      variant="ghost"
      size="sm"
      className="justify-start gap-1.5"
      onClick={() => !download.isPending && download.mutate()}
    >
      <StatusButtonContent
        status={webpage ? "error" : status}
        icon={<IconDownload />}
        label="Copy into Nookly"
        successLabel="Copied"
        errorLabel={
          webpage ? "It's a webpage, not a file" : "Couldn't copy, is the link still there?"
        }
      />
    </Button>
  );
}

/// Picks a newer version of the file to put in place of the stored one.
function ReplaceButton({ file }: { file: FileEntity }) {
  const queryClient = useQueryClient();
  const { entity } = file;
  const replace = useMutation({
    mutationFn: async () => {
      const picked = await open({ multiple: false, directory: false });
      if (!picked || Array.isArray(picked)) return null;
      return replaceFile(entity.id, picked);
    },
    onSuccess: (replaced) => {
      if (!replaced) return;
      // The old copy is deleted from disk: put the new one in the cache now, so a note
      // embedding this file never renders the old path, then refetch everything.
      queryClient.setQueryData(qk.files.byId(entity.id), replaced);
      return refreshDatabaseData(queryClient);
    },
  });
  const raw = useActionStatus(replace, { revertErrors: true });
  // A cancelled open dialog resolves `null`: back to rest, not success.
  const status = raw === "success" && replace.data === null ? "idle" : raw;
  return (
    <Button
      variant="ghost"
      size="sm"
      className="justify-start gap-1.5"
      onClick={() => status !== "pending" && replace.mutate()}
    >
      <StatusButtonContent
        status={status}
        icon={<IconFileUpload />}
        label={isLinkOnly(file) ? "Replace with a Local File…" : "Replace File…"}
        successLabel="Replaced"
        errorLabel="Couldn't replace, try again"
      />
    </Button>
  );
}

/// Makes a file added by path independent of the original: Nookly keeps its own copy.
/// Where a File stands on this device right now.
function FileStateRow({ file }: { file: FileEntity }) {
  const { reference } = file;
  // A file with bytes to look for is answered by the page's own data, which is read fresh each
  // time. A look kept from a minute ago must not outvote it; only a link needs the network.
  const needsLook = Boolean(reference) && reference?.provider !== "file" && !file.availability;
  const check = useReferenceCheck(file.entity.id, reference?.status, needsLook);
  const status = file.availability ?? (needsLook ? (check.data ?? reference?.status) : null);
  if (!status) return null;
  return (
    <PropertyRow label="State">
      <div className="flex h-7 items-center px-2">
        <ReferenceStateBadge status={status} provider={reference?.provider ?? "file"} />
      </div>
    </PropertyRow>
  );
}

/// Picks the same file on this device. Only this device's path changes: the File, its
/// labels and relationships stay, and so does the path it has on other devices.
function LocateFileButton({
  file,
  variant = "ghost",
  className,
}: {
  file: FileEntity;
  variant?: "ghost" | "secondary";
  className?: string;
}) {
  const queryClient = useQueryClient();
  const { entity } = file;
  const locate = useMutation({
    mutationFn: async () => {
      const picked = await open({
        multiple: false,
        directory: false,
        title: `Locate ${file.originalFilename ?? displayTitle(entity)}`,
      });
      if (!picked) return null;
      return locateFile(entity.id, picked);
    },
    onSuccess: (located) =>
      located &&
      Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.files.byId(entity.id) }),
        queryClient.invalidateQueries({ queryKey: qk.files.bySpace(entity.spaceId) }),
        queryClient.invalidateQueries({ queryKey: qk.references.check(entity.id) }),
        queryClient.invalidateQueries({ queryKey: qk.files.text(entity.id) }),
      ]),
  });
  const status = useActionStatus(locate, { revertErrors: true });
  return (
    <Button
      variant={variant}
      size="sm"
      className={cn("gap-1.5", className)}
      onClick={() => status !== "pending" && locate.mutate()}
    >
      <StatusButtonContent
        status={locate.isSuccess && locate.data === null ? "idle" : status}
        icon={<IconMapPin />}
        label="Locate…"
        successLabel="Located"
        errorLabel="Couldn't use that file, try again"
      />
    </Button>
  );
}

/// A File that only points at a file on disk, which this device can't see right now: it was
/// added on another device, or it moved or was deleted. Offers the two ways out.
function FileUnreachable({ file, status }: { file: FileEntity; status: ReferenceStatus }) {
  const kind = fileKind(file);
  const name = file.originalFilename ?? displayTitle(file.entity);
  return (
    <div className="flex size-full flex-col items-center justify-center gap-4 rounded-lg border border-dashed border-border p-6 text-center">
      <div className="flex size-16 items-center justify-center rounded-xl bg-muted/60">
        <kind.icon size={32} stroke={1.5} className={kind.tone} />
      </div>
      <div className="flex max-w-full flex-col items-center gap-2">
        <p className="truncate text-sm font-medium">{name}</p>
        <ReferenceStateBadge status={status} provider="file" />
      </div>
      <LocateFileButton file={file} variant="secondary" />
    </div>
  );
}

function CopyIntoStorageButton({ file }: { file: FileEntity }) {
  const queryClient = useQueryClient();
  const { entity } = file;
  const copy = useMutation({
    mutationFn: () => copyFileIntoStorage(entity.id),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: qk.files.byId(entity.id) }),
        queryClient.invalidateQueries({ queryKey: qk.files.bySpace(entity.spaceId) }),
      ]),
  });
  const copyStatus = useActionStatus(copy, { revertErrors: true });
  return (
    <Button
      variant="ghost"
      size="sm"
      className="justify-start gap-1.5"
      onClick={() => !copy.isPending && copy.mutate()}
    >
      <StatusButtonContent
        status={copyStatus}
        icon={<IconCopy />}
        label="Copy into Nookly"
        successLabel="Copied"
        errorLabel="Couldn't copy, is the original still there?"
      />
    </Button>
  );
}

/// Prose and plain text wrap to the viewer; code and tables keep their lines.
function wrapsLines(file: FileEntity): boolean {
  return fileKind(file).id !== "code" && fileExtension(file) !== "csv";
}

/// "Open in…": the apps the system offers for this file, then any other app.
function OpenInMenu({
  file,
  side = "left",
}: {
  file: FileEntity;
  /// Left of the sidebar; below the button in the body.
  side?: "left" | "bottom";
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const { entity } = file;
  const { data: apps = [], isPending: loading } = useQuery({
    queryKey: qk.files.openWithApps(entity.id, filePath(file)),
    queryFn: () => listOpenWithApps(entity.id),
    enabled: menuOpen,
    staleTime: 60_000,
  });
  const openWith = useMutation({
    mutationFn: (appPath: string) => openFileWith(entity.id, appPath),
  });
  const pickOther = useMutation({
    mutationFn: async () => {
      const picked = await open({
        multiple: false,
        directory: false,
        defaultPath: "/Applications",
        filters: [{ name: "Applications", extensions: ["app"] }],
      });
      if (!picked || Array.isArray(picked)) return;
      await openFileWith(entity.id, picked);
    },
  });
  const failed = openWith.isError || pickOther.isError;
  const pending = openWith.isPending || pickOther.isPending;

  return (
    <DropdownMenu open={menuOpen} onOpenChange={setMenuOpen}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="justify-start gap-1.5"
          aria-label={failed ? "Couldn't open the file there, try again" : "Open With…"}
        >
          <StatusButtonContent
            status={pending ? "pending" : failed ? "error" : "idle"}
            icon={<IconAppWindow />}
            label="Open With…"
            errorLabel="Couldn't open, try again"
          />
          <IconChevronRight className="ml-auto text-muted-foreground" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side={side}
        align={side === "left" ? "start" : "center"}
        className="w-56"
      >
        {loading ? (
          <DropdownMenuItem disabled>Finding apps…</DropdownMenuItem>
        ) : (
          apps.map((app) => (
            <DropdownMenuItem key={app.path} onSelect={() => openWith.mutate(app.path)}>
              {app.icon ? (
                <img src={app.icon} alt="" className="size-4 shrink-0" />
              ) : (
                <IconAppWindow className="text-muted-foreground" />
              )}
              <span className="truncate">{app.name}</span>
              {app.isDefault && (
                <span className="ml-auto text-xs text-muted-foreground">Default</span>
              )}
            </DropdownMenuItem>
          ))
        )}
        {apps.length > 0 && <DropdownMenuSeparator />}
        <DropdownMenuItem onSelect={() => pickOther.mutate()}>
          <IconDots className="text-muted-foreground" />
          Other App…
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
