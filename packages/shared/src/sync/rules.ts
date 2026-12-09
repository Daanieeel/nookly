import { z } from "zod";
import exported from "../generated/rules.json" with { type: "json" };

/// Who may change what in a shared Space, exported by the Rust test `sync::export_tests`
/// from the desktop's sync registry (`sync/rules.rs`, `sync/table_rules.rs`). Every
/// synced column has a class; each role may write some classes. A receiving client
/// checks every change against them and quarantines what breaks them.

const classSchema = z.enum(["content", "structure", "comment", "space", "admin", "overlay"]);
const opSchema = z.enum(["upsert", "tombstone", "rekey"]);
const reasonSchema = z.enum(["role", "unknown"]);

const rightsSchema = z.object({
  role: z.string(),
  /// The classes it may write.
  write: z.array(classSchema),
  /// The classes of rows it may tombstone.
  tombstone: z.array(classSchema),
  rekey: z.boolean(),
  /// A guest role writes only tables on the guest whitelist.
  guest: z.boolean(),
});

const tableRulesSchema = z.object({
  /// The class of the row itself, of its key columns.
  class: classSchema,
  /// The classes a role needs, all of them, to make a new row.
  create: z.array(classSchema),
  /// The class of a user's delete: the soft delete column's, or the purge.
  delete: classSchema,
  /// The class of a tombstone of a row.
  purge: classSchema,
  /// The class of every synced column.
  fields: z.record(z.string(), classSchema),
  /// Columns whose change, once the row exists, needs this class besides their own.
  change: z.record(z.string(), classSchema),
  /// The column naming the account that wrote the row, if only its author changes it.
  author: z.string().nullable(),
  /// Whether guests may write it.
  guest: z.boolean(),
});

const rulesSchema = z.object({
  rulesVersion: z.number().int().positive(),
  rulesHash: z.string().regex(/^[0-9a-f]{64}$/),
  rules: z.object({
    classes: z.array(classSchema),
    ops: z.array(opSchema),
    reasons: z.array(reasonSchema),
    roles: z.record(z.string(), rightsSchema),
    tables: z.record(z.string(), tableRulesSchema),
  }),
});

export type RuleClass = z.infer<typeof classSchema>;
export type RuleOp = z.infer<typeof opSchema>;
export type QuarantineReason = z.infer<typeof reasonSchema>;
export type TableRules = z.infer<typeof tableRulesSchema>;

const parsed = rulesSchema.parse(exported);

/// The version of the rules, recorded with every change in a shared Space so it keeps
/// being judged by the rules of its time.
export const RULES_VERSION: number = parsed.rulesVersion;
export const RULES_HASH: string = parsed.rulesHash;
export const RULES = parsed.rules;

/// A change as the rules see it. Everything is a plain string because it may come from
/// a newer client that knows tables, classes or roles this one does not.
export interface RuleChange {
  role: string;
  table: string;
  /// Null for a tombstone, which is about the whole row.
  field: string | null;
  op: string;
  /// The class the change declares.
  declaredClass: string;
  /// Whether it makes a new row.
  create?: boolean;
}

export type Verdict = { allowed: true } | { allowed: false; reason: QuarantineReason };

const own = <T>(record: Record<string, T>, key: string): T | undefined =>
  Object.hasOwn(record, key) ? record[key] : undefined;

/// The classes `role` may write: what the server checks a change's class against. None
/// for a role these rules do not know.
export function classesOf(role: string): RuleClass[] {
  return own(RULES.roles, role)?.write ?? [];
}

/// The class a change must declare for `field` of `table`, undefined when the rules do not
/// know them.
export function expectedClass(
  table: string,
  field: string | null,
  op: RuleOp,
): RuleClass | undefined {
  const rules = own(RULES.tables, table);
  if (rules === undefined) return undefined;
  if (op === "tombstone") return rules.purge;
  return field === null ? undefined : own(rules.fields, field);
}

const allowed: Verdict = { allowed: true };
const refused = (reason: QuarantineReason): Verdict => ({ allowed: false, reason });

function roleMay(
  rights: z.infer<typeof rightsSchema>,
  rules: TableRules,
  change: RuleChange,
  op: RuleOp,
  expected: RuleClass,
): boolean {
  if (rights.guest && !rules.guest) return false;
  if (op === "tombstone") return rights.tombstone.includes(expected);
  if (op === "rekey") return rights.rekey;
  if (!rights.write.includes(expected)) return false;
  if (change.create === true) return rules.create.every((c) => rights.write.includes(c));
  const stricter = change.field === null ? undefined : own(rules.change, change.field);
  return stricter === undefined || rights.write.includes(stricter);
}

/// Whether a received change is allowed, or why it goes to quarantine: `role` when the
/// writer's role may not make it or it declares another class than the rules expect,
/// `unknown` when it names a role, op, class, table or field these rules do not know
/// (likely from a newer client), never `role` for those. The same check as `check` in
/// the desktop's `sync/rules.rs`.
export function checkChange(change: RuleChange): Verdict {
  const rights = own(RULES.roles, change.role);
  const op = opSchema.safeParse(change.op);
  const declared = classSchema.safeParse(change.declaredClass);
  if (rights === undefined || !op.success || !declared.success) return refused("unknown");
  const rules = own(RULES.tables, change.table);
  const expected = expectedClass(change.table, change.field, op.data);
  if (rules === undefined || expected === undefined) return refused("unknown");
  if (declared.data !== expected) return refused("role");
  return roleMay(rights, rules, change, op.data, expected) ? allowed : refused("role");
}

/// The families a row id may belong to (threat model T1). `content`, `structure`, `space`
/// and `admin` rows may mix under one row id; `comment`, `self` and `overlay` rows only
/// with themselves. `self` is no registry class yet: a table of rows each person writes
/// for themselves (a profile) will declare it.
const FAMILIES = ["editor", "comment", "overlay", "self"] as const;
export type RowFamily = (typeof FAMILIES)[number];

const EDITOR_CLASSES: ReadonlySet<string> = new Set(["content", "structure", "space", "admin"]);

/// The family a class belongs to, undefined for a class these rules do not know.
export function familyOf(declaredClass: string): RowFamily | undefined {
  if (EDITOR_CLASSES.has(declaredClass)) return "editor";
  return FAMILIES.find((family) => family === declaredClass);
}

/// Whether a row id already bound to `bound` (null: nobody wrote it yet, the first write
/// binds it) may take a write declaring `declaredClass`: `role` for another family, any
/// field, `unknown` when either family is not one these rules know.
export function checkRowFamily(bound: string | null, declaredClass: string): Verdict {
  const declared = familyOf(declaredClass);
  if (declared === undefined) return refused("unknown");
  if (bound === null) return allowed;
  const family = FAMILIES.find((f) => f === bound);
  if (family === undefined) return refused("unknown");
  return family === declared ? allowed : refused("role");
}

/// A `self` row belongs to the account that writes it: its plaintext scope is that
/// account, and the key inside the cell, once decrypted, is the signer.
export function checkSelfRow(row: {
  scopeId: string;
  authorAccount: string;
  pk: string;
  signer: string;
}): Verdict {
  return row.scopeId === row.authorAccount && row.pk === row.signer ? allowed : refused("role");
}
