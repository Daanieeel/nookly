import { useDeviceWord } from "../ui/device-word.ts";
import { Badge } from "../ui/Badge.tsx";
import { Card } from "../ui/kit/Card.tsx";
import { type Column, DataTable } from "../ui/DataTable.tsx";
import { useIsTablet } from "../ui/pane.tsx";
import { FixedTop } from "../ui/fixed-top.tsx";
import { limited } from "../data/limit.ts";
import { ListEmpty } from "../ui/ListEmpty.tsx";
import { Skeleton, SkeletonGroup } from "../ui/kit/Skeleton.tsx";
import { MODULE_ICONS } from "../ui/icons.tsx";
import { ENTITY_FILTERS_NONE } from "../ui/entity-filters.tsx";
import { useRowEdge } from "../ui/row-edge.tsx";
import {
  type FileKindId,
  type FileRecord,
  addFile,
  addFileLink,
  createView,
  updateViewConfig,
  type LabelRecord,
  fileKindOf,
  isDownloading,
  isLinkOnly,
  requestMissingReads,
} from "@nookly/shared/data";
import { useEntityMenu } from "./entity-actions.tsx";
import { EntitySwipe } from "./EntitySwipe.tsx";
import {
  KIND_ICONS,
  KIND_LABELS,
  hasThumbnail,
  kindColor,
  nameOf,
  pathOf,
  viewerFor,
} from "./file-kinds.ts";
import { useFileViewer } from "../ui/file-viewer.tsx";
import {
  IconCalendarEvent,
  IconCategory,
  IconFileText,
  IconLink,
  IconLock,
  IconRefresh,
} from "../ui/generated/glass-icons.tsx";
import { IconBrandDropbox } from "@tabler/icons-react-native";
import { useQuery } from "@tanstack/react-query";
import { File } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { type ReactNode, useState } from "react";
import { Image, Linking, Pressable, View } from "react-native";
import {
  IconLayoutGrid,
  IconList,
  IconPaperclip,
  IconPlus,
  IconSchool,
  IconTag,
} from "../ui/generated/glass-icons.tsx";
import { isUnsortedView } from "@nookly/shared/file-views";
import { useStarterViews } from "./use-starter-views.ts";
import { useLocalWrite, useTextReader } from "../data/context.tsx";
import { FileTextMark, FileTextSection, useFileTextStatus } from "../ui/FileTextStatus.tsx";
import { storePicked } from "../data/files.ts";
import {
  useFile,
  useFiles,
  useFilesContaining,
  useHasUnreadFiles,
  useLabels,
  useSpaces,
  useViews,
} from "../data/queries.ts";
import { labelShelf } from "@nookly/shared/label-shelf";
import { NewFileView, PickedLabels, fileLabelCounts } from "./FileViewSheets.tsx";
import { FloatingField, PASTE_BAR_ROOM, PASTE_BAR_STACK } from "../ui/FloatingField.tsx";
import { FilterField, Presets } from "../ui/ListBar.tsx";
import {
  FILE_DEFAULT,
  FILE_GROUPINGS,
  FILE_ORDERINGS,
  type FileDisplay,
  fileDisplayFromView,
  fileDisplaySchema,
  fileViewConfig,
} from "./file-view.ts";
import { Button, IconButton } from "../ui/Button.tsx";
import { Grid } from "../ui/Grid.tsx";
import { ListControls } from "../ui/ListControls.tsx";
import { useEntityFilters } from "../ui/entity-filters.tsx";
import { Section } from "../ui/Row.tsx";
import { DisplayGroup, LayoutTiles, SelectRow } from "../ui/sheet/DisplayParts.tsx";
import { useDraftPreference } from "../data/preferences.ts";
import { SaveBar } from "../ui/SaveBar.tsx";
import { labelOption } from "./option-badges.tsx";
import { AtAGlance, DetailsPart, MainPart } from "../ui/parts.tsx";
import { PropertyList } from "../ui/Property.tsx";
import { InfoRow } from "../ui/property-rows.tsx";
import { ago, dayLabel, localDay } from "./dates.ts";
import { Text } from "../ui/Text.tsx";
import { useTheme } from "../ui/theme.ts";
import { useRouter } from "expo-router";
import { type DroppedFile, FileDrop } from "../../modules/nookly-window/src/FileDrop.tsx";

