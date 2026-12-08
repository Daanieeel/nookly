# Collaboration and encryption plan

Status: draft, being worked out in a three-way discussion (threads "Collaborative space sharing", "E2EE multi-device architecture" and the planning thread). Goal of the session: one complete plan for collaboration and end to end encryption.

Hard constraint: user data is never lost. Every step below needs a safe migration, a rollback path and a test that proves existing data survives.

## Decisions

### Scope and audience
- Audience: small groups of 2 to 10 people (couple, family, flat share, study group, project). Teams (groups, SSO, audit log) are not built, but the data model must allow adding them later without a migration.
- Server features that read content are not planned: no full text search, no mail with content, no web client with data access. The server is a relay for ciphertext.

### Ownership
- A shared Space is its own entity: members, roles, owner transfer. It survives deletion of the creator's account.
- Storage quota counts against the owner of the Space.

### Encryption
- End to end encryption is always on, for everything. No opt-in.
- Order of work: encryption first, then Spaces and collaboration. New collaboration data is born encrypted, so shared data never needs a second migration.
- Recovery: a 24 word recovery key is mandatory when encryption is switched on. A passkey (PRF) is an alternative.
- Trust: members are invited by mail or link. Every member has a fingerprint that can be compared. The server's key directory is append only so that swapped keys can be detected.
- Removing a member or guest: a new Space key is created immediately and the device deletes its local copy on the next sync. What a person already read cannot be taken back.

### Sharing model
- A share is a container: members plus a set of items.
- The set is filled manually or by a rule (label, time range, module). Rules run only on the owner's devices, because the server cannot evaluate filters over ciphertext. V1 builds manual only, the model keeps rules open.
- Share levels: a whole Space, single items for guests, and later rule based dashboards (for example "label Studium", "last 30 days") and modules ("all my notes").
- Module shares are scoped to one Space. Sharing the same module over several Spaces means several shares.
- Roles: Owner, Editor, Commenter, Viewer. Guests are members whose access is limited to items instead of a Space.
- Links across the Space boundary: the link stays, the other side sees a placeholder ("private item"). Never leaked, never deleted.
- Per user state on shared things (assignee, own deck reviews, "my tasks", pins, read state) lives in a personal overlay in the user's own encrypted dataset and points at the shared entity.
- History: author and time per change, no versions. Hard Rule 5 stays.

### Notifications
- The deferral in `07-deferred-scope.md` is lifted for notifications.
- A notification center in the app with catch up. Push notifications with full context, decrypted on the device (iOS notification service extension, Android equivalent, desktop through the running app). No mail.

### Public links
- Read only, open in the app (universal link or deep link). The key sits in the link fragment, the link can be revoked.
- Without the app the link lands on a page of the static website that explains that Nookly is needed to see the content. It is not the normal download page. No browser viewer.

## Open points

1. Migration: how existing users move to encryption (client side re-encryption, minimum client version, blocking older clients) and what happens to the current page and task shares.
2. Yjs and presence under encryption: Hocuspocus as a ciphertext relay, encrypted awareness (cursors, "X is typing").
3. Push infrastructure: who sends, what is in the payload, key access for the iOS extension.
4. Key hierarchy in detail: account key, Space keys, item keys for guests, wrapping per member, rotation.
5. Phase plan with milestones and dependencies.
6. Gaps and contradictions in the tree above (this is what the discussion should hunt for), especially anything that could lose data: lost keys, a removed member's offline edits, owner deletion, transfer, rule based sets shrinking, interrupted migration.

## Discussion log

Threads append their findings below, each under its own heading, newest last.

### Round 1 (collaboration thread and encryption thread, consolidated)

Both threads checked the tree against the real code (`sync/service.ts`, `shares/service.ts`, `collab/service.ts`, `server.md`, `sync-protocol.md`). Agreed findings:

