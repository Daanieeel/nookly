# Collaboration: Spaces, members, sharing

Members and roles, invites, leave and remove, Space delete, owner transfer, public links, rule shares, moving between Spaces, comments, notifications and screens. Read for any shared Space feature.

## Findings from the first code check

Items 3, 7 and 10 are superseded (placement model, rule shares belong to the Space, cross Space edges use `to_box`). See `superseded.md`.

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

## Owners, history and rotation by owners

- Only owners add, remove and rotate members. Several owners are allowed, there is no admin role. Rotation is a capability of owners (`manage_members`). A leaving member cannot rotate for themselves, rotation stays "pending" until an owner device is online, and the server blocks the leaver's pulls meanwhile.

- New members get the whole current Space content through the backward key chain (no version history). Nobody gets backward secrecy for existing data.

## Invites

- Invites for people without an account: owner device creates `iid` and secret `S` (link `https://.../i/<iid>#S`, server stores only a hash of a derived value). The invitee proves `S`, sends a signed join request, the server releases no ciphertext until an owner device approves (with fingerprint and email), writes `add_member` and wraps the key. One time link. The invite mail only says "X invites you to Nookly". No pre-wrapped keys (weaker).

Decided later: an invite can optionally carry a pre-wrapped key ("instant access", the link is the secret) for known people. The default stays "waits until an owner device wraps the key". Joining with a verified matching email is approved automatically (see `01-decisions.md`).

## Notifications and mailbox

- Notifications: one mechanism. The sender writes a sealed box entry into the recipient's mailbox dataset (append only for other members, works even if the sender goes offline). The server pushes the entry (up to 4 KB) to APNs or FCM, the notification extension decrypts it with an account notification key kept in the shared keychain (after first unlock). The same mailbox is the catch up source of the center. Spam guard: sender and recipient must share a Space, rate limits, size limits, entries signed by a current member. Mute per Space is a plaintext server flag. Reminders stay local. Notifications are rendered on the receiving device from structured data (type plus ids), never as sender text. Self-hosted builds need a Nookly run push relay for the official iOS app.

- Mailbox: small fixed event list (mention, assignment, reply to my item, invite, join, role change, removal, rule confirmation, quarantine report, quota), never "item changed", the recipient may tombstone own entries.

## Public links

- Public links are a separate object (published copy), not derived from the Space or item key: random link key, `public:<token>` dataset mirrored by an owner device, revoke means delete dataset and token, embeds are mirrored with it, no `item_epoch` bump. Reading without an account: link opens the app in a read mode without account or sync, the app fetches ciphertext with a capability token (128 bit, hashed, read only, rate limited, revocable, optional expiry), the owner fingerprint sits in the fragment so the server cannot swap content. "Copy to my Nookly" makes a private copy. The static page must never read or send `location.hash`. Abuse path: report with link key.

- Public link behavior: published copy contains only the type's whitelist (no comments, no author names, no member names). "Update" is manual by default, "keep current" is an opt-in with a permanent live badge, the UI shows "published on ..., N changes since". Link and token stay the same on update, revoke deletes.

## Guests (ship with release E)

- Guests: they get the derived item key, the SRK stays secret. Entity scoped records use the item key, Space tables (labels, space modules) use the SRK. Whitelist per type decides what belongs to a guest share (note: entity, blocks, note settings, comments; task: entity, task, comments; plus files embedded directly in a block). Not included: attachments through relationships, labels, sub-tasks, sub-pages, which show as placeholders. Decks are not shareable until the FSRS overlay exists.

Keys for guests follow the key domains in `02-crypto-keys-envelope.md`; the "derived item key" wording above is replaced. V1 allows one item in exactly one guest container.

- Rekey for big shares is not bearable on a phone (200,000 cells): rekey runs only on owner devices with progress on both sides, the grant becomes `active` only after the rekey is done. V1 allows one item in exactly one guest container (no `x:` domains until rule shares); old shares of several recipients on one item become one container with several guests. A rule share that releases an item needs a plan for who re-keys it back (open).

## Cross Space links

