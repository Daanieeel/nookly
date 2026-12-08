# Collaboration and encryption plan

Status: draft, being worked out in a three-way discussion (threads "Collaborative space sharing", "E2EE multi-device architecture" and the planning thread). Goal of the session: one complete plan for collaboration and end to end encryption.

How to read this file: it is chronological. Later rounds override earlier text. The "Final plan" section at the end (Round 5) is the current state; the Glossary and the list of superseded statements there come first when two sections disagree.

Hard constraint: user data is never lost. Every step below needs a safe migration, a rollback path and a test that proves existing data survives.

## Start here: P1 spikes without the Apple account (approved 2026-12-08)

Status: approved, not started. They start only on the owner's explicit go.

Five of the six P1 spikes do not need the Apple developer account and run first, on throwaway branches (no production code, nothing lands in the app). Each ends in a short report in this file: "works", "works with effort" or "does not work, plan B".

1. HPKE and bulk decrypt speed on Hermes (iOS simulator, about 100,000 cells as on the real account), with a margin because the simulator runs on the Mac CPU.
2. One Rust crypto library for desktop, phone and CLI versus three implementations with shared test vectors: does it build for iOS and Android in the Expo setup, binary size, speed across the bridge.
3. Headless CLI sync without GUI libraries (hidden window, a Bun or Node sidecar, or a Rust engine).
4. SQLite for app plus CLI on one file: WAL or not, `busy_timeout`, concurrent writes, the backup code with `-wal` and `-shm`.
5. Per cell overhead of the envelope on real data (cell count from the real account, projected size and sync time).

The sixth spike (memory in the 24 MB notification extension) waits for the account, see "OPEN until the Apple developer account is available" at the end. The crypto suite is frozen only after all six are in.

## Approved: expire old bucket versions after 28 days (no code change yet)

Approved by the owner on 2026-12-08, not built. Nothing in `infrastructure/` or any other code changes until the owner says so.

- What: the Scaleway bucket `nookly-files` stays versioned (the server relies on that to recover a deleted or overwritten object). A lifecycle rule permanently deletes non current versions 28 days after they became non current. Current files, the bucket and recovery inside the 28 days are untouched.
- Why: once v1 is cleared the old plaintext files must really disappear and not live on as hidden old versions, and the bucket must stop growing with every delete. 28 days matches the `reclaim` window.
- How, when it is time: a lifecycle rule block next to the existing `abort-incomplete-uploads` rule in `infrastructure/main.tf`, as a pull request. A merge to `main` that changes `infrastructure/` applies it (when `DEPLOY_ENABLED` is true), so the merge is the moment it takes effect. It is applied before P2 and before `ops:clear-v1`.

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

### Round 4 (final specifications, later rounds override earlier text)

**Corrections to earlier sections**
- Blob dedupe is dropped (see keys below). Timed dates are not "instant plus zone": the existing data is floating (see time zones). `own:v2` for everything is replaced by one dataset per Space. Four classes become five. The skew limit and the removal archive rules below replace the older wording.

**Key domains (encryption thread, replaces "derived item key" and "stable random item key")**
- The unit is the key domain `kd`: `space` (no guest share), `s:<share_id>` (one share) or `x:<hash16(sorted share ids)>` (item in several shares). `DK_e(kd) = HKDF(SRK_e, "domain" | kd)`, item key `IK_e(item) = HKDF(DK_e(kd), item_id)`. Members derive everything. A guest gets one HPKE wrap of `DK_e(kd)` per epoch and domain plus a backward chain per domain. A cell has exactly one key, so an item in two shares needs a domain both guest groups hold.
- Rotation cost is members plus (guests x domains) plus one chain row per domain, independent of the number of items. Guest removal is a Space rotation with no re-key of old cells (they were read). Member removal is a rotation whose atomic step contains every guest grant (the server checks by ACL that no grant is missing). An item that enters a share is re-keyed once by an owner device (`op=rekey`, same clock, same `rid`, background job, idempotent, with progress). Big module or rule shares pay that once at creation.
- `K_index = HKDF(SRK_0, "index")` (stable across epochs, members only), `K_idx_item = HKDF(K_index, "item" | item_id)`, handed to guests through the encrypted cell `item_index_keys` per domain (class `admin`, written once when the item enters the domain). `rid`/`fid` of entity scoped tables are `HMAC(K_idx_item, table|pk)` and `HMAC(K_idx_item, table|field)`, of Space tables the same with `K_index`. `scope_id` is the entity uuid (v4, not v7 if the generator uses v7).
- Blobs: random 128 bit id and random blob key per blob. The key sits in the referencing file row, encrypted under the item key. No dedupe on the server (the same PDF in two notes costs quota twice, measure with real data, the app still dedupes locally). Moving between Spaces uses a server side ciphertext copy between datasets (membership in both needed), the key travels in the re-encrypted row. A guest cannot move; "copy to my Nookly" is a copy with a new entity id (decrypt, re-encrypt, download, upload).

**Classes and operations (final)**
Classes `content`, `structure`, `comment`, `space`, `admin`. `overlay` exists only in personal datasets (the server accepts it only there). Ops `upsert`, `tombstone`, `rekey`. Tombstone: owner always, editor only for class `structure` (relationships, label assignments), nobody else. User delete is a soft delete field. Purge is a tombstone of the entity row with class `admin`.

| Operation | Class | Owner | Editor | Commenter | Viewer | Guest (granted scopes) |
| --- | --- | --- | --- | --- | --- | --- |
| Create item | content + structure | yes | yes | no | no | no (V1) |
| Edit content | content | yes | yes | no | no | only guest editor |
| Comment (own) | comment | yes | yes | yes | no | guest commenter or editor |
| Moderate foreign comment | comment | yes (client rule) | no | no | no | no |
| Move, reorder, trash, restore | structure | yes | yes | no | no | no |
| Purge, retype | admin | yes | no | no | no | no |
| Relationship, label assignment | structure | yes | yes | no | no | no |
| Vocabulary create, rename, recolor, sort (labels, statuses, recipe tags) | space | yes | yes | no | no | no |
| Vocabulary archive, delete, merge, status category | admin | yes | no | no | no | no |
| Space row, modules, settings, shares, grants, rules, domains | admin | yes | no | no | no | read |
| Conflict row | content | yes | yes | no | no | no |
| Domain change | rekey | yes | no | no | no | no |
| Member add, remove, role, rotate, delete or restore Space | log endpoint | yes | no | no | no | no |
| Owner transfer | log endpoint | both sign | | | | |
| Leave | log endpoint | | self | self | self | self |
| Mailbox append | dataset `mailbox` | yes | yes | yes | yes (shared Space needed) | yes |

The server also checks guests only in granted `scope_id`s and never `space` or `admin`, epoch CAS, sizes, rates and quota. The class is in the AAD and the signature, receivers compare it with the expected class of (table, field).

**Envelope v1**: deterministic CBOR (RFC 8949 4.2). Suite 1 = XChaCha20-Poly1305 (cells), Ed25519, HKDF-SHA-256, HMAC-SHA-256, HPKE (RFC 9180, X25519, HKDF-SHA-256, ChaCha20-Poly1305) for wraps.

| Field | Type and size | In AAD | Signed |
| --- | --- | --- | --- |
| `v`, `suite` | u8, u8 | yes | yes |
| `dataset` | 16 B | yes | yes |
| `scope_id` | 16 B or empty | yes | yes |
| `class`, `op` | u8, u8 (1 upsert, 2 tombstone, 3 rekey) | yes | yes |
| `rid` | 32 B | yes | yes |
| `fid` | 32 B (empty for tombstone) | yes | yes |
| `epoch` | u32 | yes | yes |
| `kd` | up to 16 B | yes | yes |
| `clock`, `base_clock` | text up to 64 B (existing format), base optional | yes | yes |
| `log_seq` | u64 | yes | yes |
| `device_id` | 16 B | yes | yes |
| `nonce` | 24 B | no | yes |
| `ct` | up to 1 MiB (empty for tombstone) | no | yes (as SHA-256) |
| `sig` | 64 B over `"nookly/cell/v1" || AAD || nonce || SHA-256(ct)` | | |
| server stamp (not signed): `author_account`, `seq`, `received_at` | | | |

Plaintext in `ct` is CBOR `{table, pk[], field, value, pad}`; the receiver recomputes `rid` and `fid` and compares (protection against swapping); padding to 32 byte multiples below 4 KiB. A tombstone has empty `ct` and `fid`, the server sets `deletedClock = clock`. A rekey swaps the ciphertext only with the same clock and an owner signature and the server keeps the old ciphertext 30 days. Limits: push up to 500 changes and 8 MiB, Yjs update 512 KiB, awareness 2 KiB, mailbox entry 4 KiB, log entry 4 KiB, wrap 256 B, blob chunk 1 MiB. Test vectors come from one Rust reference implementation as JSON, verified by TS and React Native, with negative vectors (wrong signature, AAD, class, truncated ciphertext).

