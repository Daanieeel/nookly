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
