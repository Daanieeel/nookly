import { useAnchor } from "../ui/sheet/anchor.ts";
import { type EntityRecord, markOpened, renameEntity } from "@nookly/shared/data";
import { IconDots, IconSearch } from "../ui/generated/glass-icons.tsx";
import { Stack } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, TextInput, View } from "react-native";
import { TOOLBAR_HEIGHT } from "../editor/EditorToolbar.tsx";
import { useFindBar } from "../editor/FindBar.tsx";
import { useToolbar } from "../editor/toolbar-store.ts";
import { useAppData, useLocalWrite } from "../data/context.tsx";
import { useEntity, useSpaces } from "../data/queries.ts";
import { Badge, SpaceDot } from "../ui/Badge.tsx";
import { useTheme } from "../ui/theme.ts";
import { IconButton } from "../ui/Button.tsx";
import { Screen } from "../ui/Screen.tsx";
import { Text } from "../ui/Text.tsx";
import { ConflictBadge } from "./ConflictBadge.tsx";
import { useDetails, useDetailsFor } from "../shell/DetailsDrawer.tsx";
import { useMirrored } from "../shell/PageHost.tsx";
import { useInspectorShown, useIsTablet } from "../ui/pane.tsx";
import { GlanceProvider, PartProvider } from "../ui/parts.tsx";
import { ItemParts } from "./ItemParts.tsx";
import { TaskStepper } from "./TaskDetail.tsx";
import { useReadOnly } from "./useReadOnly.ts";
import { type MenuEntry, useMenu } from "../ui/menu.tsx";
import { TOOLBAR_ICONS } from "../ui/toolbar-icons.ts";
import { useEntityActions } from "./entity-actions.tsx";
import { BAR_BUTTON } from "../ui/bar.ts";

function TitleField({ entity, readOnly }: { entity: EntityRecord; readOnly: boolean }) {
  const [title, setTitle] = useState(entity.title);
  useEffect(() => setTitle(entity.title), [entity.title]);
  const rename = useLocalWrite((db, next: string) => renameEntity(db, entity.id, next));
  return (
    <TextInput
      accessibilityLabel="Title"
      value={title}
      editable={!readOnly}
      placeholder="Untitled"
      onChangeText={setTitle}
      onEndEditing={() => title !== entity.title && rename.mutate(title.trim())}
      multiline
      className="p-0 font-heading text-xl text-foreground placeholder:text-muted-foreground"
    />
  );
}

/// One entity, as its own type shows it: a top bar (back, key, more), the title, and the
/// parts of the type that belong in the middle of the page. Everything else, the properties
/// and settings, sits in the details: beside the page on a wide iPad, else behind it, a
/// swipe or the details button away.
export function EntityScreen({ id, embedded = false }: { id: string; embedded?: boolean }) {
  const { db } = useAppData();
  const { data: entity, isLoading } = useEntity(id);
  const inspector = useInspectorShown();
  useEffect(() => {
    void markOpened(db, id);
  }, [db, id]);
  if (isLoading) return null;
  if (!entity) {
    return (
      <Screen>
        <Text tone="muted">This item isn't on this device.</Text>
      </Screen>
    );
  }
  return <OpenEntity entity={entity} embedded={embedded} details={!inspector} />;
}

/// Whether an item's page is a text to search in (a Note, a Jot), as the desktop's find in page.
const isSearchable = (entity: EntityRecord) => entity.type === "note" || entity.type === "jot";

/// Opens the find bar over the page, or closes it when it is open.
const toggleFind = () => useFindBar.setState((find) => ({ open: !find.open }));