**Rotation**: log entry `{op: rotate, from: e, to: e+1, kcv, members: [fingerprints], grants: [(guest, kd)]}` signed by an owner, `kcv = HMAC(SRK_{e+1}, "kcv" || dataset || epoch)[0:16]` in the signed log (not in the wrap). Compare and swap on `from`, atomic with all member wraps and guest grants. One chain row per epoch `AEAD(SRK_{e+1}, SRK_e)`. A CAS loser rebuilds the rotation from the log head (full current member list), not from its own view. Receivers verify the kcv and send a signed `key-ack {dataset, epoch, device_id, kcv}` (the first one per account counts). No ack after 7 days and the member was active: owner hint "X cannot read new changes" with a re-wrap action; if the member was not active: info only. Old epochs are accepted for 30 days for current members, then `stale-epoch` (the client re-encrypts and resends). A cell of epoch n+1 without a wrap is parked with reason `key` (ciphertext stays local, the cursor moves on, nothing applied), retried on a new wrap or grant, app start and every sync, limit 50,000 cells or 256 MiB per dataset (above that the client holds the cursor, never discards). UI chip "waiting for a new key from an owner", items dimmed with a lock, editing stays possible under the last known epoch. Wrong tag with a known key is quarantine `decrypt`, separate from `key`.

**Space delete, leave (product plus crypto)**
- Delete: owners only, typing the Space name. Signed log op `space_delete`, 30 day grace on the server (ciphertext, blobs, wraps, chain, log untouched, writes only by owners, no rotation needed on `space_restore`). With several owners one starts and any other owner can cancel. The server deletes ciphertext and wraps only after every member confirmed with `archived{dataset}` that a local archive exists, or the member was removed or deleted (never by time alone). An owner can force it after a warning "Y members have no copy yet". A device that returns after the purge gets `dataset-gone` and builds the archive from its local data before any wipe. Members see "Space deleted by X, copy in archive". On restore, held changes from the archive are replayed automatically (same clocks, idempotent). Cross Space edges become placeholders.
- Leave: log op `leave` signed by the member. Order on the device: push every unsent change first, then archive, then send the entry (offline: archive at once, entry after the flush). The server stops delivering ciphertext at once, rotation stays "pending" until an owner device is online. Own content stays in the Space, author "Former member (name)" (the display name is sealed under the SRK inside the `leave` entry), the author's sigchain stays resolvable. Overlay and reviews stay with the member (opaque rows, they reconnect on rejoin). The assignee is not rewritten (a non-active member shows as "unassigned" and returns on rejoin). Open comments stay. The sole owner cannot leave. New server codes `not-a-member` and `dataset-gone`; the generic 403 `forbidden` still means "session ended, the device keeps everything" (D110).
- Archive view: read only, export (Markdown and JSON), "keep as new Space" (fork into a new dataset), discard (delete the file, `PRAGMA secure_delete`). The archive is a separate SQLite file per Space and also holds held and rejected changes (`held_changes`).
- Removal by an owner (`remove` plus rotation): the device learns it by `not-a-member`, archives including rejected changes, and the Space shows "N changes were not applied". The Space does lose changes a removed member made offline and could not push (backdating makes a grace window unsafe); the member never loses them (archive). State this honestly.

**Owner transfer and several owners**: two steps, both sign. A signs `role(B, owner)` as `offered` (B at least editor), B signs `accept_owner`, until then B has no owner rights. Optional `transfer_quota(B)` entry also confirmed by B. A can then demote self only if another owner is active. At most 5 owners (the server counts plaintext roles). An abort leaves the old state (an offer without acceptance is void). Last owner: leave, demote and account deletion are blocked ("appoint another owner first or delete the Space"), only for Spaces with other members; a private one person Space is deleted with the account. Account deletion routine: list Spaces where the account is the last owner with other members, per Space appoint an owner or delete the Space (with grace), then delete the personal dataset and memberships, the author's rows stay as "Former member". Blocked while a legacy share with an `awaiting-key` recipient exists.
- "Start over" of an owner: the dialog lists every Space with other members where the account is owner. With another owner: the old identity counts as lost, the other owner removes it (reason "identity lost") and re-invites the new identity. As sole owner: the Space is frozen (`owner-lost`, reading and writing continue, members cannot be changed, banner plus "save as my own Space" fork). The server must not delete the user row (`quota_account_id RESTRICT`): the reset tombstones the account (email and login removed, id stays, quota stays booked there).
- Quota: blobs are rejected beyond the owner's quota, the upload stays held on the device (never discarded), the Space shows "storage full". Text records stay acceptable up to 110 percent so text work never stops because of a file. Delete and shrink always work, nothing is removed automatically. The server answers `quota-exceeded` per change, the client holds it like other held changes.

**Quarantine** is a local decision: the record stays on the server and is never acknowledged as processed, only a marker `(dataset, rid, fid, clock, author, reason, hash)` is stored locally (the envelope is fetched again when needed), so nothing is lost even when local storage is full.

| Reason | Meaning | Automatic | User action |
| --- | --- | --- | --- |
| `unknown` | newer table or class | retry after every update | "Install update" only, cannot discard |
| `decrypt` | key or epoch missing, key check fails | retry on every new wrap | after 7 days "owner offline?" with "remind owner" (inbox entry), discard only after 30 days |
| `role` | role did not allow it at the time | no | member: view, discard, contact author; owner: "adopt as owner" (own newly signed change, class `content`) |
| `scope` | scope does not match AAD, HMAC or grant (hostile) | no | discard, "report to owner" (signed inbox entry); owners see the count per author |
| `key` | cell of a newer epoch before its wrap | retry | none (see rotation) |

Place: Settings, Sync, "Held back changes", grouped by Space and reason; a badge on the sync status for `role`, `decrypt`, `scope`. Limit 10,000 markers per dataset, above that markers are grouped per (author, reason) with a counter. Retention until the user discards or the reason ends. Owners get a collected, rate limited inbox entry for new `role` and `scope` cases.

**Limits**: 50 Spaces per account (private and shared), 10 members per shared Space, at most 5 owners, 50 devices per account, pull is one request with cursors for up to 20 datasets and 500 records or 1 MB per dataset and page with `hasMore`, periodic sync 60 s in the foreground (the server answers only for datasets with `sync_seq > cursor`), live notice names the dataset, joining a large Space streams 500 record pages with progress and resume, 5 downloads at once.
- Background sync on phones: the foreground is the source of correctness (pull, push, pull); iOS silent push (30 s) pulls only the named dataset, the notification extension only decrypts (24 MB, no sync), `BGAppRefreshTask` opportunistic, `BGProcessingTask` for blobs and migration on power and Wi-Fi, `beginBackgroundTask` (about 30 s) to push open changes when going to the background; Android WorkManager (15 min) plus a high priority FCM data message. A migration runs only in the foreground or a processing task, idempotent and resumable.
- Device storage: own Spaces download everything as today; shared Spaces on phone and tablet load files over 5 MB on demand; per device and Space setting "all, up to X MB, on demand"; LRU eviction on phones above the cache limit (default 2 GB or 10 percent of free space) only when the server provably holds the ciphertext (`held:` note plus `HEAD`), the key is available, the file is not marked "available offline", the Space is not `deleting` or `owner-lost` and it is not part of an archive; an evicted file shows a cloud icon.

**Rule shares (V2)**: any online owner device writes grants; with none online the set stays frozen ("as of ..." shown to recipients too). Grant id `H(rule_id, item_id)`, add wins with clocks. Time windows use `cutoff = start of the current UTC day minus N days` against `created_at` or `updated_at` (all UTC RFC 3339), so the set changes at most once per UTC day. Removal is `pending_remove(item, at)`, confirmed only by an evaluation at least 24 hours later on a fully synced device, cancelled if the rule matches again. After confirmation the recipient keeps a detached read only copy (archive type "removed from share") until discarded. An evaluation that removes or adds more than 20 percent or more than 25 items (at least 3) needs explicit owner confirmation (inbox entry); adding counts too because a mass label action would otherwise publish unnoticed. Roles viewer or commenter only, one Space only.

**Time zones (checked in the schema)**: floating text without zone: `tasks.start_date`, `due_date`, `semesters`, `sessions.date`, `start_time`, `end_time`, `session_templates`, `series_slots`, `calendar_entries` (date, times, all_day, end_date), `exams.exam_date`, `exam_time`, `study_blocks`, `assignments.due_date`. Instants (UTC RFC 3339 from `db::now()`): `created_at`, `updated_at`, `deleted_at`, `last_opened_at`, `hidden_at`, `completed_at`, card fields (`due_at`, `last_review_at`, `reviewed_at`), `evaluated_at`. No migration needed. Floating is right for the audience; a nullable `tz` column on `calendar_entries` can come later (additive, not V1).

**Offline scenarios checked against the plan (outcomes and fixes)**
- Two members edit the same field offline: newer clock wins, the loser's client writes a conflict row (`H(fid, losing_clock)`, class `content`), the server keeps overwritten ciphertext 30 days. Fix: the winner must learn too, items show a conflict hint for all editors. Clock skew limit in shared datasets drops from one day to about 15 minutes (the response carries `serverTime`, the device re-dates).
- Member demoted while offline: the device pulls before it pushes (pull, push, pull), changes no longer allowed are not sent and are held under "changes not applied". The role rule uses the stricter of server arrival time and `log_seq` (`log_seq` alone is enough against an evil server, not against backdating).
- Guest item moved into a Space: grants transfer to the target automatically, with a prior dialog "N guests keep access / lose access"; the `moved_to` tombstone is encrypted with the item key so the guest follows it and their dirty rows with the same entity id (clocks kept) go to the target. Otherwise guests would lose offline edits silently.
- Edit on a purged row: today an edit after the delete clock revives the record with only the edited field (zombie row with missing required fields). In shared datasets purge wins and the edit becomes a conflict row ("row was deleted").
- Two members complete the same recurring task offline: both create the next instance. Fix: deterministic id `H(task_id, occurrence_date)` so they merge (to verify in the code).
- Rotation while the owner is offline: removal is signed and sent when connected, the server blocks the pulls at once, rotation is "pending", members keep writing under epoch n (accepted, "protects new data only", the UI says so).
- Item moved by an owner while a member edits offline: the redirect tombstone leads the dirty rows to the target (needs read access to both Spaces, else archive).

