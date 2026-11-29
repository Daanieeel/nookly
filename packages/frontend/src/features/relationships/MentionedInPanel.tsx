import { qk } from "#/lib/query-keys.ts";
import { IconArrowBackUp } from "#/components/icons.tsx";
import { useQuery } from "@tanstack/react-query";
import { listMentioningEntities } from "#/lib/api/notes.ts";
import type { Entity } from "#/lib/api/types.ts";
import { EntityGroups } from "./EntityGroups";
import { SidebarHint, SidebarSection } from "./SidebarSection";

/// Right sidebar, section 4 of 4 (§1.5): backlinks, the reverse of Mentioned.
/// Every other page whose content `@mention`s this entity, read from the backend's
/// `mentions` index. Any entity type can be a mention target, so this applies to all.
export function MentionedInPanel({ entity }: { entity: Entity }) {
  const { data: mentionedIn = [] } = useQuery({
    queryKey: qk.mentioning(entity.id),
    queryFn: () => listMentioningEntities(entity.id),
  });

  return (
    <SidebarSection
      icon={<IconArrowBackUp size={14} />}
      title="Mentioned in"
      count={mentionedIn.length}
    >
      {mentionedIn.length === 0 ? (
        <SidebarHint>Nothing references this yet.</SidebarHint>
      ) : (
        <EntityGroups entities={mentionedIn} currentSpaceId={entity.spaceId} />
      )}
    </SidebarSection>
  );
}
