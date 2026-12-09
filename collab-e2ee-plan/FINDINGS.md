# Findings: security and logic review of the plan (2026-12-09)

Each finding has the problem, the fix chosen and the plan files or phases it changes. Nothing here is decided until the owner agrees; once agreed, fold the fix into the topic file and delete the finding.

## Critical

### 1. Any member with write access can replace any cell on the server

Problem: the server stores the latest cell per `(rid, fid)` and only checks class against role. It cannot see which table a `rid` belongs to. A viewer (`self`), commenter (`comment`) or editor (tombstone with `structure`) can push a higher clock for any `(rid, fid)`. Receivers quarantine it, but the server copy is already replaced: new devices and joiners only get the hostile cell, the real value is gone after 30 days. Tombstones have no `ct`, so receivers cannot recompute `rid` at all. "Only the author edits a comment" is a client rule the server never sees.

Fix:

- The server binds on the first accepted write: `(rid, fid) → class` and, for classes `comment` and `self`, `rid → author_account`. Later upserts with another class are refused (`class-mismatch`). Upserts to a bound `comment` or `self` rid from another account are refused, except from owners (moderation).
- An editor tombstone is accepted only if every bound class of that `rid` is `structure`.
- A tombstone carries `ct = AEAD({table, pk})` so receivers recompute `rid` like for upserts.
- An owner can release a binding (class `admin`), for the rare case a member claimed a deterministic `rid` first (profile row, conflict row).

Where: `02` (envelope, tombstone), `03` (classes, server checks), P2, P4.

### 2. Auto approval by verified email lets the server add itself

Problem: the server verifies emails and runs the key directory. In the E2EE threat model the server is the attacker. It can create an account with the invited address, an owner device wraps the SRK automatically, the Space is readable. Fingerprint comparison is optional, so the append only directory never gets checked.

Fix:

- Auto approval needs both: the invitee proves `S` from a link the owner device handed out itself (share sheet or copy, see 3), and the email matches.
- Invites by username or by a mail the server sent are always approved by hand on an owner device, showing email and fingerprint (one tap).
- The threat model names it: "A link you send yourself is safe against the server. An invite the server delivers needs your approval."

Where: `01` (decisions), `05` (invites), `06` (replaced identity rules stay), P6.

### 3. The invite secret may pass through the server's own mail

Problem: if the server (Resend) sends `/i/<iid>#S`, the server knows `S`. With instant access, `S` opens the pre-wrapped Space key.

Fix: the server never sends a fragment. A mail from the server contains only `/i/<iid>` and leads to the manual approval path (2). Links with `S`, and every instant access link, leave the owner device through the share sheet or copy only. The static `/i/` page loads no third party script and sets a strict CSP.

Where: `05` (invites), `07` (Files row), web `/i/` page.

### 4. ARK wraps are not authenticated

Problem: HPKE base mode lets anyone wrap a key to a device. The SRK is protected by `kcv` in the signed log, the ARK is not: pairing and stage 2 ("offline devices follow automatically by opening the ARK' wrap") accept any wrap. The server can hand a device its own ARK', the device then encrypts everything under the server's key.

Fix: every ARK wrap is part of a sigchain entry signed by a valid `manage` device or the recovery root. The entry carries `kcv_ark = HMAC(ARK, "kcv" || account || ark_generation)[0:16]`. A device accepts an ARK only if a valid entry carries a matching `kcv_ark`. Same for the notification keypair and the passkey PRF wrap.

Where: `02` (hierarchy), `06` (stage 2), `08` (pairing), P1 (freeze format), P3.

### 5. A password reset must never wipe a device (server side solved, app side open)

Problem: `revokeSessionsOnPasswordReset: true` (`apps/server/src/auth/auth.ts:176`) used to give every device a 401, and `signedOutByServer` (`packages/shared/src/sync/runtime.ts:1211`) wipes the local data without a backup, unsent edits included. With E2EE, whoever controls the mailbox could wipe data and keys on every device.

Status: the server part is done on `t3/e2ee-implementation`. `apps/server/drizzle/0008_signed_out_sessions.sql` records every ended session (trigger on `auth_session`, password reset included) and answers 403 `lockedOut` (the device keeps everything); 401 only for a sign out from the device list. Tests: `apps/server/test/signed-out.test.ts` ("keeps its data after a password reset, and can still be signed out", "is never answered 401 on any route").