**Phase 0 in detail** (every step its own append only migration with `EXPECTED_HASHES` and `DECLARED`, version bump per SemVer, no changelog line while nothing is visible)

| Step | Content | Tests |
| --- | --- | --- |
| 0a Overlay | tables `user_entity_state` (pinned, hidden_at, last_opened_at), `user_space_state` (position), `user_module_state` (position); copy values, old columns stay and are written in parallel while sync is active so the previous release sees the same pins; read from the overlay with fallback | pins and order survive `db::upgrade_tests` over every schema version, dual write consistent, fixture with an older client view |
| 0b Classification | registry scope kind `space` (`labels`, `space_modules`, `spaces`, `task_statuses`, `recipe_tags`) and `account` (`account_settings`, overlay); `spaces.local_only` as `localColumns` for the local guest Space; snapshot `desktop-schema.json` | every table classified, snapshot test |
| 0c Statuses and tags per Space | `space_id` on `task_statuses` and `recipe_tags`, mapping table `(space, old, new)`; the whole set cloned per Space (new ids), tasks (also sub-tasks, trash, recurring) re-pointed in one transaction, old rows stay as the template for new Spaces | fixture with tasks in every state, abort before and after the transaction (atomic), second run changes nothing, sync with an older device (parents first), saved views and CLI filters with status ids checked |
| 0d Mentions | new mentions store ids; existing typed keys are never rewritten | old text stays byte identical |
| 0e Empty tables | `comments`, `inbox`, `members` (profile), local `move_jobs`, `quarantine`, `archive`; registry, CLI snapshots (`NOOKLY_UPDATE_SNAPSHOTS=1 cargo test --lib cli::snapshot_tests`), deploy the server first | snapshot, server before client test, older clients skip unknown tables |

**Interruption matrix** (every row is a test; invariant: restart resumes, the previous state stays readable, no row lost, count and hash per table match)

| Phase | Interruption points |
| --- | --- |
| 0 | between overlay copy and first read; in the middle of cloning, between Spaces; upgrade during running sync; an older app opens the migrated database |
| 1 crypto | wrong key, wrong epoch, manipulated ciphertext: nothing applied, nothing overwritten; test vectors on all platforms |
| 2 server | dual mode with old clients; rolling back the additive migration (drop v2) |
| 3 identity | abort at recovery key confirmation (no confirmation, no upload); abort at pairing; two devices pair at once; wrong word |
| 4 personal data | after lease, after backup, after every v2 batch, in the middle of a blob chunk, after read back, after `on`, before v1 deletion; device lost during `migrating` (lease expires); a second device edits (tail sync); server restore in the middle; disk full; app update; network gone |
| 5 Spaces | Space created without a wrap; rotation with partial wraps (outbox); CAS race of two owners; `leave` after flush before the entry; transfer between offer and acceptance; Space delete between archive and entry; rekey batch; move (after copy, after verification, before trash) |
| 6 sharing | legacy share: grant exists, wrap missing; recipient updates before the owner; owner revokes during `migrating` |

**Release order for self hosters and backups**
1. Server N (dual mode, additive schemas, `hello` with hash chain, generation, `capabilities: {e2ee:1}`): self hosters update and back up before any E2EE client.
2. Clients N: migrate only when the server reports `e2ee`; against an old server they stay in plaintext mode with the hint "update the server", never a half state.
3. Server N+1 with the gate (`closing`, minimum client), only after a grace period in which the iOS release has followed; self hosters use `REQUIRE_E2EE` (default off).
4. Server N+2 removes the v1 write path. This is a breaking server API change and probably a major version jump: it must be reported to the user (see open decisions).
- v1 clearing is an operations command per account (`ops:clear-v1`), never automatic and only with the flag "all devices confirmed". Backups: limit Postgres backups and PITR to at most 30 days, do not keep manual backups with v1, add an S3 lifecycle rule for non current versions of at most 30 days, per account `v1_cleared_at` and `backups_age_out_at = v1_cleared_at + 30 days`; the app says "fully deleted" only after that date, before it "deleted from the database, from backups until ...". Real values at the hosting providers must be checked first. After migration backups hold only ciphertext and retention may grow again. A restore bumps the generation.

**Screens and core states** (no mockups)

| Screen | Core states |
| --- | --- |
| Members and roles | empty (only me), rotation pending, owner offline, waiting for approval, key missing, frozen (`owner-lost`) |
| Invite dialog | account exists, no account (link), limit 10 reached, offline (queued), email unconfirmed |
| Join view (invitee) | waiting for owner, reads at once, writes after approval, link expired, wrong address |
| Leave and remove | consequences dialog, unsent changes are sent first, offline, last owner (blocked) |
| Archive view | empty, one Space, Space deleted (restore only for owners), changes not applied, fork, discard |
| Quarantine view | empty, `unknown` (update), `decrypt` (key missing), `role`, `scope`, after owner adoption |
| Notification center | empty, catch up after offline, muted per Space, push off, entry cannot be decrypted |
| Public link dialog | not published, published ("N changes since"), live badge, revoked, expired, owners only |
| Recovery key setup | 24 words, confirm by re-entering, 3 month reminder, "only 1 device", passkey as extra, "start over" (hard confirmation by typing) |
| Device status | sync (tombstones, held changes), storage ("files on demand"), device list (50), stolen device (stages 1 and 2) |
| Space settings | delete (grace text), owner transfer (offer open), quota (full), rule shares (as of ..., confirmation needed) |

**Still open (user)**
1. How long may a Space stay `owner-lost` (frozen, its quota booked on a tombstoned account) before it turns read only? Proposal 180 days with a generic mail, never deleted without an owner. Product and cost decision.
2. Space delete with several owners: "one starts, any other owner can cancel" (proposed) or k signatures.
3. Default storage quota and whether 110 percent text overshoot is right.
4. The removal of the v1 write path (server N+2) is a breaking server API change and probably needs a major version of the server: report to the user, do not do it unasked.
5. Real backup retention at the hosting providers.
6. Spike: HPKE on Hermes (JS speed) and within the notification extension's memory budget, before the suite is frozen.
7. Share count limit: 50 Spaces (collaboration thread) versus 100 (encryption thread): V1 uses 50, a server setting.


### Round 5 (final review, phase plan)

**Glossary**: Space = what the user sees and, technically, one dataset (a private Space is a dataset with one member). Dataset = the unit of sync, keys, membership and quota (kinds `personal`, `space`, `public`, `mailbox`). Share = a guest, rule or module set with a key domain, never a second kind of Space. Grant = a guest's wrapped domain key. Domain (`kd`) = the key scope of a cell. `mailbox` = the server side dataset, `inbox` = the local table fed from it.

**Superseded statements (do not implement these)**
- "Encryption first, collaboration data born encrypted": phase 0 runs first in plaintext, collaboration tables exist empty and are filled only after the crypto phases.
- Passkey as alternative: recovery key is always mandatory, passkey is comfort only.
- "Device deletes its local copy on removal": archive first, never a wipe without an archive.
- "Share = container of members plus items" and `own:v2` for everything: a Space is a dataset, the personal dataset holds only account data, overlay and settings.
- Assignee in the overlay: the assignee is shared; the overlay holds pins, hidden, space order, `last_opened_at`, read state, FSRS.
- `item_epoch`, derived item key, stable random item key plus keybag: key domains replace them (guest removal is a Space rotation without re-keying old cells).
- Blob dedupe and `HMAC(K_index, sha256)` names: random blob ids and keys, no dedupe. `files` gets `blob_id` and `blob_key` (additive columns), the `sha256` stays as an encrypted field for local dedupe and the `file_texts` check; the eviction rule must use `(dataset, blob_id)`. During `migrating` v1 and v2 count twice against quota, every file is re-uploaded: a temporary quota allowance is needed.
- Public link "revoke bumps item_epoch" and live items: published copy with its own link key.
- Space delete purge "after 30 days alone": the server purges only after every member sent `archived` (or was removed), an owner can force it after a warning. The 30 day grace is a minimum.
- Notification key per device (HPKE per device): one account notification keypair in the shared keychain plus the mailbox. Rotated on re-key.
- Rule shares belong to the creator: they belong to the Space.
- "Invitee reads at once": the invitee reads only after an owner device wraps the key (see decisions below for the optional instant access).
- Skew limit 15 minutes applies to shared datasets only, personal stays 1 day.
- Timed dates "instant plus zone": the existing data is floating, no migration.
- Hash chain per dataset detects restores (accidents), not malicious omission. Say so in the text.