/// What the native bar over an item on a phone carries on its right: find in the page, the
/// details and the more menu. Back is the system's own button.
function BarActions({ entity, menu }: { entity: EntityRecord; menu: MenuEntry[] }) {
  const present = useMenu();
  const details = useDetails();
  return (
    <Stack.Toolbar placement="right">
      {isSearchable(entity) ? (
        <Stack.Toolbar.Button
          icon={TOOLBAR_ICONS.search}
          {...BAR_BUTTON}
          accessibilityLabel="Find in Page"
          onPress={toggleFind}
        />
      ) : null}
      {details ? (
        <Stack.Toolbar.Button
          icon={details.open ? TOOLBAR_ICONS.hideDetails : TOOLBAR_ICONS.showDetails}
          {...BAR_BUTTON}
          accessibilityLabel={details.open ? "Hide Details" : "Show Details"}
          onPress={() => (details.open ? details.hide() : details.show())}
        />
      ) : null}
      {menu.length > 0 ? (
        <Stack.Toolbar.Button
          icon={TOOLBAR_ICONS.more}
          {...BAR_BUTTON}
          accessibilityLabel="More"
          onPress={() => present.show(entity.title || entity.key, menu)}
        />
      ) : null}
    </Stack.Toolbar>
  );
}

function OpenEntity({
  entity,
  embedded,
  details,
}: {
  entity: EntityRecord;
  embedded: boolean;
  /// Whether its details wait behind the app (a phone), not beside the page.
  details: boolean;
}) {
  const { data: spaces = [] } = useSpaces();
  // The same page in the other, focused group is the one that edits (6.1).
  const mirrored = useMirrored();
  const readOnly = useReadOnly(entity) || mirrored;
  const theme = useTheme();
  const present = useMenu();
  const menu = useEntityActions()(entity, "more");
  // The details' own more button opens the menu as it is now, without registering the
  // item again on every render.
  const latestMore = useRef(() => {});
  useEffect(() => {
    latestMore.current = () => present.show(entity.title || entity.key, menu);
  });
  const more = useCallback(() => latestMore.current(), []);
  useDetailsFor(details ? { id: entity.id, more: menu.length > 0 ? more : undefined } : null);
  const tablet = useIsTablet();
  const moreAnchor = useAnchor();
  const space = spaces.find((s) => s.id === entity.spaceId);
  // On a phone the system's bar over the page carries back, the details and the more
  // menu; beside the details pane (tablet, split view) they sit in the page's first row.
  const bar = !embedded && !tablet;
  const toolbarUp = useToolbar((s) => s.focused);
  // The find bar belongs to the page it was opened on.
  useEffect(() => () => useFindBar.setState({ open: false }), [entity.id]);
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      className="flex-1"
    >
      {bar ? <BarActions entity={entity} menu={menu} /> : null}
      <Screen>
        <View className="gap-2">
          <View className="flex-row flex-wrap items-center gap-2">
            <Text variant="small" tone="muted">
              {entity.key}
            </Text>
            {space ? <SpaceDot color={space.color} /> : null}
            <Text variant="small" tone="muted">
              {space?.name ?? ""}
            </Text>
            {entity.deletedAt ? <Badge label="In Trash" variant="destructive" /> : null}
            {mirrored ? (
              <Badge label="Editing in the other group" />
            ) : readOnly && !entity.deletedAt ? (
              <Badge label="View only" />
            ) : null}
            {entity.type === "task" ? (
              <TaskStepper id={entity.id} spaceId={entity.spaceId} />
            ) : null}
            <ConflictBadge entityId={entity.id} />
            <View className="flex-1" />
            {!bar && isSearchable(entity) ? (
              <IconButton
                label="Find in Page"
                icon={<IconSearch size={22} color={theme.colors.mutedForeground} />}
                onPress={toggleFind}
              />
            ) : null}
            {!bar && menu.length > 0 ? (
              // The item's menu hangs from this button on a tablet (6).
              <View ref={moreAnchor.ref} collapsable={false}>
                <IconButton
                  label="More"
                  icon={<IconDots size={22} color={theme.colors.mutedForeground} />}
                  onPress={() =>
                    present.show(entity.title || entity.key, menu, { anchor: moreAnchor })
                  }
                />
              </View>
            ) : null}
          </View>
          <TitleField entity={entity} readOnly={readOnly} />
        </View>
        <GlanceProvider value={details}>
          <PartProvider value="main">
            <ItemParts entity={entity} readOnly={readOnly} />
          </PartProvider>
        </GlanceProvider>
      </Screen>
      {/* Room for the toolbar riding on the keyboard, so the caret never hides under it. */}
      {toolbarUp ? <View style={{ height: TOOLBAR_HEIGHT }} /> : null}
    </KeyboardAvoidingView>
  );
}
