import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import exported from "../generated/rules.json" with { type: "json" };
import { SYNCED_TABLES, syncedColumns } from "../schema.ts";
import {
  RULES,
  RULES_HASH,
  RULES_VERSION,
  checkChange,
  classesOf,
  expectedClass,
  familyOf,
  checkRowFamily,
  checkSelfRow,
} from "./rules.ts";

type Change = Parameters<typeof checkChange>[0];

function upsert(role: string, table: string, field: string, declaredClass: string): Change {
  return { role, table, field, op: "upsert", declaredClass };
}

const ALLOWED = { allowed: true };
const ROLE = { allowed: false, reason: "role" };
const UNKNOWN = { allowed: false, reason: "unknown" };

/// The JSON the Rust export hashes: compact, every object's keys in order. A replacer
/// listing every key in sorted order writes each object's keys in that order.
type Json = string | number | boolean | null | Json[] | { [key: string]: Json };

function canonical(text: string): string {
  const keys = new Set<string>();
  const value: Json = JSON.parse(text, (key: string, inner: Json) => {
    keys.add(key);
    return inner;
  });
  return JSON.stringify(value, [...keys].sort());
}

describe("the exported rules", () => {
  it("carry a version and the hash of their content", () => {
    expect(RULES_VERSION).toBeGreaterThanOrEqual(1);
    const hash = createHash("sha256")
      .update(canonical(JSON.stringify(exported.rules)))
      .digest("hex");
    expect(RULES_HASH).toBe(hash);
  });

  it("give every synced column of every synced table a class", () => {
    for (const table of SYNCED_TABLES) {
      const rules = RULES.tables[table.name];
      expect(rules, table.name).toBeDefined();
      expect(Object.keys(rules?.fields ?? {}).sort(), table.name).toEqual(
        syncedColumns(table).sort(),
      );
    }
  });

  it("let the server tell each role's classes", () => {
    expect(classesOf("owner")).toEqual(RULES.classes);
    expect(classesOf("editor")).toEqual(["content", "structure", "comment", "space"]);
    expect(classesOf("commenter")).toEqual(["comment"]);
    expect(classesOf("viewer")).toEqual([]);
    expect(classesOf("moderator")).toEqual([]);
  });

  it("expect the field's class for an upsert and the purge class for a tombstone", () => {
    expect(expectedClass("entities", "title", "upsert")).toBe("content");
    expect(expectedClass("entities", "deleted_at", "upsert")).toBe("structure");
    expect(expectedClass("entities", null, "tombstone")).toBe("admin");
    expect(expectedClass("relationships", null, "tombstone")).toBe("structure");
    expect(expectedClass("entities", "last_opened_at", "upsert")).toBeUndefined();
  });
});