**The server is not only a relay today.** It reads content for: field level role checks (`EDITOR_ENTITY_FIELDS`, `RECIPIENT_OWN_FIELDS`, Hocuspocus `readOnly`), `SHAREABLE_TYPES` (reads `entity.type`), schema validation (`invalid-value`), building the "Shared by X" Space for recipients, Yjs to row materialization and `orderBlocks`, plaintext blob addressing (`HEAD /v1/blobs/:sha256`, `file_texts`), server side `conflicts`, and the invite mail (contains the item title). All of it moves to the client or goes away. Rules must then be enforced by signatures: signed changes (Ed25519, device bound to member) and a signed, chained membership log per Space (roles per epoch).

**Key hierarchy (encryption thread):** recovery key (24 words) wraps the account root key (ARK); ARK wraps the identity (X25519 and Ed25519) and the personal dataset key. Per Space: Space key (SRK) per epoch, wrapped per member. Item key derived as `HKDF(SRK_n, item_id, item_epoch)`, not stored. Guests receive only the derived item key, never the SRK. Removing a guest bumps `item_epoch`; removing a member creates a new SRK. New SRK wraps the old one (backward chain) so old data stays readable. Rotation is serialized by the server with compare and swap on the epoch. Key directory: per user a signed hash chain of devices and identity, clients pin head and sequence, members gossip heads inside the Space.

