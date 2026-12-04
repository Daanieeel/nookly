import {
  IconArrowUpRight,
  IconCopyPlus,
  IconExternalLink,
  IconFingerprint,
  IconFileExport,
  IconFolderShare,
  IconPlus,
  IconLink,
  IconLinkPlus,
  IconPinned,
  IconPinnedOff,
  IconRestore,
  IconTag,
  IconTrash,
} from "#/components/icons.tsx";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { CSSProperties } from "react";
import { useCloseAfterSuccess } from "#/components/action-feedback.tsx";
import { NewLabelForm } from "#/components/label-manager.tsx";
import { SpaceGlyph } from "#/components/spotlight.tsx";
import { trashEntity } from "#/components/trash-entity.ts";
import { pickableRelationshipTypes } from "#/features/relationships/RelationshipsPanel.tsx";
import { RelatePicker } from "#/features/relationships/RelatePickerPopover.tsx";
import { duplicateEntity, restoreEntity, updateEntity } from "#/lib/api/entities.ts";
import { attachLabel, detachLabel, listLabels, listLabelsForEntity } from "#/lib/api/labels.ts";
import { createRelationship, listRelationshipTypes } from "#/lib/api/relationships.ts";
import { hasArchiveFormat, isPortableType } from "#/lib/api/portable.ts";
import { listSpaces } from "#/lib/api/spaces.ts";
import {
  ANKI_FILE_LABEL,
  nooklyFileLabel,
  saveAnkiFile,
  saveNooklyFile,
} from "#/features/portable/save-nookly-file.tsx";
import type { Entity } from "#/lib/api/types.ts";
import { copyDeepLink, copyEntityLink, copyText } from "#/lib/clipboard.ts";
import { viewAfterTrash } from "#/lib/modules.ts";
import { useNavStore } from "#/lib/store/nav.ts";
import {
  type EntityRecord,
  type EntityTarget,
  type MenuAction,
  type MenuSubItem,
  registerActions,
} from "./registry";
import { PickerFeedback } from "./picker-feedback";
import { qk } from "#/lib/query-keys.ts";

/// The baseline every entity gets for free (custom context menus plan §3). A
/// type's registration can omit any of these by id, or replace one by reusing it.

function isViewing(entity: Entity): boolean {
  const view = useNavStore.getState().view;
  return view.kind === "entity" && view.entityId === entity.id;
}

function useMoveTargets({ entity }: EntityTarget): MenuSubItem[] | undefined {
  const { data: spaces } = useQuery({ queryKey: qk.spaces, queryFn: listSpaces });
  return spaces
    ?.filter((space) => space.id !== entity.spaceId)
    .map((space) => ({
      id: space.id,
      label: space.name,
      icon: <SpaceGlyph space={space} size={14} />,
      run: async (helpers) => {
        await updateEntity(entity.id, { spaceId: space.id });
        // The open page follows its entity into the new Space.
        if (isViewing(entity)) {
          useNavStore
            .getState()
            .setView({ kind: "entity", entityId: entity.id, spaceId: space.id });
        }
        await helpers.refresh();
      },
    }));
}

function RelateFromMenu({
  entity,
  close,
  refresh,
}: {
  entity: Entity;
  close: () => void;
  refresh: () => Promise<void>;
}) {
  const { data: types = [] } = useQuery({
    queryKey: qk.relationships.types,
    queryFn: listRelationshipTypes,
  });
  const relate = useMutation({
    mutationFn: async (vars: { otherId: string; relationshipType: string; reverse: boolean }) => {
      if (vars.reverse) await createRelationship(vars.otherId, entity.id, vars.relationshipType);
      else await createRelationship(entity.id, vars.otherId, vars.relationshipType);
      await refresh();
    },
  });
  useCloseAfterSuccess(relate, close);

  return (
    <div className="flex flex-col">
      <RelatePicker
        spaceId={entity.spaceId}
        exclude={entity.id}
        entityType={entity.type}
        types={pickableRelationshipTypes(types, entity)}
        onSelect={(target, relationshipType, reverse) => {
          if (!relate.isPending) relate.mutate({ otherId: target.id, relationshipType, reverse });
        }}
      />
      <PickerFeedback
        pending={relate.isPending}
        pendingLabel="Linking…"
        errorLabel={relate.isError ? "Couldn't link, pick again to retry" : null}
      />
    </div>
  );
}

