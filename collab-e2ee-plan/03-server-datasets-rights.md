# Server, datasets and rights

What the server stores and checks, the dataset schema, classes and operations, the role matrix, limits and background sync. Read for anything touching `apps/server`, sync endpoints or role enforcement.

## The server is not only a relay today

**The server is not only a relay today.** It reads content for: field level role checks (`EDITOR_ENTITY_FIELDS`, `RECIPIENT_OWN_FIELDS`, Hocuspocus `readOnly`), `SHAREABLE_TYPES` (reads `entity.type`), schema validation (`invalid-value`), building the "Shared by X" Space for recipients, Yjs to row materialization and `orderBlocks`, plaintext blob addressing (`HEAD /v1/blobs/:sha256`, `file_texts`), server side `conflicts`, and the invite mail (contains the item title). All of it moves to the client or goes away. Rules must then be enforced by signatures: signed changes (Ed25519, device bound to member) and a signed, chained membership log per Space (roles per epoch).

## What server access control needs

- Server access control needs only: auth, ACL per (account, dataset, scope), epoch CAS and `stale-epoch`, clock skew check, sequence numbers and idempotency, rate limits, size limits, ciphertext quota, member and invite limits, account stamp on the envelope, retention, and a coarse plaintext `class` per change (`content`, `structure`, `comment`, `overlay`) so the server can enforce viewer (nothing), commenter (only `comment`) and editor (`content`, `structure`). Table names, field names and record ids are hidden (`rid = HMAC(K_index, table|pk)`, `fid = HMAC(K_index, table|field)`). Everything field exact is checked by honest clients from a versioned role matrix (`rules_version` stored in the membership log, minimum client version enforces it). A violating change goes to quarantine with the reason "role", never silently deleted. The role at the time of the change is what counts (use `log_seq`), otherwise a demotion would quarantine old valid edits.

## Datasets and schema direction

- One dataset per Space from day one, also for private Spaces (a private Space is a dataset with one member). The personal dataset holds only account data, overlay and settings. Sharing later means adding a member and wrapping the key, with no move and no re-encryption. Migration creates one dataset per existing Space.
- Server schema direction (additive, v1 untouched, abort means drop v2): `datasets(id, kind personal|space|public, quota_account_id RESTRICT, sync_seq, epoch, generation, deleted_at)`, `dataset_members`, `dataset_grants` (guests, with `legacy_share_id` and state awaiting-key|active|revoked), append only `membership_log`, `records_v2`, `blobs_v2`, `doc_updates`, per dataset counter under row lock. No cascade from users to space data. Account deletion is an application routine: it aborts while the account is the last owner of a Space with other members, otherwise it removes the personal dataset and memberships and leaves the author's rows in the Space as "Former member". The v1 removal is an operations job (clear rows and `fields`), not a schema drop.

## Rights, registry and rules

- Rights: the server enforces a coarse plaintext `class` per change plus an `op` (upsert or tombstone, only owners tombstone); everything field exact is checked by honest clients against a role matrix generated from the schema registry (same registration that already forces every table to be synced or excluded). `class` and `scope_id` sit in the AAD and the signature, receiving clients compare the declared class with the one expected for (table, field), a mismatch is quarantined with reason `role`. Unknown tables or classes from a newer client are parked with reason `unknown`, never quarantined as `role`. Quarantine reasons: `role`, `unknown`, `decrypt`, `scope`. Quarantine never blocks the cursor. A rule change applies from its `log_seq` forward, never retroactively. Tightening needs a minimum client version.
- Registry format sketch: per table `{class, create, delete, purge, fields, author, guest}` and a role table (owner all, editor content+structure+comment, commenter comment, viewer none, guest roles on whitelisted tables only). Exported to `packages/shared/src/generated/rules.json` with a snapshot test, `rules_version` is a hash plus an integer, generated users: TS validator, Rust write guard (DB layer and CLI refuse writes in a viewer Space), `nookly describe`, and the server's role to class constant.

## Classes and operations (final)

**Classes and operations (final)**
Classes `content`, `structure`, `comment`, `space`, `admin`. `overlay` exists only in personal datasets (the server accepts it only there). Ops `upsert`, `tombstone`, `rekey`. Tombstone: owner always, editor only for class `structure` (relationships, label assignments), nobody else. User delete is a soft delete field. Purge is a tombstone of the entity row with class `admin`.

