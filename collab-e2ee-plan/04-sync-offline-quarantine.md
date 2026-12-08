# Sync, offline behavior and quarantine

Data loss protections, offline scenarios, quarantine, time zones, local storage. Read for the sync engine, conflict handling and anything about held or rejected changes.

## Data loss risks and agreed protections

**Data loss risks and agreed protections**

- Removed, leaving or deleted-account member with unsent edits: local locked archive first, wipe never before it.
- Rotation during offline edits: server answers `stale-epoch`, client re-encrypts with the new epoch and resends. Server accepts older epochs for a window. Keyring is append only.
- Client bug writes wrong key or garbage and last writer wins overwrites valid data: key check value per epoch, local decrypt round trip before push, server keeps overwritten ciphertext for 30 days (operational only, not a version feature), decryption failure means quarantine (do not apply, do not overwrite, do not ack), never block the cursor.
- Rule share shrinks (label renamed, window moves, half synced device): removal by rule only from a fully synced device, 24 hour delay, 7 day grace with a detached copy for the recipient, confirmation above a threshold. Manual items survive every rule. Guests never wipe locally.
- Owner transfer: two step, signed by both, idempotent, never zero or two owners without a log. Quota moves with it; when exceeded the Space turns read only, nothing is deleted. Account deletion is blocked while the account is the last owner of a shared Space.
- Existing cascade `shares.ownerId ... onDelete: cascade` deletes recipient copies and edits when the owner account is deleted. Must change: the author's rows stay in the Space as "Former member".
- Yjs relay compaction: a snapshot only counts after a second client decrypted it, old updates stay 30 days, offline writers write to rows as today.
- All devices and recovery key lost: unrecoverable by design, stated openly. Protection: recovery key confirmation (re-enter words), re-check every 3 months, a "only 1 device holds your key" warning, passkey as extra. Shared Spaces help socially (an owner can re-wrap).
- iCloud restore of a phone with a `ThisDeviceOnly` key gives a device with data but no key: needs the recovery key path, local database stays.
- Server omission or rollback: AEAD with associated data (Space, table, pk, field, epoch, clock) stops swapping; omission is found by periodic count and hash scrubs.

## Gaps found in round 2 that are still valid

- The local database is unencrypted SQLite. The locked archive is only "not synced and hidden", say so honestly. Undo (memory only) must only apply when the field clock is still mine, else "changed by X". The local search index holds shared plaintext and must follow archive and removal. CLI and local DB layer must refuse writes in a viewer Space (otherwise dirty rows pile up forever). Viewers can copy and export: read only is write protection, not a security promise.
- Comments are a new synced table (server first, snapshot, CLI registry). Author immutable, soft delete, anchored with `from_block_id`.
- Overlay rows are opaque and never cleaned just because the target is unreadable (pins and reviews return when you rejoin). Overlay also holds `last_opened_at` (recents).
- Time windows ("last 30 days") need a fixed evaluation anchor (UTC day boundary) or the set flickers between time zones. All day dates stay floating, timed dates are an instant plus zone.
- Rule shares belong to the Space (not the creator), are viewer or commenter only, and evaluate deterministically on owner devices with add-wins clocks.

- Device storage: a Space with 10 members brings many files to the phone, needs "load files on demand" and eviction per Space.

## Local SQLite and the locked archive

- Local SQLite is explicitly not encrypted in V1: the local key would become the only key to the last copy (data loss), OS disk encryption covers the thief, and switching an existing database is itself a risky step. Later an optional "app lock" with an encrypted database. The locked archive is a separate SQLite file per Space (discard means delete the file; `PRAGMA secure_delete=ON` on removal). The UI says "Stored on this device, not synced, not encrypted by Nookly". Optional export encrypted with the recovery key.

**SQLite**: no `journal_mode` or `busy_timeout` pragma is set in the desktop code (rusqlite defaults: rollback journal, 5 s busy timeout), so app and CLI share one file today with brief write blocking. Fine for V1 of the CLI as a device. WAL is a decision for the P1 spike (it is persisted in the file, so a new journal mode needs care with the backup code that already handles `-wal` and `-shm` suffixes).

## Conflict rows in a shared Space

- Conflict rows in a shared Space: the author client notices on pull that its edit lost and writes a conflict row with deterministic id `H(fid, losing_clock)`, class `content`, resolvable by editors and owners. The server keeps overwritten ciphertext for 30 days.

