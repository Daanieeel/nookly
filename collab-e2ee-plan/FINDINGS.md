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

## Answers to the threat model gaps (2026-12-09)

Answers to the 22 gaps in `docs/development/e2ee-threat-model.md`, numbered T1 to T22 like the implementation thread's list. Items marked "Owner decides" carry a recommendation and a safe interim.

### T1. Binding griefing

Decision: yes to both questions.

- Row families per `rid` on the server: `content`, `structure`, `space` and `admin` may mix; `comment`, `self` and `overlay` each only with themselves. A `rid` bound to one family refuses writes of another family on any `fid`.
- `comment` and `self` bind the `rid` to the author on first write. Comment ids are random v4, so nobody can pre-empt one. `self` rows are not first write wins: the cell carries the author's account id as plaintext `scope_id`, the server requires `scope_id == author_account`, receivers require the decrypted `pk == signer`. That ends pre-empting someone's profile row.
- For the editor family the first write binds `(rid, fid) → class`. An editor writing a wrong class into a field nobody wrote yet stays inside editor rights (an editor can also blank the field). Receivers quarantine it (`role`), the server keeps the previous ciphertext 28 days, an owner releases the binding (`admin`), the undo tool restores. Accepted residual.

### T2. Clock bombs

Decision: yes. Receivers hold a cell whose clock is more than 1 hour (shared) or 1 day (personal) ahead of their own time under a new quarantine reason `clock`. It is retried as time passes and never merged into the local hybrid clock (otherwise one cell drags every honest clock into the future). More than 24 hours ahead it stays `clock` until an owner adopts it (re-signs the same value with the current clock, same path as `role`). The server keeps its 15 minute limit; receivers are looser so honest skew does not hold cells.

### T3. Omission and rollback

Owner decides. Recommendation: accept omission of single cells in V1 (a malicious server can deny service, not forge), and add rollback and split view detection with signed checkpoints, no envelope change. Each device writes at most hourly a class `self` cell `{seq, h_seq, log_head}`, `rid = HMAC(K_index, "checkpoint" | device_id)`. Clients keep their own `h_n` chain and compare it with every member's checkpoint at the same `seq`; a mismatch is a fork alarm (T4). A new device takes its starting chain value from the newest checkpoint of an owner device (the server compacts, so the chain cannot be rebuilt from scratch) and verifies forward. Interim: do not build it, nothing in the formats blocks it.

### T4. Fork handling

Decision: new quarantine reason `fork`. On an unknown `log_hash` or a second entry at a pinned `seq`:

- keep the last verified head, ignore the other branch;
- freeze membership operations (invite, approve, wrap, rotate, role change);
- show a persistent banner "The server shows different histories, compare the head code with the other members";
- cell sync and local writes continue (nothing is lost, writes queue);
- keep both conflicting signed entries as evidence (self verifying), send them to the other members' mailbox and show them to owners;
- the user cannot discard a `fork` marker until an owner resolves it.
  Members shows a head code (16 hex digits in groups of four) for comparing in person.

### T5. Unsigned server time

Decision: no security decision uses `received_at`.

- The 24 hour owner removal and demotion window counts on each owner device from the time it first saw the pending entry (local monotonic clock). A server can delay it, never shorten it. The entry also carries the signer's signed time for display, checked within 1 hour of first seen.
- The 30 day old epoch window is a server write policy for honest operation. Receivers decide by signature, membership at the cell's `log_seq` and T6.
- "Stricter of arrival time and `log_seq`" in `04` becomes `log_seq` plus T6. Quarantine timers use the local clock.
- `received_at` stays for retention, quota and display.

### T6. Backdating with a colluding server

Decision: the receiver processes the membership log before the cells of the same pull. Cells of a removed signer that sit after the `remove` in server order, or that arrive after the receiver already saw the `remove`, are quarantined `role` ("late change from a removed member"), an owner can adopt them. Cells before it apply under the normal `log_seq` rule. Residual (the owner should acknowledge it in the threat model): a device that reads the removal and the cells in one pull trusts server order. Needs a malicious server plus a removed member, and is bounded by one field level overwrite and the undo tool.