- Cross space link: one edge row in the From item's dataset, the target is sealed in the field `to_box` with a key derived from the target Space (`HKDF(SRK_target, "edge", edge_id)`). Members of both Spaces resolve it, everyone else sees "private item" with the relationship type. This replaces the two half token model (the private half would be lost when the author leaves). Trashed target: edge stays, target dimmed. Purged target: "no longer exists", a device that can write both cleans up. Author leaves: the edge belongs to the Space. Space deleted: edges become placeholders.

- A cross Space edge `to_box` needs `edge_id`, `dataset` and `epoch` in the AAD (a server could swap boxes between edges). A removed target member can still open old boxes (same "protects only new data" property), a guest always sees a placeholder in V1, after a rotation the box under `SRK_e` stays readable through the backward chain.

## Moving an item between Spaces

- Moving an item between Spaces is a copy, not a rewrite: re-encrypt every cell under the target Space (same entity id, clocks kept), read back and verify on the target, then put the original in the source trash (30 days, never hard delete). Blobs are re-encrypted and uploaded. Idempotent job in a local `move_jobs` table. Guests and public links of the source become placeholders. Edges are re-sealed. A redirect tombstone (`moved_to`) lets members of both Spaces follow.

## Space delete, leave and removal

**Space delete, leave (product plus crypto)**

- Delete: owners only, typing the Space name. Signed log op `space_delete`, 30 day grace on the server (ciphertext, blobs, wraps, chain, log untouched, writes only by owners, no rotation needed on `space_restore`). With several owners one starts and any other owner can cancel. The server deletes ciphertext and wraps only after every member confirmed with `archived{dataset}` that a local archive exists, or the member was removed or deleted (never by time alone). An owner can force it after a warning "Y members have no copy yet". A device that returns after the purge gets `dataset-gone` and builds the archive from its local data before any wipe. Members see "Space deleted by X, copy in archive". On restore, held changes from the archive are replayed automatically (same clocks, idempotent). Cross Space edges become placeholders.
- Leave: log op `leave` signed by the member. Order on the device: push every unsent change first, then archive, then send the entry (offline: archive at once, entry after the flush). The server stops delivering ciphertext at once, rotation stays "pending" until an owner device is online. Own content stays in the Space, author "Former member (name)" (the display name is sealed under the SRK inside the `leave` entry), the author's sigchain stays resolvable. Overlay and reviews stay with the member (opaque rows, they reconnect on rejoin). The assignee is not rewritten (a non-active member shows as "unassigned" and returns on rejoin). Open comments stay. The sole owner cannot leave. New server codes `not-a-member` and `dataset-gone`; the generic 403 `forbidden` still means "session ended, the device keeps everything" (D110).
- Archive view: read only, export (Markdown and JSON), "keep as new Space" (fork into a new dataset), discard (delete the file, `PRAGMA secure_delete`). The archive is a separate SQLite file per Space and also holds held and rejected changes (`held_changes`).
- Removal by an owner (`remove` plus rotation): the device learns it by `not-a-member`, archives including rejected changes, and the Space shows "N changes were not applied". The Space does lose changes a removed member made offline and could not push (backdating makes a grace window unsafe); the member never loses them (archive). State this honestly.

## Owner transfer, several owners, owner start over

**Owner transfer and several owners**: two steps, both sign. A signs `role(B, owner)` as `offered` (B at least editor), B signs `accept_owner`, until then B has no owner rights. Optional `transfer_quota(B)` entry also confirmed by B. A can then demote self only if another owner is active. At most 5 owners (the server counts plaintext roles). An abort leaves the old state (an offer without acceptance is void). Last owner: leave, demote and account deletion are blocked ("appoint another owner first or delete the Space"), only for Spaces with other members; a private one person Space is deleted with the account. Account deletion routine: list Spaces where the account is the last owner with other members, per Space appoint an owner or delete the Space (with grace), then delete the personal dataset and memberships, the author's rows stay as "Former member". Blocked while a legacy share with an `awaiting-key` recipient exists.

- "Start over" of an owner: the dialog lists every Space with other members where the account is owner. With another owner: the old identity counts as lost, the other owner removes it (reason "identity lost") and re-invites the new identity. As sole owner: the Space is frozen (`owner-lost`, reading and writing continue, members cannot be changed, banner plus "save as my own Space" fork). The server must not delete the user row (`quota_account_id RESTRICT`): the reset tombstones the account (email and login removed, id stays, quota stays booked there).