function state(file: FileRecord): string {
  if (isDownloading(file)) return "Downloading from your account";
  if (isLinkOnly(file)) return "Link";
  return KIND_LABELS[fileKindOf(nameOf(file))];
}

/// Picks files from the phone's Files app and stores them in the Space; sync uploads
/// them and the other devices download them.
export function useAddFiles(spaceId: string) {
  return useLocalWrite(async (db, _: undefined) => {
    const picked = await File.pickFileAsync({ multipleFiles: true });
    if (picked.canceled) return 0;
    for (const file of picked.result) {
      const stored = await storePicked(file);
      await addFile(db, spaceId, stored.name, stored.uri);
    }
    return picked.result.length;
  });
}

/// Stores files dragged in from another app (each already copied into the temporary
/// folder) in the Space, as picked ones.
function useDropFiles(spaceId: string) {
  return useLocalWrite(async (db, files: DroppedFile[]) => {
    for (const file of files) {
      const stored = await storePicked(new File(file.uri));
      await addFile(db, spaceId, file.name || stored.name, stored.uri);
    }
    return files.length;
  });
}

/// A tablet's Files page takes files dragged in from another app (D86), marked while a
/// drag hovers over it. The phone's stays as it is.
function FilesDropTarget({ spaceId, children }: { spaceId: string; children: ReactNode }) {
  const tablet = useIsTablet();
  const { data: spaces = [] } = useSpaces();
  const drop = useDropFiles(spaceId);
  const [active, setActive] = useState(false);
  if (!tablet) return <>{children}</>;
  const name = spaces.find((s) => s.id === spaceId)?.name ?? "this Space";
  return (
    <FileDrop
      testID="file-drop"
      accessibilityHint="Drop files from another app here to add them"
      onActive={setActive}
      onFiles={(files) => {
        setActive(false);
        drop.mutate(files);
      }}
    >
      {children}
      {active ? (
        <View
          pointerEvents="none"
          className="absolute inset-0 items-center justify-center rounded-lg border-2 border-dashed border-primary bg-primary/10"
        >
          <Text variant="heading">{`Drop to Add to ${name}`}</Text>
        </View>
      ) : null}
    </FileDrop>
  );
}

/// "PDF", "TXT": the type badge on a tile.
const extensionOf = (file: FileRecord) =>
  isLinkOnly(file) ? "LINK" : (nameOf(file).split(".").pop() ?? "").slice(0, 4).toUpperCase();

/// Whether a file asks for a password; undefined while that is being found out.
function useHasPassword(file: FileRecord): boolean | undefined {
  const viewer = useFileViewer();
  const path = pathOf(file);
  const answer = useQuery({
    queryKey: ["file-has-password", path],
    enabled: Boolean(path),
    queryFn: async () => (path ? await viewer.hasPassword(path, nameOf(file)) : false),
  });
  return answer.isError ? false : answer.data;
}

/// What stands where a file with a password would show its picture: a large lock, yellow
/// while the file still waits for it.
function PasswordLock({ waits, small = false }: { waits: boolean; small?: boolean }) {
  const theme = useTheme();
  const fill = waits ? "bg-caution/15" : "bg-foreground/10";
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Has a password"
      className={`items-center justify-center ${small ? "size-full" : "size-20 rounded-3xl"} ${fill}`}
    >
      <IconLock
        size={small ? 22 : 44}
        color={waits ? theme.colors.caution : theme.colors.foreground}
        strokeWidth={1.75}
      />
    </View>
  );
}

/// A picture of the file for the list, as the desktop draws one: the image itself, a PDF's
/// first page, a frame of a video, an Office document's own picture, made by the system.
/// Without one, nothing: the caller shows the kind's icon. The same for a file with a
/// password, whose picture would be the system's padlock.
/// Pictures of files are made a few at a time, not all at once.
const onePicture = limited(3);

function FileThumb({
  file,
  size,
  fallback,
}: {
  file: FileRecord;
  size: number;
  fallback: ReactNode;
}) {
  const viewer = useFileViewer();
  const path = pathOf(file);
  const name = nameOf(file);
  const open = useHasPassword(file) === false;
  const shown = hasThumbnail(file) && open;
  const thumbnail = useQuery({
    queryKey: ["file-thumbnail", path, size],
    enabled: shown && Boolean(path),
    queryFn: () => (path ? onePicture(() => viewer.thumbnail(path, name, size)) : null),
  });
  // The picture itself stands in only when the system could make no thumbnail of it: drawn
  // whole, a photo takes the memory of its every pixel, and a page of them more than the phone has.
  const picture =
    thumbnail.data ?? (shown && thumbnail.isSuccess && fileKindOf(name) === "image" ? path : null);
  if (!picture) return fallback;
  return (
    <Image
      testID="file-thumb"
      source={{ uri: picture }}
      resizeMode="cover"
      className="size-full"
      accessibilityIgnoresInvertColors
    />
  );
}

