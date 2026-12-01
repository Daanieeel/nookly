import { qk } from "#/lib/query-keys.ts";
import {
  IconArrowUpRight,
  IconExternalLink,
  IconFile,
  IconFileOff,
  IconFolderOpen,
  IconLink,
  IconMovie,
  IconMusic,
  IconPencil,
  IconPhoto,
  IconReplace,
  IconRoute,
  IconUpload,
} from "#/components/icons.tsx";
import { convertFileSrc } from "@tauri-apps/api/core";
import { open } from "@tauri-apps/plugin-dialog";
import { openPath, openUrl, revealItemInDir } from "@tauri-apps/plugin-opener";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import {
  type ComponentType,
  type CSSProperties,
  type MouseEvent,
  useEffect,
  useState,
} from "react";
import { FieldError, StatusButtonContent, useActionStatus } from "#/components/action-feedback.tsx";
import { EntityPickerPopover } from "#/components/entity-picker.tsx";
import { Button } from "@nookly/ui/components/button";
import { IconInput } from "@nookly/ui/components/icon-input";
import { getEntity } from "#/lib/api/entities.ts";
import { MoodleFilePicker } from "#/features/moodle/MoodleFilePicker.tsx";
import { hasPages } from "#/features/files/file-kind.ts";
import { getFile, importFile } from "#/lib/api/files.ts";
import {
  type LocalPathState,
  checkLocalPath,
  openLocalPath,
  reasonOf,
  revealLocalPath,
} from "#/lib/api/local-files.ts";
import type { Entity } from "#/lib/api/types.ts";
import { displayTitle } from "#/lib/entity-title.ts";
import { armNewTabIntent, useNavStore } from "#/lib/store/nav.ts";
import { cn } from "@nookly/ui/lib/utils";
import { notify } from "#/components/notify.tsx";
import { inheritPageContext } from "#/features/relationships/inherit-context.ts";
import { mentionMarkdown } from "#/features/relationships/mention-utils.ts";
import { asString, type JSONAttrValue } from "./block-markdown";
import { mediaTargetError, parseMediaTarget } from "./media-target";
import { ToolbarButton } from "./ToolbarButton";

export type MediaKind = "image" | "video" | "audio" | "file";

export interface MediaBlockOptions {
  kind: MediaKind;
  /// The page's Space, where uploads land as File entities.
  spaceId: string;
  /// The page the block sits on; imported files are attached to it and its context.
  pageId: string;
}

interface MediaKindInfo {
  noun: string;
  icon: ComponentType<{ className?: string }>;
  /// What the upload dialog offers; empty for any file.
  extensions: string[];
}

const KINDS = {
  image: {
    noun: "image",
    icon: IconPhoto,
    extensions: ["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "bmp"],
  },
  video: {
    noun: "video",
    icon: IconMovie,
    extensions: ["mp4", "webm", "mov", "m4v", "ogv"],
  },
  audio: {
    noun: "audio file",
    icon: IconMusic,
    extensions: ["mp3", "wav", "m4a", "ogg", "oga", "flac", "aac", "opus"],
  },
  file: { noun: "file", icon: IconFile, extensions: [] },
} satisfies Record<MediaKind, MediaKindInfo>;

const MENTION = /^\[([^\]]*)\]\(mention:([a-zA-Z0-9-]+)\)$/;

/// What the card says when the file a path names cannot be used right now. The path itself
/// stays in the block, so the file shows again once it is back.
const PROBLEMS = {
  missing: {
    title: "This file was not found",
    detail: "It may have been moved or renamed.",
  },
  unavailable: {
    title: "This file's drive or network volume isn't available",
    detail: "It shows again once it is connected.",
  },
  unreadable: {
    title: "Nookly isn't allowed to read this file",
    detail: "Check the file's permissions, then it shows again.",
  },
  folder: {
    title: "This path is a folder, not a file",
    detail: "Edit the path to name a file.",
  },
} satisfies Record<Exclude<LocalPathState, "ok">, { title: string; detail: string }>;