**Security hardening added (encryption thread, accepted)**
- Log entries and acks carry `dataset`, `v`, `suite` inside the signature (replay across Spaces). `key-ack`, `archived` and wraps carry dataset and epoch, acks also `log_seq`.
- Each client pins the highest log head seen and never accepts a shorter one. Every change carries `log_seq` and an 8 byte `log_hash` in AAD and signature, so withheld or forked logs show up as "unknown hash". `add_member` carries the log head so a joiner does not trust the first pull blindly.
- `archived` ack carries `{dataset, space_delete log_seq, archive_root, count}`, `archive_root` = hash over the sorted `(rid, fid, clock)` of the archive, the server compares it with its own inventory without decrypting, and the client sends it only after `PRAGMA integrity_check` and fsync.
- Per author byte and rate budget on the server, owners see bytes per author. `unknown` only when the cell's `v` and `suite` are known but the client is older than the latest release; if the client is current it counts as hostile (`scope`) and can be discarded.
- Rekey carries `prev_ct_hash` in the AAD, and the decrypted new value must equal the locally known value of the same clock, otherwise quarantine `decrypt`. The rekeying owner shows as stamp, the original authorship does not live on in history (documented).
- Each rotate entry carries `kcv_kd = HMAC(DK_e(kd), "kcv" || dataset || epoch || kd)` per grant so a server cannot hand a guest a wrong domain key.
- Owner removal only with 24 hours delay and a notice to all owners, any other owner can cancel (coup protection). Members keep local copies and "keep as new Space".
- "Start over" only after a 14 day wait, with push and mail to all devices, cancelable by any signed in device or the recovery key; server ciphertext stays until the wait ended plus 30 days; no "start over" while a device was active in the last 30 days without its confirmation. `owner-lost` arises only from the signed "start over" entry, never from a server status.
- Last owner and races: the server serializes by `prev_hash`, the client state machine rejects any entry that leads to zero owners.
- Owner undo tool: "revert changes by X since T". The server knows author and time in plaintext, the client decrypts the overwritten cells (kept 30 days) and writes them back with new clocks. This is the answer to destruction by a member (a malicious editor can destroy anything inside their rights).

**Product and UX fixes (collaboration thread, accepted)**
- Rekey for big shares is not bearable on a phone (200,000 cells): rekey runs only on owner devices with progress on both sides, the grant becomes `active` only after the rekey is done. V1 allows one item in exactly one guest container (no `x:` domains until rule shares); old shares of several recipients on one item become one container with several guests. A rule share that releases an item needs a plan for who re-keys it back (open).
- The key parking limit must not stop the whole Space: move the cursor on, keep the parked cells compactly on disk, treat the limit only as a storage limit.
- The owner as bottleneck (invite approval, guest shares, label deletion, public link mirror): from the third member on, a hint "appoint a second owner"; silent push to wrap (needs the HPKE spike); `space_modules` add is class `space` (editor), remove stays `admin`; every waiting state names who can resolve it.
- Mailbox: small fixed event list (mention, assignment, reply to my item, invite, join, role change, removal, rule confirmation, quarantine report, quota), never "item changed", the recipient may tombstone own entries.
- Mobile performance is a risk: every cell has Ed25519 plus AEAD; 100,000 cells in pure JS on Hermes take minutes, with native libsodium via JSI seconds; native crypto is mandatory. About 250 bytes overhead per cell: 300,000 cells are about 75 MB, measure on real data before release.
- A cross Space edge `to_box` needs `edge_id`, `dataset` and `epoch` in the AAD (a server could swap boxes between edges). A removed target member can still open old boxes (same "protects only new data" property), a guest always sees a placeholder in V1, after a rotation the box under `SRK_e` stays readable through the backward chain.
- Tables: `user_entity_state`, `user_space_state`, `user_module_state`, `inbox_read`, `user_card_state` (V2) are overlay in the personal dataset (only the account writes), written through a registry projection (the entity fields `pinned`, `hidden` stay and are projected), no own commands. `comments` (id, entity_id scope, block_id, parent_id, author_account, body, created_at, edited_at, resolved_at, resolved_by, deleted_at): class `comment`, in the Space dataset (guests in the item domain), create by owner, editor, commenter, edit and delete only by the author, owner moderates (client rule), `author_account` immutable, soft delete; exposed as a child collection of the page types through the generic CLI. `inbox_entries` is local, read only in the CLI (`list`, `get`, `readOnly` in `describe`). `members` (account_id, display_name, color, avatar, joined_at) per Space, written by the member for their own row. `member_roles` is local, derived from the signed log, never a cell, read only.
- A sixth class `self` (any role may write rows whose `author_account` equals the signer: profile, later bookmarks) is adopted so viewers can set a name and avatar. Veto welcome.
- Open: do guests count towards the 10 members? Which key and context encrypts Space tables (labels, modules, statuses)? Proposal: `DK_e("space")`. The `datasets.kind` list must include `mailbox`. The migration creates a dataset for every existing Space even beyond the 50 Space limit (the limit applies on creation only).

**Phase plan (final proposal, encryption thread)** Sizes: S days, M 1 to 2 weeks, L 3 to 6 weeks, XL 2+ months.

| Phase | Content | Depends on | Parallel to | Milestone | Release | Flag | Rollback | Size |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| P0 plaintext preparation | overlay (dual write), classification, statuses and tags per Space (with mapping), mentions, empty tables, server first | none | P1 | upgrade tests over all schema versions green, old clients see the same pins | client minor, no changelog while invisible | none (additive) | old columns stay and are written in parallel, nothing deleted | M |
| P1 crypto base and spec | envelope v1, test vectors (positive and negative), threat model, spike HPKE on Hermes and in the 24 MB extension limit, decide one Rust crypto library for all platforms versus three implementations with shared vectors, freeze log format with `dataset`, `v`, `log_hash` | none | P0 | vectors identical on Rust, TS, RN, spike report | none | none | none needed | M |
| P2 server dual mode | `datasets`, `dataset_members`, `dataset_grants`, `membership_log`, `records_v2`, `blobs_v2`, `doc_updates`, `hello` with hash chain and generation and `capabilities`, ACL, class and op, ciphertext quota, epoch CAS, author budget, rate limits | P1 | none | tested against real old clients (1.0.3, 1.8.0), rollback of the additive migration tested | server N | server capability `e2ee` via env (off) | drop v2, v1 untouched | L |
| P3 identity and recovery | ARK, recovery key with confirmation, passkey (comfort), pairing with security number, sigchain with recovery root, device list (50), stages 1 and 2 for a stolen device, directory pins | P1, P2 | P4 (design) | two devices pair, recovery test, remove device | client minor | `e2ee_identity` (internal, then opt-in beta) | key material is ignored, nothing depends on it | L |
| P4 dataset core | Space dataset with one member: membership log, SRK, wraps, epochs, backward chain, rotation with KCV, `key-ack`, parking `key`, quarantine basics, Yjs relay with client materialization, snapshot rules, mailbox skeleton; tested with artificial accounts without user data | P2, P3 | P5 design | interruption matrix row 5 green (rotation with partial wraps, CAS race), fuzz tests of envelope checks | client minor | `e2ee_core` | no user state | XL |
| P5 migration of existing users | one dataset per existing Space, personal dataset, blobs (chunked), `file_texts`, `conflicts`, `documents`; lease, backup, dry run, verification with a second device, `closing` and tail sync, v1 only after every device confirmed; only accounts without existing shares | P3, P4 | P6 design | interruption matrix row 4 complete, staged rollout (own accounts, 5, 25, all percent) | server N plus client minor | `e2ee_migrate` per account (server side, can be switched off) | until `on`: drop v2, v1 intact; after `on`: no way back, instead v1 and a local backup for 30 days, safety archive | XL |
| P6 shared Spaces | invite with approval, roles and role matrix (generated from the registry), signature and log checks, removal with rotation, leave, archive, delete and restore, owner transfer, owner-lost and "start over" with wait, quarantine view, owner undo tool | P4, P5 for existing users | P7, P9 | two account end to end test, interruption matrix row 5 complete, external security review of the protocol | client minor | `spaces_shared` per account | a Space without a second member stays private, nothing is destroyed | XL |
| P7 guests and legacy shares | key domains, grants, `item_index_keys`, `rekey`, whitelist per type, convert `shares` to `dataset_grants`, "copy to my Nookly", move between Spaces | P6 | P8 | interruption matrix row 6, legacy share fixture with real data survives | client minor | `guests` | legacy shares stay frozen and readable, nothing deleted | L |
| P8 daily collaboration | presence (later), comments, mentions, assignee, my tasks, last edited by, conflict hint, FSRS overlay | P6 | P7 | conflict row visible to all editors | client minor, changelog | `collab_ui` | purely additive | L |
| P9 notifications | mailbox, notification keypair, push relay, iOS extension, Android, center | P3, P6 | P7, P8 | push decrypts in the extension below 24 MB, fallback "new activity" | client minor, maybe relay | `notify` | switchable, the center stays | M to L |
| P10 gate and closing | server N+1 (`closing`, minimum client), `ops:clear-v1`, backups age out, `v1_cleared_at`, server N+2 (v1 write path removed) | P5, P7 (legacy shares), grace after the iOS release | none | every device confirmed, backups aged | server N+1, later N+2 (breaking, major bump to report) | `REQUIRE_E2EE` (self hosters off) | any time before N+2 | M |
| V1.x / V2 | public links, rule and module shares, passkey PRF comfort, presence cursors, strict removal, social recovery, PQ hybrid, app lock | P6 to P9 | | | | | | M to L each |