/// What the Files page shows while its files are read: tiles or rows in the shape of the real
/// ones, so the page does not jump when they arrive.
function FilesSkeleton({ grid }: { grid: boolean }) {
  return (
    <SkeletonGroup label="Loading files">
      {grid ? (
        <Grid min={140} max={6}>
          {Array.from({ length: 6 }, (_, i) => (
            <View key={i} className="gap-2">
              <Skeleton height={undefined} radius={16} className="aspect-square w-full" />
              <Skeleton height={14} width="80%" radius={5} />
              <Skeleton height={12} width="55%" radius={5} />
            </View>
          ))}
        </Grid>
      ) : (
        Array.from({ length: 6 }, (_, i) => (
          <View key={i} className="min-h-14 flex-row items-center gap-3 py-2">
            <Skeleton width={40} height={40} radius={10} />
            <View className="flex-1 gap-1.5">
              <Skeleton height={14} width="65%" radius={5} />
              <Skeleton height={12} width="40%" radius={5} />
            </View>
          </View>
        ))
      )}
    </SkeletonGroup>
  );
}

function FileTile({ file, row = false }: { file: FileRecord; row?: boolean }) {
  const text = useFileTextStatus(file.entity.id);
  const locked = useHasPassword(file) === true;
  const entityMenu = useEntityMenu();
  const router = useRouter();
  const theme = useTheme();
  const edge = useRowEdge({ inSwipeRow: true });
  const name = nameOf(file);
  const Glyph = isLinkOnly(file)
    ? file.provider === "dropbox"
      ? IconBrandDropbox
      : IconLink
    : KIND_ICONS[fileKindOf(name)];
  // A link is quiet, as on the desktop; the rest take their kind's colour.
  const tint = isLinkOnly(file)
    ? file.provider === "dropbox"
      ? theme.colors.primary
      : theme.colors.mutedForeground
    : kindColor(fileKindOf(name), theme.colors);
  const added = new Date(file.entity.createdAt).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
  });
  if (row) {
    return (
      <EntitySwipe entity={file.entity}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={name}
          accessibilityValue={text?.icon ? { text: text.label } : undefined}
          onPress={() => router.push(`/entity/${file.entity.id}`)}
          onLongPress={() => entityMenu(file.entity)}
          style={edge}
          className="min-h-14 flex-row items-center gap-3 py-2 active:opacity-70"
        >
          <Card radius={10} className="size-10 items-center justify-center">
            <FileThumb
              file={file}
              size={120}
              fallback={
                locked ? (
                  <PasswordLock waits={text?.icon === "lock"} small />
                ) : (
                  <Glyph size={22} color={tint} strokeWidth={1.75} />
                )
              }
            />
          </Card>
          <View className="flex-1">
            <Text numberOfLines={1} className="font-medium">
              {name}
            </Text>
            <Text variant="small" tone="muted" numberOfLines={1}>
              {`${state(file)} · ${added}`}
            </Text>
          </View>
          {text ? <FileTextMark status={text} size={18} /> : null}
        </Pressable>
      </EntitySwipe>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={name}
      accessibilityValue={text?.icon ? { text: text.label } : undefined}
      onPress={() => router.push(`/entity/${file.entity.id}`)}
      onLongPress={() => entityMenu(file.entity)}
      className="gap-2 active:opacity-80"
    >
      <Card radius={16} className="aspect-square items-center justify-center">
        <FileThumb
          file={file}
          size={400}
          fallback={
            locked ? (
              <PasswordLock waits={text?.icon === "lock"} />
            ) : (
              <Glyph size={44} color={tint} strokeWidth={1.5} />
            )
          }
        />
        <View className="absolute bottom-2 left-2">
          <Badge label={extensionOf(file)} variant="secondary" size="sm" />
        </View>
      </Card>
      <View className="gap-0.5 px-0.5">
        <Text numberOfLines={2} className="font-medium leading-tight">
          {name}
        </Text>
        <View className="flex-row items-center gap-1.5">
          <Text variant="small" tone="muted" numberOfLines={1} className="shrink">
            {`${state(file)} · ${added}`}
          </Text>
          {text ? <FileTextMark status={text} /> : null}
        </View>
      </View>
    </Pressable>
  );
}