### T7. Fake `account_deleted`

Decision: account deletion and "start over" first write a sigchain entry `account_closed` signed by a device of the account or the recovery root. Owner devices remove and rotate automatically only after verifying that signature. A server only notice (deletion by operator or support) becomes an owner confirmation in the inbox, never automatic.

### T8. Pairing substitution

Decision: the new device's key must be authenticated by one of two ways: (a) a QR scan or a long code (128 bits) carrying `H(device_pubkey)`; (b) a typed short code through a PAKE (CPace) with the code as password, 5 wrong tries kill the request. A relayed key plus a typed number is not allowed (a 6 digit hash can be ground offline in under a second). The approving device also shows name, platform and the security number and needs an explicit tap. `pair approve` in the CLI uses the same PAKE. ARK wraps go only to a key authenticated this way (finding 6: `data` devices never get the ARK).

### T9. Plaintext downgrade

Decision: confirmed. State `on` is monotonic: stored locally, in the signed sigchain (`e2ee_on` entry) and on the server. A client in `on` never pushes plaintext, whatever `capabilities` says. A missing capability while the sigchain says `on` means refuse to sync and show "server downgrade". `REQUIRE_E2EE` off only lets accounts that never migrated stay plaintext. 2.x clients drop the plaintext writer once the gate is passed. Residual: a brand new device against a lying server that hides the sigchain; migrated accounts always ask for approval or the recovery key at sign in, so a missing prompt is the signal (the app says so).

### T10. Device against device

Owner decides. Recommendation:

- Signing with a `manage` device key needs OS user presence (biometric or device passcode: Keychain `userPresence`, Windows Hello, Secret Service unlock for the CLI) for every destructive operation.
- Revoking a manage device stays immediate (a stolen laptop must be revocable at once).
- The recovery root with `trusted_until` (F15, T11) undoes what a thief did with an unlocked device.
- Every revoke and scope change notifies all devices (mailbox event) and the account's mail address.
  No third device and no delay: both would either block a legitimate revoke or be cancellable by the thief's own device.

### T11. `trusted_until` for cells

Decision: `revoke(D, trusted_until_clock)` is signed by the recovery root and the cut is a clock value in the cell clock format. Receivers void cells of `D` with a clock at or above it; older cells stay. Void cells go to quarantine `revoked` (not discarded): the user can adopt them with a trusted device, which re-signs the same value with a new clock (same path as `role`). Devices that `D` added after the cut are revoked with it. A thief can backdate below the cut; the effect is a field value that loses against any later honest write. Accepted, the undo tool covers the rest.

### T12. `K_index` never rotates

Decision: accept in V1. Content stays unreadable; the leak is linking ids across cells and tables for a removed member who also gets server access. Rotating it re-ids every cell (`rid` is the primary identity), so it is the same machinery as strict removal, V2 only. The threat model says so.

### T13. `log_hash` length

Decision: 16 bytes. The birthday bound moves from 2^32 to 2^64. Cost is 8 bytes per cell (about 3 percent of the 250 byte overhead). Freeze it in P1.

### T14. Plaintext in device backups

Owner decides. Interim (safe for data): do not exclude anything, state in the privacy text and the threat model that device cloud backups are outside E2EE ("as private as your backup provider"; Apple Advanced Data Protection makes them end to end). Recommendation:

