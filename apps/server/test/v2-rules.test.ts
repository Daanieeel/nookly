import { describe, expect, it } from "bun:test";
import { CLASS, type CellClass, type CellOp, OP } from "../src/v2/envelope.ts";
import { type Actor, type DatasetKind, refusal } from "../src/v2/rules.ts";

const C = CLASS;
const member = (role: "owner" | "editor" | "commenter" | "viewer"): Actor => ({
  kind: "member",
  role,
});
const guest = (role: "guest-editor" | "guest-commenter"): Actor => ({
  kind: "guest",
  role,
  scopes: ["s1"],
});
const may = (actor: Actor, cls: CellClass, op: CellOp, scope = "", kind: DatasetKind = "space") =>
  refusal(actor, kind, { class: cls, op, scope }) === null;

// The role table of `collab-e2ee-plan/03-server-datasets-rights.md`, "Classes and operations".
describe("which role may write which class", () => {
  const upserts: [Actor, CellClass[]][] = [
    [member("owner"), [C.content, C.structure, C.comment, C.space, C.admin, C.self]],
    [member("editor"), [C.content, C.structure, C.comment, C.space, C.self]],
    [member("commenter"), [C.comment, C.self]],
    [member("viewer"), [C.self]],
  ];
  for (const [actor, allowed] of upserts) {
    it(`lets ${actor.role} write ${allowed.join(", ")} and nothing else`, () => {
      for (const cls of Object.values(C)) {
        expect(may(actor, cls, OP.upsert), `class ${cls}`).toBe(allowed.includes(cls));
      }
    });
  }

  it("lets only owners tombstone, and editors only structure", () => {
    for (const cls of Object.values(C).filter((c) => c !== C.overlay)) {
      expect(may(member("owner"), cls, OP.tombstone)).toBe(true);
      expect(may(member("editor"), cls, OP.tombstone)).toBe(cls === C.structure);
      expect(may(member("commenter"), cls, OP.tombstone)).toBe(false);
      expect(may(member("viewer"), cls, OP.tombstone)).toBe(false);
    }
  });

  it("lets only owners rekey", () => {
    expect(may(member("owner"), C.content, OP.rekey)).toBe(true);
    expect(may(member("editor"), C.content, OP.rekey)).toBe(false);
  });

  it("takes overlay only in a personal dataset", () => {
    expect(may(member("owner"), C.overlay, OP.upsert)).toBe(false);
    expect(may(member("owner"), C.overlay, OP.upsert, "", "personal")).toBe(true);
  });

  it("lets nobody but the owner write a public copy", () => {
    expect(may(member("owner"), C.content, OP.upsert, "", "public")).toBe(true);
    expect(may(member("editor"), C.content, OP.upsert, "", "public")).toBe(false);
  });

  it("keeps guests to their granted scopes, never Space or admin rows", () => {
    expect(may(guest("guest-editor"), C.content, OP.upsert, "s1")).toBe(true);
    expect(may(guest("guest-editor"), C.comment, OP.upsert, "s1")).toBe(true);
    expect(may(guest("guest-editor"), C.content, OP.upsert, "s2")).toBe(false);
    expect(may(guest("guest-editor"), C.content, OP.upsert, "")).toBe(false);
    expect(may(guest("guest-editor"), C.structure, OP.upsert, "s1")).toBe(false);
    expect(may(guest("guest-editor"), C.space, OP.upsert, "s1")).toBe(false);
    expect(may(guest("guest-editor"), C.admin, OP.upsert, "s1")).toBe(false);
    expect(may(guest("guest-editor"), C.content, OP.tombstone, "s1")).toBe(false);
    expect(may(guest("guest-commenter"), C.comment, OP.upsert, "s1")).toBe(true);
    expect(may(guest("guest-commenter"), C.content, OP.upsert, "s1")).toBe(false);
  });
});
