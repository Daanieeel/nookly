import { CLASS, type CellClass, type CellOp, OP } from "./envelope.ts";

/// The server's half of the role table (`collab-e2ee-plan/03-server-datasets-rights.md`,
/// "Classes and operations"): which role may write which coarse class, and who may
/// tombstone or rekey. Everything field exact is the clients' check against the role
/// matrix; the cell bindings of FINDINGS 1 are `service.ts`.

export type MemberRole = "owner" | "editor" | "commenter" | "viewer";
export type GuestRole = "guest-editor" | "guest-commenter";
export type DatasetKind = "personal" | "space" | "public";

export type Actor =
  | { kind: "member"; role: MemberRole }
  | { kind: "guest"; role: GuestRole; scopes: string[] };

const MEMBER_UPSERT = {
  owner: [CLASS.content, CLASS.structure, CLASS.comment, CLASS.space, CLASS.admin, CLASS.self],
  editor: [CLASS.content, CLASS.structure, CLASS.comment, CLASS.space, CLASS.self],
  commenter: [CLASS.comment, CLASS.self],
  viewer: [CLASS.self],
} as const satisfies Record<MemberRole, readonly CellClass[]>;
const GUEST_UPSERT = {
  "guest-editor": [CLASS.content, CLASS.comment],
  "guest-commenter": [CLASS.comment],
} as const satisfies Record<GuestRole, readonly CellClass[]>;
const allows = (classes: readonly CellClass[], cls: CellClass) => classes.includes(cls);

/// Why `actor` may not write a change of this class and op, or null when it may. `scope`
/// is the change's `scope_id` (hex, empty for rows of the Space itself).
export function refusal(
  actor: Actor,
  kind: DatasetKind,
  change: { class: CellClass; op: CellOp; scope: string },
): "forbidden" | null {
  const no = "forbidden" as const;
  const owner = actor.kind === "member" && actor.role === "owner";
  // A personal dataset has its account as its only member, and holds its own overlay.
  if (kind === "personal") return owner ? null : no;
  if (change.class === CLASS.overlay) return no;
  if (kind === "public") return owner ? null : no;
  if (actor.kind === "guest") {
    if (change.op !== OP.upsert || change.scope === "") return no;
    if (!actor.scopes.includes(change.scope)) return no;
    return allows(GUEST_UPSERT[actor.role], change.class) ? null : no;
  }
  if (owner) return null;
  if (change.op === OP.rekey) return no;
  if (change.op === OP.tombstone) {
    return actor.role === "editor" && change.class === CLASS.structure ? null : no;
  }
  return allows(MEMBER_UPSERT[actor.role], change.class) ? null : no;
}