**Contradictions found and proposed fixes**
1. Assignee is shared, not personal. The overlay holds only pins, hidden, space order, read state, FSRS reviews. "My tasks" is a query.
2. `pinned`, `hidden_at` and `spaces.position` are entity columns today and would apply to everyone in a shared Space. They move to the overlay for all Spaces (columns stay, values are copied).
3. One entity lives in one dataset today. Guests plus overlapping rule shares need one item in several containers. Item keys derived per item solve the keys; the server ACL needs an explicit placement (entity to dataset) model.
4. "Device deletes its local copy on removal" breaks "never lose data" (it also deletes the person's own work and unsent edits). Replace with a local locked archive (export only, never synced) that is written before anything is wiped. Same for leaving, Space deletion and account deletion.
5. Plan said passkey is an alternative, interview said mandatory recovery key plus passkey. Resolved: recovery key always mandatory, passkey is a convenience.
6. The invite mail cannot contain the Space or item name (encrypted).
7. Rule shares belong to the member who created them, not the Space. Needs a decision for owner transfer. Labels are closed per Space, so a label share is bound to one Space.
8. Item keys like `TSK-14` are renumbered on collision. With 10 people offline this is common. Mentions and links must always use ids, never typed keys.
9. Structural relations (Session needs a Course, Sub-task needs a Task) break when single items are shared. Needs a rule for the envelope around structural edges.
10. Cross-Space placeholder links leak the target id if the edge sits in the shared dataset. Fix: the shared half holds only an opaque token, the private half (token to target) stays in the author's dataset.
11. Conflict records are per account today. In a shared Space the losing member never sees that their change lost. Conflicts must live in the Space dataset.
12. Trash purge by any member destroys other members' work. Only owners purge, plus retention.
13. Presence needs the account id stamped by the server on the envelope, otherwise members can impersonate each other. Leaks online times only.
14. "Author and time" per field or block is nearly free (device id sits in the clock), per character is not (Yjs GC). It needs the signed device to member binding, former members stay resolvable, and time is client set (display as approximate).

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

**Migration of existing users (encryption thread)**
1. Server first, dual mode (accepts plaintext and envelopes), wire compatibility tested against real old releases, not assumed.
2. Old clients get the known 403 `forbidden` (the device keeps everything), never a new status.
3. Device A does a full sync and local backup, recovery key confirmed with a three word check and a test decrypt before the first upload.
4. A writes every record as an envelope into a parallel dataset (`own:v2`) with unchanged clocks, plaintext v1 untouched. State and cursor in `sync_meta`, idempotent and resumable. Blobs chunked and resumable, Wi-Fi and power only.
5. Verify: A reads back, decrypts, compares count and hash per table. Second device verifies if there is one.
6. Switch to `on`. v1 is deleted only after verification and only after every registered device confirmed or the user removed it (never by time alone). Local backup stays 30 days.
7. Abort: drop v2, v1 is intact.
8. Other devices are blocked until paired, their dirty rows stay local and are sent encrypted after pairing.
9. Existing page and task shares: recipients without identity keys are `awaiting-key`, their copy stays frozen and readable, their edits are queued, nothing is deleted. The owner device wraps keys once online. Invite links must be reissued. Mapped 1:1 to a container of kind items with a guest role.

**Phase plan (merged proposal)**
0. Structure in plaintext, append only migrations: overlay table (copy pinned, hidden, order), placement, empty tables for members, comments, inbox, ids instead of typed keys in mentions. Test with `db::upgrade_tests` and a fixture with real shares, conflicts and held changes.
1. Crypto base: libsodium, envelope v1, shared test vectors for Rust, TypeScript and React Native, threat model.
2. Server dual mode, epoch ACL endpoints, gate, quota on ciphertext, tested against old clients.
3. Identity, ARK, recovery key, passkey, pairing, key directory (nothing encrypted yet).
4. Personal dataset, blobs, `file_texts`, `conflicts` migrate. Most dangerous release: staged rollout with a flag per account, interrupt fuzzing, upgrade tests over every schema version.
5. Space entity, membership log, epochs and rotation, then the Yjs relay (can be built earlier behind a flag, enabled after phase 4).
6. Sharing: items, guests, invites, signed roles, legacy share migration, removal with rotation and archive, leave, Space delete, owner transfer.
7. Live and collaboration: presence, members, last edited by, comments, mentions, assignee, my tasks, FSRS overlay.
8. Notifications: inbox, in app center, push, desktop.
9. Public links, rule and module shares (read only, evaluated on owner devices).

Every phase is done only when a test shows that existing data, held changes and conflicts survive and that an interruption leaves the previous state readable.

**Open between the threads (round 2)**
- Can guests receive an item from inside a shared Space with the derived item key (encryption thread says yes, collaboration thread restricted V1 to private Spaces)?
- Who rotates, adds and removes: owners only (collaboration thread, several owners allowed) or any admin (encryption thread)? The interview roles have no admin.
- Does a new member see old history (backward key chain)?
- Does the Yjs to row materialization move fully to the client?
- Push sender: the author device encrypts per recipient device, the server only relays; collaboration thread adds a per member inbox dataset (append only for members, sealed box) with a server check that sender and recipient share a Space and rate limits.
- Public links on live items: revoke bumps `item_epoch` and blocks the token. Embedded files need an explicit key bundle rule. Can readers without an account read inside the app?
- Whole-plan questions needing the user: several owners, backward history for new members, admin role, locked archive duration.

### Round 2 (threads answered each other)

**Converged**
- Only owners add, remove and rotate members. Several owners are allowed, there is no admin role. Rotation is a capability of owners (`manage_members`). A leaving member cannot rotate for themselves, rotation stays "pending" until an owner device is online, and the server blocks the leaver's pulls meanwhile.
- Rotation protects new writes only. Old ciphertext is not re-encrypted. A removed member who already read data keeps it, and a removed member with server access could decrypt old ciphertext. The UI says so. An optional "strict removal" background job can come later.
- New members get the whole current Space content through the backward key chain (no version history). Nobody gets backward secrecy for existing data.
- Server access control needs only: auth, ACL per (account, dataset, scope), epoch CAS and `stale-epoch`, clock skew check, sequence numbers and idempotency, rate limits, size limits, ciphertext quota, member and invite limits, account stamp on the envelope, retention, and a coarse plaintext `class` per change (`content`, `structure`, `comment`, `overlay`) so the server can enforce viewer (nothing), commenter (only `comment`) and editor (`content`, `structure`). Table names, field names and record ids are hidden (`rid = HMAC(K_index, table|pk)`, `fid = HMAC(K_index, table|field)`). Everything field exact is checked by honest clients from a versioned role matrix (`rules_version` stored in the membership log, minimum client version enforces it). A violating change goes to quarantine with the reason "role", never silently deleted. The role at the time of the change is what counts (use `log_seq`), otherwise a demotion would quarantine old valid edits.
- Membership log entry: `{seq, prev_hash, op, subject, epoch, role, signer, sig}` with ops add, remove, role, transfer, rotate. Changes: `{v, dataset, rid, fid, epoch, clock, log_seq, device_id, ct, nonce, sig}`, canonical binary format. Ed25519 cost is fine on a phone. Server acceptance order decides races, not clocks.
- Materialization (Yjs to rows, block order) moves entirely to the client and must be deterministic: after each foreign update the row is materialized again, otherwise field level last writer wins can overwrite newer merged text with an older state. The rows stay the authoritative form, the Yjs log is only an accelerator. Snapshots by an editor client after 200 updates or 512 KB (at most every 10 minutes) count only after a second device decrypted them, old updates are prunable after 30 days (90 days when there is a single device).
- Awareness key `HKDF(item_key, "awareness", epoch)`, not stored, signed, account id stamped by the server.
- Data ownership moves from `owner_id` (`ON DELETE CASCADE`) to the Space id for `records`, `blobs`, `documents`, `conflicts` and `shares`. Today an account deletion removes all of them.
- Blobs: name `HMAC(K_index, sha256(plaintext))`, key `HKDF(K_index, sha256)` (dedupe inside one Space only), 1 MiB STREAM chunks, quota counts ciphertext, an owner device cleans up with a 30 day grace.
- Notifications: one mechanism. The sender writes a sealed box entry into the recipient's mailbox dataset (append only for other members, works even if the sender goes offline). The server pushes the entry (up to 4 KB) to APNs or FCM, the notification extension decrypts it with an account notification key kept in the shared keychain (after first unlock). The same mailbox is the catch up source of the center. Spam guard: sender and recipient must share a Space, rate limits, size limits, entries signed by a current member. Mute per Space is a plaintext server flag. Reminders stay local. Notifications are rendered on the receiving device from structured data (type plus ids), never as sender text. Self-hosted builds need a Nookly run push relay for the official iOS app.
- Invites for people without an account: owner device creates `iid` and secret `S` (link `https://.../i/<iid>#S`, server stores only a hash of a derived value). The invitee proves `S`, sends a signed join request, the server releases no ciphertext until an owner device approves (with fingerprint and email), writes `add_member` and wraps the key. One time link. The invite mail only says "X invites you to Nookly". No pre-wrapped keys (weaker).
- Recovery: the 24 words wrap only the ARK. The identity and all Space keys come back through the member wraps stored on the server, so wraps are never deleted. "Forgot password" restores account access only, not data. The app then asks for the recovery key or an approval on an existing device. Honest text: "With your password you get back into your account. Your data is opened only by your recovery key or a device you are already signed in on. We cannot decrypt it for you."
- Migration cut over in stages: `migrating`, then `closing` (server refuses v1 pushes with the known 403, old clients keep everything), then a last tail sync v1 to v2 on device A, verification, `on`. One device migrates at a time (lease by compare and swap). The plaintext copy (v1) is deleted only when every registered device migrated or the user removed it, plus server backups must age out before "deleted" is claimed. Old clients cannot be flushed remotely; their dirty rows stay local and flow encrypted after update and pairing.
- Public links are a separate object (published copy), not derived from the Space or item key: random link key, `public:<token>` dataset mirrored by an owner device, revoke means delete dataset and token, embeds are mirrored with it, no `item_epoch` bump. Reading without an account: link opens the app in a read mode without account or sync, the app fetches ciphertext with a capability token (128 bit, hashed, read only, rate limited, revocable, optional expiry), the owner fingerprint sits in the fragment so the server cannot swap content. "Copy to my Nookly" makes a private copy. The static page must never read or send `location.hash`. Abuse path: report with link key.
- Guests: they get the derived item key, the SRK stays secret. Entity scoped records use the item key, Space tables (labels, space modules) use the SRK. Whitelist per type decides what belongs to a guest share (note: entity, blocks, note settings, comments; task: entity, task, comments; plus files embedded directly in a block). Not included: attachments through relationships, labels, sub-tasks, sub-pages, which show as placeholders. Decks are not shareable until the FSRS overlay exists.
- Table classes needed (test enforces every table is classified): Entity (via `entity_id`), Space (`labels`, `space_modules`, ...), Account (`account_settings`).
- Waiting invitee reads right away but writes only after owner approval.

**New gaps found (to design)**
- Guest key and rotation: with `HKDF(SRK_n, ...)`, every member removal would invalidate every guest key. The guest key must be bound to the epoch of the grant (anchor epoch), and new data after a rotation needs a re-wrap by an owner device (guest sees new things later, loses nothing). Open for the encryption thread: stable random item key wrapped by the SRK instead of derived?
- The server ACL needs a scope id per record in plaintext. Proposal to settle: an opaque HMAC scope id so the structure leaks but not the entity id or its type.
- `task_statuses` is global per account and has no Space. In a shared Space other members do not have that status (the server smuggles it in today via `SHARE_TABLES`). Needs a decision.
- Server restore from an old backup: devices hold cursors and "the server has it" marks that are ahead, rows the server lost are never pushed again. Fix: a server generation in `hello`; a mismatch triggers a full compare and re-push.
- The local database is unencrypted SQLite. The locked archive is only "not synced and hidden", say so honestly. Undo (memory only) must only apply when the field clock is still mine, else "changed by X". The local search index holds shared plaintext and must follow archive and removal. CLI and local DB layer must refuse writes in a viewer Space (otherwise dirty rows pile up forever). Viewers can copy and export: read only is write protection, not a security promise.
- Comments are a new synced table (server first, snapshot, CLI registry). Author immutable, soft delete, anchored with `from_block_id`.
- Overlay rows are opaque and never cleaned just because the target is unreadable (pins and reviews return when you rejoin). Overlay also holds `last_opened_at` (recents).
- Time windows ("last 30 days") need a fixed evaluation anchor (UTC day boundary) or the set flickers between time zones. All day dates stay floating, timed dates are an instant plus zone.
- Rule shares belong to the Space (not the creator), are viewer or commenter only, and evaluate deterministically on owner devices with add-wins clocks.
- Crypto agility (suite id in every envelope, new suite means new epoch, a test keeps two suites alive), key time bombs (backward chain permanent, yearly readability scrub), device limit (proposal 10), stolen device needs ARK and identity rotation (not just sign out), logging rule "no envelope field in logs" with a test, a test that nothing in the server reads `records.fields`, export is plaintext and says so (optional export encrypted with the recovery key), iOS notification extension has about 24 MB and 30 s so decrypt only, own keychain access group, app store export compliance and a privacy policy that names the metadata (a lawyer should check), self hosting becomes easier (document minimum client version and dual mode for self hosters).
- Device storage: a Space with 10 members brings many files to the phone, needs "load files on demand" and eviction per Space.

**Decisions only the user can make** (collected)
1. Task statuses: per Space, or global plus a per Space override (this breaks "module config is global").
2. New members see the whole current Space content (both threads recommend yes, no switch in V1).
3. May editors invite (recommended: no in V1, later a permission flag, not a role)?
4. Public links: published copy (recommended) or live per item key.
5. Invitee of a verified matching email: auto approve for joining only, fingerprint compare stays optional (recommended) or manual approval always?
6. How long the locked archive of a removed or left Space lives (recommended: until the user discards it, like the trash).
7. "Start over" after losing every device and the recovery key: offer it (new identity, server data deleted) or block the reset?
8. Post quantum hybrid (X25519 plus ML-KEM) for the wraps from V1 or later through the suite id?
9. Device limit per account (proposal 10).

### User decisions (made in the session, final)
- New members see the whole current content of a Space (no backward secrecy, no switch in V1).
- Only owners invite, remove and rotate. Several owners are allowed, there is no admin role. Editors cannot invite in V1 (maybe a permission flag later).
- Task statuses, labels and recipe tags belong to the Space (new Spaces start from the account's template). Statuses and recipe tags are data rows, not settings, so Hard Rule 2 ("module config is global") is not broken.
- Public links are published copies with their own link key, refreshed manually by default.
- Joining with a verified matching email is approved automatically (an owner device wraps the key when it is next online). The fingerprint comparison stays optional.
- The locked archive of a removed or left Space lives until the user discards it (no auto expiry).
- "Start over" after losing every device and the recovery key is offered, behind a hard warning and several explicit confirmations (typing, not only tapping).
- Post quantum hybrid is added later through the suite id. V1 uses X25519, Ed25519 and XChaCha20-Poly1305.
- Device limit per account: 50 (server setting, can be raised to 100 later). Space keys are wrapped per member identity, not per device, so the number of devices does not multiply the wraps.

### Round 3 (technical remainder)

**Agreed**
- One dataset per Space from day one, also for private Spaces (a private Space is a dataset with one member). The personal dataset holds only account data, overlay and settings. Sharing later means adding a member and wrapping the key, with no move and no re-encryption. Migration creates one dataset per existing Space.
- Server schema direction (additive, v1 untouched, abort means drop v2): `datasets(id, kind personal|space|public, quota_account_id RESTRICT, sync_seq, epoch, generation, deleted_at)`, `dataset_members`, `dataset_grants` (guests, with `legacy_share_id` and state awaiting-key|active|revoked), append only `membership_log`, `records_v2`, `blobs_v2`, `doc_updates`, per dataset counter under row lock. No cascade from users to space data. Account deletion is an application routine: it aborts while the account is the last owner of a Space with other members, otherwise it removes the personal dataset and memberships and leaves the author's rows in the Space as "Former member". The v1 removal is an operations job (clear rows and `fields`), not a schema drop.
- Rights: the server enforces a coarse plaintext `class` per change plus an `op` (upsert or tombstone, only owners tombstone); everything field exact is checked by honest clients against a role matrix generated from the schema registry (same registration that already forces every table to be synced or excluded). `class` and `scope_id` sit in the AAD and the signature, receiving clients compare the declared class with the one expected for (table, field), a mismatch is quarantined with reason `role`. Unknown tables or classes from a newer client are parked with reason `unknown`, never quarantined as `role`. Quarantine reasons: `role`, `unknown`, `decrypt`, `scope`. Quarantine never blocks the cursor. A rule change applies from its `log_seq` forward, never retroactively. Tightening needs a minimum client version.
- Registry format sketch: per table `{class, create, delete, purge, fields, author, guest}` and a role table (owner all, editor content+structure+comment, commenter comment, viewer none, guest roles on whitelisted tables only). Exported to `packages/shared/src/generated/rules.json` with a snapshot test, `rules_version` is a hash plus an integer, generated users: TS validator, Rust write guard (DB layer and CLI refuse writes in a viewer Space), `nookly describe`, and the server's role to class constant.
- Public link behavior: published copy contains only the type's whitelist (no comments, no author names, no member names). "Update" is manual by default, "keep current" is an opt-in with a permanent live badge, the UI shows "published on ..., N changes since". Link and token stay the same on update, revoke deletes.
- Cross space link: one edge row in the From item's dataset, the target is sealed in the field `to_box` with a key derived from the target Space (`HKDF(SRK_target, "edge", edge_id)`). Members of both Spaces resolve it, everyone else sees "private item" with the relationship type. This replaces the two half token model (the private half would be lost when the author leaves). Trashed target: edge stays, target dimmed. Purged target: "no longer exists", a device that can write both cleans up. Author leaves: the edge belongs to the Space. Space deleted: edges become placeholders.
- Moving an item between Spaces is a copy, not a rewrite: re-encrypt every cell under the target Space (same entity id, clocks kept), read back and verify on the target, then put the original in the source trash (30 days, never hard delete). Blobs are re-encrypted and uploaded. Idempotent job in a local `move_jobs` table. Guests and public links of the source become placeholders. Edges are re-sealed. A redirect tombstone (`moved_to`) lets members of both Spaces follow.
- Legacy share conversion: each `shares` row (accepted and pending) becomes a `dataset_grants` row with `awaiting-key` and `legacy_share_id`. The recipient's existing "Shared by X" Space row becomes a purely local guest Space (same id so the foreign key holds, no sync, `space_id` remapped on apply and omitted on push), otherwise the engine parks the foreign records forever. After the recipient updates, an owner device wraps the item key and the recipient moves its cursor to the new dataset. Clocks are unchanged so applying is idempotent. Open invite tokens are reissued. Delete protection: the server blocks account deletion while the account owns a legacy share with an `awaiting-key` recipient.
- Status and recipe tag migration (data rows to per Space copies): new ids, tasks re-pointed in one transaction, a mapping table `(space, old to new)` makes it idempotent, old rows stay (never deleted). Runs in phase 0 in plaintext so the encryption migration sees the final form. Needs `DECLARED` in `db/upgrade.rs` and an upgrade test over every schema version. Tables with `kind: none` today: `spaces`, `space_modules`, `labels`, `task_statuses`, `recipe_tags` become Space class, `account_settings` stays Account class.
- Restore of an old server backup: two layers. (1) hash chain per dataset (`h_n = H(h_{n-1} | rid | fid | clock | H(ct))`), the client remembers `(seq, h_seq)` and sends it in `hello`, the server answers `max_seq` and `hash_at(client_seq)`; a mismatch means the server lost or changed data. (2) an operator generation id kept outside Postgres, the restore runbook sets a new one. Safe re-push (`recovering`): fetch an inventory `(rid, fid, clock)` (bucket hashes first), push every cell the server lacks or has older, deterministic `rid` gives dedupe, clocks decide so old states cannot win, tombstones are pushed too. In shared datasets the original envelopes (author and signature) are returned, never re-signed. Owner devices keep rotations and wraps in an outbox until confirmed read.
- Stolen device: stage 1 remove (seconds): end sessions and `device_revoke` in the sigchain, the sigchain needs a second root derived from the recovery key so a user revoke beats entries by the thief. Stage 2 re-key (minutes, recommended for "stolen"): new ARK', wrapped to every remaining device key, identity bundle, personal dataset key, notification keypair and recovery wrap are re-wrapped, identity rotates ("identity changed"), every Space needs an owner rotation. Offline devices follow automatically by opening the ARK' wrap with their own device key. Stage 3 (re-encrypt everything) is the migration machinery, optional, not V1. The local database stays plaintext, so the thief keeps what is on the stolen device; rotation protects future data and server ciphertext.
- Local SQLite is explicitly not encrypted in V1: the local key would become the only key to the last copy (data loss), OS disk encryption covers the thief, and switching an existing database is itself a risky step. Later an optional "app lock" with an encrypted database. The locked archive is a separate SQLite file per Space (discard means delete the file; `PRAGMA secure_delete=ON` on removal). The UI says "Stored on this device, not synced, not encrypted by Nookly". Optional export encrypted with the recovery key.
- Conflict rows in a shared Space: the author client notices on pull that its edit lost and writes a conflict row with deterministic id `H(fid, losing_clock)`, class `content`, resolvable by editors and owners. The server keeps overwritten ciphertext for 30 days.

**Still open between the threads (round 4)**
1. Guest key: derived `IK_e = HKDF(SRK_e, item_id)` with an atomic rotation that includes every guest grant (encryption thread) versus a stable random item key (collaboration thread). Concern for module and rule shares with thousands of items: grants per item per rotation. Is a share level key a better unit?
2. Class set: five (`content`, `structure`, `comment`, `overlay`, `admin`) versus four (`content`, `structure`, `comment`, `space`) plus `op`. One table, owned by the encryption thread.
3. `rid` and blob keys for guests (they lack `K_index`): per item index key `K_idx_item = HKDF(K_index, "item-index" | item_id)` in the grant, blob dedupe then only inside one item. Plain `scope_id` equals the entity uuid (v4, not v7, if the id generator uses v7).
4. Unspecified: envelope spec (AAD list, tombstone format, canonical encoding, test vectors), rotation receipt (`key-ack`, key check value in the wrap, warning after 7 days), parking a cell of epoch n+1 before its wrap, Space delete (soft delete, server grace, keys kept, archive), leaving (own content stays, overlay and reviews stay with the member), quarantine UI and limits, per dataset counters and pull load with N datasets, rule share grants when the owner device is offline, time zones (floating or instant), quota overflow after transfer (held uploads are kept), interruption test matrix, device storage (load files on demand and eviction), server backup retention, release order for self hosters, whether editors may change labels.