interface Source {
  /// What the webview loads: an asset URL for an imported copy, else the URL.
  src: string | null;
  name: string;
  /// Where Open goes: the imported copy's path, or the URL.
  localPath: string | null;
  url: string | null;
  /// The File entity behind the block, which Open in Nookly goes to; null for a plain URL.
  entity: Entity | null;
  /// The file is shown page by page, so the block can open it on one.
  paged: boolean;
}

interface SourceState {
  /// `null` while the File entity loads, or when the block is empty.
  source: Source | null;
  /// The mentioned File entity is gone.
  missing: boolean;
  /// The file a path names cannot be used right now, and why; `null` for everything else.
  problem: keyof typeof PROBLEMS | null;
  /// The block holds a path, whose file is checked on every visit.
  path: string | null;
}

/// The media behind a block: a File entity from its mention, a plain URL, or a file on this
/// computer from its path.
function useSource(content: string): SourceState {
  const target = parseMediaTarget(content);
  const fileId = target.kind === "mention" ? target.fileId : undefined;
  const path = target.kind === "path" ? target.path : undefined;
  const { data: file, isError } = useQuery({
    queryKey: qk.files.byId(fileId),
    queryFn: () => getFile(fileId ?? ""),
    enabled: fileId !== undefined,
  });
  // The name follows renames: a rename refreshes `["entity", id]`, not the file query.
  const { data: entity } = useQuery({
    queryKey: qk.entity.byId(fileId),
    queryFn: () => getEntity(fileId ?? ""),
    enabled: fileId !== undefined,
  });
  // Looked at again whenever the window comes back, so a drive that was plugged in shows up.
  const { data: local } = useQuery({
    queryKey: qk.localFile(path ?? ""),
    queryFn: () => checkLocalPath(path ?? ""),
    enabled: path !== undefined,
    retry: false,
  });
  if (target.kind === "empty") return { source: null, missing: false, problem: null, path: null };
  if (target.kind === "path") {
    const state = local?.state;
    return {
      source: {
        src: state === "ok" ? convertFileSrc(target.path) : null,
        name: target.name,
        localPath: target.path,
        url: null,
        entity: null,
        paged: false,
      },
      missing: false,
      problem: state && state !== "ok" ? state : null,
      path: target.path,
    };
  }
  if (!fileId) {
    const url = content.trim();
    return {
      source: {
        src: url,
        name: url.split("/").filter(Boolean).at(-1) ?? url,
        localPath: null,
        url,
        entity: null,
        paged: false,
      },
      missing: false,
      problem: null,
      path: null,
    };
  }
  if (!file) return { source: null, missing: isError, problem: null, path: null };
  return {
    source: {
      src:
        (file.localPath ?? file.sourcePath)
          ? convertFileSrc(file.localPath ?? file.sourcePath ?? "")
          : file.url,
      name: displayTitle(entity ?? file.entity),
      localPath: file.localPath ?? file.sourcePath,
      url: file.url,
      entity: entity ?? file.entity,
      paged: hasPages(file),
    },
    missing: false,
    problem: null,
    path: null,
  };
}