describe("checking a change", () => {
  it("lets a viewer write nothing", () => {
    expect(checkChange(upsert("viewer", "entities", "title", "content"))).toEqual(ROLE);
    expect(checkChange(upsert("viewer", "labels", "name", "space"))).toEqual(ROLE);
    expect(checkChange(upsert("guestViewer", "blocks", "content", "content"))).toEqual(ROLE);
  });

  it("lets an editor write content, structure and vocabulary, but not admin", () => {
    expect(checkChange(upsert("editor", "blocks", "content", "content"))).toEqual(ALLOWED);
    expect(checkChange(upsert("editor", "entities", "deleted_at", "structure"))).toEqual(ALLOWED);
    expect(checkChange(upsert("editor", "labels", "name", "space"))).toEqual(ALLOWED);
    expect(checkChange(upsert("editor", "spaces", "name", "admin"))).toEqual(ROLE);
  });

  it("leaves retyping a page to an owner, though an editor sets the type of a new one", () => {
    expect(checkChange(upsert("editor", "entities", "type", "structure"))).toEqual(ROLE);
    expect(checkChange(upsert("owner", "entities", "type", "structure"))).toEqual(ALLOWED);
    expect(
      checkChange({ ...upsert("editor", "entities", "type", "structure"), create: true }),
    ).toEqual(ALLOWED);
  });

  it("lets an editor tombstone links only", () => {
    const tombstone = (role: string, table: string, declaredClass: string): Change => ({
      role,
      table,
      field: null,
      op: "tombstone",
      declaredClass,
    });
    expect(checkChange(tombstone("editor", "entity_labels", "structure"))).toEqual(ALLOWED);
    expect(checkChange(tombstone("editor", "entities", "admin"))).toEqual(ROLE);
    expect(checkChange(tombstone("owner", "entities", "admin"))).toEqual(ALLOWED);
  });

  it("quarantines a change declaring another class than the field's as role", () => {
    expect(checkChange(upsert("owner", "entities", "title", "structure"))).toEqual(ROLE);
    expect(checkChange(upsert("owner", "entities", "title", "overlay"))).toEqual(ROLE);
  });

  it("lets guests write whitelisted tables only and make no pages", () => {
    expect(checkChange(upsert("guestEditor", "blocks", "content", "content"))).toEqual(ALLOWED);
    expect(checkChange(upsert("guestEditor", "exams", "grade", "content"))).toEqual(ROLE);
    expect(
      checkChange({ ...upsert("guestEditor", "entities", "title", "content"), create: true }),
    ).toEqual(ROLE);
    expect(checkChange(upsert("guestCommenter", "blocks", "content", "content"))).toEqual(ROLE);
  });

  it("leaves rekeying to an owner", () => {
    const rekey = (role: string): Change => ({
      ...upsert(role, "blocks", "content", "content"),
      op: "rekey",
    });
    expect(checkChange(rekey("owner"))).toEqual(ALLOWED);
    expect(checkChange(rekey("editor"))).toEqual(ROLE);
  });

  it("parks what a newer client knows and this one does not as unknown, never role", () => {
    // Even from a viewer, who may write nothing: the rules can't judge what they don't know.
    expect(checkChange(upsert("viewer", "comments", "body", "comment"))).toEqual(UNKNOWN);
    expect(checkChange(upsert("viewer", "entities", "cover", "content"))).toEqual(UNKNOWN);
    expect(checkChange(upsert("viewer", "entities", "title", "poll"))).toEqual(UNKNOWN);
    expect(
      checkChange({ ...upsert("viewer", "entities", "title", "content"), op: "move" }),
    ).toEqual(UNKNOWN);
    expect(checkChange(upsert("moderator", "entities", "title", "content"))).toEqual(UNKNOWN);
  });
});

describe("row families (one row id never mixes families)", () => {
  it("puts content, structure, space and admin together and the rest each alone", () => {
    expect(familyOf("content")).toBe("editor");
    expect(familyOf("structure")).toBe("editor");
    expect(familyOf("space")).toBe("editor");
    expect(familyOf("admin")).toBe("editor");
    expect(familyOf("comment")).toBe("comment");
    expect(familyOf("overlay")).toBe("overlay");
    expect(familyOf("self")).toBe("self");
    expect(familyOf("poll")).toBeUndefined();
  });

  it("lets the first write bind the row id and refuses another family on any field", () => {
    expect(checkRowFamily(null, "content")).toEqual(ALLOWED);
    expect(checkRowFamily("editor", "admin")).toEqual(ALLOWED);
    expect(checkRowFamily("editor", "comment")).toEqual(ROLE);
    expect(checkRowFamily("comment", "content")).toEqual(ROLE);
    expect(checkRowFamily("overlay", "structure")).toEqual(ROLE);
    expect(checkRowFamily("self", "comment")).toEqual(ROLE);
    expect(checkRowFamily("comment", "comment")).toEqual(ALLOWED);
  });

  it("parks a bound or declared family it does not know as unknown, never role", () => {
    expect(checkRowFamily("editor", "poll")).toEqual(UNKNOWN);
    expect(checkRowFamily("poll", "content")).toEqual(UNKNOWN);
  });

  it("makes a self row the signer's own: scope and decrypted key are the author", () => {
    expect(checkSelfRow({ scopeId: "a1", authorAccount: "a1", pk: "a1", signer: "a1" })).toEqual(
      ALLOWED,
    );
    // Someone pre-empting another person's profile row.
    expect(checkSelfRow({ scopeId: "a2", authorAccount: "a1", pk: "a2", signer: "a1" })).toEqual(
      ROLE,
    );
    expect(checkSelfRow({ scopeId: "a1", authorAccount: "a1", pk: "a2", signer: "a1" })).toEqual(
      ROLE,
    );
  });
});
