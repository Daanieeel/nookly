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