Dependency corrections against the old plan: the dataset core (P4) comes before the migration (P5) because every existing Space becomes a dataset with an SRK; the Yjs relay with client materialization belongs in P4 because `documents.state` is encrypted during the migration; accounts with existing shares do not go to `closing` in P5 (their shares would be frozen until P7) and migrate after P7, which makes P7 a prerequisite of the gate (P10); P6 needs an external review before release.

**Top risks and countermeasures**
1. Corruption or data loss while migrating living users (P5): parallel dataset, verification with a second device, v1 until every device confirmed, safety archive, dry run, staged rollout with a server side switch, full interruption matrix.
2. Lock out by a lost key or account takeover (recovery, "start over"): mandatory confirmation, 3 month check, "only 1 device" warning, 14 day wait and cancel for "start over", ciphertext kept until after the wait.
3. A mistake in a protocol of our own (log, rotation, signatures, grants): standard primitives (libsodium, HPKE), positive and negative vectors, property and fuzz tests, external review before P6, freeze the log format early (P1).
4. Scope and duration, with a long time without visible value: every phase ships alone and can fall back, the release cut below, a feature flag until all checks are green.
5. Platform limits and divergence of crypto implementations (Hermes, 24 MB extension, background sync, keychain, Tauri): the P1 spike first, one shared Rust crypto library if the spike allows, vectors on every platform as a CI duty.
6. (product) Owner bottleneck, "like Notion" expectations (silent overwrites, no history), time to first visible benefit, mobile performance, recovery text trust: second owner hint, conflict hint and "last edited by", the release cut, native crypto with measured budgets, an honest reset text.

**Proposed release cut** (to be confirmed by the user)
- Release 0 (invisible): phase 0 in plaintext, server first.
- Release A "Encryption" (visible): P1 to P5, recovery key setup, pair devices, "data encrypted", device status. No new collaboration yet.
- Release B = collaboration MVP: shared Space with owner, editor and viewer, invite by username, email or link, member list with avatars and role changes, leave and remove with archive, delete Space with grace, live editing (parity with today), "last edited by" and conflict hint, in-app center for invite, join, role and removal, existing page and task shares unchanged as guests (parity).
- Release C: comments, commenter, mentions, assignment, my tasks.
- Release D: push and public links.
- Release E: rule and module shares, share decks.
- Not to cut (data loss protection): archive and held changes, recovery confirmation, rotation, v1 retention, interruption matrix, quarantine, Space delete with ack, parallel dataset with verification, KCV and `key-ack`, hash chain and inventory resync, 30 days of overwritten ciphertext, owner undo tool, wait for "start over", `owner-lost` rules, the external review.

**Open for the user (collected after round 5)**
1. Join view: "waits for an owner" as default plus an invite option "instant access" (pre-wrapped key, the link is the secret) for known people, or no instant access at all?
2. CLI: everything that needs a log entry or key (invite, remove, role, rotation, grants, public link, Space delete, owner transfer) cannot run in the CLI because it only knows the local database and has no signing key. The registry marks those `cli: read`. AGENTS.md requires asking. Confirm?
3. May a removed member send their unsent changes to an owner for adoption (otherwise they are honestly lost for the Space)?
4. 14 day wait for "start over" and 24 hour delay for removing an owner: yes for both (both threads recommend)?
5. Owner undo tool "revert changes by X since T" in V1 or V1.x (encryption thread recommends V1)?
6. Accounts with existing shares migrate to encryption only after P7 (they stay unencrypted but unchanged until then): acceptable?
7. Release cut above (push, public links and rule shares come after the collaboration MVP): confirm the order.

### User decisions after round 5 (final)
- Invites: the default is "waits until an owner device wraps the key", plus an optional per invite "instant access" (the key is pre-wrapped into the link, the link is the secret) for known people.
- CLI: it must cover every feature and work when the desktop app is not running. So the CLI is its own paired device with its own device key and signs for itself (no read only exception). Design to be specified in round 6.
- A removed member's unsent changes stay in the local archive only (no hand over offer to an owner). Honestly lost for the Space, never for the member.
- Removing an owner is delayed by 24 hours (any other owner can cancel). "Start over" has no 14 day wait. Residual risk (password reset then "start over" destroys the server copy) is reduced by keeping the server ciphertext for 30 days after "start over" and by device re-push (a device that still holds the data re-uploads after a generation mismatch).
- The owner undo tool ("revert changes by X since T") ships in V1 together with shared Spaces.
- There are no real shares today (the desktop app has no share buttons), so converting legacy shares is not a migration risk: every account migrates in P5 and the legacy conversion in P7 shrinks to a safety path. Verify with a server query (count of `shares` rows) before the legacy code is removed.
- Release cut confirmed: 0 invisible, A encryption, B collaboration MVP, C comments, D push and public links, E rule and module shares and decks.
- Major versions: the user sees encryption as a major release and collaboration as a second major release. Per AGENTS.md the major version is never bumped by an agent; when the work reaches those releases the agent reports it and waits for the user to cut the major. Release A is the proposed first major (encryption, migration, minimum client, v1 gate), release B the proposed second (shared Spaces).

### Round 6 (CLI as a device, simplifications, versions)

**CLI is a device (encryption thread)**: a device is a replica with one device id (it sits in the clock suffix `<ms>-<counter>-<device id>` and in `clock_floor`). The CLI is the subcommand `nookly cli ...` of the same desktop binary and opens the same `nookly.db` through `db::connect`; the app notices CLI writes through `PRAGMA data_version`. So: on a machine with the app installed the CLI is the same device with the same key (a second key on one replica contradicts the clock suffix, a second database would be a second full replica and break the agent workflow). On a machine without the app the CLI is its own device with its own data directory.

| Question | Model |
| --- | --- |
| Pairing (new machine) | `nookly cli pair --name <name> [--scope data\|manage]` creates a device keypair and its own data directory, shows pairing code and security number, waits up to 10 minutes; an existing device approves (`nookly cli pair approve <code>` or app, Settings, Devices) and wraps the ARK to the device key through the server mailbox. Same machine as the app: no pairing, same key (keychain entry of the same signed binary). |
| Key storage | macOS Keychain, Windows Credential Manager, Linux Secret Service. Headless without Secret Service: file `device.key` (0600), optional passphrase from `NOOKLY_DEVICE_PASSPHRASE`, with a warning. |
| Concurrency | one file, several processes as today, plus a process lock (`sync.lock`) for sync and outbox; the outbox (rotation, wraps, grants) is claimed with a lease (`claimed_by`, `lease_until`), never processed twice. WAL and `busy_timeout` must be checked before release (no `journal_mode` or `busy_timeout` setting was found in `db/mod.rs`). |
| Who syncs when only the CLI runs | `nookly cli sync now [--wait]`: if the app runs, the CLI asks it by local signal; otherwise it starts a headless run of the same binary (hidden window, the existing TS engine, exits after the sync). No daemon in V1. Servers without WebKit libraries need a sidecar later; check in the P1 spike. |
| Where the log logic lives | in the Rust core (crypto, log state machine, wraps, grants, rotation, server calls); Tauri commands and CLI call the same functions. Only the cell sync stays in the TS engine. |
| Signing | with the device key. Log entries only online (fresh log head needed, otherwise error `offline`); exception `leave`, which may sit in the outbox after the flush. |
| Rotation when the owner has only the CLI | `nookly cli space remove <member>` does removal and rotation in one call (CAS on `from`, wraps and grants atomic); offline it fails, never a half state; missing wraps come with `nookly cli space rewrap`. |
| Devices | `nookly cli device list\|rename\|revoke`. The limit of 50 counts app and CLI devices together. Headless devices can get `--expires 90d` (`not_after` in the sigchain device certificate). |
| App and CLI sign in parallel | same device: one lock and one outbox, no double signature. Different devices (laptop and VPS, both owners): like two owner devices, the server serializes by `prev_hash`, the loser rebuilds from the log head, grant and rule ids are idempotent. |
| Scripts and CI | never the recovery key. Scripts use a pre-paired headless device (key as CI secret or file). `pair` reads the recovery key only interactively (TTY), piped only with `--allow-piped-recovery-key` and a warning. |

Agents and safety: agents use the CLI and members of a shared Space can place text that an agent reads (prompt injection). The CLI can now act outwards (remove members, delete a Space, publish a link). Mechanisms: device scope in the sigchain, `data` (read and write cells) and `manage` (log entries, grants, rotation), enforced cryptographically (receiving clients reject log entries from a device without `manage`), headless devices default to `data`. Step up for destructive operations (remove member or owner, delete Space, owner transfer, revoke device, re-key, "start over", revoke link): `--yes` is not enough; either a TTY with a typed confirmation (`/dev/tty`, not piped) or the CLI files an approval request (`{"error":{"kind":"needs-approval","approvalId":...}}`) that an interactive device confirms in the app. Lower risk (create invite, role without owner, grants, `rewrap`) works directly with `--yes`. On the app's machine the CLI has the same keys as the app, so the protection is the step up, not the device (document in `nookly cli --help`).

