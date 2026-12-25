import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

/// The server's tables. Synced data is stored generically: one row per record, its
/// fields and clocks as JSON, so a new table or field on the desktop needs no
/// migration here.

const created = () => timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const updated = () => timestamp("updated_at", { withTimezone: true }).notNull().defaultNow();

/// better-auth's tables (`src/auth/auth.ts`): accounts, their sign in methods (a
/// password, later OAuth providers), sessions and one time tokens. Ids are UUIDs so
/// they match the `users` rows sync keeps per account.
export const authUser = pgTable("auth_user", {
  id: uuid("id").primaryKey(),
  name: text("name").notNull(),
  /// A placeholder (`@users.nookly.invalid`) for an account made without an email;
  /// it is never shown or mailed.
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  username: text("username").unique(),
  displayUsername: text("display_username"),
  /// The version of the terms of use the account agreed to (the date of the text on
  /// nookly.work) and when. Null until it did: accounts older than the terms are asked once.
  termsVersion: text("terms_version"),
  termsAcceptedAt: timestamp("terms_accepted_at", { withTimezone: true }),
  /// Signing in with a password asks for a second step (better-auth's two-factor plugin).
  twoFactorEnabled: boolean("two_factor_enabled").notNull().default(false),
  /// The second step may be a code emailed to the account.
  twoFactorEmail: boolean("two_factor_email").notNull().default(false),
  /// The sign in method (`auth_account.provider_id`) whose email is the account's: `email`
  /// above is that method's. It cannot be disconnected.
  primaryProvider: text("primary_provider"),
  createdAt: created(),
  updatedAt: updated(),
});

export const authSession = pgTable(
  "auth_session",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    /// What the device calls itself ("MacBook", "iPhone"), for the devices list and
    /// the merge editor.
    deviceName: text("device_name"),
    platform: text("platform"),
    /// The sign in method the session came through, so disconnecting it signs the session
    /// out. Null for a session from before this was kept, on an account with several.
    provider: text("provider"),
    /// When the person last confirmed it is them on this session.
    reauthedAt: timestamp("reauthed_at", { withTimezone: true }),
    /// Made in the browser leg of a provider sign in for an account that still owes its
    /// second step: it opens nothing.
    pending: boolean("pending").notNull().default(false),
    /// An app has used this session, so it is a device: however it ends, it is remembered
    /// (`authEndedSession`).
    seen: boolean("seen").notNull().default(false),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index("auth_session_user").on(t.userId)],
);