Still open (2.0.0): no server answer may ever delete local data in the E2EE apps. Any end of session, 401 included, moves the database into an archive instead of `wipe()`.

Where: `06` (D110 section), `10` item 3, P5.

## High

### 6. Device scope `data` is not enforced by cryptography

Problem: pairing wraps the ARK to the device. The ARK opens the identity, including its Ed25519 key. A `data` device can sign sigchain entries, give itself `manage` and pair more devices.

Fix: `data` devices never get the ARK. They get the personal dataset key and the SRKs of their Spaces, wrapped to the device key and signed by the approving `manage` device. On each rotation the member's own `manage` device re-wraps the new SRK to its `data` devices after its `key-ack`. Receivers accept cells from `data` devices and reject log and sigchain entries from them. `pair approve` needs `manage`.

Where: `08` (pairing, scopes), `02` (hierarchy), P3.

### 7. TTY confirmation does not stop agents

Problem: agents often run inside a pty. With `script` or `expect` they get `/dev/tty` and type the Space name. They can also write to `nookly.db` with `sqlite3` (dirty rows, outbox rows), and the app signs and pushes them.

Fix:

- Destructive operations from the CLI on a machine with the app always need an approval in the app UI; the TTY path stays only for headless `manage` devices.
- Log, grant and rotation entries are signed inside the Rust core at the moment of confirmation. The outbox only stores signed entries; the app never signs an unsigned outbox row.
- Cell writes through the database cannot be stopped. Document it in `nookly cli --help`; trash, 28 days of overwritten ciphertext and the owner undo tool are the answer.

Where: `08` (agents and safety), P6.

### 8. A Space purge can lose files the device never downloaded

Problem: `archive_root` covers cells, not blobs. A phone with files on demand or evicted files sends `archived`, the server purges, the files are gone. On removal the server blocks pulls at once, so a removed member loses every file not yet downloaded, against "never lost for the member".

Fix:

- `archived` is sent only after every blob referenced by the archive is downloaded and its hash checked. `archive_root` also covers the sorted blob ids. Without enough storage the device sends `archived_partial{missing}`; the server keeps those blobs until the member finishes or an owner forces the purge.
- A removed member keeps a 7 day read access to blobs that existed before the `remove` `log_seq` (they already hold the keys, so nothing new is revealed). Then the archive is complete.

Where: `02` (hardening, `archived`), `03` (device storage), `05` (delete, removal).

### 9. Cloning statuses and recipe tags gives every device different ids

Problem: step 0c runs as a local migration on every device with new random ids (v4). The mapping table is idempotent only locally. Two devices produce two clone sets, sync merges them into duplicates and tasks point at different ids.

Fix: deterministic ids, `UUIDv5(namespace "nookly/space-clone/v1", space_id || old_id)`, also for mapping rows. Every device produces identical rows and the same task pointers, sync converges. Test: two databases migrate separately, then sync, then the row counts match.

Where: `07` step 0c (being built now on `t3/e2ee-implementation`).

### 10. Overlay dual write leaks into shared Spaces

Problem: step 0a keeps `pinned` and `hidden_at` equal in the entity columns and the overlay, both ways, by triggers. In a shared Space the entity columns are shared: my pins overwrite everyone's, and a member's pin arriving by sync flows into my overlay.

Fix: the dual write only exists for old 1.x clients, which cannot sync an account after `closing`. The 2.0.0 migration drops the triggers (columns stay). Adding a second member to a dataset needs a client without the triggers (schema version check), so a shared Space never meets them.

Where: `07` step 0a (being built now), P5.

### 11. `scope_id` exposes entity ids in plaintext

Problem: `scope_id` is the entity uuid in the AAD, which the server reads. It contradicts "record ids are hidden": the server groups cells per item, sees activity per item and follows an item across a move (same id in both datasets).

Fix: `scope_id = HMAC(K_index, "scope" || entity_id)[0:16]`, empty for Space tables. A guest gets the `scope_id` value in the grant. A move gives a new `scope_id` under the target's `K_index`.

Where: `02` (envelope, key domains), P1.

### 12. A joiner has no trust anchor

Problem: `add_member` carries the log head, but the joiner does not know who the real owner is. The server can show a fake Space with its own owner identity.