/// The bar to paste a link to a file kept elsewhere, floating at the bottom of the Files page
/// as on Bookmarks; files themselves come from the + at the top.
export function FilePasteBar({ spaceId }: { spaceId: string }) {
  const [link, setLink] = useState("");
  const addLink = useLocalWrite((db, url: string) => addFileLink(db, spaceId, url));
  const submit = () => link.trim() && addLink.mutate(link, { onSuccess: () => setLink("") });
  return (
    <FloatingField
      label="Paste a link to add it"
      sendLabel="Add Link"
      value={link}
      onChangeText={setLink}
      onSubmit={submit}
      error={addLink.error?.message}
    />
  );
}

const kindOf = (f: FileRecord): FileKindId | "link" =>
  isLinkOnly(f) ? "link" : fileKindOf(nameOf(f));
const kindLabel = (k: FileKindId | "link") => (k === "link" ? "Links" : KIND_LABELS[k]);

/// A file's kind as its icon, where it has no thumbnail.
function KindIcon({ file }: { file: FileRecord }) {
  const theme = useTheme();
  const kind = fileKindOf(nameOf(file));
  const Glyph = KIND_ICONS[kind];
  return <Glyph size={14} color={kindColor(kind, theme.colors)} strokeWidth={1.75} />;
}

function TableTextMark({ id }: { id: string }) {
  const text = useFileTextStatus(id);
  return text?.icon ? (
    <View accessible accessibilityLabel={text.label}>
      <FileTextMark status={text} />
    </View>
  ) : null;
}

/// A tablet's list of files, the desktop's table (5.5): the file with its thumbnail, what
/// kind or where it is, and when it was added; swipe actions and the menu kept (D76).
function FileTable({ files }: { files: readonly FileRecord[] }) {
  const entityMenu = useEntityMenu();
  const router = useRouter();
  const columns: Column<FileRecord>[] = [
    {
      id: "name",
      label: "Name",
      width: "fill",
      sortValue: nameOf,
      render: (file) => (
        <View className="flex-row items-center gap-2">
          <View className="size-7 items-center justify-center overflow-hidden rounded-md border border-border bg-secondary">
            <FileThumb file={file} size={64} fallback={<KindIcon file={file} />} />
          </View>
          <Text numberOfLines={1} className="flex-1">
            {nameOf(file)}
          </Text>
          <TableTextMark id={file.entity.id} />
        </View>
      ),
    },
    {
      id: "kind",
      label: "Kind",
      width: 200,
      hideBelow: 600,
      sortValue: state,
      render: (file) => (
        <Text tone="muted" numberOfLines={1}>
          {state(file)}
        </Text>
      ),
    },
    {
      id: "added",
      label: "Added",
      width: 110,
      sortValue: (file) => file.entity.createdAt,
      render: (file) => <Text tone="muted">{ago(file.entity.createdAt)}</Text>,
    },
  ];
  return (
    <DataTable
      label="Files"
      rows={files}
      columns={columns}
      keyOf={(file) => file.entity.id}
      titleOf={nameOf}
      onPress={(file) => router.push(`/entity/${file.entity.id}`)}
      onLongPress={(file) => entityMenu(file.entity)}
      wrapRow={(file, node) => <EntitySwipe entity={file.entity}>{node}</EntitySwipe>}
    />
  );
}

/// "Today", "This week", "This month", "Earlier": when a file was added, by whole days.
function addedGroup(f: FileRecord, today = localDay()): string {
  const days = Math.round(
    (Date.parse(today) - Date.parse(localDay(new Date(f.entity.createdAt)))) / 86_400_000,
  );
  return days <= 0 ? "Today" : days <= 6 ? "This week" : days <= 30 ? "This month" : "Earlier";
}

/// A file in no course and with no label: the ones still to file, as the desktop's Unsorted.
const isUnsorted = (f: FileRecord) => f.courses.length === 0 && f.labelIds.length === 0;