/// Devices whose session ended some other way than signing themselves out, written by a
/// trigger on `auth_session` (migration 0008) so that no path can be missed. They stay on
/// the devices list, and only the ones signed out from there (`signedOut`) are told their
/// session is over, which makes an app clear the device.
export const authEndedSession = pgTable(
  "auth_ended_session",
  {
    /// SHA-256 of the session token, as hex.
    tokenHash: text("token_hash").primaryKey(),
    sessionId: uuid("session_id").notNull(),
    /// No reference to the account: a device signed out from the list is still told so
    /// after the account is gone.
    userId: uuid("user_id"),
    deviceName: text("device_name"),
    platform: text("platform"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull(),
    endedAt: timestamp("ended_at", { withTimezone: true }).notNull().defaultNow(),
    signedOut: boolean("signed_out").notNull().default(false),
  },
  (t) => [
    index("auth_ended_session_user").on(t.userId),
    index("auth_ended_session_session").on(t.sessionId),
  ],
);

export const authAccount = pgTable(
  "auth_account",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    /// `credential` for a password; a provider's name (`google`, `apple`, `github`)
    /// for each OAuth login added later.
    providerId: text("provider_id").notNull(),
    accountId: text("account_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    /// The email of this sign in method: the provider's own, or for `credential` the address
    /// signed in with. Null when it has none.
    email: text("email"),
    emailVerified: boolean("email_verified").notNull().default(false),
    /// The person changed the email here, so a provider sign in leaves it as it is.
    emailChosen: boolean("email_chosen").notNull().default(false),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [
    index("auth_account_user").on(t.userId),
    uniqueIndex("auth_account_login_email")
      .on(sql`lower(${t.email})`)
      .where(sql`${t.providerId} = 'credential'`),
  ],
);

/// An authenticator app and the recovery codes of an account (better-auth's two-factor
/// plugin reads and writes it at sign in). The secret and the codes are encrypted.
export const authTwoFactor = pgTable(
  "auth_two_factor",
  {
    id: uuid("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    secret: text("secret").notNull(),
    backupCodes: text("backup_codes").notNull(),
    /// False until a code from the app has proved it works.
    verified: boolean("verified").notNull().default(true),
    failedVerificationCount: integer("failed_verification_count").notNull().default(0),
    lockedUntil: timestamp("locked_until", { withTimezone: true }),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [uniqueIndex("auth_two_factor_user").on(t.userId)],
);

export const authVerification = pgTable(
  "auth_verification",
  {
    id: uuid("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: created(),
    updatedAt: updated(),
  },
  (t) => [index("auth_verification_identifier").on(t.identifier)],
);

/// What sync keeps per account. Created with the account (`auth_user`) and removed
/// with it. Its email and password columns are from before better-auth and no longer
/// used (`docs/development/server.md`).
export const users = pgTable("users", {
  id: uuid("id")
    .primaryKey()
    .references(() => authUser.id, { onDelete: "cascade" }),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash"),
  emailVerifiedAt: timestamp("email_verified_at", { withTimezone: true }),
  /// The last sequence number given to one of this account's records. Bumped
  /// under a row lock, so sequence numbers follow commit order per account.
  syncSeq: bigint("sync_seq", { mode: "number" }).notNull().default(0),
  createdAt: created(),
});

/// Every device that synced for an account, by the id that ends each of its clocks,
/// so a conflict can say which device made each side ("iPhone, 14:02").
export const devices = pgTable(
  "devices",
  {
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    deviceId: text("device_id").notNull(),
    name: text("name").notNull(),
    platform: text("platform").notNull(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.ownerId, t.deviceId] })],
);

/// File contents an account stored (`src/storage/blobs.ts`), by SHA-256. A row is
/// written only once the object is in S3 with a checksum that matched, so a row
/// always means the bytes are safe.
export const blobs = pgTable(
  "blobs",
  {
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sha256: text("sha256").notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    contentType: text("content_type").notNull(),
    createdAt: created(),
  },
  (t) => [primaryKey({ columns: [t.ownerId, t.sha256] })],
);

const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => "bytea",
  toDriver: (value) => Buffer.from(value),
  fromDriver: (value) => new Uint8Array(value),
});

/// Page bodies as Yjs documents (`src/collab`), the state as one update. The block
/// rows in `records` are written from these; see DECISIONS.md D6.
export const documents = pgTable(
  "documents",
  {
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    entityId: text("entity_id").notNull(),
    state: bytea("state").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.ownerId, t.entityId] })],
);

/// Before better-auth (migration 0001): sessions, refresh and email tokens of the
/// server's own sign in. Kept, unused, so nothing is dropped.
export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    deviceName: text("device_name").notNull(),
    platform: text("platform").notNull(),
    createdAt: created(),
    lastUsedAt: timestamp("last_used_at", { withTimezone: true }).notNull().defaultNow(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [index("sessions_user").on(t.userId)],
);

/// Refresh tokens rotate: each use hands out a new one. A token used twice means it
/// was stolen, and the whole session is revoked.
export const refreshTokens = pgTable(
  "refresh_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    sessionId: uuid("session_id")
      .notNull()
      .references(() => sessions.id, { onDelete: "cascade" }),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index("refresh_tokens_session").on(t.sessionId)],
);

/// One time tokens sent by email: verifying the address, resetting the password.
export const emailTokens = pgTable(
  "email_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["verify", "reset"] }).notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: created(),
  },
  (t) => [index("email_tokens_user").on(t.userId)],
);