Fix: the invite fragment carries `S`, the dataset id, the inviting owner's identity fingerprint and the log head hash. The joiner verifies the log from its first entry and requires the inviter to be an owner in it. Without a link (manual approval) the app shows the inviter's fingerprint at join and pins it.

Where: `05` (invites), `02` (hardening), P6.

### 13. Demoting an owner skips the 24 hour delay

Problem: only removing an owner is delayed. `role(B, editor)` takes owner rights away at once.

Fix: every log entry that takes owner rights from someone else (remove, demote) is `pending` for 24 hours from its server sequence, any other owner can cancel. Demoting yourself stays immediate while at least one owner remains.

Where: `05` (owner transfer), log state machine, P6.

### 14. Reclaim contradicts the append only sigchain

Problem: "the server restores the old dataset and discards the new chain". Other clients pinned the new head and never accept a shorter chain, so a reclaim looks like an attack, or pinning needs an exception that attackers could use.

Fix: nothing is discarded. "Start over" is an appended entry (new root, marked "not signed by an old key"). `reclaim` is a later entry signed by the old recovery root or an old, not revoked device, with `void_from: <seq>`. Clients treat keys introduced after `void_from` as revoked.

Where: `06` (reclaim), `02` (key directory), P3.

### 15. Key renewal after theft looks like "start over"

Problem: stage 2 rotates the identity and the fingerprint changes, exactly like "start over". Co owners get the same warning for both and learn to click it away. "Recovery root beats the thief" is not defined either.

Fix:

- An identity rotation is signed by the old identity and the recovery root. Clients show "X renewed their keys" as information, owner devices re-wrap automatically. Only an entry without an old signature ("start over") shows "verify in person" and disables auto approval.
- A `revoke(D)` signed by the recovery root carries `trusted_until: <seq>`. Every entry D signed after it is void, and every device D added after it is revoked with it.

Where: `06` (stolen device, start over), `02`, P3.

### 16. A stolen device can reclaim

Problem: if the user lost the recovery key and the only device was stolen, "start over" is the only way out, and the thief can undo it for 28 days with the stolen device.