/// The distinct courses or owners across the files, by title.
function distinctOwners<T extends { id: string; title: string }>(lists: T[][]): T[] {
  const byId = new Map(lists.flat().map((o) => [o.id, { ...o, title: o.title || "Untitled" }]));
  return [...byId.values()].sort((a, b) =>
    a.title.localeCompare(b.title, undefined, { sensitivity: "base" }),
  );
}

/// Whether a file's name, its original name, a label, its course or what it is attached to
/// has the text typed, or the file's own words do (`inside`), as on the desktop.
function matchesFile(
  file: FileRecord,
  query: string,
  labels: LabelRecord[],
  inside: ReadonlySet<string> | undefined,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q || inside?.has(file.entity.id)) return true;
  return [
    nameOf(file),
    file.originalFilename ?? "",
    file.entity.key,
    ...labels.filter((l) => file.labelIds.includes(l.id)).map((l) => l.name),
    ...file.courses.map((c) => c.title),
    ...file.attachedTo.map((o) => o.title),
  ]
    .join(" ")
    .toLowerCase()
    .includes(q);
}

/// Files in the order and groups picked, as the desktop's `file-model.ts`. By label, a file
/// shows under each of its labels, in the labels' order, and those with none last.
function fileGroups(files: FileRecord[], display: FileDisplay, labels: LabelRecord[]) {
  const ordered = [...files].sort((a, b) =>
    display.ordering === "name"
      ? nameOf(a).localeCompare(nameOf(b))
      : display.ordering === "oldest"
        ? a.entity.createdAt.localeCompare(b.entity.createdAt)
        : b.entity.createdAt.localeCompare(a.entity.createdAt),
  );
  if (display.grouping === "course" || display.grouping === "attached") {
    const of = (f: FileRecord) => (display.grouping === "course" ? f.courses : f.attachedTo);
    const owners = new Map(ordered.flatMap((f) => of(f).map((o) => [o.id, o.title || "Untitled"])));
    return [
      ...[...owners]
        .sort(([, a], [, b]) => a.localeCompare(b, undefined, { sensitivity: "base" }))
        .map(([id, title]) => ({
          title,
          items: ordered.filter((f) => of(f).some((o) => o.id === id)),
        })),
      {
        title: display.grouping === "course" ? "No course" : "Not attached",
        items: ordered.filter((f) => of(f).length === 0),
      },
    ].filter((g) => g.items.length > 0);
  }
  if (display.grouping === "label") {
    return [
      ...labels.map((label) => ({
        title: label.name,
        items: ordered.filter((f) => f.labelIds.includes(label.id)),
      })),
      { title: "No label", items: ordered.filter((f) => f.labelIds.length === 0) },
    ].filter((g) => g.items.length > 0);
  }
  const key =
    display.grouping === "kind"
      ? (f: FileRecord) => kindLabel(kindOf(f))
      : display.grouping === "added"
        ? (f: FileRecord) => addedGroup(f)
        : () => "";
  const groups = new Map<string, FileRecord[]>();
  for (const f of ordered) groups.set(key(f), [...(groups.get(key(f)) ?? []), f]);
  return [...groups.entries()].map(([title, items]) => ({ title, items }));
}

/// The desktop's Reindex: asks for every file without search text that this phone can
/// read, shown while one could not be read.
function ReindexFiles({ spaceId, files }: { spaceId: string; files: readonly FileRecord[] }) {
  const reader = useTextReader();
  const theme = useTheme();
  const { data: unread } = useHasUnreadFiles(files.map((f) => f.entity.id));
  const reindex = useLocalWrite((db, space: string) =>
    requestMissingReads(db, reader.canRead, space),
  );
  if (!unread) return null;
  return (
    <View className="flex-row">
      <Button
        label="Reindex"
        variant="secondary"
        size="sm"
        icon={<IconRefresh size={16} color={theme.colors.foreground} />}
        onPress={() => reindex.mutate(spaceId)}
      />
    </View>
  );
}