**Registry and CLI shape (collaboration thread)**: no new verb concept. `ChildActionDef` (`db/schema.rs:189`) is generalized to an `ActionDef` and a `ResourceDef` is added for things that are not entities but have list, get and describe (member, share, public_link, quarantine, archive, inbox, device, account, sync). Every log operation is either a writable field of a resource (`write: Log{op}`, `write: Cell{class}`, `ReadOnly`) or an action with `effect: Local | Cell{class} | Log{op} | Account`, `requires` (generated from `rules.json`), `confirm: None | Yes | Typed("<text>") | Tty`, idempotency (state or request id), `plan()` for a real dry run (no signing, no push) and `run()`.

| Operation | Resource and verb |
| --- | --- |
| invite | `member create --to --role [--instant-access]` |
| change role | `member update --field role=...` |
| remove, leave | `member delete <id> --yes` (leave = own id) |
| owner transfer | `member update --field role=owner` (offer), counterpart `accept-owner` |
| approve join | `member approve` |
| rotation | `space rotate` (normally automatic), `space rewrap` |
| guest share, grants (later) | `share create\|update\|delete` |
| public link (later) | `public_link create\|update\|delete` |
| delete or restore Space | `space delete --yes --confirm "<name>"`, `space restore` |
| undo tool | `space revert --author <m> --since <t> [--dry-run]` |
| quarantine | `quarantine list\|get\|adopt\|discard\|report` |
| archive | `archive list\|get\|export\|fork\|discard` |
| inbox | `inbox list\|get\|mark-read` |
| devices | `device list\|pair\|rename\|revoke\|rekey` |
| start over | `account start-over` (TTY only, typed confirmation; the one deliberate exception to "the CLI never asks") |
| catch up on duties | `sync run [--until-idle] [--max-seconds n] [--progress ndjson]` (wraps, rotation, rekey, rule evaluation, public mirror, `move_jobs`; optional `sync watch` for headless machines via cron or launchd) |

Output and behavior: JSON on stdout, errors as JSON on stderr (as today). Every action returns `{ok, effect, state: applied|queued|waiting_for_owner|waiting_for_key, waitingOn, nextCommand, requestId, logSeq}`. Idempotency is state based (inviting twice returns the existing invite with `alreadyDone: true`), plus `--request-id <uuid>` (local table `cli_requests`), `--if-revision` stays, new `--if-log-seq <n>`. Exit codes (additive): 2 input, 3 role forbids, 4 conflict, 5 waiting (only with `--wait`), 6 not paired, locked or key missing, 7 offline although online is needed. Secrets (recovery key, pairing codes) never in argv or environment, only `--recovery-key-file` or stdin. A test iterates all log ops and cell classes and requires exactly one field with `write: Log` or exactly one `ActionDef` per op, otherwise `cargo test` fails; `describe` snapshots via `NOOKLY_UPDATE_SNAPSHOTS=1`.

**No real shares today (both threads checked)**: the context action "Share with People" for notes and tasks is registered in `packages/frontend/src/features/sync/context-actions.tsx` (no flag; condition: signed in, not in a shared Space). Only the recipient side ("Shared with me") was removed (`CHANGELOG.md:286`). So test accounts can have `shares` rows on the server. Before legacy code is removed, run once on production: `SELECT status, count(*) FROM shares GROUP BY status;` (also open `invite_token_hash` and `documents`). Consequences if the count is 0:
- Dropped: converting `shares` to `dataset_grants` with `legacy_share_id` and `awaiting-key`, reissuing invite links, the local guest Space (`spaces.local_only`, remapping `space_id`), "accounts with shares migrate after P7", P7 as a prerequisite of the gate P10, parity with old shares in release B.
- Kept as a safety net: a migration guard (an account with `pending` or `accepted` share rows is not migrated silently; the app says "old shares found") and a "detach" path (the recipient copy becomes a normal private copy, the share is revoked, nothing is lost), one synthetic legacy share fixture in the migration tests, a test that an existing `shared-...` Space survives migration, new v1 shares rejected from capability `e2ee` on (`not_shareable`), account deletion stays blocked while an `accepted` share with a recipient exists, and release A hides the "Share with People" action (otherwise new v1 shares appear after migration).
- P7 (guests: key domains, grants, `rekey`, `item_index_keys`, "copy to my Nookly", guest move) is no longer needed for V1. Formats are frozen now so guests can come later without an envelope change: `kd` stays in the envelope and is always `space` in V1, `rid` keeps using `K_idx_item` (members derive it for free), the server table `dataset_grants` can follow additively. Release B = shared Spaces only, guests come with E (rule and module shares) or as their own step. Interruption matrix row 6 shrinks to new guests.
- Changed phase rows: P5 all accounts migrate and go to `closing` (guard: an account with `shares` rows stays out and is reported); P6 without legacy reference (invite by username, email, link, with approval or optional instant access); P7 moved out of V1 (moving between Spaces among members stays in P6); P8 and P9 depend only on P6 (P9 also on P3); P10 depends on P5 and the grace after the iOS release, not on P7.

**Breaking changes for release A and B (for release notes and version planning)**
Today: desktop 1.8.0 (the CLI is the same binary), mobile 1.5.0, server 1.7.2, web 0.6.2.

| Area | Release A (encryption) | Release B (collaboration) |
| --- | --- | --- |
| Desktop and phone | really breaking: after migration an old client no longer syncs (minimum client, `closing`). Recovery key setup cannot be skipped once sync is on. "Forgot password" no longer restores data. A new device needs approval or the recovery key. Device limit 50. Sign out semantics. "Share with People" disappears. Archive folder `archives/<space>.sqlite`. Local backup stays 30 days after migration (disk space). | technically additive (old clients see new datasets as `unknown`, do not join); a major is the user's product decision. Space delete with grace and ack, leave with archive, roles limit local writing (viewer Space: error code 3 instead of silent hold). |
| Server API | `/v1/sync/*` accepts envelopes, plaintext push removed in N+2; `/v1/blobs/:sha256` (HEAD, dedupe) goes away, new blob ids; `/v1/collab` (plaintext Yjs) becomes a ciphertext relay; `/v1/shares` frozen then removed; `hello` gets hash chain, generation, `capabilities`. New error codes `stale-epoch`, `not-a-member`, `dataset-gone`, `quota-exceeded`; skew limit 15 minutes in shared datasets; generic 403 `forbidden` stays "device keeps everything". | new endpoints for the membership log, mailbox, presence stamp; `datasets.kind` gets `mailbox` (and `public` in D) |
| Self hosters | server N before any E2EE client, `REQUIRE_E2EE` default off, backups at most 30 days plus S3 lifecycle, `ops:clear-v1`. Own SQL on `records.fields` breaks (the server no longer reads content). New object keys in the S3 bucket (random blob ids). Push relay for the official iOS app (D). | `/v1/collab` changes again; limits (10 members, 50 Spaces) |
| Local schema | additive: `user_*_state`, `quarantine`, `archive`, `move_jobs`, `cli_requests`; `files.blob_id`, `blob_key`; `sha256` as encrypted field. Older app versions open the DB but stop syncing after `closing`. | `members` (encrypted), `comments`, `inbox_*` (C), assignee field |
| CLI | new commands (`pair`, `device`, `recovery`, `sync now`) additive; behavior change: `--yes` is not enough for destructive control operations (scripts). Existing JSON outputs stay. `schema` and `describe` get new keys (`class`, `rules_version`, `projection`, `permissions`): additive but all snapshots change. | additive (Space, member, role commands through the generic registry). `list` without `--space` now also returns shared Spaces (scripts may read and write in foreign data, handle code 3). `get` returns `lastEditedBy`, `revision`. |
| Data scripts know | task statuses and recipe tags per Space: ids change (clones), lists need `--space`, saved scripts, views and agent prompts with old status ids break. `pinned` and `hidden` stay as fields but come from the overlay. Mentions store ids, typed keys stay text. | item keys such as `TSK-14` may be renumbered on collision (ids stay stable, saved keys do not). Trash empty and purge are owner only. |
| Files | backups (`backup now`) stay plaintext and carry no keys; restoring on a new machine needs pairing. Invite and password mails carry no title or Space name, `/invite` becomes `/i/<iid>#S` (fragment never reaches scripts or analytics). | |
| Release note lines | "Your data is encrypted. You need a recovery key." "Forgot password opens your account, not your data." "Statuses and tags now belong to each Space." | "Share Spaces with other people." "Removed members keep an archive, changes they had not sent do not arrive." |

Version mapping proposal: desktop (and CLI) A = 2.0.0, B = 3.0.0; mobile A = 2.0.0, B = 3.0.0 (majors equal, minors independent); server 1.x until N+1, 2.0.0 only with N+2 (v1 write path removed), 2.1.0 for B; compatibility: app 2.x needs server >= 1.8 with `capabilities.e2ee`, server 2.0 needs apps >= 2.0, app 3.x needs server >= 2.0. Envelope `v`, `suite` and `rules_version` are their own integers, not SemVer. Rule (AGENTS.md): P0 to P4 ship as minors of 1.x, invisible or behind a flag; the first release that migrates data or locks out old clients (P5) is 2.0.0; an agent never bumps a major, it reports "major needed" and waits. Same for server 2.0.0 (N+2) and 3.0.0 for B.

**"Start over" without a wait: gaps in the countermeasures (encryption thread)**