- Owner removal only with 24 hours delay and a notice to all owners, any other owner can cancel (coup protection). Members keep local copies and "keep as new Space".

- Last owner and races: the server serializes by `prev_hash`, the client state machine rejects any entry that leads to zero owners.

- Owner undo tool: "revert changes by X since T". The server knows author and time in plaintext, the client decrypts the overwritten cells (kept 30 days) and writes them back with new clocks. This is the answer to destruction by a member (a malicious editor can destroy anything inside their rights).

## The owner as bottleneck

- The owner as bottleneck (invite approval, guest shares, label deletion, public link mirror): from the third member on, a hint "appoint a second owner"; silent push to wrap (needs the HPKE spike); `space_modules` add is class `space` (editor), remove stays `admin`; every waiting state names who can resolve it.

## Tables: overlay, comments, inbox, members

- Tables: `user_entity_state`, `user_space_state`, `user_module_state`, `inbox_read`, `user_card_state` (V2) are overlay in the personal dataset (only the account writes), written through a registry projection (the entity fields `pinned`, `hidden` stay and are projected), no own commands. `comments` (id, entity_id scope, block_id, parent_id, author_account, body, created_at, edited_at, resolved_at, resolved_by, deleted_at): class `comment`, in the Space dataset (guests in the item domain), create by owner, editor, commenter, edit and delete only by the author, owner moderates (client rule), `author_account` immutable, soft delete; exposed as a child collection of the page types through the generic CLI. `inbox_entries` is local, read only in the CLI (`list`, `get`, `readOnly` in `describe`). `members` (account_id, display_name, color, avatar, joined_at) per Space, written by the member for their own row. `member_roles` is local, derived from the signed log, never a cell, read only.

## Rule shares (V2)

**Rule shares (V2)**: any online owner device writes grants; with none online the set stays frozen ("as of ..." shown to recipients too). Grant id `H(rule_id, item_id)`, add wins with clocks. Time windows use `cutoff = start of the current UTC day minus N days` against `created_at` or `updated_at` (all UTC RFC 3339), so the set changes at most once per UTC day. Removal is `pending_remove(item, at)`, confirmed only by an evaluation at least 24 hours later on a fully synced device, cancelled if the rule matches again. After confirmation the recipient keeps a detached read only copy (archive type "removed from share") until discarded. An evaluation that removes or adds more than 20 percent or more than 25 items (at least 3) needs explicit owner confirmation (inbox entry); adding counts too because a mass label action would otherwise publish unnoticed. Roles viewer or commenter only, one Space only.

## Screens and core states

**Screens and core states** (no mockups)

| Screen              | Core states                                                                                                                       |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Members and roles   | empty (only me), rotation pending, owner offline, waiting for approval, key missing, frozen (`owner-lost`)                        |
| Invite dialog       | account exists, no account (link), limit 10 reached, offline (queued), email unconfirmed                                          |
| Join view (invitee) | waiting for owner, reads at once, writes after approval, link expired, wrong address                                              |
| Leave and remove    | consequences dialog, unsent changes are sent first, offline, last owner (blocked)                                                 |
| Archive view        | empty, one Space, Space deleted (restore only for owners), changes not applied, fork, discard                                     |
| Quarantine view     | empty, `unknown` (update), `decrypt` (key missing), `role`, `scope`, after owner adoption                                         |
| Notification center | empty, catch up after offline, muted per Space, push off, entry cannot be decrypted                                               |
| Public link dialog  | not published, published ("N changes since"), live badge, revoked, expired, owners only                                           |
| Recovery key setup  | 24 words, confirm by re-entering, 3 month reminder, "only 1 device", passkey as extra, "start over" (hard confirmation by typing) |
| Device status       | sync (tombstones, held changes), storage ("files on demand"), device list (50), stolen device (stages 1 and 2)                    |
| Space settings      | delete (grace text), owner transfer (offer open), quota (full), rule shares (as of ..., confirmation needed)                      |