/// A Space's files as tiles or a list, filtered by kind and label, grouped and ordered as
/// on the desktop; the bar to paste a link floats over its end (`FilePasteBar`).
export function FileRows({ spaceId }: { spaceId: string }) {
  const device = useDeviceWord();
  const { data: files = [], isPending: loading } = useFiles(spaceId);
  const { data: labels = [] } = useLabels(spaceId);
  const { data: views = [] } = useViews({ spaceId, module: "files" });
  useStarterViews(spaceId);
  const theme = useTheme();
  const draft = useDraftPreference<FileDisplay>(
    `files.display.${spaceId}`,
    fileDisplaySchema,
    FILE_DEFAULT,
  );
  const display = draft.value;
  const setDisplay = draft.set;
  const tablet = useIsTablet();
  const view = draft.viewId ?? "all";
  const [note, setNote] = useState<string | null>(null);
  // The search text: a saved View keeps it, the plain page only holds what is typed.
  const [query, setQuery] = useState("");
  const { data: inside } = useFilesContaining(query);
  const kinds = [...new Set(files.map(kindOf))];
  const used = labels.filter((l) => files.some((f) => f.labelIds.includes(l.id)));
  const own = useEntityFilters(display, (next) => setDisplay({ ...display, ...next }));
  const shelf = labelShelf(
    files,
    (f) => f.labelIds,
    display.shelf,
    (id) => labels.find((l) => l.id === id)?.name ?? id,
  );
  const courses = distinctOwners(files.map((f) => f.courses));
  const attached = distinctOwners(files.map((f) => f.attachedTo));
  const unsortedCount = files.filter(isUnsorted).length;
  const shown = shelf.shown.filter(
    (f) =>
      (display.kinds.length === 0 || display.kinds.includes(kindOf(f))) &&
      (display.labels.length === 0 || display.labels.some((id) => f.labelIds.includes(id))) &&
      (display.courses.length === 0 || f.courses.some((c) => display.courses.includes(c.id))) &&
      (display.attached.length === 0 ||
        f.attachedTo.some((o) => display.attached.includes(o.id))) &&
      (!display.unsorted || isUnsorted(f)) &&
      matchesFile(f, query, labels, inside) &&
      own.passes(f.entity),
  );
  const groups = fileGroups(shown, display, used);
  const saveView = useLocalWrite((db, id: string) =>
    updateViewConfig(db, id, fileViewConfig(display, query)),
  );
  const saveAsView = useLocalWrite((db, input: { title: string; value: FileDisplay }) =>
    createView(db, spaceId, {
      title: input.title,
      module: "files",
      config: fileViewConfig(input.value, query),
    }),
  );
  const counts = fileLabelCounts(files, labels);
  const [making, setMaking] = useState(false);
  const openView = (id: string) => {
    setNote(null);
    if (id === "all") {
      setQuery("");
      return draft.open(null);
    }
    const saved = views.find((v) => v.entity.id === id);
    if (!saved) return;
    const opened = fileDisplayFromView(saved.config, {
      labelIds: labels.map((l) => l.id),
      kinds,
      courseIds: courses.map((c) => c.id),
      attachedIds: attached.map((o) => o.id),
    });
    setQuery(opened.query ?? "");
    draft.open({ id, value: opened.display });
    if (opened.ignored.length > 0) {
      setNote(
        `This view also uses ${opened.ignored.join(", ")}, which the ${device} doesn't show yet.`,
      );
    }
  };
  return (
    <FilesDropTarget spaceId={spaceId}>
      <View className="gap-4">
        <ListControls
          title="Files"
          count={files.length}
          filters={[
            {
              label: "Kind",
              icon: IconCategory,
              values: display.kinds,
              options: kinds.map((k) => ({
                id: k,
                label: kindLabel(k),
                glyph: k === "link" ? IconLink : KIND_ICONS[k],
              })),
              onChange: (next) => setDisplay({ ...display, kinds: next }),
            },
            {
              label: "Labels",
              icon: IconTag,
              values: display.labels,
              options: used.map(labelOption),
              onChange: (next) => setDisplay({ ...display, labels: next }),
            },
            {
              label: "Course",
              icon: IconSchool,
              values: display.courses,
              options: courses.map((c) => ({ id: c.id, label: c.title, glyph: IconSchool })),
              onChange: (next) => setDisplay({ ...display, courses: next }),
            },
            {
              label: "Attached to",
              icon: IconPaperclip,
              values: display.attached,
              options: attached.map((o) => ({ id: o.id, label: o.title })),
              onChange: (next) => setDisplay({ ...display, attached: next }),
            },
            ...own.fields,
          ]}
          display={<FileDisplayPanel display={display} onChange={setDisplay} />}
        />
        <FilterField label="Search files" value={query} onChange={setQuery} />
        {files.length > 0 ? (
          <FixedTop>
            <View className="gap-2">
              <View className="flex-row items-center gap-2">
                <View className="flex-1">
                  <Presets
                    label="Views"
                    value={view}
                    onChange={openView}
                    options={[
                      { id: "all", label: "All" },
                      ...views.map((v) => ({
                        id: v.entity.id,
                        label: `${v.entity.title || "Untitled"}${
                          isUnsortedView(v.config) ? ` ${unsortedCount}` : ""
                        }`,
                      })),
                    ]}
                  />
                </View>
                <IconButton
                  label="New View"
                  variant="secondary"
                  icon={<IconPlus size={18} color={theme.colors.foreground} />}
                  onPress={() => setMaking(true)}
                />
              </View>
            </View>
          </FixedTop>
        ) : null}
        <PickedLabels
          picked={display.shelf}
          labels={labels}
          counts={counts}
          onChange={(picked) => setDisplay({ ...display, shelf: picked })}
          showsFiles={shelf.shown.length > 0}
        />
        <NewFileView
          open={making}
          onOpenChange={setMaking}
          labels={labels}
          counts={counts}
          picked={display.shelf}
          onCreate={async (title, picked) => {
            const value = { ...display, shelf: picked };
            const id = await saveAsView.mutateAsync({ title, value });
            setNote(null);
            draft.open({ id, value });
          }}
        />
        {note ? (
          <Text variant="small" tone="muted">
            {note}
          </Text>
        ) : null}
        <ReindexFiles spaceId={spaceId} files={files} />
        {loading ? <FilesSkeleton grid={display.layout === "grid"} /> : null}
        <ListEmpty
          glyph={MODULE_ICONS.files}
          total={loading ? 1 : files.length}
          shown={loading ? 1 : groups.length}
          nothingYet={{ title: "No Files", message: "Tap + to add some, or paste a link below." }}
          onClear={() => {
            setQuery("");
            setDisplay({
              ...display,
              kinds: [],
              labels: [],
              courses: [],
              attached: [],
              unsorted: false,
              shelf: [],
              ...ENTITY_FILTERS_NONE,
            });
          }}
        />
        {groups.length === 0
          ? null
          : groups.map((group) => (
              <Section key={group.title || "all"} title={group.title || undefined}>
                {display.layout === "grid" ? (
                  <Grid min={140} max={6}>
                    {group.items.map((file) => (
                      <FileTile key={file.entity.id} file={file} />
                    ))}
                  </Grid>
                ) : tablet ? (
                  <FileTable files={group.items} />
                ) : (
                  group.items.map((file) => <FileTile key={file.entity.id} file={file} row />)
                )}
              </Section>
            ))}
        {/* Room for the paste bar floating over the end of the list. */}
        <View style={{ height: PASTE_BAR_ROOM }} />
        <SaveBar
          dirty={draft.dirty}
          above={PASTE_BAR_STACK}
          onDiscard={draft.discard}
          onSave={async () => {
            if (draft.viewId) {
              await saveView.mutateAsync(draft.viewId);
              draft.commit();
            } else draft.save();
          }}
          onSaveAsView={
            draft.viewId
              ? undefined
              : async (title) => {
                  const id = await saveAsView.mutateAsync({ title, value: display });
                  draft.open({ id, value: display });
                }
          }
        />
      </View>
    </FilesDropTarget>
  );
}

