# Decisions

Product and architecture decisions, final unless a later item says otherwise. Read this first for any task. Corrected wording is used where the original early text was overridden (see `superseded.md`).

## Scope and audience

- Audience: small groups of 2 to 10 people (couple, family, flat share, study group, project). Teams (groups, SSO, audit log) are not built, but the data model must allow adding them later without a migration.
- Server features that read content are not planned: no full text search, no mail with content, no web client with data access. The server is a relay for ciphertext.

## Ownership

- A shared Space is its own entity: members, roles, owner transfer. It survives deletion of the creator's account.
- Storage quota counts against the owner of the Space.

## Encryption

- End to end encryption is always on, for everything. No opt-in.
- Order of work: phase 0 runs first in plaintext (overlay, classification, statuses and tags per Space, empty tables). Then the crypto phases. Collaboration tables exist empty and are filled only after encryption is on, so shared data is born encrypted and never needs a second migration.
- Recovery: a 24 word recovery key is mandatory when encryption is switched on, and confirmed by re-entering words. A passkey (PRF) is comfort only, never a replacement.
- Trust: members are invited by mail or link. Every member has a fingerprint that can be compared. The server's key directory is append only so that swapped keys can be detected.
- Removing a member: an owner removes them and the Space key rotates. The removed device archives its local data first (locked archive, never a wipe without an archive). What a person already read cannot be taken back.

## Sharing model

- A Space is one dataset. A private Space is a dataset with one member. A share (guest, rule or module set) is a key domain inside a Space, never a second kind of Space.
- Guests, rule shares and module shares ship with release E. Formats are frozen now so they need no envelope change.
- Rule shares run only on the owner's devices, because the server cannot evaluate filters over ciphertext. They belong to the Space and are viewer or commenter only.
- Share levels later: single items for guests, rule based dashboards (for example "label Studium", "last 30 days") and modules ("all my notes"). Module shares are scoped to one Space.
- Roles: Owner, Editor, Commenter, Viewer. There is no admin role. Guests are members whose access is limited to items instead of a Space.
- Links across the Space boundary: the link stays, the other side sees a placeholder ("private item"). Never leaked, never deleted.
- Per user state on shared things (pins, hidden, space order, `last_opened_at`, read state, FSRS reviews) lives in a personal overlay in the user's own encrypted dataset and points at the shared entity. The assignee is shared, not personal. "My tasks" is a query.
- History: author and time per change, no versions. Hard Rule 5 stays.

## Notifications

- The deferral in `07-deferred-scope.md` is lifted for notifications.
- A notification center in the app with catch up. Push notifications with full context, decrypted on the device (iOS notification service extension, Android equivalent, desktop through the running app). No mail.

## Public links

- Read only, open in the app (universal link or deep link). The key sits in the link fragment, the link can be revoked.
- Without the app the link lands on a page of the static website that explains that Nookly is needed to see the content. It is not the normal download page. No browser viewer.

Public links are published copies with their own link key, refreshed manually by default (see `05-collaboration.md`). They ship with release D.

## Stay on end to end encryption (confirmed 2026-12-08)

**Decision confirmed (2026-12-08)**: the product stays on end to end encryption. The simpler variant (TLS in transit plus encryption at rest, server can read content) was weighed and rejected. Notion and most mainstream note apps do not offer E2EE, Anytype, Obsidian Sync and Proton Drive do; Nookly takes the second position.

## User decisions, rounds 1 and 2 (final)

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

## User decisions after round 5 (final)

### User decisions after round 5 (final)

- Invites: the default is "waits until an owner device wraps the key", plus an optional per invite "instant access" (the key is pre-wrapped into the link, the link is the secret) for known people.
- CLI: it must cover every feature and work when the desktop app is not running. So the CLI is its own paired device with its own device key and signs for itself (no read only exception). Design to be specified in round 6.
- A removed member's unsent changes stay in the local archive only (no hand over offer to an owner). Honestly lost for the Space, never for the member.
- Removing an owner is delayed by 24 hours (any other owner can cancel). "Start over" has no 14 day wait. Residual risk (password reset then "start over" destroys the server copy) is reduced by keeping the server ciphertext for 30 days after "start over" and by device re-push (a device that still holds the data re-uploads after a generation mismatch).
- The owner undo tool ("revert changes by X since T") ships in V1 together with shared Spaces.
- There are no real shares today (the desktop app has no share buttons), so converting legacy shares is not a migration risk: every account migrates in P5 and the legacy conversion in P7 shrinks to a safety path. Verify with a server query (count of `shares` rows) before the legacy code is removed.
- Release cut confirmed: 0 invisible, A encryption, B collaboration MVP, C comments, D push and public links, E rule and module shares and decks.
- Major versions: the user sees encryption as a major release and collaboration as a second major release. Per AGENTS.md the major version is never bumped by an agent; when the work reaches those releases the agent reports it and waits for the user to cut the major. Release A is the proposed first major (encryption, migration, minimum client, v1 gate), release B the proposed second (shared Spaces).

**Later changes to the list above** (these win):

- "Start over" uses `reclaim` for 28 days instead of a device re-push or a wait (see `06-identity-devices-recovery.md`).
- Major versions: desktop, CLI and mobile 2.0.0 is encryption (release A), 3.0.0 is collaboration (release B), 4.0.0 is the public beta. Server 2.0.0 only with "gate and closing". An agent never bumps a major (see `07-migration-and-release.md`).
- Release B ships without guests (see `07-migration-and-release.md`).
- The CLI design is in `08-cli.md`.

## User decisions after round 6 (final)

### User decisions after round 6 (final)

- CLI on a machine with the app is the same device (same key, same `nookly.db`); on a machine without the app it is its own paired device. The CLI covers every feature and works without the running app (headless run of the same binary, no daemon in V1).
- Destructive CLI operations (remove member or owner, delete Space, owner transfer, revoke device, re-key, "start over", revoke link) need a typed confirmation in a terminal or an approval in the app; `--yes` alone is not enough for them. Normal operations stay scriptable.
- Release B (shared Spaces) ships without guests. Guests come with E (rule and module shares) or as their own step; formats are frozen so they need no envelope change.
- `reclaim` is in: an old device or the old recovery root can restore the old dataset for 28 days after "start over", password reset or account deletion. The delete text names the retention and offers "delete for good now" (gives up `reclaim`). A lawyer checks the wording.
- Naming: the CLI uses the generic resource verbs (`member create` etc.). Final naming is a taste call that can still change.

## Small decisions taken on 2026-12-08

## Decisions taken on 2026-12-08 (small items)

- CLI naming stays `member create` (generic resource verbs, final naming can still change).
- Guests ship with release E (rule and module shares), as in the release cut.
- The sixth class `self` is adopted (no veto).
- Plan hygiene (fold this file into `sync-protocol.md`, `server.md`, `06-decisions-log.md` and `07-deferred-scope.md`, drop superseded text) happens when P0 starts, not now.
- Terraform lifecycle rule: approved, see "Approved: expire old bucket versions after 28 days" at the top. Nothing is built.
- Still waiting for the owner: nothing on versions: decided (2 encryption, 3 collaboration, 4 public beta; server 2.0.0 with "gate and closing"; the assistant never bumps a major).