/// Image, video, audio and file blocks. Each shows a File entity (imported into
/// the page's Space on upload, so it also appears under Files) or a web URL.
export function MediaBlock({ node, updateAttributes, extension, editor }: ReactNodeViewProps) {
  // SAFETY: media nodes are always created with `MediaBlockOptions` (`custom-block-extensions.ts`).
  const { kind, spaceId, pageId } = extension.options as MediaBlockOptions;
  // SAFETY: media nodes only ever write `rows` as a string.
  const content = asString(node.attrs.rows as JSONAttrValue | undefined) ?? "";
  // SAFETY: media nodes only ever write `caption` as a string or null.
  const caption = asString(node.attrs.caption as JSONAttrValue | undefined) ?? "";
  // SAFETY: a file node only ever writes `page` as a string or null.
  const pageAttr = asString(node.attrs.page as JSONAttrValue | undefined) ?? "";
  const page = Number(pageAttr) >= 1 ? Math.floor(Number(pageAttr)) : null;
  // SAFETY: a file node only ever writes `pageTo` as a string or null.
  const pageToAttr = asString(node.attrs.pageTo as JSONAttrValue | undefined) ?? "";
  const pageTo = Number(pageToAttr) >= 1 ? Math.floor(Number(pageToAttr)) : null;
  const { source, missing, problem, path } = useSource(content);
  const editable = editor.isEditable;
  const [editingPath, setEditingPath] = useState(false);

  // The stored mention label is the file's name, so it follows a rename too (the
  // backend rewrites saved blocks; this catches a page open while it happened).
  const mention = MENTION.exec(content.trim());
  const fresh =
    mention && source ? mentionMarkdown(source.name.replace(/[[\]]/g, ""), mention[2]) : null;
  useEffect(() => {
    if (editable && fresh && fresh !== content.trim()) updateAttributes({ rows: fresh });
  }, [editable, fresh, content, updateAttributes]);

  if (!content.trim()) {
    return (
      <NodeViewWrapper className="my-1" contentEditable={false}>
        <MediaPicker
          kind={kind}
          spaceId={spaceId}
          pageId={pageId}
          onPick={(rows) => updateAttributes({ rows })}
        />
      </NodeViewWrapper>
    );
  }

  const Icon = KINDS[kind].icon;
  /// A file named by its path opens through the app, which tells why when it cannot.
  const openSource = () => {
    if (path) {
      openLocalPath(path).catch((error) =>
        notify.error("Couldn't open the file", { description: reasonOf(error) }),
      );
    } else if (source?.localPath) void openPath(source.localPath);
    else if (source?.url) void openUrl(source.url);
  };
  const revealSource = () => {
    if (path) {
      revealLocalPath(path).catch((error) =>
        notify.error("Couldn't show the file", { description: reasonOf(error) }),
      );
    } else if (source?.localPath) void revealItemInDir(source.localPath);
  };
  /// The preview of a file on this computer failed to load, which the card cannot show.
  const previewFailed = () => {
    if (path) notify.error("Couldn't preview the file", { description: PROBLEM_HINT });
  };
  /// Cmd or Ctrl and a click on the media itself opens it; a plain click is left alone
  /// (it selects the block, and a video or audio player has its own controls).
  const openInNookly = () => {
    const target = source?.entity;
    if (!target) return;
    // A page only means something for a file that is shown page by page.
    const focus =
      kind === "file" && source.paged && page ? { entityId: target.id, page } : undefined;
    useNavStore.getState().openEntity(target.id, target.spaceId, focus);
  };
  const openOnModifierClick = (event: MouseEvent<HTMLElement>) => {
    if (event.metaKey || event.ctrlKey) openSource();
  };
  /// A click on a file's card opens its page in Nookly, and Cmd or Ctrl opens it in a new
  /// tab. The toolbar's Open File is the way to the system viewer. A card with no file
  /// behind it (a web link) opens the link on Cmd or Ctrl.
  const openFileCard = (event: MouseEvent<HTMLElement>) => {
    const modifier = event.metaKey || event.ctrlKey;
    if (kind === "file" && source?.entity) {
      if (modifier) armNewTabIntent();
      openInNookly();
    } else if (modifier) openSource();
  };

  return (
    <NodeViewWrapper className="my-1" contentEditable={false}>
      <div
        className={cn(
          "group/media relative",
          // An image keeps its own width, so the toolbar sits on its corner.
          kind === "image" && source && !missing ? "w-fit min-w-32 max-w-full" : "w-full",
        )}
      >
        {editingPath && path !== null ? (
          <div className="media-picker">
            <TargetForm
              noun={KINDS[kind].noun}
              initial={path}
              submitLabel="Save"
              onSubmit={(rows) => {
                updateAttributes({ rows });
                setEditingPath(false);
              }}
              onCancel={() => setEditingPath(false)}
            />
          </div>
        ) : problem && source ? (
          <div data-testid="media-problem" className="media-card flex items-center gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-accent text-muted-foreground">
              <IconFileOff size={18} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-sm font-medium">{PROBLEMS[problem].title}</span>
              <span className="text-xs text-muted-foreground">{PROBLEMS[problem].detail}</span>
              <span className="truncate font-mono text-xs text-muted-foreground">
                {source.localPath}
              </span>
            </span>
            {editable && (
              <Button
                variant="secondary"
                size="sm"
                className="h-7 shrink-0 gap-1.5"
                onClick={() => setEditingPath(true)}
              >
                <IconPencil className="size-3.5" />
                Edit Path
              </Button>
            )}
          </div>
        ) : missing || !source ? (
          <div className={cn("media-card", !missing && "h-14 animate-pulse")}>
            {missing && (
              <span className="text-sm text-muted-foreground">This file no longer exists.</span>
            )}
          </div>
        ) : kind === "image" && source.src ? (
          // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions -- Cmd or Ctrl and click is a pointer shortcut; the toolbar's Open File is the keyboard way
          <img
            src={source.src}
            alt={caption || source.name}
            className="media-image"
            onClick={openOnModifierClick}
            onError={previewFailed}
          />
        ) : kind === "video" && source.src ? (
          // oxlint-disable-next-line jsx-a11y/media-has-caption -- a user's own video, no captions to offer
          <video
            src={source.src}
            controls
            preload="metadata"
            className="media-video"
            onError={previewFailed}
          />
        ) : (
          // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- Cmd or Ctrl and click is a pointer shortcut; the toolbar's Open File is the keyboard way
          <div
            data-glass-group=""
            className={cn(
              "media-card flex flex-col gap-2",
              kind === "file" && source.entity && "cursor-pointer",
            )}
            onClick={openFileCard}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-accent text-muted-foreground">
                <Icon size={18} />
              </span>
              <span className="flex min-w-0 flex-col">
                <span className="truncate text-sm font-medium">{source.name}</span>
                {kind === "file" && source.paged && (editable || page) ? (
                  <PageField
                    page={page}
                    pageTo={pageTo}
                    editable={editable}
                    onChange={(next) => updateAttributes({ page: next ? String(next) : null })}
                    onChangeTo={(next) => updateAttributes({ pageTo: next ? String(next) : null })}
                  />
                ) : (
                  (source.url ?? path) && (
                    <span className="truncate text-xs text-muted-foreground">
                      {source.url ?? path}
                    </span>
                  )
                )}
              </span>
            </div>
            {kind === "audio" && source.src && (
              // oxlint-disable-next-line jsx-a11y/media-has-caption -- a user's own recording, no captions to offer
              <audio
                src={source.src}
                controls
                preload="metadata"
                className="w-full"
                onError={previewFailed}
              />
            )}
          </div>
        )}
        <div className="media-toolbar">
          {source?.entity && (
            <ToolbarButton label="Open in Nookly" onClick={openInNookly}>
              <IconArrowUpRight className="size-3.5" />
            </ToolbarButton>
          )}
          {source && !problem && (source.localPath || source.url) && (
            <ToolbarButton
              label={source.localPath ? "Open File" : "Open Link"}
              onClick={openSource}
            >
              <IconExternalLink className="size-3.5" />
            </ToolbarButton>
          )}
          {source?.localPath && !problem && (
            <ToolbarButton label="Show in Folder" onClick={revealSource}>
              <IconFolderOpen className="size-3.5" />
            </ToolbarButton>
          )}
          {editable && path !== null && !problem && (
            <ToolbarButton label="Edit Path" onClick={() => setEditingPath(true)}>
              <IconPencil className="size-3.5" />
            </ToolbarButton>
          )}
          {editable && (
            <ToolbarButton
              label={`Replace ${KINDS[kind].noun[0]?.toUpperCase()}${KINDS[kind].noun.slice(1)}`}
              onClick={() => updateAttributes({ rows: "" })}
            >
              <IconReplace className="size-3.5" />
            </ToolbarButton>
          )}
        </div>
      </div>
      {(kind === "image" || kind === "video") && source && (editable || caption) && (
        <input
          value={caption}
          onChange={(event) => updateAttributes({ caption: event.target.value || null })}
          readOnly={!editable}
          placeholder="Add a caption"
          aria-label="Caption"
          className="media-caption"
        />
      )}
    </NodeViewWrapper>
  );
}

