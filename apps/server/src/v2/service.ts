import { and, asc, eq, gt, gte, inArray, isNull, sql } from "drizzle-orm";
import type { Database } from "../db/client.ts";
import {
  accountE2eeOn,
  chainV2,
  datasetAuthorUsage,
  datasetEpochs,
  datasetGrantScopes,
  datasetGrants,
  datasetMembers,
  datasetNotices,
  datasets,
  membershipLog,
  recordsV2,
  recordsV2History,
  ridsV2,
  users,
} from "../db/schema.ts";
import { HttpError, conflict, forbidden } from "../errors.ts";
import type { Logger } from "../log.ts";
import type { RateLimiter } from "../security/rate-limit.ts";
import { type CborValue, encodeCbor } from "./cbor.ts";
import {
  CLASS,
  type Cell,
  EnvelopeError,
  FAMILY,
  LOG_OP,
  type LogEntry,
  OP,
  ROLE,
  type RoleCode,
  decodeCell,
  decodeLogEntry,
  familyOf,
  sha256,
} from "./envelope.ts";
import { type Actor, type DatasetKind, type MemberRole, refusal } from "./rules.ts";

/// End to end encrypted sync (v2): datasets, their members and membership log, and cells
/// as envelopes the server cannot read. It sits next to v1 (`src/sync`) and shares no
/// table with it. See `docs/development/server.md`, "Encrypted sync (v2)".

export const LIMITS = {
  pushChanges: 500,
  pushBytes: 8 * 1024 * 1024,
  pullDatasets: 20,
  pullRecords: 500,
  pullBytes: 1024 * 1024,
  logPage: 500,
  spacesPerAccount: 50,
  membersPerSpace: 10,
  ownersPerSpace: 5,
} as const;
const DAY = 24 * 60 * 60 * 1000;
/// Changes under an older key epoch are taken this long after the next one began.
const OLD_EPOCH_MS = 30 * DAY;
/// How far ahead of the server a change's clock may be: in a dataset with one member as
/// in v1, in a shared one much less, so a wrong clock can't win against everyone.
const SKEW_ALONE_MS = DAY;
const SKEW_SHARED_MS = 15 * 60 * 1000;

const ZERO_HASH = new Uint8Array(32);
const CHAIN_LABEL = new TextEncoder().encode("nookly/chain/v1");

type V2Reason =
  | "invalid"
  | "not-a-member"
  | "dataset-gone"
  | "forbidden"
  | "class-mismatch"
  | "not-author"
  | "clock-skew"
  | "stale-epoch"
  | "unknown-epoch"
  | "unknown-log"
  | "clock-reuse"
  | "rekey-mismatch"
  | "rate-limited"
  | "unsupported";

export interface V2PushResult {
  /// `applied`: stored as the newest. `duplicate`: this exact cell was already stored.
  /// `superseded`: a newer cell was already stored; this one is kept aside for 28 days.
  status: "applied" | "duplicate" | "superseded" | "rejected";
  seq?: number;
  reason?: V2Reason;
}

export interface V2Budgets {
  /// Changes per author and dataset per minute.
  changes: RateLimiter;
  /// Envelope bytes per author and dataset per hour.
  bytes: RateLimiter;
}

interface Access {
  id: string;
  kind: DatasetKind;
  actor: Actor;
  deleted: boolean;
  /// More than one account can read it: members plus active guests.
  shared: boolean;
}

type Tx = Parameters<Parameters<Database["transaction"]>[0]>[0];

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
const uuidOf = (bytes: Uint8Array) => {
  const h = hex(bytes);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};
export const uuidBytes = (id: string) => Uint8Array.from(Buffer.from(id.replace(/-/g, ""), "hex"));
const bytesEqual = (a: Uint8Array, b: Uint8Array) => Buffer.compare(a, b) === 0;
const ROLE_NAME = {
  [ROLE.owner]: "owner",
  [ROLE.editor]: "editor",
  [ROLE.commenter]: "commenter",
  [ROLE.viewer]: "viewer",
} as const satisfies Record<RoleCode, MemberRole>;