/// Layout, grouping and ordering; the save bar keeps a change or makes it a View.
function FileDisplayPanel({
  display,
  onChange,
}: {
  display: FileDisplay;
  onChange: (next: FileDisplay) => void;
}) {
  return (
    <View className="gap-3">
      <LayoutTiles
        tiles={[
          { id: "grid", label: "Grid", icon: IconLayoutGrid },
          { id: "list", label: "List", icon: IconList },
        ]}
        value={display.layout}
        onSelect={(layout) => onChange({ ...display, layout })}
      />
      <DisplayGroup>
        <SelectRow
          label="Grouping"
          value={display.grouping}
          options={[...FILE_GROUPINGS]}
          onChange={(grouping) => onChange({ ...display, grouping })}
        />
        <SelectRow
          label="Ordering"
          value={display.ordering}
          options={[...FILE_ORDERINGS]}
          onChange={(ordering) => onChange({ ...display, ordering })}
        />
      </DisplayGroup>
    </View>
  );
}

/// The file on its page: a picture of its first page (or the image itself, or the start of
/// its text) that opens it full screen in the viewer.
function Preview({ file }: { file: FileRecord }) {
  const router = useRouter();
  const theme = useTheme();
  const path = pathOf(file);
  const name = nameOf(file);
  const kind = viewerFor(file);
  const viewer = useFileViewer();
  const password = useHasPassword(file);
  const open = password === false;
  const status = useFileTextStatus(file.entity.id);
  const thumbnail = useQuery({
    queryKey: ["file-thumbnail", path],
    enabled: open && Boolean(path) && kind !== "text" && kind !== "none",
    queryFn: async () => (path ? await viewer.thumbnail(path, name, 600) : null),
  });
  const text = useQuery({
    queryKey: ["file-text-start", path],
    enabled: Boolean(path) && kind === "text",
    queryFn: async () => (path ? (await new File(path).text()).slice(0, 4000) : ""),
  });
  if (!path || kind === "none") return null;
  const picture = thumbnail.data ?? (fileKindOf(name) === "image" ? path : null);
  const Glyph = KIND_ICONS[fileKindOf(name)];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`View ${name}`}
      onPress={() => router.push(`/file/${file.entity.id}`)}
      className="overflow-hidden rounded-xl border border-border bg-secondary active:opacity-80"
    >
      {kind === "text" ? (
        <Text numberOfLines={14} className="p-3 font-mono text-sm">
          {text.data ?? ""}
        </Text>
      ) : picture ? (
        <Image source={{ uri: picture }} resizeMode="contain" className="aspect-[4/3] w-full" />
      ) : (
        <View className="aspect-[4/3] w-full items-center justify-center">
          {password ? (
            <PasswordLock waits={status?.icon === "lock"} />
          ) : (
            <Glyph size={56} color={kindColor(fileKindOf(name), theme.colors)} strokeWidth={1.5} />
          )}
        </View>
      )}
    </Pressable>
  );
}