/// The page of a file the block opens on, and optionally the last page of the interval it is
/// about, in the line under its name. It reads as text, not as a field: a "Page" label and
/// bare digits fields, no box. The file opens on the first page; the last one is for the reader.
/// Plain text when the block is read only. Clicking it must not open the file.
function PageField({
  page,
  pageTo,
  editable,
  onChange,
  onChangeTo,
}: {
  page: number | null;
  pageTo: number | null;
  editable: boolean;
  onChange: (page: number | null) => void;
  onChangeTo: (page: number | null) => void;
}) {
  if (!editable) {
    return (
      <span className="truncate text-xs text-muted-foreground">
        {pageTo ? `Pages ${page} to ${pageTo}` : `Page ${page}`}
      </span>
    );
  }
  return (
    // oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- only keeps a click on the fields from reaching the card, which opens the file
    <div
      className="flex min-w-0 items-center gap-1 text-xs text-muted-foreground focus-within:text-foreground hover:text-foreground"
      onClick={(event) => event.stopPropagation()}
    >
      Page
      <PageNumberInput value={page} label="Open on page" onChange={onChange} />
      to
      <PageNumberInput value={pageTo} label="Open to page" onChange={onChangeTo} />
    </div>
  );
}

function PageNumberInput({
  value,
  label,
  onChange,
}: {
  value: number | null;
  label: string;
  onChange: (page: number | null) => void;
}) {
  return (
    <input
      type="text"
      inputMode="numeric"
      autoComplete="off"
      value={value ?? ""}
      placeholder="..."
      aria-label={label}
      onChange={(event) => {
        const next = Number(event.target.value.replaceAll(/\D/g, "").slice(0, 5));
        onChange(next >= 1 ? next : null);
      }}
      // As wide as its digits (at least the placeholder), so the "to" stays next to the number.
      // SAFETY: a length in characters, which `CSSProperties` can't name as a custom property.
      style={{ "--digits": `${Math.max(3, String(value ?? "").length)}ch` } as CSSProperties}
      className="w-(--digits) min-w-0 bg-transparent p-0 text-xs outline-none placeholder:text-muted-foreground/70"
    />
  );
}