export const records = pgTable(
  "records",
  {
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tbl: text("tbl").notNull(),
    pk: text("pk").notNull(),
    scope: text("scope"),
    fields: jsonb("fields").$type<Record<string, string | number | null>>().notNull(),
    clocks: jsonb("clocks").$type<Record<string, string>>().notNull(),
    deletedClock: text("deleted_clock"),
    seq: bigint("seq", { mode: "number" }).notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.ownerId, t.tbl, t.pk] }),
    index("records_owner_seq").on(t.ownerId, t.seq),
    index("records_owner_scope_seq").on(t.ownerId, t.scope, t.seq),
  ],
);

/// Edits that lost to concurrent ones, kept so they can be brought back.
export const conflicts = pgTable(
  "conflicts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    /// Who made the losing edit (the owner, or a collaborator).
    authorId: uuid("author_id").references(() => users.id, { onDelete: "set null" }),
    tbl: text("tbl").notNull(),
    pk: text("pk").notNull(),
    field: text("field"),
    losingValue: jsonb("losing_value").$type<string | number | null>(),
    losingClock: text("losing_clock"),
    winningClock: text("winning_clock"),
    createdAt: created(),
    /// When someone decided on it (keeping one, the other, both or a mix). The
    /// row stays, so both versions are never lost.
    resolvedAt: timestamp("resolved_at", { withTimezone: true }),
  },
  (t) => [index("conflicts_owner").on(t.ownerId, t.createdAt)],
);

export const shares = pgTable(
  "shares",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    entityId: text("entity_id").notNull(),
    entityType: text("entity_type").notNull(),
    recipientEmail: text("recipient_email").notNull(),
    /// Set once the recipient has an account (at invite, or when they accept the link).
    recipientId: uuid("recipient_id").references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["viewer", "editor"] }).notNull(),
    status: text("status", { enum: ["pending", "accepted", "declined", "revoked"] }).notNull(),
    inviteTokenHash: text("invite_token_hash").notNull().unique(),
    createdAt: created(),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
  },
  (t) => [
    index("shares_owner").on(t.ownerId, t.entityId),
    index("shares_recipient").on(t.recipientId),
    index("shares_recipient_email").on(t.recipientEmail),
    uniqueIndex("shares_open_once")
      .on(t.ownerId, t.entityId, t.recipientEmail)
      .where(sql`status IN ('pending', 'accepted')`),
  ],
);

/// End to end encrypted sync (v2, `src/v2`), next to v1 and independent of it: dropping
/// these tables leaves v1 as it was (`scripts/rollback-v2.sql`). The server stores
/// envelopes it cannot read. Nothing here cascades from an account: what an account wrote
/// into a Space stays when the account goes, and every reference to `users` restricts, so
/// only the account deletion routine (`DatasetService.releaseAccount`) can untie them.

/// A unit of sync, keys, membership and quota: a Space, the account's personal data, or a
/// public copy. Its id is chosen by the device that creates it.
export const datasets = pgTable(
  "datasets",
  {
    id: uuid("id").primaryKey(),
    kind: text("kind", { enum: ["personal", "space", "public"] }).notNull(),
    /// The account whose storage the dataset counts against.
    quotaAccountId: uuid("quota_account_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    /// The last sequence number given to one of its cells, bumped under a row lock.
    syncSeq: bigint("sync_seq", { mode: "number" }).notNull().default(0),
    /// The key epoch: changes under an older one are taken for a while, then `stale-epoch`.
    epoch: integer("epoch").notNull().default(0),
    /// Raised when the dataset's history on the server was replaced (a restore).
    generation: integer("generation").notNull().default(1),
    /// The head of its membership log.
    logSeq: bigint("log_seq", { mode: "number" }).notNull().default(0),
    logHash: bytea("log_hash").notNull(),
    /// Ciphertext bytes held (cells now, files later). Counted, not yet enforced.
    bytes: bigint("bytes", { mode: "number" }).notNull().default(0),
    createdAt: created(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [
    index("datasets_quota_account").on(t.quotaAccountId),
    check("datasets_kind", sql`${t.kind} IN ('personal', 'space', 'public')`),
  ],
);

/// When each key epoch of a dataset began, for the window older epochs stay accepted.
export const datasetEpochs = pgTable(
  "dataset_epochs",
  {
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id, { onDelete: "restrict" }),
    epoch: integer("epoch").notNull(),
    startedAt: timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.datasetId, t.epoch] })],
);