| # | Gap | Countermeasure |
| --- | --- | --- |
| 1 | "Devices re-push after generation mismatch" is the wrong mechanism (it fits server restores). Here an attacker created a new identity, old devices cannot write into the new dataset. | `reclaim`: an old device, or the recovery root of the old sigchain, signs a `reclaim` (answer to a server challenge, no session login needed), the server restores the old dataset and discards the new chain. Rule: old keys beat the password. Someone who truly lost everything cannot reclaim and loses nothing they still had. New endpoint. |
| 2 | Remote wipe: an attacker with the password signs out a device, and per D110 the device deletes itself on 401. | With E2EE "sign out device" deletes nothing locally, it only revokes session and device; local deletion only by the user at the device, archive first. "Start over" must end sessions through the 403 path (device keeps everything), never 401. |
| 3 | Account deletion skips the 30 days. | Deleting an account is a soft delete with 30 days of ciphertext, also restorable through `reclaim`. |
| 4 | A co-owner re-invites the attacker's new identity. | The old identity stays a member until an owner acts; the re-invite shows "X started over, fingerprint changed, please verify in person"; auto approval by verified email does not apply to a replaced identity. |
| 5 | `owner-lost` caused by an attacker. | Freezing is reversible by `reclaim` and only blocks member changes (reading and writing continue). The server marks `reclaimable` after a start over request and sets `owner-lost` when the 30 day window ends; without the old keys nothing can be signed, so "never from a server status" holds. |
| 6 | Notification. | Push and mail to all devices and to the old email address on start over, email change and password reset ("your account was reset, 30 days to reclaim"). Check whether an email change already informs the old address (`auth/emails.ts`). |
| 7 | Data of the new identity on reclaim. | The new dataset cannot be merged (other keys); the device that created it archives it before discarding and the UI says so. |
| 8 | 30 days of ciphertext against a deletion request (GDPR). | Have a lawyer check. Proposal: retention at most 28 days, stated in the delete text, the user can choose "delete for good now" and confirms that `reclaim` then no longer works. |

Also: a replaced identity counts as removed for `archived` acks as soon as an owner removed it (otherwise a Space delete waits forever); auto approval of an invite by verified email applies only to a first identity of the account, a later identity is always manual with the warning "identity changed"; a new mailbox event `identity_changed`; "start over" is not account deletion (the account and its quota account stay valid; the tombstone applies only to account deletion with `owner-lost` Spaces); a removed or demoted member has the same limit (a demoted editor cannot hand changes to an owner but stays a member; later option "submit as comment"); a partially accepted push while being removed means convergence per field only, never a transaction across fields (documented); the archive shows "changes not applied" and exports them separately (Markdown), the owner's remove dialog says "changes that [name] has not sent will not arrive".

**Still open (round 6)**
1. Result of the production `shares` query (and open `invite_token_hash`, `documents`; whether Yjs documents exist only for shared or for all pages decides whether the relay is needed in P4 or P6).
2. CLI on the app's machine = same device and same key (recommended) or own database and two keys per machine.
3. Step up for destructive CLI operations (TTY or approval in the app instead of `--yes`).
4. Spike P1: headless sync without GUI libraries (sidecar with the TS engine or a Rust engine), WAL and `busy_timeout`.
5. `reclaim` endpoint and retention (28 or 30 days) with legal.
6. Check whether "sign out device" deletes locally today and whether "start over" can use the 403 path without violating D110.
7. Guests (moved out of V1): before E or together with E; formats are frozen, the date is open.
8. CLI naming (`member create` instead of `invite`) is a taste call for the user.

### User decisions after round 6 (final)
- CLI on a machine with the app is the same device (same key, same `nookly.db`); on a machine without the app it is its own paired device. The CLI covers every feature and works without the running app (headless run of the same binary, no daemon in V1).
- Destructive CLI operations (remove member or owner, delete Space, owner transfer, revoke device, re-key, "start over", revoke link) need a typed confirmation in a terminal or an approval in the app; `--yes` alone is not enough for them. Normal operations stay scriptable.
- Release B (shared Spaces) ships without guests. Guests come with E (rule and module shares) or as their own step; formats are frozen so they need no envelope change.
- `reclaim` is in: an old device or the old recovery root can restore the old dataset for 28 days after "start over", password reset or account deletion. The delete text names the retention and offers "delete for good now" (gives up `reclaim`). A lawyer checks the wording.
- Naming: the CLI uses the generic resource verbs (`member create` etc.). Final naming is a taste call that can still change.

### Open before building starts
1. Run the production query on `shares` (status counts, open invites) and `documents`.
2. P1 spike: HPKE on Hermes and in the 24 MB notification extension, one Rust crypto library versus three implementations, headless sync without GUI libraries (WAL and `busy_timeout` check), cost of per cell overhead on real data.
3. Check whether "sign out device" deletes locally today and whether "start over" can use the 403 path without violating D110.
4. Legal check of retention (28 days) and the privacy text; real backup retention at Heroku and Scaleway.
5. Quota defaults and the 110 percent text overshoot; the owner-lost freeze (180 days) and Space delete with several owners (one starts, any other cancels) are decided.
6. Major versions (decided 2026-12-08): desktop, CLI and mobile 2.0.0 is encryption (release A "Encryption", the release that migrates existing users to encrypted data), 3.0.0 is collaboration (release B "Collaboration MVP", shared Spaces), 4.0.0 is the public beta (the database moves then, see Pricing). The server goes to 2.0.0 only with "gate and closing" (the v1 plaintext write path is removed). An agent reports and waits, it never bumps a major.
7. Plan hygiene: this file is chronological. Before implementation starts, fold it into the permanent docs (`docs/development/sync-protocol.md`, `server.md`, `06-decisions-log.md`, `07-deferred-scope.md`) and drop the superseded text.

### Open points worked through (2026-12-08)

**Production check (read only, counts only)**: `shares` has no rows at all (no pending, accepted, declined or revoked). The database has 4 users, 68 `documents`, 1,635 `blobs`, 23,521 `records` (3.4 MB Postgres). Consequences:
- The legacy share conversion is not needed: no legacy grant code, no `awaiting-key` for old shares, no local guest Space from conversion. The migration guard (an account with share rows is not migrated silently), the detach path and one synthetic fixture stay as a cheap safety net, because test accounts could create rows before P5.
- `documents` exist for owners' own pages (the live editing path in `collab/service.ts` serves the owner too, not only shared pages), so the Yjs ciphertext relay and client materialization are needed in P4, not P6.
- The migration is small in absolute terms (4 accounts) but follows the full procedure anyway: this is the first real run of the procedure and the rule is that data is never lost.

**Backups (Heroku `essential-0`, app `nookly-sync`)**: scheduled daily at 02:00 Europe/Berlin; the list shows about 8 daily backups and 4 manual ones (b005, b007, b008, b012, 22 to 26 November 2026) that stay until someone deletes them. Plan consequences: "v1 deleted" is honest only after the daily backups aged out (about 8 days here, shorter than the 30 days the plan assumed) AND the manual backups were deleted by hand; `ops:clear-v1` must list the manual backups and ask for their deletion. Before the migration, take one manual backup on purpose and delete it when v1 is cleared. No PITR on `essential-0`.

**Scaleway bucket**: `nookly-files` is versioned (`infrastructure/main.tf`) with a lifecycle rule only for incomplete uploads. Old versions are never expired (they go only with account deletion). With random blob ids an overwrite never happens, but a deleted v1 blob stays recoverable forever. P2 adds a Terraform lifecycle rule that expires non current versions after 28 days (matches the retention in the plan); `ops:clear-v1` must delete versions too, not just the current object. Needs the infrastructure workflow (`DEPLOY_ENABLED`) and the owner's approval before it runs.

**SQLite**: no `journal_mode` or `busy_timeout` pragma is set in the desktop code (rusqlite defaults: rollback journal, 5 s busy timeout), so app and CLI share one file today with brief write blocking. Fine for V1 of the CLI as a device. WAL is a decision for the P1 spike (it is persisted in the file, so a new journal mode needs care with the backup code that already handles `-wal` and `-shm` suffixes).