/// Why a preview of a file on this computer can fail: the card cannot say more than this.
const PROBLEM_HINT = "The file may have changed or been moved. Open the file to check it.";

/// The path or link of a block: one field and a button. A value that is neither a full path
/// nor a link is refused with the reason under the field, before anything is saved. A path to
/// a file that is not there is saved all the same: it works again once the file is back.
function TargetForm({
  noun,
  initial,
  submitLabel,
  onSubmit,
  onCancel,
}: {
  noun: string;
  initial: string;
  submitLabel: string;
  onSubmit: (rows: string) => void;
  onCancel: () => void;
}) {
  const [value, setValue] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="flex min-w-0 flex-1 flex-col gap-1"
      onSubmit={(event) => {
        event.preventDefault();
        const message = mediaTargetError(value);
        setError(message);
        if (!message) onSubmit(value.trim());
      }}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <IconInput
          icon={IconLink}
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- opened by the user to type the value, so focus belongs in the field
          autoFocus
          value={value}
          onChange={(event) => {
            setValue(event.target.value);
            if (error) setError(null);
          }}
          onKeyDown={(event) => event.key === "Escape" && onCancel()}
          placeholder="/Users/you/file.pdf or https://"
          aria-label={`Path or link to the ${noun}`}
          aria-invalid={error ? true : undefined}
          className="flex-1"
          inputClassName="h-7 text-xs"
        />
        <Button type="submit" variant="secondary" size="sm" className="h-7">
          {submitLabel}
        </Button>
        <Button type="button" variant="ghost" size="sm" className="h-7" onClick={onCancel}>
          Cancel
        </Button>
      </div>
      <FieldError message={error} />
    </form>
  );
}