export const datasetMembers = pgTable(
  "dataset_members",
  {
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id, { onDelete: "restrict" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    role: text("role", { enum: ["owner", "editor", "commenter", "viewer"] }).notNull(),
    /// The log entry that gave the account its current role.
    sinceLogSeq: bigint("since_log_seq", { mode: "number" }).notNull(),
    createdAt: created(),
  },
  (t) => [
    primaryKey({ columns: [t.datasetId, t.accountId] }),
    index("dataset_members_account").on(t.accountId),
    check("dataset_members_role", sql`${t.role} IN ('owner', 'editor', 'commenter', 'viewer')`),
  ],
);

/// A guest's access to some items of a Space, by their `scope_id`s, with its wrapped key
/// domain. `legacy_share_id` names the v1 share it came from, if any.
export const datasetGrants = pgTable(
  "dataset_grants",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id, { onDelete: "restrict" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    role: text("role", { enum: ["guest-editor", "guest-commenter"] }).notNull(),
    kd: bytea("kd").notNull(),
    state: text("state", { enum: ["awaiting-key", "active", "revoked"] }).notNull(),
    legacyShareId: uuid("legacy_share_id"),
    createdAt: created(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
  },
  (t) => [
    index("dataset_grants_dataset").on(t.datasetId),
    index("dataset_grants_account").on(t.accountId),
    check("dataset_grants_role", sql`${t.role} IN ('guest-editor', 'guest-commenter')`),
    check("dataset_grants_state", sql`${t.state} IN ('awaiting-key', 'active', 'revoked')`),
  ],
);

export const datasetGrantScopes = pgTable(
  "dataset_grant_scopes",
  {
    grantId: uuid("grant_id")
      .notNull()
      .references(() => datasetGrants.id, { onDelete: "restrict" }),
    scopeId: bytea("scope_id").notNull(),
  },
  (t) => [primaryKey({ columns: [t.grantId, t.scopeId] })],
);

/// The signed membership log, append only (a trigger refuses updates). The server checks
/// each entry's place in the chain and keeps it as it came.
export const membershipLog = pgTable(
  "membership_log",
  {
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id, { onDelete: "restrict" }),
    seq: bigint("seq", { mode: "number" }).notNull(),
    prevHash: bytea("prev_hash").notNull(),
    hash: bytea("hash").notNull(),
    op: integer("op").notNull(),
    entry: bytea("entry").notNull(),
    /// The account that sent it, as the server saw it.
    authorAccount: uuid("author_account").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.datasetId, t.seq] })],
);

/// The newest cell per `(rid, fid)` of a dataset, as an envelope. `fid` is empty for a
/// tombstone. `bound_class` is the class of the first accepted write, which later writes
/// must keep (FINDINGS 1).
export const recordsV2 = pgTable(
  "records_v2",
  {
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id, { onDelete: "restrict" }),
    rid: bytea("rid").notNull(),
    fid: bytea("fid").notNull(),
    scopeId: bytea("scope_id").notNull(),
    boundClass: integer("bound_class").notNull(),
    op: integer("op").notNull(),
    epoch: integer("epoch").notNull(),
    clock: bytea("clock").notNull(),
    ctHash: bytea("ct_hash").notNull(),
    envelope: bytea("envelope").notNull(),
    /// Server stamp: who sent it, its place in the dataset, when it arrived.
    authorAccount: uuid("author_account").notNull(),
    seq: bigint("seq", { mode: "number" }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.datasetId, t.rid, t.fid] }),
    index("records_v2_dataset_seq").on(t.datasetId, t.seq),
  ],
);

/// Cells that were replaced, or lost to a newer one, kept for 28 days so a bad or hostile
/// write can be undone (`overwritten_at` + 28 days). Nothing removes them yet.
export const recordsV2History = pgTable(
  "records_v2_history",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id, { onDelete: "restrict" }),
    rid: bytea("rid").notNull(),
    fid: bytea("fid").notNull(),
    clock: bytea("clock").notNull(),
    envelope: bytea("envelope").notNull(),
    authorAccount: uuid("author_account").notNull(),
    /// `replaced` by a newer cell, `older` than the one held when it arrived, `rekeyed`.
    reason: text("reason", { enum: ["replaced", "older", "rekeyed"] }).notNull(),
    overwrittenAt: timestamp("overwritten_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("records_v2_history_cell").on(t.datasetId, t.rid, t.fid),
    check("records_v2_history_reason", sql`${t.reason} IN ('replaced', 'older', 'rekeyed')`),
  ],
);