**Quota**: the server has no quota system today (nothing in `apps/server/src`). Decision: a simple quota arrives with release B (a fixed limit per account, the Space owner's account carries the Space, an overshoot holds uploads and never discards, text records stay acceptable up to 110 percent). Before B the server only counts ciphertext bytes per dataset and account and limits abuse (sizes, rates). All quota rules in the plan above are therefore "from B on". Numbers (default size, any paid plan) are still to be chosen.

**D110 and remote sign out**: today "Sign Out Device" ends the session with a 401 and a released app clears itself on a 401; everything else is a 403 and keeps data. With E2EE a password alone must not be able to wipe every device (it would remove local data and keys everywhere). Decision: in the new apps, revoking or signing out another device needs approval on an already signed in device, like Apple's flow: a dialog "Allow / Don't allow" with a code that is entered on the requesting side; the recovery key can approve as well. A password alone can request but never complete it. The target device loses session and keys and moves its local database into an archive instead of deleting it. An explicit "erase this device" for a lost device stays possible (it needs the same approval and is a separate, labeled choice). "Start over" ends sessions through the 403 path (the device keeps everything). Details still to design: the approval request format and expiry, the code length, behavior when no other device is online (recovery key only), the "erase" option.

**Decision confirmed (2026-12-08)**: the product stays on end to end encryption. The simpler variant (TLS in transit plus encryption at rest, server can read content) was weighed and rejected. Notion and most mainstream note apps do not offer E2EE, Anytype, Obsidian Sync and Proton Drive do; Nookly takes the second position.

**OPEN until the Apple developer account is available: P1 spikes**
- Status: not started. Everything below is on hold, nothing in P1 is frozen (envelope, suite, log format).
- What the account blocks: the notification extension spike (memory in the 24 MB extension limit). Real push and an App Group need a paid account. Without it only a rough measure is possible (the decrypt code in a normal app on a device with a free Personal Team, compared with 24 MB), which is a hint and not proof.
- What does not need the account and can run earlier on the Mac and the iOS simulator: HPKE and bulk decrypt speed on Hermes, one Rust crypto library versus three implementations, headless CLI sync without GUI libraries, WAL and `busy_timeout` for app plus CLI on one file, per cell overhead on real data. They are approved to run before the account arrives, but only start on the owner's explicit go (see "Start here" at the top).
- Related: the Apple support case on enrollment is still open and also blocks Sign in with Apple and the iOS release.
- Rule: P1 is not closed and the crypto suite is not frozen until the extension spike has a real device result. If the extension does not fit, plan B is a native crypto path for the extension (CryptoKit HPKE on iOS 17 and later) and no Hermes in the extension.

## Pricing (decided 2026-12-08)

The slide is [`pricing/beta-pricing-slide.png`](pricing/beta-pricing-slide.png). Everything here is beta pricing, not final, and the owner expects to raise it if Nookly does well.

- **Model**: Free plan with 2 GB. A paid account pays a base price plus a storage class for files. Storage classes can be combined freely with the base price.
- **Base price**: 1.99 EUR per month (no VAT is charged, see VAT below), includes 10 GB of files, sync, encryption and collaboration.
- **Storage class surcharge per month**: 50 GB +0.99, 100 GB +1.49, 200 GB +2.99, 500 GB +7.49, 1 TB +14.99, 2 TB +29.99, 4 TB +59.99, 8 TB +119.99 EUR. Example: 200 GB is 4.98 EUR in total.
- **Entities (notes, tasks and so on) are not sold**: Free 100 MB, every paid account 500 MB, text stays acceptable up to 110 percent of the quota (see Quota above). Files are by far the largest part, the real heaviest account has 0.91 GB of files and 15 MB of records.
- **Beta customers keep their price**, without any big promise: no public commitment, no wording that guarantees it for life. The decision can be revisited.
- **Today's users**: billing does not start yet ("the real pricing model stays out for now"). Every existing account simply gets the 50 GB storage class limit, unbilled. The heaviest real account (0.91 GB) fits. An account above its limit is never cut off or deleted, uploads are held (see Quota).
- **Payment provider**: Stripe.
- **VAT**: the owner is a small business under the German small business regulation (turnover under 20,000 EUR a year) and charges no VAT, so the price shown is what the customer pays. Supplier VAT (Scaleway, Heroku, Stripe fees) then is a real cost. The margins below stay about the same, because no customer VAT comes out of the price while supplier VAT of roughly 20 percent is added to the cost. If turnover passes the limit (to check with a tax advisor, the limit may be 25,000 EUR), the prices must be recalculated with VAT. The slide's footnote follows this.
- **Cost basis**: Scaleway Multi-AZ at 0.0146 EUR per GB per month net, factor 1.3 for old versions (the 28 day lifecycle rule, see open decisions), database 0.20 EUR per GB per month after the move. At 40 percent utilization the margin after payment fees, storage and database (before fixed costs) is about 69 percent at 50 GB, 53 percent at 200 GB and 39 percent at 2 TB. A full 1 TB class and above loses money, so large classes need a fair use rule or a higher price (open).
- **Hosting**: the database stays on Heroku until Nookly v4, when the public beta starts, then it moves. Object storage stays on Scaleway; a cheaper provider (Hetzner has a 6.49 EUR net minimum per month and is cheaper only above about 450 GB) is revisited when volume justifies it. Heroku Essential-0 has a 1 GB limit (warning at 90 percent): check the database size once the encrypted records exist (P5).
- **Market position**: iCloud+, Google One and Dropbox are cheaper from 1 TB on (their 2 TB is 9.99 EUR), note apps (Notion, Capacities) charge about 10 USD per seat for "unlimited" storage with a file size limit, Anytype and Obsidian Sync are the encrypted peers.
- **Idea, not decided and not to be built yet**: fixed prices for every class up to 2 TB, and usage based pricing above that (billed on stored ciphertext bytes, which the server can count despite E2EE, for example through Stripe usage based billing). It would follow the cost of big accounts instead of guessing the utilization, at the price of an unpredictable bill and metering work.
- **Not decided, the owner looks at pricing again later**: fair use or price for large classes, annual billing, the build time of the Stripe integration (the quota arrives with release B).

### Stripe billing design (future idea, not built, owner decides later)

Pricing in three parts, all in one Stripe subscription with several items:

1. Base price: a flat recurring price.
2. Storage class (50 GB to 2 TB): one flat recurring price per class. A class change swaps the item, Stripe prorates.
3. Usage class (above 2 TB, and optionally a class where even the first 2 TB are billed by usage): a metered price. A usage class is just a class with another price model.

What would have to be built by us, in the server (no Stripe feature replaces it):
- The class and plan on the account (the server has no quota system today, the quota arrives with release B).
- A webhook that turns payment, class change and cancellation into the account's limit.
- A daily job that counts stored ciphertext bytes per owner account (possible despite E2EE, sizes are visible to the server) and reports them to a Stripe meter. Storage is a stock, not an event: use the meter formula `last` (available since API version 2025-03-31, needs a new meter) or a daily average.
- Rules that never lose data: a failed payment or a downgrade below the stored size holds uploads and shows a notice, nothing is deleted.
- Beta customers keep their price by keeping the old Stripe price on their subscription.
- Rough effort: one to two weeks backend plus the settings UI (the assistant's guess).

Not known and to check before building: Stripe's fees for Billing and usage based billing (not found in the research), whether Stripe's own docs now recommend Metronome over plain meters for new usage integrations (their recording usage page says so, plain meters are probably enough here), and whether the Stripe customer portal handles switching between the classes or the app needs its own dialog. Sources: docs.stripe.com/billing/subscriptions/usage-based (meters configure, recording usage) and the "flat fee and overages" use case.

## Privacy text (to be written, not now)

The privacy policy is drafted by the assistant first and then corrected and extended by the owner. It is written as optimal and complete as possible, and reviewed by a lawyer (this includes the 28 day retention). It is not written now. It must cover at least:

- Who is responsible, contact, data protection officer if required.
- What is processed: account data (email, login, 2FA, passkeys), devices, sessions, dataset membership and roles, ciphertext records and files, sizes, timestamps, the coarse change class, push tokens, payment data (held by Stripe).
- What the server cannot read: content. Said without overclaiming: metadata is visible, public link copies are plaintext on purpose, a lost recovery key means lost data.
- Sub-processors and places: Heroku (app and database), Scaleway (files), Cloudflare (DNS), Resend (mail), Stripe (payments), Apple and Google push.
- Retention: deleted data stays for 28 days (reclaim), daily backups age out after about 8 days, manual backups are deleted, account deletion path.
- Rights (access, export, deletion, objection) and how to use them, including that an export is the user's own decrypted copy.
- Handing data to authorities: only ciphertext and metadata exist.
- Abuse handling when the operator cannot read content (reports, public links), children, changes of the policy, cookies on the website.

## Decisions taken on 2026-12-08 (small items)

- CLI naming stays `member create` (generic resource verbs, final naming can still change).
- Guests ship with release E (rule and module shares), as in the release cut.
- The sixth class `self` is adopted (no veto).
- Plan hygiene (fold this file into `sync-protocol.md`, `server.md`, `06-decisions-log.md` and `07-deferred-scope.md`, drop superseded text) happens when P0 starts, not now.
- Terraform lifecycle rule: approved, see "Approved: expire old bucket versions after 28 days" at the top. Nothing is built.
- Still waiting for the owner: nothing on versions: decided (2 encryption, 3 collaboration, 4 public beta; server 2.0.0 with "gate and closing"; the assistant never bumps a major).

## Remote sign out design (decided 2026-12-08)

Builds on the D110 decision above (a password alone must not sign out or wipe a device).

- **Approval**: another signed in device gets a dialog with allow or deny. After allow it shows a 6 digit code that is typed on the device that asked, like Apple does it.
- **Lifetime**: a request expires after 10 minutes.
- **No other device online**: the recovery key signs a device out immediately, without a wait. Consequence accepted by the owner: whoever holds the recovery key can already take over the whole account, so a wait would not stop them, and it keeps a lost only device recoverable. Every device is told afterwards (mailbox event), so an unwanted sign out is visible.
- **Data on the signed out device**: archived on the device (never deleted by default, in line with "data is never lost"). "Erase this device" exists as an extra for lost devices, needs its own approval (or the recovery key) and a two step confirmation.
- Still open inside this design: the exact request format in the protocol, the code attempt limit (proposal 5 wrong tries, then the request dies) and the wording of the dialogs.