Fix: revoked devices can never reclaim. A reclaim by a device is announced at once (push to the new identity's devices, mail to the account address) and archives the new identity's data before anything changes (as planned). The remaining risk goes into the threat model: "If someone holds one of your devices and you have no recovery key, they can undo a start over within 28 days."

Where: `06`.

## Medium

### 17. Push payload over the APNs and FCM limit

Problem: a mailbox entry may be 4 KiB. Base64 (+33 percent) plus the `aps` dictionary is over 4096 bytes.

Fix: an entry up to 2 KiB ciphertext is pushed inline. A larger one is pushed as its id only and the extension fetches it (network is allowed within the 30 s).

Where: `02` (limits), `05` (notifications), P9.

### 18. Where push content comes from is undefined

Problem: "full context", "the extension only decrypts" and "rendered from type plus ids" do not fit together. The title must come from somewhere.

Fix: the sender seals a small render context into the entry (item title, Space name, actor name). The device renders it with a fixed template per event type; the sender never sends a sentence. The extension never opens the database.

Where: `05` (notifications), P9.

### 19. Conflict row ids collide

Problem: for Space tables `fid` is the same for every row. Two rows written in one transaction with the same clock get the same id `H(fid, losing_clock)`, one conflict overwrites the other.

Fix: `H("conflict" || rid || fid || losing_clock)`.

Where: `04` (conflict rows).

### 20. `kd` does not fit its size

Problem: `kd` is up to 16 B, but `s:<share_id>` and `x:<hash16>` need 18 B.

Fix: binary `kd`: 1 tag byte (0 `space`, 1 share, 2 several shares) plus 16 B id or hash, at most 17 B. Fix it before P1 freezes the envelope.

Where: `02` (envelope).

### 21. The clock suffix is not tied to the signer

Problem: a member can put another device's id into the clock suffix and win ties or fake attribution. A strict check would break the migration, which writes unchanged clocks with suffixes of the user's other (pre E2EE) devices.

Fix: the device in the clock suffix must belong to the signer's account in the sigchain. The migration registers every legacy device id of the account as a `legacy_device` entry (no keys, cannot sign).

Where: `02` (envelope checks), `07` (P5), P1.

### 22. Unsigned server stamp used as author

Problem: `author_account` is stamped by the server and unsigned, but presence, the undo tool and class `self` rely on it.

Fix: receivers derive the author from `device_id` and the sigchain. A mismatch with the stamp is quarantine `scope`. For `self`, the decrypted `pk` must equal the signer's account. The server keeps using its stamp for its own ACL only.

Where: `02`, `03` (`self`), `05` (presence, undo tool).

### 23. Instant access links after a rotation

Problem: the link holds the SRK of its epoch, and the backward chain only goes from new to old, so the joiner cannot read current data. A removal with rotation does not void open instant links either.

Fix: every rotation voids the pre-wrapped key of open instant access invites. The link keeps working as a normal invite (proves `S`, waits for an owner device), which re-wraps on approval.

Where: `05` (invites), `02` (rotation).

### 24. Account deletion cannot remove memberships

Problem: the server cannot write signed log entries, so the membership stays in the log, no rotation happens, and the deleted account's devices keep the SRK.

Fix: the server ends the account's ACL at once and posts an `account_deleted` notice. The next online owner device signs `remove(reason: account deleted)` plus the rotation without asking. A reclaim within 28 days needs an owner to approve rejoining ("X restored their account").

Where: `03` (account deletion), `05`, `06` (reclaim).

### 25. `archive_root` never matches

Problem: the server inventory contains cells the device holds only as markers (quarantine, parked `key`). The hashes differ and the purge waits until an owner forces it.

Fix: when archiving, the device fetches and stores the raw envelope of every quarantined and parked cell (the server deletes them after the purge anyway). `archive_root` covers applied cells plus these envelopes, compared with the server inventory at the `space_delete` `log_seq`.

Where: `02` (hardening), `04` (quarantine), `05`.

## Contradictions inside the plan

| #   | Contradiction                                                                                                                                                                                      | Fix                                                                                                                                                                                                                                                                                                                                                                           |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 26  | Parking limit: `02` "holds the cursor", `04` "move the cursor on"                                                                                                                                  | Cursor always moves on. Above the limit new parked cells keep only a marker (envelope stays on the server, fetched again).                                                                                                                                                                                                                                                    |
| 27  | `decrypt` in `04` includes "key or epoch missing", which is `key`                                                                                                                                  | `key` = wrap or epoch missing (retry on a new wrap). `decrypt` = key known, but tag, `kcv` or rekey check fails.                                                                                                                                                                                                                                                              |
| 28  | Retention: reclaim 28 days, account soft delete 30, overwritten ciphertext 30; `owner-lost` at once (`05`), after 30 days (`06`), 180 days (`10`)                                                  | All server retention of deleted or overwritten data is 28 days (matches the bucket rule and the legal text). Old epochs accepted 30 days stays (protocol, not retention). State machine: start over → `reclaimable` (28 days, member changes blocked, reading and writing go on) → `owner-lost` (until reclaim or fork). Drop the 180 days unless the owner says what it was. |
| 29  | `07` still says "start over with wait" (P6), "14 day wait" (top risks, not to cut), P7 before P10, release B "shares as guests", backups 30 days (line 103), while README calls the folder current | Rewrite those lines in `07` now; P0 is already being built from this folder.                                                                                                                                                                                                                                                                                                  |
| 30  | Moving blobs: `02` server side copy, `05` re-encrypt and upload                                                                                                                                    | Server side ciphertext copy, the blob key travels in the re-encrypted row (cheap on phones; "protects new data only" covers the old key). Update `05`.                                                                                                                                                                                                                        |
| 31  | Recovery confirmation: three words (`07`) or every word (`01`)                                                                                                                                     | Three random positions plus a test decrypt, and the 3 month check. Update `01`.                                                                                                                                                                                                                                                                                               |
| 32  | Device limit 10 (`02`) or 50                                                                                                                                                                       | 50. Update `02`.                                                                                                                                                                                                                                                                                                                                                              |
| 33  | Secrets "never in the environment", but `NOOKLY_DEVICE_PASSPHRASE`                                                                                                                                 | `NOOKLY_DEVICE_PASSPHRASE_FILE` (path), no value in the environment.                                                                                                                                                                                                                                                                                                          |
| 34  | The `sig` row of the envelope table is broken (the `\|\|` split the table), the concatenation has no length framing                                                                                | `sig = Ed25519("nookly/cell/v1" \|\| u32be(len(aad)) \|\| aad \|\| nonce \|\| SHA-256(ct))`, `aad` is the deterministic CBOR of the AAD fields. Escape the pipes in the table.                                                                                                                                                                                                |
| 35  | P2 lists "ciphertext quota", quota arrives with release B                                                                                                                                          | P2 only counts bytes per dataset and account; enforcement from B.                                                                                                                                                                                                                                                                                                             |

## Owner request (2026-12-09)

### 36. Recovery key as English words, about 10 instead of 24

Request: the recovery key is a sequence of English words, not a string of characters; about 10 words.

Fix: 12 words from the BIP39 English list (2,048 words).

- 12 words carry 128 bits plus a 4 bit checksum. 128 bits is the level the rest of the suite has (XChaCha20, X25519), so a server holding the wrapped ARK cannot guess it offline, and no slow password hash is needed. 10 BIP39 words would only be 110 bits; 10 words from a bigger list (EFF, 7,776 words, 129 bits) have no checksum and no unique prefixes. The current 24 words (256 bits) add nothing a person notices except more to write down.
- The checksum finds a typo before any server call; every word is unique in its first 4 letters, so typing 4 letters completes it.
- Shown as 12 numbered lowercase words in 3 rows of 4, entered with autocomplete from the list. Confirmation stays three random positions plus a test decrypt (see 31).
- `HKDF(entropy, "nookly/recovery/wrap")` wraps the ARK, `HKDF(entropy, "nookly/recovery/root")` is the sigchain recovery root (separate labels).
- Replaces "24 words" in `01`, `02`, `05` (screens), `06`; P1 freezes it.

## Question from the owner (2026-12-09)

### 39. Would MLS (RFC 9420) be the right algorithm? Not for V1, but run a spike

Verdict: keep the own design (HPKE wraps per member identity, signed membership log, backward chain) for V1. MLS does not fit the data model:

- TreeKEM wins for large groups; Nookly has 2 to 10 members and at most 10 wraps.
- MLS gives forward secrecy by deleting old epoch keys. Nookly wants the opposite (new members read everything, old cells stay readable), so the backward chain stays and MLS would only deliver `SRK_e` through its exporter secret.
- One leaf per device means every device change (up to 50 per account) is a group commit. The plan wraps per identity so this never touches the Space. One leaf per account loses that advantage.
- Owner only changes, the 24 hour delay and the roles would still be our own layer on top. Key domains for guests have no MLS counterpart.
- Result: MLS plus our own layer, more complexity, not less.

What to take from MLS now (cheap, no new dependency): epoch confirmation (`kcv`, already planned), a transcript hash over the membership log (`prev_hash` and `log_hash`, already planned), signed KeyPackage like prekeys for invites and an external commit like join by link (see 12). Keep `suite` and `v` open so an MLS suite can be added later (post quantum hybrid, teams).

Keep the external protocol review before P6: it is what MLS's formal analysis would otherwise replace.

Spike 7 (optional, after the six): OpenMLS or `mls-rs` in the Expo build for iOS, Android and desktop. Measure build effort, binary size, 50 leaves, epoch retention for offline devices, and whether the exporter secret can carry `SRK_e` with our backward chain. Result decides if MLS becomes the route for teams or a post quantum suite. Alternative to look at in the same spike: Keyhive and Beelay (Ink & Switch, local first group keys with CRDTs, still research).

Where: `02` (hierarchy, agility), `10` (spikes).

## Outside security

### 37. Small business VAT limits

Problem: `09` names 20,000 EUR. Since 2025 the limit is 25,000 EUR in the previous year and 100,000 EUR in the current one. B2C digital services to other EU countries are taxed in the customer's country once those sales pass 10,000 EUR a year, where the German exemption does not apply.

Fix: the tax advisor confirms, `09` gets the numbers; above 10,000 EUR of EU sales, OSS registration and Stripe Tax.

### 38. iOS subscriptions only through Stripe

Problem: selling storage inside the iOS app falls under App Store rule 3.1.1 (in app purchase). The plan names only Stripe.

Fix: StoreKit subscriptions in the iOS app, Stripe on desktop and web, the server merges both into one account entitlement. Decide before the billing work starts.