| Operation                                                                | Class               | Owner             | Editor | Commenter | Viewer                    | Guest (granted scopes)    |
| ------------------------------------------------------------------------ | ------------------- | ----------------- | ------ | --------- | ------------------------- | ------------------------- |
| Create item                                                              | content + structure | yes               | yes    | no        | no                        | no (V1)                   |
| Edit content                                                             | content             | yes               | yes    | no        | no                        | only guest editor         |
| Comment (own)                                                            | comment             | yes               | yes    | yes       | no                        | guest commenter or editor |
| Moderate foreign comment                                                 | comment             | yes (client rule) | no     | no        | no                        | no                        |
| Move, reorder, trash, restore                                            | structure           | yes               | yes    | no        | no                        | no                        |
| Purge, retype                                                            | admin               | yes               | no     | no        | no                        | no                        |
| Relationship, label assignment                                           | structure           | yes               | yes    | no        | no                        | no                        |
| Vocabulary create, rename, recolor, sort (labels, statuses, recipe tags) | space               | yes               | yes    | no        | no                        | no                        |
| Vocabulary archive, delete, merge, status category                       | admin               | yes               | no     | no        | no                        | no                        |
| Space row, modules, settings, shares, grants, rules, domains             | admin               | yes               | no     | no        | no                        | read                      |
| Conflict row                                                             | content             | yes               | yes    | no        | no                        | no                        |
| Domain change                                                            | rekey               | yes               | no     | no        | no                        | no                        |
| Member add, remove, role, rotate, delete or restore Space                | log endpoint        | yes               | no     | no        | no                        | no                        |
| Owner transfer                                                           | log endpoint        | both sign         |        |           |                           |                           |
| Leave                                                                    | log endpoint        |                   | self   | self      | self                      | self                      |
| Mailbox append                                                           | dataset `mailbox`   | yes               | yes    | yes       | yes (shared Space needed) | yes                       |

The server also checks guests only in granted `scope_id`s and never `space` or `admin`, epoch CAS, sizes, rates and quota. The class is in the AAD and the signature, receivers compare it with the expected class of (table, field).

- A sixth class `self` (any role may write rows whose `author_account` equals the signer: profile, later bookmarks) is adopted so viewers can set a name and avatar. Veto welcome.

## Materialization, data ownership, table classes

- Materialization (Yjs to rows, block order) moves entirely to the client and must be deterministic: after each foreign update the row is materialized again, otherwise field level last writer wins can overwrite newer merged text with an older state. The rows stay the authoritative form, the Yjs log is only an accelerator. Snapshots by an editor client after 200 updates or 512 KB (at most every 10 minutes) count only after a second device decrypted them, old updates are prunable after 30 days (90 days when there is a single device).

- Data ownership moves from `owner_id` (`ON DELETE CASCADE`) to the Space id for `records`, `blobs`, `documents`, `conflicts` and `shares`. Today an account deletion removes all of them.

- Table classes needed (test enforces every table is classified): Entity (via `entity_id`), Space (`labels`, `space_modules`, ...), Account (`account_settings`).

## Restore detection and safe re-push

- Restore of an old server backup: two layers. (1) hash chain per dataset (`h_n = H(h_{n-1} | rid | fid | clock | H(ct))`), the client remembers `(seq, h_seq)` and sends it in `hello`, the server answers `max_seq` and `hash_at(client_seq)`; a mismatch means the server lost or changed data. (2) an operator generation id kept outside Postgres, the restore runbook sets a new one. Safe re-push (`recovering`): fetch an inventory `(rid, fid, clock)` (bucket hashes first), push every cell the server lacks or has older, deterministic `rid` gives dedupe, clocks decide so old states cannot win, tombstones are pushed too. In shared datasets the original envelopes (author and signature) are returned, never re-signed. Owner devices keep rotations and wraps in an outbox until confirmed read.

## Limits, background sync, device storage

**Limits**: 50 Spaces per account (private and shared), 10 members per shared Space, at most 5 owners, 50 devices per account, pull is one request with cursors for up to 20 datasets and 500 records or 1 MB per dataset and page with `hasMore`, periodic sync 60 s in the foreground (the server answers only for datasets with `sync_seq > cursor`), live notice names the dataset, joining a large Space streams 500 record pages with progress and resume, 5 downloads at once.

- Background sync on phones: the foreground is the source of correctness (pull, push, pull); iOS silent push (30 s) pulls only the named dataset, the notification extension only decrypts (24 MB, no sync), `BGAppRefreshTask` opportunistic, `BGProcessingTask` for blobs and migration on power and Wi-Fi, `beginBackgroundTask` (about 30 s) to push open changes when going to the background; Android WorkManager (15 min) plus a high priority FCM data message. A migration runs only in the foreground or a processing task, idempotent and resumable.
- Device storage: own Spaces download everything as today; shared Spaces on phone and tablet load files over 5 MB on demand; per device and Space setting "all, up to X MB, on demand"; LRU eviction on phones above the cache limit (default 2 GB or 10 percent of free space) only when the server provably holds the ciphertext (`held:` note plus `HEAD`), the key is available, the file is not marked "available offline", the Space is not `deleting` or `owner-lost` and it is not part of an archive; an evicted file shows a cloud icon.