/// `hash(n) = SHA-256("nookly/chain/v1" | hash(n-1) | rid | len(fid) | fid | clock | H(ct))`.
function chainHash(prev: Uint8Array, cell: Cell): Uint8Array {
  const parts = [
    CHAIN_LABEL,
    prev,
    cell.rid,
    Uint8Array.of(cell.fid.length),
    cell.fid,
    cell.clock.bytes,
    cell.ctHash,
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return sha256(out);
}

/// Where a cell is kept. A profile row (class `self`) is kept under its author's account as
/// well, so writing somebody's row id first claims nothing of theirs: members all know the
/// ids, and "first write wins" would hand the row to whoever came first (FINDINGS T1).
function storeRid(cell: Cell): Uint8Array {
  if (cell.class !== CLASS.self) return cell.rid;
  const out = new Uint8Array(cell.rid.length + cell.scopeId.length);
  out.set(cell.rid);
  out.set(cell.scopeId, cell.rid.length);
  return out;
}

const badLog = (message: string) => new HttpError(400, "invalid_entry", message);

export class DatasetService {
  private readonly db: Database;
  private readonly log: Logger;
  private readonly budgets: V2Budgets;
  private readonly now: () => number;
  /// Told which accounts can read a dataset that just changed.
  onChanged?: (datasetId: string, accounts: string[]) => void;

  constructor(db: Database, log: Logger, budgets: V2Budgets, now: () => number = Date.now) {
    this.db = db;
    this.log = log;
    this.budgets = budgets;
    this.now = now;
  }

  /// The datasets the account can sync, as a member or a guest with an active grant.
  async access(userId: string, only?: string[]): Promise<Map<string, Access>> {
    const out = new Map<string, Access>();
    if (only && only.length === 0) return out;
    const sharedCount = sql<number>`(
      (SELECT count(*) FROM ${datasetMembers} m WHERE m.dataset_id = ${datasets.id})
      + (SELECT count(*) FROM ${datasetGrants} g
          WHERE g.dataset_id = ${datasets.id} AND g.state = 'active'))`.mapWith(Number);
    const members = await this.db
      .select({
        id: datasets.id,
        kind: datasets.kind,
        deletedAt: datasets.deletedAt,
        role: datasetMembers.role,
        readers: sharedCount,
      })
      .from(datasetMembers)
      .innerJoin(datasets, eq(datasets.id, datasetMembers.datasetId))
      .where(
        and(eq(datasetMembers.accountId, userId), only ? inArray(datasets.id, only) : undefined),
      );
    for (const m of members) {
      out.set(m.id, {
        id: m.id,
        kind: m.kind,
        actor: { kind: "member", role: m.role },
        deleted: m.deletedAt !== null,
        shared: m.readers > 1,
      });
    }
    const grants = await this.db
      .select({
        id: datasets.id,
        kind: datasets.kind,
        deletedAt: datasets.deletedAt,
        role: datasetGrants.role,
        scope: datasetGrantScopes.scopeId,
      })
      .from(datasetGrants)
      .innerJoin(datasets, eq(datasets.id, datasetGrants.datasetId))
      .leftJoin(datasetGrantScopes, eq(datasetGrantScopes.grantId, datasetGrants.id))
      .where(
        and(
          eq(datasetGrants.accountId, userId),
          eq(datasetGrants.state, "active"),
          only ? inArray(datasets.id, only) : undefined,
        ),
      );
    for (const g of grants) {
      // A member is never also a guest of the same dataset; membership wins.
      const known = out.get(g.id);
      if (known && known.actor.kind === "member") continue;
      const scopes = known?.actor.kind === "guest" ? known.actor.scopes : [];
      if (g.scope) scopes.push(hex(g.scope));
      out.set(g.id, {
        id: g.id,
        kind: g.kind,
        actor: { kind: "guest", role: g.role, scopes },
        deleted: g.deletedAt !== null,
        shared: true,
      });
    }
    return out;
  }

  // ---- plaintext closed (FINDINGS T9) ----

  /// Which of these accounts are `on`: no plaintext write is taken for them any more.
  async closed(ids: string[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const rows = await this.db
      .select({ id: accountE2eeOn.accountId })
      .from(accountE2eeOn)
      .where(inArray(accountE2eeOn.accountId, ids));
    return new Set(rows.map((r) => r.id));
  }

  /// Throws for an account that is `on`; the guard of every route that writes plaintext.
  async assertOpen(userId: string) {
    if ((await this.closed([userId])).has(userId)) {
      throw new HttpError(
        403,
        "e2ee_on",
        "This account uses end to end encryption. Update Nookly to change it.",
      );
    }
  }

  /// Turns an account `on`, once and for good. There is no way back; a device that wants
  /// to go back to plaintext is a downgrade the server refuses to take part in.
  async turnOn(userId: string) {
    const [personal] = await this.db
      .select({ id: datasets.id })
      .from(datasetMembers)
      .innerJoin(datasets, eq(datasets.id, datasetMembers.datasetId))
      .where(
        and(
          eq(datasetMembers.accountId, userId),
          eq(datasets.kind, "personal"),
          isNull(datasets.deletedAt),
        ),
      );
    if (!personal) {
      throw conflict("no_personal_dataset", "Create the account's personal dataset first.");
    }
    await this.db.insert(accountE2eeOn).values({ accountId: userId }).onConflictDoNothing();
    return { e2ee: "on" as const };
  }

  /// The ciphertext the datasets this account carries hold: counted now, limited from
  /// release B on (`collab-e2ee-plan/09-ops-pricing-privacy.md`, "Quota").
  async usage(userId: string) {
    const [row] = await this.db
      .select({ bytes: sql<number>`coalesce(sum(${datasets.bytes}), 0)`.mapWith(Number) })
      .from(datasets)
      .where(and(eq(datasets.quotaAccountId, userId), isNull(datasets.deletedAt)));
    return { bytes: row?.bytes ?? 0 };
  }

  async accountState(userId: string) {
    return { e2ee: (await this.closed([userId])).has(userId) ? ("on" as const) : ("off" as const) };
  }

  // ---- datasets and the membership log ----

  /// Creates a dataset with its first log entry, which makes the creator its owner.
  async create(userId: string, id: string, kind: DatasetKind, genesis: Uint8Array) {
    const entry = this.readEntry(genesis);
    if (uuidOf(entry.dataset) !== id) throw badLog("The entry is for another dataset.");
    if (entry.seq !== 0 || !bytesEqual(entry.prevHash, ZERO_HASH)) {
      throw badLog("A dataset's log starts at 0.");
    }
    if (
      entry.op !== LOG_OP.create ||
      entry.epoch !== 0 ||
      !entry.subject ||
      uuidOf(entry.subject) !== userId
    ) {
      throw badLog("A dataset's log starts with its creator, at epoch 0.");
    }
    await this.db.transaction(async (tx) => {
      // One at a time per account, so the limits below hold.
      await tx.select({ id: users.id }).from(users).where(eq(users.id, userId)).for("update");
      const [exists] = await tx
        .select({ id: datasets.id })
        .from(datasets)
        .where(eq(datasets.id, id));
      if (exists) throw conflict("dataset_exists", "A dataset with this id exists.");
      const mine = await tx
        .select({ kind: datasets.kind })
        .from(datasetMembers)
        .innerJoin(datasets, eq(datasets.id, datasetMembers.datasetId))
        .where(and(eq(datasetMembers.accountId, userId), isNull(datasets.deletedAt)));
      if (kind === "personal" && mine.some((d) => d.kind === "personal")) {
        throw conflict("dataset_exists", "This account has its personal dataset already.");
      }
      if (
        kind === "space" &&
        mine.filter((d) => d.kind === "space").length >= LIMITS.spacesPerAccount
      ) {
        throw conflict("limit", `An account can be in ${LIMITS.spacesPerAccount} Spaces.`);
      }
      await tx.insert(datasets).values({
        id,
        kind,
        quotaAccountId: userId,
        logSeq: 0,
        logHash: entry.hash,
      });
      await tx.insert(datasetEpochs).values({ datasetId: id, epoch: 0 });
      await tx.insert(datasetMembers).values({
        datasetId: id,
        accountId: userId,
        role: "owner",
        sinceLogSeq: 0,
      });
      await tx.insert(membershipLog).values({
        datasetId: id,
        seq: 0,
        prevHash: entry.prevHash,
        hash: entry.hash,
        op: entry.op,
        entry: entry.bytes,
        authorAccount: userId,
      });
    });
    return { dataset: id, logSeq: 0, logHash: hex(entry.hash) };
  }

  private readEntry(bytes: Uint8Array): LogEntry {
    try {
      return decodeLogEntry(bytes);
    } catch (error) {
      if (error instanceof EnvelopeError) throw badLog("The log entry can't be read.");
      throw error;
    }
  }

  /// Appends a signed entry to a dataset's membership log. The server checks its place in
  /// the chain and whether the sender may make the change, applies it to the members, and
  /// keeps the entry as it came.
  async append(userId: string, id: string, bytes: Uint8Array) {
    const entry = this.readEntry(bytes);
    if (uuidOf(entry.dataset) !== id) throw badLog("The entry is for another dataset.");
    const outcome = await this.db.transaction(async (tx) => {
      const [dataset] = await tx.select().from(datasets).where(eq(datasets.id, id)).for("update");
      if (!dataset) throw forbidden("Not a member of this dataset.");
      const members = await tx
        .select()
        .from(datasetMembers)
        .where(eq(datasetMembers.datasetId, id));
      const me = members.find((m) => m.accountId === userId);
      if (!me) throw forbidden("Not a member of this dataset.");
      if (entry.seq !== dataset.logSeq + 1 || !bytesEqual(entry.prevHash, dataset.logHash)) {
        throw conflict("log_moved", "The log has moved on. Read it and try again.");
      }
      const update: Partial<typeof datasets.$inferInsert> = {
        logSeq: entry.seq,
        logHash: entry.hash,
      };
      await this.applyEntry(tx, entry, dataset, members, me, update);
      await tx.update(datasets).set(update).where(eq(datasets.id, id));
      await tx.insert(membershipLog).values({
        datasetId: id,
        seq: entry.seq,
        prevHash: entry.prevHash,
        hash: entry.hash,
        op: entry.op,
        entry: entry.bytes,
        authorAccount: userId,
      });
      return { readers: members.map((m) => m.accountId) };
    });
    this.onChanged?.(id, outcome.readers);
    return { logSeq: entry.seq, logHash: hex(entry.hash) };
  }

  /// What an entry does to the members. The rules here are the server's, by role; the
  /// signature and the field exact rules are checked by every member's device.
  private async applyEntry(
    tx: Tx,
    entry: LogEntry,
    dataset: typeof datasets.$inferSelect,
    members: (typeof datasetMembers.$inferSelect)[],
    me: typeof datasetMembers.$inferSelect,
    update: Partial<typeof datasets.$inferInsert>,
  ) {
    const owner = me.role === "owner";
    const owners = members.filter((m) => m.role === "owner");
    const subjectId = entry.subject ? uuidOf(entry.subject) : null;
    const subject = members.find((m) => m.accountId === subjectId);
    const onlyOwner = () => {
      if (!owner) throw forbidden("Only an owner can do this.");
    };
    const notPersonal = () => {
      if (dataset.kind !== "space") throw forbidden("Only a Space has other members.");
    };
    switch (entry.op) {
      case LOG_OP.add: {
        onlyOwner();
        notPersonal();
        if (!subjectId || entry.role === null) throw badLog("Add names an account and a role.");
        if (subject) throw conflict("already_member", "This account is a member already.");
        const [account] = await tx
          .select({ id: users.id })
          .from(users)
          .where(eq(users.id, subjectId));
        if (!account) throw badLog("No such account.");
        if (members.length >= LIMITS.membersPerSpace) {
          throw conflict("limit", `A Space can have ${LIMITS.membersPerSpace} members.`);
        }
        if (entry.role === ROLE.owner && owners.length >= LIMITS.ownersPerSpace) {
          throw conflict("limit", `A Space can have ${LIMITS.ownersPerSpace} owners.`);
        }
        await tx.insert(datasetMembers).values({
          datasetId: dataset.id,
          accountId: subjectId,
          role: ROLE_NAME[entry.role],
          sinceLogSeq: entry.seq,
        });
        return;
      }
      case LOG_OP.remove: {
        onlyOwner();
        if (!subject) {
          // An account that was deleted left the members at once; its removal is the owner
          // device signing it into the log (FINDINGS 24, T7). The server only records it.
          if (subjectId && (await this.wasDeleted(tx, dataset.id, subjectId))) return;
          throw badLog("Not a member.");
        }
        // Taking owner rights from someone else waits 24 hours in the plan (FINDINGS 13),
        // which needs the pending state of P6. Until then it is refused.
        if (subject.role === "owner") {
          throw forbidden("An owner can't be removed by someone else yet.");
        }
        await this.removeMember(tx, dataset.id, subject.accountId);
        return;
      }
      case LOG_OP.role: {
        onlyOwner();
        notPersonal();
        if (!subject || entry.role === null) throw badLog("Role names a member and a role.");
        const self = subject.accountId === me.accountId;
        if (subject.role === "owner" && entry.role !== ROLE.owner) {
          if (!self) throw forbidden("An owner can't be demoted by someone else yet.");
          if (owners.length < 2) throw conflict("last_owner", "A Space needs an owner.");
        }
        if (entry.role === ROLE.owner && subject.role !== "owner") {
          if (owners.length >= LIMITS.ownersPerSpace) {
            throw conflict("limit", `A Space can have ${LIMITS.ownersPerSpace} owners.`);
          }
        }
        await tx
          .update(datasetMembers)
          .set({ role: ROLE_NAME[entry.role], sinceLogSeq: entry.seq })
          .where(
            and(
              eq(datasetMembers.datasetId, dataset.id),
              eq(datasetMembers.accountId, subject.accountId),
            ),
          );
        return;
      }
      case LOG_OP.leave: {
        if (subjectId !== null && subjectId !== me.accountId) {
          throw forbidden("Only the member leaves.");
        }
        if (members.length === 1) throw conflict("last_member", "Delete the Space instead.");
        if (owner && owners.length === 1) throw conflict("last_owner", "A Space needs an owner.");
        await this.removeMember(tx, dataset.id, me.accountId);
        return;
      }
      case LOG_OP.rotate: {
        onlyOwner();
        // Compare and swap on the epoch: a rotation built on an older one loses.
        if (entry.epoch !== dataset.epoch + 1) {
          throw conflict("stale-epoch", "The key changed meanwhile. Read the log and try again.");
        }
        update.epoch = entry.epoch;
        await tx.insert(datasetEpochs).values({ datasetId: dataset.id, epoch: entry.epoch });
        return;
      }
      case LOG_OP.delete:
        onlyOwner();
        update.deletedAt = new Date(this.now());
        return;
      case LOG_OP.restore:
        onlyOwner();
        update.deletedAt = null;
        return;
      case LOG_OP.rules:
      case LOG_OP.cancel:
        // The role matrix version and a pending entry's cancellation are for the members'
        // devices to read; the server only keeps them in order.
        onlyOwner();
        return;
      case LOG_OP.create:
        throw badLog("A dataset is created once, with its first entry.");
      default:
        // An owner transfer is signed by both owners (P6).
        throw forbidden("Not supported yet.");
    }
  }

  private async wasDeleted(tx: Tx, datasetId: string, accountId: string) {
    const [notice] = await tx
      .select({ id: datasetNotices.id })
      .from(datasetNotices)
      .where(
        and(
          eq(datasetNotices.datasetId, datasetId),
          eq(datasetNotices.subjectAccount, accountId),
          eq(datasetNotices.kind, "account-deleted"),
        ),
      );
    return notice !== undefined;
  }

  private async removeMember(tx: Tx, datasetId: string, accountId: string) {
    await tx
      .delete(datasetMembers)
      .where(and(eq(datasetMembers.datasetId, datasetId), eq(datasetMembers.accountId, accountId)));
  }

  /// Log entries from `from` on (0 is the first), oldest first.
  async readLog(userId: string, id: string, from: number) {
    const access = await this.access(userId, [id]);
    if (!access.has(id)) throw forbidden("Not a member of this dataset.");
    const rows = await this.db
      .select()
      .from(membershipLog)
      .where(and(eq(membershipLog.datasetId, id), gte(membershipLog.seq, from)))
      .orderBy(asc(membershipLog.seq))
      .limit(LIMITS.logPage + 1);
    const kept = rows.slice(0, LIMITS.logPage);
    return {
      entries: kept.map((r) => ({
        seq: r.seq,
        entry: Buffer.from(r.entry).toString("base64"),
        author: r.authorAccount,
        receivedAt: r.receivedAt.getTime(),
      })),
      hasMore: rows.length > LIMITS.logPage,
    };
  }

  /// Lets the next write to a row bind it anew (FINDINGS 1): for the rare row a member
  /// claimed first with a class or authorship it should not have. Owners only.
  async release(userId: string, id: string, rid: Uint8Array) {
    const access = (await this.access(userId, [id])).get(id);
    if (!access || access.actor.kind !== "member" || access.actor.role !== "owner") {
      throw forbidden("Only an owner can do this.");
    }
    await this.db.transaction(async (tx) => {
      await tx
        .update(recordsV2)
        .set({ boundClass: 0 })
        .where(and(eq(recordsV2.datasetId, id), eq(recordsV2.rid, rid)));
      await tx.delete(ridsV2).where(and(eq(ridsV2.datasetId, id), eq(ridsV2.rid, rid)));
    });
  }

  // ---- hello ----

  /// Where each dataset stands, and whether the server still has what a device saw: the
  /// device sends the `(seq, hash)` it last got, the server answers with its own hash at
  /// that seq (FINDINGS: restore detection, layer 1).
  async hello(userId: string, seen: Record<string, { seq: number; hash: string }>) {
    const access = await this.access(userId);
    const ids = [...access.keys()];
    const rows =
      ids.length === 0
        ? []
        : await this.db.select().from(datasets).where(inArray(datasets.id, ids));
    const checks = new Map<string, Uint8Array | null>();
    for (const [id, at] of Object.entries(seen)) {
      if (!access.has(id) || at.seq === 0) continue;
      const [row] = await this.db
        .select({ hash: chainV2.hash })
        .from(chainV2)
        .where(and(eq(chainV2.datasetId, id), eq(chainV2.seq, at.seq)));
      checks.set(id, row?.hash ?? null);
    }
    const notices =
      ids.length === 0
        ? []
        : await this.db
            .select()
            .from(datasetNotices)
            .where(inArray(datasetNotices.datasetId, ids))
            .orderBy(asc(datasetNotices.id));
    const head = async (id: string, seq: number) => {
      if (seq === 0) return hex(ZERO_HASH);
      const [row] = await this.db
        .select({ hash: chainV2.hash })
        .from(chainV2)
        .where(and(eq(chainV2.datasetId, id), eq(chainV2.seq, seq)));
      return row ? hex(row.hash) : null;
    };
    return Promise.all(
      rows.map(async (d) => {
        const a = access.get(d.id);
        if (!a) throw new Error("a dataset was read that the account has no access to");
        const sent = seen[d.id];
        const stored = checks.get(d.id);
        return {
          dataset: d.id,
          kind: d.kind,
          role: a.actor.role,
          epoch: d.epoch,
          generation: d.generation,
          seq: d.syncSeq,
          hash: await head(d.id, d.syncSeq),
          logSeq: d.logSeq,
          logHash: hex(d.logHash),
          bytes: d.bytes,
          deleted: d.deletedAt !== null,
          // Null when the device sent nothing to check.
          intact:
            sent === undefined || sent.seq === 0
              ? null
              : stored !== undefined && stored !== null && hex(stored) === sent.hash.toLowerCase(),
          notices: notices
            .filter((n) => n.datasetId === d.id && a.actor.role === "owner")
            .map((n) => ({ id: n.id, kind: n.kind, account: n.subjectAccount })),
        };
      }),
    );
  }

  // ---- push ----

  async push(userId: string, envelopes: Uint8Array[]): Promise<V2PushResult[]> {
    const results: V2PushResult[] = envelopes.map(() => ({
      status: "rejected",
      reason: "invalid",
    }));
    const reject = (i: number, reason: V2Reason) => {
      results[i] = { status: "rejected", reason };
    };
    const cells: (Cell | null)[] = envelopes.map((bytes) => {
      try {
        return decodeCell(bytes);
      } catch (error) {
        if (error instanceof EnvelopeError) return null;
        throw error;
      }
    });
    const ids = [...new Set(cells.flatMap((c) => (c ? [uuidOf(c.dataset)] : [])))];
    const access = await this.access(userId, ids);
    const now = this.now();
    const byDataset = new Map<string, { index: number; cell: Cell }[]>();
    cells.forEach((cell, index) => {
      if (!cell) return;
      const id = uuidOf(cell.dataset);
      const target = access.get(id);
      if (!target) return reject(index, "not-a-member");
      if (target.deleted) return reject(index, "dataset-gone");
      if (cell.op === OP.yjsUpdate || cell.op === OP.snapshot) return reject(index, "unsupported");
      // A profile row is the author's own (T1): its plaintext scope is the author's account.
      if (
        cell.class === CLASS.self &&
        uuidOf(cell.scopeId.length === 16 ? cell.scopeId : new Uint8Array(16)) !== userId
      ) {
        return reject(index, "forbidden");
      }
      if (
        refusal(target.actor, target.kind, {
          class: cell.class,
          op: cell.op,
          scope: hex(cell.scopeId),
        })
      ) {
        return reject(index, "forbidden");
      }
      const skew = target.shared ? SKEW_SHARED_MS : SKEW_ALONE_MS;
      if (cell.clock.millis > now + skew) return reject(index, "clock-skew");
      // The author's budget: a member can't fill a Space for everyone.
      const budgetKey = `${id}:${userId}`;
      if (
        this.budgets.changes.take(budgetKey) !== null ||
        this.budgets.bytes.spend(budgetKey, cell.bytes.length) !== null
      ) {
        return reject(index, "rate-limited");
      }
      const list = byDataset.get(id) ?? [];
      list.push({ index, cell });
      byDataset.set(id, list);
    });
    for (const id of [...byDataset.keys()].sort()) {
      const items = byDataset.get(id) ?? [];
      const target = access.get(id);
      if (!target) continue;
      const outcome = await this.commit(userId, target, items, now);
      for (const [index, result] of outcome.results) results[index] = result;
      if (outcome.changed) this.onChanged?.(id, outcome.readers);
    }
    const rejected = results.filter((r) => r.status === "rejected").length;
    if (rejected > 0)
      this.log.debug("v2 push rejected changes", { rejected, total: results.length });
    return results;
  }

  private async commit(
    userId: string,
    target: Access,
    items: { index: number; cell: Cell }[],
    now: number,
  ) {
    const results = new Map<number, V2PushResult>();
    const id = target.id;
    const owner = target.actor.kind === "member" && target.actor.role === "owner";
    let changed = false;
    const readers = await this.db.transaction(async (tx) => {
      // One commit per dataset at a time: sequence numbers follow commit order, and a
      // rotation can't slip in between the epoch check and the write.
      const [dataset] = await tx.select().from(datasets).where(eq(datasets.id, id)).for("update");
      if (!dataset || dataset.deletedAt) {
        for (const { index } of items)
          results.set(index, { status: "rejected", reason: "dataset-gone" });
        return [];
      }
      const epochs = await tx.select().from(datasetEpochs).where(eq(datasetEpochs.datasetId, id));
      const startOf = new Map(epochs.map((e) => [e.epoch, e.startedAt.getTime()]));
      const rids = [
        ...new Map(items.map(({ cell }) => [hex(storeRid(cell)), storeRid(cell)])).values(),
      ];
      const stored = await tx
        .select({
          rid: recordsV2.rid,
          fid: recordsV2.fid,
          boundClass: recordsV2.boundClass,
          clock: recordsV2.clock,
          ctHash: recordsV2.ctHash,
          seq: recordsV2.seq,
          size: sql<number>`octet_length(${recordsV2.envelope})`.mapWith(Number),
        })
        .from(recordsV2)
        .where(and(eq(recordsV2.datasetId, id), inArray(recordsV2.rid, rids)));
      const cells = new Map(stored.map((r) => [`${hex(r.rid)}:${hex(r.fid)}`, r]));
      const ridRows = await tx
        .select()
        .from(ridsV2)
        .where(and(eq(ridsV2.datasetId, id), inArray(ridsV2.rid, rids)));
      const families = new Map(ridRows.map((r) => [hex(r.rid), r]));

      let seq = dataset.syncSeq;
      let bytes = dataset.bytes;
      let head: Uint8Array = ZERO_HASH;
      if (seq > 0) {
        const [row] = await tx
          .select({ hash: chainV2.hash })
          .from(chainV2)
          .where(and(eq(chainV2.datasetId, id), eq(chainV2.seq, seq)));
        // Every sequence number has its link; building on a guess would break the chain.
        if (!row) throw new Error("the dataset's hash chain has a gap");
        head = row.hash;
      }
      let spent = 0;
      let accepted = 0;
      const chain: (typeof chainV2.$inferInsert)[] = [];

      for (const { index, cell } of items) {
        const reject = (reason: V2Reason) => results.set(index, { status: "rejected", reason });
        if (cell.epoch > dataset.epoch) {
          reject("unknown-epoch");
          continue;
        }
        if (cell.epoch < dataset.epoch) {
          const next = startOf.get(cell.epoch + 1);
          if (next === undefined || now - next > OLD_EPOCH_MS) {
            reject("stale-epoch");
            continue;
          }
        }
        if (cell.logSeq > dataset.logSeq) {
          reject("unknown-log");
          continue;
        }
        const kept = storeRid(cell);
        const ridHex = hex(kept);
        const key = `${ridHex}:${hex(cell.fid)}`;
        const current = cells.get(key);
        // FINDINGS 1 and T1: a row keeps the family it was first written in, a cell the
        // class, and a comment or profile row stays its author's. Owners moderate.
        const family = familyOf(cell.class);
        const bound = families.get(ridHex);
        if (bound && bound.family !== family) {
          reject("class-mismatch");
          continue;
        }
        if (
          cell.op !== OP.tombstone &&
          current &&
          current.boundClass !== 0 &&
          current.boundClass !== cell.class
        ) {
          reject("class-mismatch");
          continue;
        }
        const author = bound?.authorAccount ?? null;
        if (author && author !== userId && !owner) {
          reject("not-author");
          continue;
        }
        if (cell.op === OP.tombstone && !owner) {
          // An editor deletes only relationships and label assignments: rows whose every
          // cell is `structure`.
          const ofRow = [...cells.entries()].filter(([k]) => k.startsWith(`${ridHex}:`));
          const rowCells = ofRow.filter(([, c]) => c.fid.length > 0);
          if (rowCells.length === 0 || rowCells.some(([, c]) => c.boundClass !== CLASS.structure)) {
            reject("forbidden");
            continue;
          }
        }
        let history: "replaced" | "older" | "rekeyed" | null = null;
        if (cell.op === OP.rekey) {
          if (
            !current ||
            !bytesEqual(current.clock, cell.clock.bytes) ||
            !cell.prevCtHash ||
            !bytesEqual(current.ctHash, cell.prevCtHash)
          ) {
            reject("rekey-mismatch");
            continue;
          }
          history = "rekeyed";
        } else if (current) {
          const order = Buffer.compare(cell.clock.bytes, current.clock);
          if (order === 0) {
            if (bytesEqual(current.ctHash, cell.ctHash)) {
              results.set(index, { status: "duplicate", seq: current.seq });
            } else reject("clock-reuse");
            continue;
          }
          if (order < 0) {
            await tx.insert(recordsV2History).values({
              datasetId: id,
              rid: kept,
              fid: cell.fid,
              clock: cell.clock.bytes,
              envelope: cell.bytes,
              authorAccount: userId,
              reason: "older",
            });
            results.set(index, { status: "superseded", seq: current.seq });
            continue;
          }
          history = "replaced";
        }
        if (current && history) {
          await tx.execute(sql`
            INSERT INTO ${recordsV2History}
              (dataset_id, rid, fid, clock, envelope, author_account, reason)
            SELECT dataset_id, rid, fid, clock, envelope, author_account, ${history}
            FROM ${recordsV2}
            WHERE dataset_id = ${id} AND rid = ${Buffer.from(kept)} AND fid = ${Buffer.from(cell.fid)}`);
        }
        seq += 1;
        head = chainHash(head, cell);
        chain.push({ datasetId: id, seq, hash: head });
        const boundClass = current && current.boundClass !== 0 ? current.boundClass : cell.class;
        const row = {
          datasetId: id,
          rid: kept,
          fid: cell.fid,
          scopeId: cell.scopeId,
          boundClass,
          op: cell.op,
          epoch: cell.epoch,
          clock: cell.clock.bytes,
          ctHash: cell.ctHash,
          envelope: cell.bytes,
          authorAccount: userId,
          seq,
          receivedAt: new Date(now),
        };
        await tx
          .insert(recordsV2)
          .values(row)
          .onConflictDoUpdate({
            target: [recordsV2.datasetId, recordsV2.rid, recordsV2.fid],
            set: {
              scopeId: row.scopeId,
              boundClass,
              op: row.op,
              epoch: row.epoch,
              clock: row.clock,
              ctHash: row.ctHash,
              envelope: row.envelope,
              authorAccount: userId,
              seq,
              receivedAt: row.receivedAt,
            },
          });
        if (!bound) {
          const authored = family === FAMILY.comment || family === FAMILY.self;
          const ridRow = {
            datasetId: id,
            rid: kept,
            family,
            authorAccount: authored ? userId : null,
          };
          await tx.insert(ridsV2).values(ridRow);
          families.set(ridHex, ridRow);
        }
        bytes += cell.bytes.length - (current?.size ?? 0);
        spent += cell.bytes.length;
        accepted += 1;
        cells.set(key, {
          rid: kept,
          fid: cell.fid,
          boundClass,
          clock: cell.clock.bytes,
          ctHash: cell.ctHash,
          seq,
          size: cell.bytes.length,
        });
        results.set(index, { status: "applied", seq });
      }
      if (accepted === 0) return [];
      changed = true;
      await tx.insert(chainV2).values(chain);
      await tx.update(datasets).set({ syncSeq: seq, bytes }).where(eq(datasets.id, id));
      await tx
        .insert(datasetAuthorUsage)
        .values({ datasetId: id, accountId: userId, bytes: spent, changes: accepted })
        .onConflictDoUpdate({
          target: [datasetAuthorUsage.datasetId, datasetAuthorUsage.accountId],
          set: {
            bytes: sql`${datasetAuthorUsage.bytes} + ${spent}`,
            changes: sql`${datasetAuthorUsage.changes} + ${accepted}`,
          },
        });
      return this.readersOf(tx, id);
    });
    return { results, changed, readers };
  }

  private async readersOf(tx: Tx | Database, id: string): Promise<string[]> {
    const members = await tx
      .select({ id: datasetMembers.accountId })
      .from(datasetMembers)
      .where(eq(datasetMembers.datasetId, id));
    const guests = await tx
      .select({ id: datasetGrants.accountId })
      .from(datasetGrants)
      .where(and(eq(datasetGrants.datasetId, id), eq(datasetGrants.state, "active")));
    return [...new Set([...members, ...guests].map((r) => r.id))];
  }

  // ---- pull ----

  /// Cells after each cursor, as CBOR: up to 500 or 1 MiB per dataset and page.
  async pull(userId: string, cursors: Record<string, number>): Promise<Uint8Array> {
    const ids = Object.keys(cursors);
    const access = await this.access(userId, ids);
    const out: CborValue[] = [];
    const removed: CborValue[] = [];
    for (const id of ids) {
      const target = access.get(id);
      if (!target) {
        removed.push(
          new Map<string, CborValue>([
            ["dataset", uuidBytes(id)],
            ["reason", "not-a-member"],
          ]),
        );
        continue;
      }
      const [dataset] = await this.db
        .select({ seq: datasets.syncSeq })
        .from(datasets)
        .where(eq(datasets.id, id));
      const cursor = cursors[id] ?? 0;
      // Only datasets with something new are answered.
      if (!dataset || dataset.seq <= cursor) continue;
      const guest = target.actor.kind === "guest" ? target.actor : null;
      const rows = await this.db
        .select({
          seq: recordsV2.seq,
          author: recordsV2.authorAccount,
          receivedAt: recordsV2.receivedAt,
          envelope: recordsV2.envelope,
        })
        .from(recordsV2)
        .where(
          and(
            eq(recordsV2.datasetId, id),
            gt(recordsV2.seq, cursor),
            guest
              ? sql`(${recordsV2.scopeId} IN (${sql.join(
                  guest.scopes.length > 0
                    ? guest.scopes.map((s) => sql`${Buffer.from(s, "hex")}`)
                    : [sql`NULL`],
                  sql`, `,
                )}) OR (octet_length(${recordsV2.scopeId}) = 0 AND ${recordsV2.boundClass} = ${CLASS.admin}))`
              : undefined,
          ),
        )
        .orderBy(asc(recordsV2.seq))
        .limit(LIMITS.pullRecords + 1);
      const records: CborValue[] = [];
      let size = 0;
      let last = cursor;
      for (const row of rows.slice(0, LIMITS.pullRecords)) {
        if (records.length > 0 && size + row.envelope.length > LIMITS.pullBytes) break;
        size += row.envelope.length;
        last = row.seq;
        records.push([row.seq, uuidBytes(row.author), row.receivedAt.getTime(), row.envelope]);
      }
      const hasMore = rows.length > records.length;
      // A guest's page can end on a cell it can't see; its cursor still moves to the top.
      const cursorAfter = hasMore ? last : Math.max(last, dataset.seq);
      const [hash] = await this.db
        .select({ hash: chainV2.hash })
        .from(chainV2)
        .where(and(eq(chainV2.datasetId, id), eq(chainV2.seq, cursorAfter)));
      out.push(
        new Map<string, CborValue>([
          ["dataset", uuidBytes(id)],
          ["cursor", cursorAfter],
          ["hash", hash?.hash ?? ZERO_HASH],
          ["hasMore", hasMore],
          ["records", records],
        ]),
      );
    }
    return encodeCbor(
      new Map<string, CborValue>([
        ["datasets", out],
        ["removed", removed],
        ["serverTime", this.now()],
      ]),
    );
  }

  // ---- account deletion ----

  /// Refuses to delete an account that is the last owner of a Space others are in: they
  /// would be left without anyone who can manage it.
  async checkAccountDeletion(userId: string) {
    const mine = await this.db
      .select({ id: datasetMembers.datasetId })
      .from(datasetMembers)
      .where(and(eq(datasetMembers.accountId, userId), eq(datasetMembers.role, "owner")));
    for (const { id } of mine) {
      const members = await this.db
        .select()
        .from(datasetMembers)
        .where(eq(datasetMembers.datasetId, id));
      const owners = members.filter((m) => m.role === "owner");
      if (members.length > 1 && owners.length === 1) {
        throw conflict(
          "last_owner",
          "This account is the last owner of a Space others are in. Make someone else an owner first.",
        );
      }
    }
  }

  /// Unties an account from v2 inside its deletion: datasets only it was in are deleted with
  /// it (like its v1 data), its other memberships and grants end at once, and what it wrote
  /// into a Space stays there. Owners are told, so a device of theirs signs the removal and
  /// rotates the key (FINDINGS 24).
  async releaseAccount(tx: Tx, userId: string) {
    const memberships = await tx
      .select({ id: datasetMembers.datasetId })
      .from(datasetMembers)
      .where(eq(datasetMembers.accountId, userId));
    const carried = await tx
      .select({ id: datasets.id })
      .from(datasets)
      .where(eq(datasets.quotaAccountId, userId));
    const ids = [...new Set([...memberships, ...carried].map((r) => r.id))];
    for (const id of ids) {
      const members = await tx
        .select()
        .from(datasetMembers)
        .where(eq(datasetMembers.datasetId, id));
      const others = members.filter((m) => m.accountId !== userId);
      if (others.length === 0) {
        await this.purge(tx, id);
        continue;
      }
      const owners = others.filter((m) => m.role === "owner");
      if (owners.length === 0) {
        throw conflict("last_owner", "This account is the last owner of a Space others are in.");
      }
      await this.removeMember(tx, id, userId);
      // The Space's storage moves to the owner who has been one the longest.
      const heir = [...owners].sort((a, b) => a.sinceLogSeq - b.sinceLogSeq)[0];
      await tx
        .update(datasets)
        .set({ quotaAccountId: heir.accountId })
        .where(and(eq(datasets.id, id), eq(datasets.quotaAccountId, userId)));
      await tx
        .insert(datasetNotices)
        .values({ datasetId: id, kind: "account-deleted", subjectAccount: userId });
    }
    await tx.delete(accountE2eeOn).where(eq(accountE2eeOn.accountId, userId));
    const grants = await tx
      .select({ id: datasetGrants.id })
      .from(datasetGrants)
      .where(eq(datasetGrants.accountId, userId));
    if (grants.length > 0) {
      const grantIds = grants.map((g) => g.id);
      await tx.delete(datasetGrantScopes).where(inArray(datasetGrantScopes.grantId, grantIds));
      await tx.delete(datasetGrants).where(inArray(datasetGrants.id, grantIds));
    }
  }

  /// Removes a dataset and everything in it, for an account deletion.
  private async purge(tx: Tx, id: string) {
    const grants = await tx
      .select({ id: datasetGrants.id })
      .from(datasetGrants)
      .where(eq(datasetGrants.datasetId, id));
    if (grants.length > 0) {
      await tx.delete(datasetGrantScopes).where(
        inArray(
          datasetGrantScopes.grantId,
          grants.map((g) => g.id),
        ),
      );
    }
    for (const table of [
      datasetGrants,
      datasetMembers,
      datasetEpochs,
      datasetNotices,
      datasetAuthorUsage,
      membershipLog,
      recordsV2History,
      recordsV2,
      ridsV2,
      chainV2,
    ] as const) {
      await tx.delete(table).where(eq(table.datasetId, id));
    }
    await tx.execute(sql`DELETE FROM blobs_v2 WHERE dataset_id = ${id}`);
    await tx.execute(sql`DELETE FROM doc_updates WHERE dataset_id = ${id}`);
    await tx.delete(datasets).where(eq(datasets.id, id));
  }
}