registerActions("entity", [
  {
    id: "open",
    group: "open",
    label: "Open",
    icon: IconArrowUpRight,
    when: ({ entity }) => !isViewing(entity),
    run: ({ entity }) => useNavStore.getState().openEntity(entity.id, entity.spaceId),
  },
  {
    id: "duplicate",
    group: "edit",
    label: "Duplicate",
    icon: IconCopyPlus,
    run: async ({ entity }, helpers) => {
      await duplicateEntity(entity.id);
      await helpers.refresh();
    },
  },
  {
    id: "pin",
    group: "organize",
    label: ({ entity }) => (entity.pinned ? "Unpin" : "Pin"),
    icon: ({ entity }: EntityTarget) => (entity.pinned ? IconPinnedOff : IconPinned),
    run: async ({ entity }, helpers) => {
      await updateEntity(entity.id, { pinned: !entity.pinned });
      await helpers.refresh();
    },
  },
  {
    id: "relate",
    group: "organize",
    label: "Relate to…",
    icon: IconLinkPlus,
    run: ({ entity }, helpers) =>
      helpers.openPopover((close) => (
        <RelateFromMenu entity={entity} close={close} refresh={helpers.refresh} />
      )),
  },
  {
    id: "move",
    group: "organize",
    label: "Move to Space",
    icon: IconFolderShare,
    useItems: useMoveTargets,
    emptyLabel: "No other Spaces yet",
  },
  {
    id: "copy-link",
    group: "share",
    label: "Copy Mention",
    icon: IconLink,
    successLabel: "Mention copied",
    run: ({ entity }) => copyEntityLink(entity),
  },
  {
    id: "copy-deep-link",
    group: "share",
    label: "Copy Link",
    icon: IconExternalLink,
    successLabel: "Link copied",
    run: ({ entity }) => copyDeepLink(entity),
  },
  {
    id: "copy-id",
    group: "share",
    label: "Copy ID",
    icon: IconFingerprint,
    successLabel: "ID copied",
    run: ({ entity }) => copyText(entity.key),
  },
  {
    // A page has its own export group (`features/notes/context-actions.tsx`).
    id: "export-nookly-file",
    group: "share",
    label: ({ entity }) => nooklyFileLabel(entity.type),
    icon: IconFileExport,
    when: ({ entity }) =>
      isPortableType(entity.type) && entity.type !== "note" && entity.type !== "jot",
    run: ({ entity }) => saveNooklyFile(entity),
  },
  {
    id: "export-anki-deck",
    group: "share",
    label: ANKI_FILE_LABEL,
    icon: IconFileExport,
    when: ({ entity }) => hasArchiveFormat(entity.type),
    run: ({ entity }) => saveAnkiFile(entity),
  },
  {
    id: "restore",
    group: "danger",
    label: "Restore",
    icon: IconRestore,
    when: ({ entity }) => Boolean(entity.deletedAt),
    run: async ({ entity }, helpers) => {
      await restoreEntity(entity.id);
      await helpers.refresh();
    },
  },
  {
    id: "delete",
    group: "danger",
    label: "Move to Trash",
    icon: IconTrash,
    destructive: true,
    run: ({ entity }, helpers) =>
      trashEntity(entity, {
        refresh: helpers.refresh,
        onTrashed: () => {
          if (isViewing(entity)) useNavStore.getState().setView(viewAfterTrash(entity));
        },
      }),
  },
]);

/// Labels are a generic system any module can use (docs/02-entity-model.md), so
/// modules that show labels add this one shared submenu instead of their own.
export function labelsAction<TRecord extends EntityRecord>(): MenuAction<EntityTarget<TRecord>> {
  return {
    id: "labels",
    group: "type",
    label: "Labels",
    icon: IconTag,
    useItems: useLabelItems,
    emptyLabel: "No labels in this Space yet",
  };
}

function useLabelItems({ entity }: EntityTarget): MenuSubItem[] | undefined {
  const { data: labels } = useQuery({
    queryKey: qk.labels.bySpace(entity.spaceId),
    queryFn: () => listLabels(entity.spaceId),
  });
  const { data: attached } = useQuery({
    queryKey: qk.labels.ofEntity(entity.id),
    queryFn: () => listLabelsForEntity(entity.id),
  });
  if (!labels || !attached) return undefined;
  const attachedIds = new Set(attached.map((l) => l.id));
  const items: MenuSubItem[] = labels.map((label) => {
    const isAttached = attachedIds.has(label.id);
    return {
      id: label.id,
      label: label.name,
      checked: isAttached,
      icon: (
        <span
          className="size-2 shrink-0 rounded-full bg-(--label-color)"
          // SAFETY: `--label-color` only ever receives `label.color`, a plain hex
          // string from the labels API. `CSSProperties` just doesn't model it.
          style={{ "--label-color": label.color } as CSSProperties}
        />
      ),
      run: async (helpers) => {
        if (isAttached) await detachLabel(entity.id, label.id);
        else await attachLabel(entity.id, label.id);
        await helpers.refresh();
      },
    };
  });
  return [
    ...items,
    {
      id: "new-label",
      label: "New Label…",
      icon: <IconPlus className="size-4 text-muted-foreground" />,
      run: (helpers) =>
        helpers.openPopover((close) => (
          <NewLabelForm
            spaceId={entity.spaceId}
            onCreated={async (label) => {
              await attachLabel(entity.id, label.id);
              await helpers.refresh();
              close();
            }}
          />
        )),
    },
  ];
}