/// The family each row (`rid`) was first written in (FINDINGS 1, T1): `1` items
/// (`content`, `structure`, `space`, `admin` may mix), `2` comments, `3` profile rows
/// (`self`), `4` overlay. A row never takes another family's writes. Comments and profile
/// rows also stay their first author's (`author_account`).
export const ridsV2 = pgTable(
  "rids_v2",
  {
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id, { onDelete: "restrict" }),
    rid: bytea("rid").notNull(),
    family: integer("family").notNull(),
    authorAccount: uuid("author_account"),
  },
  (t) => [primaryKey({ columns: [t.datasetId, t.rid] })],
);

/// The hash chain over every accepted cell of a dataset, so a device can tell when the
/// server lost or changed what it had: `hash(n) = H(hash(n-1), rid, fid, clock, H(ct))`.
export const chainV2 = pgTable(
  "chain_v2",
  {
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id, { onDelete: "restrict" }),
    seq: bigint("seq", { mode: "number" }).notNull(),
    hash: bytea("hash").notNull(),
  },
  (t) => [primaryKey({ columns: [t.datasetId, t.seq] })],
);

/// Encrypted file contents of a dataset, by a random id. Not served yet.
export const blobsV2 = pgTable(
  "blobs_v2",
  {
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id, { onDelete: "restrict" }),
    blobId: uuid("blob_id").notNull(),
    size: bigint("size", { mode: "number" }).notNull(),
    authorAccount: uuid("author_account").notNull(),
    createdAt: created(),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
  },
  (t) => [primaryKey({ columns: [t.datasetId, t.blobId] })],
);

/// Encrypted live page updates (Yjs) relayed between members. Not served yet.
export const docUpdates = pgTable(
  "doc_updates",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id, { onDelete: "restrict" }),
    docId: bytea("doc_id").notNull(),
    envelope: bytea("envelope").notNull(),
    authorAccount: uuid("author_account").notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("doc_updates_doc").on(t.datasetId, t.docId, t.id)],
);

/// Bytes and changes each account wrote into a dataset, so owners can see who fills it.
export const datasetAuthorUsage = pgTable(
  "dataset_author_usage",
  {
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id, { onDelete: "restrict" }),
    accountId: uuid("account_id").notNull(),
    bytes: bigint("bytes", { mode: "number" }).notNull().default(0),
    changes: bigint("changes", { mode: "number" }).notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.datasetId, t.accountId] })],
);

/// Things the server tells a dataset's owners that it cannot sign itself, such as an
/// account that was deleted (FINDINGS 24): the next owner device removes it and rotates.
export const datasetNotices = pgTable(
  "dataset_notices",
  {
    id: bigint("id", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
    datasetId: uuid("dataset_id")
      .notNull()
      .references(() => datasets.id, { onDelete: "restrict" }),
    kind: text("kind", { enum: ["account-deleted"] }).notNull(),
    subjectAccount: uuid("subject_account").notNull(),
    createdAt: created(),
  },
  (t) => [
    index("dataset_notices_dataset").on(t.datasetId, t.id),
    check("dataset_notices_kind", sql`${t.kind} IN ('account-deleted')`),
  ],
);

/// Accounts whose data is end to end encrypted (FINDINGS T9). A row is there once and never
/// goes: from then on the server takes no plaintext write for the account, whatever its own
/// `E2EE` switch says. Kept apart from `users` so dropping v2 leaves v1 untouched.
export const accountE2eeOn = pgTable("account_e2ee_on", {
  accountId: uuid("account_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "restrict" }),
  turnedOnAt: timestamp("turned_on_at", { withTimezone: true }).notNull().defaultNow(),
});