/// A file's own page: the file in the page, as far as the phone can show it; what it is
/// and where it came from in the details.
export function FileDetail({ id }: { id: string }) {
  const device = useDeviceWord();
  const theme = useTheme();
  const muted = theme.colors.mutedForeground;
  const { data: file } = useFile(id);
  if (!file) return null;
  const path = pathOf(file);
  const link = file.url;
  const name = nameOf(file);
  const open = async () => {
    if (path && (await Sharing.isAvailableAsync())) await Sharing.shareAsync(path);
  };
  return (
    <>
      <AtAGlance>
        <PropertyList>
          <InfoRow
            icon={<IconCategory size={20} color={muted} />}
            label="Kind"
            value={KIND_LABELS[fileKindOf(name)]}
          />
          <InfoRow
            icon={<IconCalendarEvent size={20} color={muted} />}
            label="Added"
            value={dayLabel(file.entity.createdAt.slice(0, 10))}
          />
        </PropertyList>
      </AtAGlance>
      <MainPart>
        <View className="gap-4">
          <Preview file={file} />
          <FileTextSection id={file.entity.id} />
          {path ? (
            <Button label="Open In…" variant="secondary" onPress={() => void open()} />
          ) : null}
          {isLinkOnly(file) && link ? (
            <Button
              label="Open Link"
              variant="secondary"
              onPress={() => void Linking.openURL(link)}
            />
          ) : null}
          {isDownloading(file) ? (
            <Text tone="muted">
              The contents are in your account. They arrive when this {device} has synced.
            </Text>
          ) : null}
        </View>
      </MainPart>
      <DetailsPart>
        <View className="gap-3">
          <Text tone="muted">{state(file)}</Text>
          <PropertyList>
            <InfoRow
              icon={<IconCategory size={20} color={muted} />}
              label="Kind"
              value={KIND_LABELS[fileKindOf(name)]}
            />
            <InfoRow
              icon={<IconFileText size={20} color={muted} />}
              label="File name"
              value={name}
            />
            <InfoRow
              icon={<IconLink size={20} color={muted} />}
              label={link ? "Source" : "Location"}
              value={link ?? file.sourcePath ?? "In Nookly"}
            />
            <InfoRow
              icon={<IconCalendarEvent size={20} color={muted} />}
              label="Added"
              value={dayLabel(file.entity.createdAt.slice(0, 10))}
            />
          </PropertyList>
        </View>
      </DetailsPart>
    </>
  );
}