/// The empty block: upload a file, pick one already under Files, paste a URL, or, for a File,
/// bring one in from Moodle.
function MediaPicker({
  kind,
  spaceId,
  pageId,
  onPick,
}: {
  kind: MediaKind;
  spaceId: string;
  pageId: string;
  onPick: (rows: string) => void;
}) {
  const queryClient = useQueryClient();
  const { noun, icon: Icon, extensions } = KINDS[kind];
  const [linking, setLinking] = useState(false);

  const upload = useMutation({
    mutationFn: async () => {
      const selected = await open({
        multiple: false,
        directory: false,
        filters: extensions.length > 0 ? [{ name: noun, extensions }] : undefined,
      });
      if (selected === null) return null;
      return importFile(spaceId, selected);
    },
    onSuccess: (file) => {
      if (!file) return;
      void queryClient.invalidateQueries({
        queryKey: qk.files.bySpace(spaceId),
      });
      void queryClient.invalidateQueries({
        queryKey: qk.entities.bySpace(spaceId),
      });
      attachToPage(file.entity.id);
      onPick(mentionMarkdown(file.originalFilename ?? displayTitle(file.entity), file.entity.id));
    },
  });
  const status = useActionStatus(upload);
  // The block still shows the file if attaching it to the page's context fails.
  const attachToPage = (fileId: string) =>
    pageId &&
    void inheritPageContext(queryClient, pageId, fileId).catch(() => {
      notify.error("Couldn't attach the file to this page", {
        description: "Try attaching it again.",
      });
    });
  const pickExisting = (entity: Entity) => {
    attachToPage(entity.id);
    onPick(mentionMarkdown(displayTitle(entity), entity.id));
  };

  return (
    <div className="media-picker">
      <span className="media-picker-title flex items-center gap-2 text-sm text-muted-foreground">
        <Icon className="size-4" />
        Add {kind === "image" ? "an" : "a"} {noun}
      </span>
      {linking ? (
        <TargetForm
          noun={noun}
          initial=""
          submitLabel="Add"
          onSubmit={onPick}
          onCancel={() => setLinking(false)}
        />
      ) : (
        <div className="media-picker-actions">
          <Button
            variant="secondary"
            size="sm"
            className="h-7 gap-1.5"
            onClick={() => !upload.isPending && upload.mutate()}
          >
            <StatusButtonContent
              status={status}
              icon={<IconUpload className="size-3.5" />}
              label="Upload"
              errorLabel="Couldn't import, try again"
            />
          </Button>
          <EntityPickerPopover
            spaceId={spaceId}
            typeFilter="file"
            onSelect={pickExisting}
            trigger={
              <Button variant="ghost" size="sm" className="h-7 gap-1.5">
                <IconFile className="size-3.5" />
                From Files
              </Button>
            }
          />
          <Button
            variant="ghost"
            size="sm"
            className="h-7 gap-1.5"
            onClick={() => setLinking(true)}
          >
            <IconRoute className="size-3.5" />
            Path
          </Button>
          {kind === "file" && <MoodleFilePicker spaceId={spaceId} onPick={pickExisting} />}
        </div>
      )}
    </div>
  );
}