## Quarantine

**Quarantine** is a local decision: the record stays on the server and is never acknowledged as processed, only a marker `(dataset, rid, fid, clock, author, reason, hash)` is stored locally (the envelope is fetched again when needed), so nothing is lost even when local storage is full.

| Reason    | Meaning                                           | Automatic                | User action                                                                                               |
| --------- | ------------------------------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------- |
| `unknown` | newer table or class                              | retry after every update | "Install update" only, cannot discard                                                                     |
| `decrypt` | key or epoch missing, key check fails             | retry on every new wrap  | after 7 days "owner offline?" with "remind owner" (inbox entry), discard only after 30 days               |
| `role`    | role did not allow it at the time                 | no                       | member: view, discard, contact author; owner: "adopt as owner" (own newly signed change, class `content`) |
| `scope`   | scope does not match AAD, HMAC or grant (hostile) | no                       | discard, "report to owner" (signed inbox entry); owners see the count per author                          |
| `key`     | cell of a newer epoch before its wrap             | retry                    | none (see rotation)                                                                                       |

Place: Settings, Sync, "Held back changes", grouped by Space and reason; a badge on the sync status for `role`, `decrypt`, `scope`. Limit 10,000 markers per dataset, above that markers are grouped per (author, reason) with a counter. Retention until the user discards or the reason ends. Owners get a collected, rate limited inbox entry for new `role` and `scope` cases.

## Offline scenarios checked against the plan

**Offline scenarios checked against the plan (outcomes and fixes)**

- Two members edit the same field offline: newer clock wins, the loser's client writes a conflict row (`H(fid, losing_clock)`, class `content`), the server keeps overwritten ciphertext 30 days. Fix: the winner must learn too, items show a conflict hint for all editors. Clock skew limit in shared datasets drops from one day to about 15 minutes (the response carries `serverTime`, the device re-dates).
- Member demoted while offline: the device pulls before it pushes (pull, push, pull), changes no longer allowed are not sent and are held under "changes not applied". The role rule uses the stricter of server arrival time and `log_seq` (`log_seq` alone is enough against an evil server, not against backdating).
- Guest item moved into a Space: grants transfer to the target automatically, with a prior dialog "N guests keep access / lose access"; the `moved_to` tombstone is encrypted with the item key so the guest follows it and their dirty rows with the same entity id (clocks kept) go to the target. Otherwise guests would lose offline edits silently.
- Edit on a purged row: today an edit after the delete clock revives the record with only the edited field (zombie row with missing required fields). In shared datasets purge wins and the edit becomes a conflict row ("row was deleted").
- Two members complete the same recurring task offline: both create the next instance. Fix: deterministic id `H(task_id, occurrence_date)` so they merge (to verify in the code).
- Rotation while the owner is offline: removal is signed and sent when connected, the server blocks the pulls at once, rotation is "pending", members keep writing under epoch n (accepted, "protects new data only", the UI says so).
- Item moved by an owner while a member edits offline: the redirect tombstone leads the dirty rows to the target (needs read access to both Spaces, else archive).

## Time zones (checked in the schema)

**Time zones (checked in the schema)**: floating text without zone: `tasks.start_date`, `due_date`, `semesters`, `sessions.date`, `start_time`, `end_time`, `session_templates`, `series_slots`, `calendar_entries` (date, times, all_day, end_date), `exams.exam_date`, `exam_time`, `study_blocks`, `assignments.due_date`. Instants (UTC RFC 3339 from `db::now()`): `created_at`, `updated_at`, `deleted_at`, `last_opened_at`, `hidden_at`, `completed_at`, card fields (`due_at`, `last_review_at`, `reviewed_at`), `evaluated_at`. No migration needed. Floating is right for the audience; a nullable `tz` column on `calendar_entries` can come later (additive, not V1).

## Key parking and mobile performance

- The key parking limit must not stop the whole Space: move the cursor on, keep the parked cells compactly on disk, treat the limit only as a storage limit.

- Mobile performance is a risk: every cell has Ed25519 plus AEAD; 100,000 cells in pure JS on Hermes take minutes, with native libsodium via JSI seconds; native crypto is mandatory. About 250 bytes overhead per cell: 300,000 cells are about 75 MB, measure on real data before release.