- iPhone and Android: exclude `nookly.db` (it is a replica, the server holds the copy, the recovery key restores it; only unsent edits would be lost);
- encrypt the locked archive under `HKDF(ARK, "archive")` first (it is the sole copy), then let it be backed up;
- desktop: no exclusion (Time Machine is the user's own safety net).
  Do not ship the exclusion before the archive encryption exists. `04`'s reliance on an iCloud restore changes accordingly.

### T15. Device certificate fields

Decision: plaintext (server and members need them): device id, public keys, platform as a coarse class (ios, android, mac, windows, linux, cli), scope, `not_after`, created. Sealed under `HKDF(ARK, "device-name")`: the name (manage devices read it, a `data` device only its own). The default name is neutral (model, never the person's name) with a hint in the rename field. The `device_name` the server stores for sessions today stays plaintext until P3 replaces the device list; use the same neutral default now.

### T16. Notification authenticity

Decision: pin. After every sync the app writes `(account, device public keys, scope)` of all members into the shared keychain access group. The extension verifies the sender's signature inside the sealed entry (Ed25519, cheap in 24 MB) and the binding to `(recipient key, dataset, entry id)`. Unknown sender or failed check renders only "New activity in Nookly", no content. Replays are deduped by entry id.

### T17. Replacing a leaked recovery key

Decision: "Replace recovery key" is new words W' plus a stage 2 re-key (ARK' wrapped under W' only) plus `root_rotate(R → R')`. The rotation needs both signatures, the old root and a current `manage` device, so a leaker with only the words cannot rotate and cannot race. Two rotations at the same sigchain seq are a fork (T4). The old recovery wrap is deleted. Until the user rotates, a leaker with only the words can still revoke devices or "start over": recovery root actions are announced by push and mail to all devices and carry the 28 day `reclaim`. The app offers "replace your recovery key" in Settings and after every use of it.

### T18. Suite per epoch

Decision: recorded in the signed membership log. `create` and `rotate` entries carry `suite`. A cell's `suite` must equal the suite of its `epoch` from the log, otherwise `scope`. Suite ids never decrease (the log state machine rejects a rotate to a lower id: downgrade protection). Sigchain entries carry their own `suite` the same way.

### T19. Formats outside the cell

Decision: freeze in P1, each with its own signature domain string and `v`, `suite`, `dataset` in AAD or header.

- Blob chunks: libsodium `crypto_secretstream_xchacha20poly1305` (ordering and truncation are covered by the stream and its FINAL tag), header data `dataset | blob_id | chunk_size`, 1 MiB chunks. The encrypted referencing row holds blob key, total size and SHA-256 of the plaintext, checked after download.
- Yjs updates: the cell envelope with `op = 4 (yjs_update)`, `scope_id` = document, `rid = HMAC(K_idx_item, "yjs" | update_id)`. Merges are idempotent, no order needed.
- Snapshots: envelope `op = 5`, signed, plaintext `{state_vector, content_hash}`. It counts only after a second device applied it, compared its own merged `content_hash` (hash over the materialized rows of that document) and wrote a signed `snapshot-ack {snapshot_id, content_hash}`. A mismatch leaves the snapshot unused, keeps the updates and hints the owner.
- Awareness: AEAD under `HKDF(item_key, "awareness", epoch)`, AAD `dataset | scope | device_id | counter`, signed, `counter` monotonic per connection, 2 KiB.
- Mailbox entries: HPKE sealed to the recipient's notification key; the plaintext carries the sender device's signature over `(recipient_pubkey, dataset, entry_id, type, payload hash)` (the T16 check).

### T20. Passkey

Decision: login only in release A (WebAuthn sign in and second factor). PRF wrapping of the ARK is V1.x: opt in, labeled as trusting the passkey provider, an extra wrap beside the recovery key, never a replacement. Removing it means deleting the wrap and a stage 2 re-key. W3 does not apply in A.

### T21. Public links

Decision: `05` wins. The published copy is encrypted under a random link key that sits only in the fragment; the server holds ciphertext. `09`'s "plaintext on purpose" is wrong and gets reworded to "anyone with the link can read it, the server cannot". Abuse reports carry the link key (the reporter hands it over).

### T22. `unknown` against `scope`

Decision: the signed membership log is the version authority, never the sync server. `create` and `rotate` entries carry the highest `v`, suite and `rules_version` allowed in the dataset (owner signed). A cell above that is hostile (`scope`). A cell within it that this client cannot read (newer table, class or `v`) is `unknown`: parked, never discardable by the user, retried after updates. Remove "hostile if the client is current". A hostile member flooding `unknown` cells is limited by the per author byte budget and marker compaction.

## Review of envelope v1 (2026-12-09)

Review of `docs/development/envelope-v1.md` and `crates/nookly-crypto` at commit 4b9d47e0. E1 to E12 answer the 12 open questions of the spec (same numbers), R1 to R3 are findings of the review itself. Verdict: freeze after the two byte changes below.

### Byte changes before the freeze

1. **R1, genesis flag `signed_by_old_key` (sigchain body key 4).** Remove it. The flag is read from the entry itself (`sigchain.rs:645`, `start_over = !signed_by_old_key`), so whoever builds a new chain sets it to 1 and hides "X started over, verify in person". A start over has no older key to sign it (that is the case it exists for), so the flag cannot be verified either. `is_start_over()` becomes a client side fact: the client pinned a genesis hash for that account id earlier and now sees a different genesis (a fork at seq 0). No pin means first contact. Decision 14 and `06` change accordingly.
2. **E6, snapshot (op 5) plaintext.** Key 4 `state` becomes "inline `state` (at most 512 KiB) or a pointer `{5 blob_id, 6 blob_key, 7 size}`", exactly one of them. The snapshot then reuses the blob stream (chunked, resumable), no larger cell limit. The `content_hash` and the second device ack stay the same.

Everything else below changes behavior or validation, not bytes.

### E1. Blob stream: keep the own construction

Keep. It is the STREAM construction (nonce = random prefix, counter, final flag), proven, and the key is random per blob, so a nonce never repeats under one key. It avoids a libsodium binding on the phone. Add the canonical rules: every non last chunk is exactly `chunk_size` bytes; the last chunk is empty only for an empty blob; the opener rejects a stream whose last chunk is empty after other chunks (otherwise one plaintext has two valid streams). A re-upload or re-encryption always takes a new blob key. T19 is amended: not libsodium `secretstream`.

### E2. Panic safety: unwind everywhere untrusted bytes are parsed

`panic = "abort"` in `apps/desktop/src-tauri/Cargo.toml:229` means one cell that panics kills the app on every start (a poison cell is a permanent denial of service). Set unwinding for the desktop release profile and the phone module, so the per cell catch works. Add a crash guard: the engine records "opening batch (dataset, range)" before a batch; after a crash at start it opens that range cell by cell with the same guard and parks a cell that crashes as `unknown`.

### E3. Reasons from unsigned data

Verify first. Move `ForeignClock` and `LegacySigner` after the signature (the signer is known). Keep `UnknownSigner` before it (nothing to verify with; park as `key`). `WrongDataset` stays early (cheap) but its result is marked unattributed. Add an `attributed: bool` to the result: true only when the signature verified and the dataset matched. Counts per author and "report to owner" use only attributed results, so a server editing headers can never blame an honest member. Vectors change reasons, not bytes.

### E4. Log and sigchain permissions: in the crate

In the crate, as part of `LogState`, a pure state machine: `apply(entry, now_ms)`, `now` from the caller, never a server value. TypeScript and the phone only call it, so there is one implementation. Rules:

- `create`: seq 0, signer is the subject.
- `add`: an owner signs; the new role is never owner (owners arrive only through `transfer`); at most 10 members; the subject is not a member.
- `remove`: an owner signs, subject not self (use `leave`). Removing a non owner is immediate. Removing an owner is pending.
- `leave`: the subject signs; refused for the last owner.
- `role`: an owner signs; never to owner. Demoting an owner is pending, except a self demotion while another owner remains.
- `transfer`: signers are `[offering owner, subject]` in that order, subject at least editor, at most 5 owners. One entry with two signatures, so an offer without acceptance cannot exist.
- `rotate`: an owner signs; `from` is the current epoch; `members` is exactly the current member set computed from the log (add, remove, leave).
- `space_delete`, `space_restore`: an owner signs; delete with other members is pending.
- `cancel`: an owner other than the signer of the target, only while the target is pending.
- `rules`: an owner signs; a hash the receiver does not know is "newer client needed" (`unknown`), never hostile.
- Pending means: an owner removal, an owner demotion or a Space delete. It takes effect at `target.time + 24 h` (log time) unless a `cancel` sits between them in the log. Cells of that owner stay valid until then (check the cell clock against the effective time).
- Time rule (E11): an entry written live must be within 1 hour of the receiver's `now`, otherwise it is held (`clock`), and each entry's `time` must not be lower than the previous entry's. A device that catches up on old entries trusts the signed time. This stops an owner shortening the 24 hours with a backdated `time`.
- `rules` `hash` is SHA-256 over `"nookly/rules/v1" ||` the RFC 8785 canonical JSON of `packages/shared/src/generated/rules.json`; Rust and TypeScript both compute it and a vector pins it.
  The grants list of a rotate (completeness for guests) stays outside until guests exist (E5). Before merging the pending logic, send the draft to this thread: it is the coup protection.

### E5. Rotation members and grants

`members` is checked in the crate (E4). The completeness of `grants` is not decided now: it is guest only (release E), and the server ACL already refuses a rotation that misses a grant.

### E6. Snapshot size

See the byte changes: inline up to 512 KiB, larger as a blob stream pointer.

### E7. `MAX_WRAP_LEN` 256

Keep the receiver at exactly 80 bytes. The 256 is only the server cap, left for a later suite.

### E8. Mailbox `kind` values

Not frozen in v1. `kind` is data: an unknown kind renders "New activity in Nookly" and is never an error. 0 is invalid. The Collab Planner assigns the numbers with the events list.

### E9. Device names

Keep the 64 byte limit and add validation: NFC normalized UTF-8, no control or format characters (this includes the bidi overrides U+202A to U+202E and U+2066 to U+2069), not empty after trimming. Names appear in approval dialogs, so a name that reorders the dialog text would be a spoofing tool. Validation applies when sealing and when showing.

### E10. Recovery words shortened to four letters

Keep. It is input only: the key is the entropy and nothing else depends on how it was typed. After parsing the app shows the full words again for the confirmation step.

### E11. `time` fields

Acceptable with the rule in E4. A revoke without `trusted_until` cuts at the signer's `time`. A cut that is too early only quarantines cells as `revoked` (adoptable, nothing lost); a cut that is too late is limited to the 1 hour live window. The root signed cut with `trusted_until` is a value the person chooses.

### E12. Maximum clock (year 2286)

Accept. A later `v` can lift it.

### R2. T6 is only half implemented

`check_log` (`envelope.rs:1021`) refuses a removed signer only when the cell's claimed `log_seq` is at or above the removal. A removed member who backdates `log_seq` below it passes. Add a caller supplied arrival to the context: `Arrival::{Live, History}` plus, for history, whether the cell sits before or after the `remove` in server order. A cell of a removed signer is `FromRemoved` when it arrives live after the receiver pinned the removal, or when it sits after the `remove` in server order, whatever its claimed `log_seq`.

### R3. Error text in logs

`reason` and the `Debug` text in the batch output must not contain header values, table, field or primary key names (the logging rule "no envelope field in logs"). Output only the variant name.

## Server questions from P2 (2026-12-09)

### S1. Higher `v` or `suite` on the server

Decision: the dataset's signed log is the limit, not the server's constant. The membership log is plaintext to the server (it already counts roles from it), so the server reads `cell_suite` and `max_v` of the epoch from the last `create` or `rotate` and accepts cells up to those limits, provided the header is parseable as v1 (keys 1 to 16). Above the limit the answer is a new code `format-too-new`, not `invalid`, and clients treat it as "hold the change, never discard" (like `quota-exceeded`). Datasets without a log (personal, mailbox, public) use a server setting advertised in `hello` `capabilities`; a client never writes a higher `v` than advertised. Raising `max_v` needs a rotate entry, which is rare and intended (T18).

### S2. Owner removes or demotes another owner

Safe as the P2 state, with one condition: the crate refuses the same entries (state machine error `PendingUnsupported`) until the pending rules exist, otherwise a malicious server that accepts them would get them applied by clients. Several owners cannot exist before P6 anyway. Self demotion and leave stay allowed while another owner remains.

### S3. Bindings

No objection, with these points:

- Bind the family per `rid` and the class per `(rid, fid)`, not per `rid`: an entity row has content and structure fields on one `rid` (for example `deleted_at` is structure).
- Comments: owners are exempt for moderation (a soft delete cell on another author's comment rid), nobody else. Never for `self`.
- History table: retention 28 days, owners only (undo tool), purged with the Space purge and with "delete for good now", counted in the quota.
- `/v2/datasets/release` must need an owner device signature (domain `nookly/binding-release/v1` over dataset, rid, fid, server nonce), not only the session. Otherwise a stolen session token can free bindings and re-open the griefing. Log each release in an append only table.
- `self` rows under `(rid, scope_id)` are fine: a forged cell with someone else's `rid` fails the receiver's `pk == signer` and `rid` checks, so it is only quarantine spam, limited by the rate limits.
- Recommendation (not blocking): verify the cell signature at ingest against the sigchain directory the server already holds, and take `author_account` from the signed `device_id`, not from the session. Then a stolen session token without a device key cannot write cells.

## Review of the log pending rules (2026-12-24)

Review of `docs/development/log-pending-rules.md` (branch `t3/e2ee-log-sigchain-rights`, commit 39a0b76a). Verdict: the rights table, the frozen owner, the settlement idea and the invariants are approved. The pending part stays switched off until the change in P1 below lands, because as written a single malicious owner can defeat the 24 hours. Three byte level changes to the log format are needed before the freeze: a new op `ack`, a new op `identity`, and an `evidence` key in `remove`.

### P1. Backdating defeats the wait (blocking)

Attack, one malicious owner A, an honest server, an honest owner B who is online:

1. A signs `remove(B)` with `time` equal to the previous entry's `time` (allowed: not lower than the previous entry, and the log has been idle for weeks). `effective = time + 24 h` is already in the past.
2. B's live device holds the entry (`Clock`, more than 1 hour behind). B is warned but the entry is not applied, so there is nothing for B to `cancel`.
3. Members that catch up (a new device, a phone that was offline) trust the signed time, apply the entry at once, and A's next entry (a `rotate` without B) settles it.
   The hold turns the 24 hours into a split between devices, and the owner who could stop it has no tool.

Fix: the time of the pending entry stops mattering. The wait starts when a different owner has seen the entry, and that is written into the log.

- New op `ack` (code 12). Signer: one `manage` device of an owner whose account is not the pending entry's signer (the target may ack, and a frozen owner may). Body `{1 target_seq}`. It only applies to a pending entry that has no ack yet.
- `effective = ack.time + 24 h`, `ack.time` of the first ack. Without an ack the entry stays pending and nothing happens (a server that withholds the entry from every other owner cannot cause the removal, the removal just stalls).
- Every owner device sends the ack by itself when it first sees a pending entry live (no user action). The target's own device acks too, so the target always has 24 hours from its own first sight.
- Time rules: keep "never lower than the previous entry" and "never more than 1 hour ahead of `now_ms`" for every entry and every delivery. The live lower bound ("never more than 1 hour behind") applies to `ack` only (a backdated ack by a second malicious owner is the two attacker case, outside the model), and is dropped for the pending entries themselves, so no pending entry is ever held for being old.
- Settlement stays as written (a later entry that is not a `cancel`, with `time >= effective`, settles first), but `cancel` is valid as long as the entry is not yet settled in log order, whatever the cancel's own `time` says. A cancel can no longer be "too late" through a clever time.
- Only pending while another owner exists. A sole owner's `space_delete` takes effect at once (the server grace and the members' archives protect it) and is undone with `space_restore`. This also removes the stuck sole owner of open question 2.
- Cooldown: after a `cancel`, the same signing account cannot start a pending entry against the same subject for 7 days of log time (`Cooldown`). That limits the griefing loop in the residual risks.

### Answers to the six open questions

1. **Frozen owner:** confirmed. Only `cancel`, `leave` and `ack` (an ack of someone else's pending entry harms nobody). Cell writes are not affected.
2. **The signer cancels its own pending entry:** yes, a retraction is harmless (it only withdraws what the signer asked for). Change `cancel` to "one owner, any account", and drop the table row "a cancel by the signer's own second device". The cooldown in P1 stops the retract and re-issue loop.
3. **Identity renewed:** a new op `identity` (code 13). Signer: a `manage` device of the subject (the member itself, any role). Body `{1 identity (32, the new fingerprint), 2 sigchain_hash (32)}`, where `sigchain_hash` is the hash of the `identity_rotate` entry in the account's chain. The caller verifies through the sigchain that this entry exists, belongs to the account and carries that identity. Effect: the member's fingerprint is replaced, no pending. A start over (a different genesis) never uses this op: it is `remove` plus `add` and shows "verify in person" (FINDINGS 4 of the start over table and R1). After the op, owner devices wrap the current `SRK` to the new identity key (a wrap statement as for any key wrap); if the renewal was a theft response, owners are asked to rotate (the app always offers it).
4. **Void entries after a sigchain cut:** not `apply_void` on a running state (an applied entry cannot be taken back). `LogState::rebuild(entries, voids)`: a fold over all stored entries where voided entries (signed by device D with `time` at or after the cut) are skipped, but their hash and `seq` stay pinned, so the chain and later `prev_hash` values do not change. Entries that fail validation in the rebuilt state (for example a `rotate` whose `members` lists a member the voided `add` brought in) are marked `void_dependent`, skipped the same way, repeated until nothing more changes. The result lists every skipped entry for the UI and the owners. The epoch number never goes back: a voided `rotate` keeps its epoch because cells may already be encrypted under it, only its membership effect is void, and the owners are told to write a new `rotate` (the new epoch is the correct one). Wraps given to an identity that a voided `add` brought in are void, and a new epoch is mandatory. Residual: a thief can backdate the entry `time` below the cut, bounded by the 1 hour live window and by the rule that `time` never goes below the previous entry. Test vectors for rebuild and the dependent fixpoint are required.
5. **`data` devices sign no log entries:** confirmed, including `leave` (a headless agent device must not be able to take its owner out of a Space). Allowed for `data` devices: cells, `key-ack`, checkpoints.
6. **`account_deleted` of an owner:** immediate, but only with proof. Reason 2 needs the new key 2 `evidence` in the `remove` body: the SHA-256 of the account's `account_closed` sigchain entry, which the caller verifies. The closure is the owner's own act (nobody else signs it), so it is the same as `leave`, which is immediate for owners. A removal with reason 2 and no or an invalid evidence is refused. Without evidence (an operator deletion), the ordinary `remove` of an owner applies: pending, with ack. The rule "at least one owner remains" still holds; if the closed account was the last owner, the Space is `owner-lost`, which is outside the log.

### Byte changes to the log format (before the freeze)

1. New op `ack` (12), body `{1 target_seq}`, signer an owner `manage` device.
2. New op `identity` (13), subject the member's account, body `{1 identity (32), 2 sigchain_hash (32)}`, signer a `manage` device of the subject, any role.
3. `remove` body: key 2 `evidence` (bstr 32), required when `reason` is 2, absent otherwise.
   The semantic changes (no live lower bound for pending entries, `cancel` valid until settled in log order, cooldown, sole owner delete immediate, rebuild with voids) change no bytes.

### Smaller points

- A pending `remove_owner` keeps the subject in `rotate.members` until it settles, so the target receives any rotation written meanwhile. After settlement an owner device must write the `rotate` that leaves the removed owner out: add the automatic "complete the removal" step (the first owner device that sees the settlement does it) and show "keys not yet changed" until it is done.
- A malicious owner can always fork the log (two entries at one `seq`). T4 freezes membership operations on a fork, so a single owner can freeze them for everyone. A fork resolution rule is missing: proposal, the branch signed by more owners wins after the fork was shown for 24 hours, otherwise it stays frozen and the owners decide out of band. Needs its own note before P6.
- The note's table of attacks needs two rows: backdating (now stopped by `ack`) and the held entry splitting live and catching up devices (gone with it).
- A malicious owner can remove any non owner at once and rotate: that is the owner's power by design and not a coup. The README text should say so.
