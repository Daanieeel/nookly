# End to end encryption threat model

P1 deliverable. Who can attack Nookly's encrypted sync, what they learn, what stops them, what stays open. State 2026-12-09: plan only, nothing frozen, `FINDINGS.md` applied as a working assumption.

References: `02` to `10` are the files in [`collab-e2ee-plan/`](../../collab-e2ee-plan/README.md) (`02` = `02-crypto-keys-envelope.md` and so on). `F12` = item 12 of [`FINDINGS.md`](../../collab-e2ee-plan/FINDINGS.md). `Q3` = open question 3 (section 6). `C4`, `L2`, `W1` = invariants (section 5). Releases: A encryption, B shared Spaces, C comments, D push and public links, E guests and rule shares.

## 1. Assets

| Asset         | Device                                                                                                                                                          | Server                                                                                                                                           | Backups                                                              | Elsewhere                                                                                                                             |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Content       | plaintext `nookly.db`, search index, archives (`archives/<space>.sqlite`), exports, `backup now` files, local migration backup (30 days)                        | ciphertext cells (`records_v2`), Yjs (`doc_updates`); v1 plaintext until `ops:clear-v1` (P10)                                                    | Heroku daily (about 8 days) and manual backups; device backups (Q14) | public link copies (D)                                                                                                                |
| Files         | plaintext, evictable on phones                                                                                                                                  | ciphertext `blobs_v2`, random ids, 1 MiB chunks; v1 plaintext objects until cleared                                                              | bucket versions 28 days                                              |                                                                                                                                       |
| Keys          | keychain (`ThisDeviceOnly`): device key, ARK (manage devices only, F6), identity; headless `device.key` 0600 plus passphrase file (F33); derived keys in memory | wrapped only: ARK under recovery key and to devices (signed sigchain entries, F4), SRK per member identity and epoch, backward chain, grants (E) | wrapped forms                                                        | recovery words (paper, password manager); passkey PRF at the passkey provider (Q20); `S` and link keys in fragments, in any messenger |
| Identity      | pinned sigchain heads                                                                                                                                           | key directory (sigchain per user)                                                                                                                | yes                                                                  |                                                                                                                                       |
| Membership    | verified log, `member_roles`                                                                                                                                    | `membership_log`, `dataset_members`, roles in plaintext (owner count, class checks)                                                              | yes                                                                  |                                                                                                                                       |
| Account       | session token                                                                                                                                                   | email, username, password hash, 2FA, login passkeys, sessions, devices, IPs                                                                      | yes                                                                  | Resend (mail), Stripe (billing)                                                                                                       |
| Notifications | account notification key in the shared keychain group, readable after first unlock (D)                                                                          | sealed mailbox entries, push tokens, mute flag per Space                                                                                         | yes                                                                  | APNs, FCM: sealed entry up to 2 KiB or its id (F17); Nookly push relay for self hosters                                               |

## 2. What the server sees

Applies to the operator, a malicious server, a self hoster, anyone with a database backup and an authority with a warrant.

| Data            | Visible                                                                                                                                                                                                                                 | Reveals                                                                                                             |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Account         | email, username, device list (fields: Q15), sessions, IPs, login times                                                                                                                                                                  | identity, device fleet, rough location                                                                              |
| Datasets        | id, kind, count per account, `sync_seq`, epoch, generation, delete state                                                                                                                                                                | number of Spaces, activity, deletions                                                                               |
| Membership      | members, roles, every log op with signer and time, invite emails, `key-ack` per device and epoch                                                                                                                                        | social graph, removals, who is active                                                                               |
| Envelope        | `dataset`, `scope_id` (stable per item, F11), `class`, `op`, `rid`, `fid`, `epoch`, `kd`, `clock` and `base_clock` (millisecond time, device id), `log_seq`, `log_hash`, `device_id`, `ct` length (32 B steps below 4 KiB, exact above) | edit history per item and field, who edited when, item count and sizes, deletions, comment against content activity |
| Server stamp    | `author_account`, `seq`, `received_at`                                                                                                                                                                                                  | same                                                                                                                |
| Space tables    | `fid = HMAC(K_index, table\|field)` is equal for every row of a table                                                                                                                                                                   | row count per table (labels, modules)                                                                               |
| Blobs           | count, exact size, upload time, dataset                                                                                                                                                                                                 | file type by size, habits                                                                                           |
| Yjs, awareness  | sizes and timing per document, presence                                                                                                                                                                                                 | typing and online times                                                                                             |
| Mailbox (D)     | sender, recipient, size, time, mute flags                                                                                                                                                                                               | who notifies whom                                                                                                   |
| Quota           | bytes per dataset and account                                                                                                                                                                                                           |                                                                                                                     |
| Public link (D) | token, reads, reader IPs                                                                                                                                                                                                                |                                                                                                                     |

Not visible: values, titles, Space and member names, file names and content, comment and notification text.

## 3. Actors

| #   | Actor                                      | Holds                                                                                                                       | From |
| --- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ---- |
| A1  | Honest but curious operator                | section 2, database, bucket, backups                                                                                        | A    |
| A2  | Malicious server (breach, compulsion)      | A1 plus: drop, delay, replay, reorder, fork, withhold, inject unsigned data, lie in every unsigned field and answer, delete | A    |
| A3  | Network attacker                           | traffic to server, push and `/i/` page                                                                                      | A    |
| A4  | Credential thief                           | password, mailbox, maybe 2FA                                                                                                | A    |
| A5  | Stolen or lost device                      | that device's keys and plaintext, unlocked or locked                                                                        | A    |
| A6  | Compromised CLI or agent with a TTY        | the CLI device and the user's OS account                                                                                    | A    |
| A7  | Removed member                             | what they read, SRK up to their last epoch, `K_index`                                                                       | B    |
| A8  | Malicious member per role                  | their role's keys and rights                                                                                                | B    |
| A9  | Apple and Google                           | push metadata (D), device backups (A)                                                                                       | A    |
| A10 | Self hoster                                | A1 and A2 for their users                                                                                                   | A    |
| A11 | Recovery key finder; user who lost the key | 12 words (F36)                                                                                                              | A    |

In release A every dataset has one member, so A7 and A8 start with B. Formats are frozen in P1, so their defences are listed now.

### A1 Honest but curious operator

| Attack                             | Stopped by                                                                                    |
| ---------------------------------- | --------------------------------------------------------------------------------------------- |
| Read content                       | cells under item keys from the SRK, server holds only wraps (`02` key hierarchy, key domains) |
| Read files                         | random blob key inside the encrypted file row (`02`)                                          |
| Guess the recovery wrap of the ARK | 128 bit entropy, no password derived key (F36)                                                |
| Read an invite secret              | `S` only in the fragment, server mail never carries one (F3)                                  |
| Follow an item across a move       | `scope_id` is an HMAC under the target's `K_index` (F11)                                      |
| Read logs                          | "no envelope field in logs", with a test (`02` misc)                                          |

Residual: section 2. v1 plaintext stays on the server until P10 clears it and backups age out (`07`, `09`). Everything migrated in P5 was server readable and writable before; E2EE protects from migration on.

### A2 Malicious server

| Attack                                                    | Stopped by                                                                                                                                                  |
| --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Inject or alter a cell                                    | Ed25519 by a device in the author's sigchain, AEAD with AAD (C5, C6, C14)                                                                                   |
| Move a cell to another dataset, item, field, epoch, class | those fields in AAD and signature; receiver recomputes `rid`, `fid`, `scope_id` (C4, C15, C16)                                                              |
| Put a tombstone on another row                            | tombstone `ct = AEAD({table, pk})` (F1, C17)                                                                                                                |
| Hand over a wrong or own SRK                              | `kcv` in the signed rotate entry, `kcv_kd` per grant (`02` rotation, W1, W5)                                                                                |
| Hand a device its own ARK                                 | ARK, notification and PRF wraps only inside signed sigchain entries with `kcv_ark` (F4, W3)                                                                 |
| Add its own identity to a Space                           | only owners sign `add_member`; auto approval needs `S` from the owner's own link plus email; server mail invites approved by hand with fingerprint (F2, F3) |
| Show a joiner a fake Space                                | link carries dataset id, inviter fingerprint, log head hash; log verified from entry 1 (F12, L9)                                                            |
| Swap a user's keys                                        | sigchain per user, pinned heads, gossip in the Space (`02`); fingerprint compare optional                                                                   |
| Roll back or withhold log entries                         | pinned head never shorter, `log_seq` and `log_hash` in every cell (`02` hardening, L3, C9)                                                                  |
| Fork the log                                              | conflict with the pinned chain; unknown `log_hash` when cells cross the fork (Q4)                                                                           |
| Forge authorship                                          | author from `device_id` and sigchain, stamp mismatch is `scope` (F22, C7)                                                                                   |
| Replay a log entry or ack in another Space                | `dataset`, `v`, `suite` signed (`02` hardening)                                                                                                             |
| Wipe devices                                              | 403 `lockedOut` keeps data (F5); no server answer deletes local data (X3)                                                                                   |
| Make a device discard data with garbage                   | quarantine never discards, never blocks the cursor (`04`)                                                                                                   |
| Restore an old backup                                     | hash chain and generation in `hello` (`03`): catches accidents only                                                                                         |

Residual:

- Availability: can delete, withhold and delay everything. Devices keep their copies.
- Single cells, blobs and Yjs updates can be withheld or replaced by an older signed version for a new device or joiner, undetected (Q3).
- Log forks are seen only when cells cross them (fork consistency).
- Every unsigned time is the server's (Q5); with a removed member it can backdate writes (Q6).
- Fake `account_deleted` makes an owner device remove a member (Q7).
- First contact without a link and without a fingerprint compare is trust on first use (F2: "An invite the server delivers needs your approval").
- Device key substitution at pairing if the security number is skipped (Q8).
- Can set `reclaimable` or `owner-lost` and freeze member changes (DoS only, `06`).

### A3 Network attacker

Learns IPs, timing, sizes. TLS against everything else; a broken TLS session gives at most A2 without the stored data. Fragments never reach a server; the `/i/` page loads no third party script and sets a strict CSP (F3). Residual: traffic analysis, blocking. No certificate pinning in the plan.

### A4 Credential thief

| Attack                          | Stopped by                                                                                                            |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Read data                       | password opens the account only; data needs the recovery key or an approving device (`06` recovery)                   |
| Pair a device                   | approval on a manage device with security number, or recovery key (`08`, `06`)                                        |
| Sign out or wipe devices        | password can request, not complete; approval on another device or recovery key (`06` remote sign out, F5)             |
| Start over to destroy data      | `reclaim` for 28 days by an old device or recovery root; push and mail to all devices and the old address (`06`, F14) |
| Join Spaces as the new identity | "started over, verify in person", no auto approval (`06` gap 4, F15)                                                  |

Residual: all devices locked out (403, data kept) until reclaim; without reclaim the server copy is gone after 28 days; section 2 for the account.

### A5 Stolen or lost device

| Attack (unlocked)                     | Stopped by                                                                                                      |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| Keep syncing                          | stage 1: sessions end, `device_revoke` in the sigchain (`06`)                                                   |
| Read future data                      | stage 2: ARK', identity rotation signed by old identity and recovery root, owner rotation per Space (`06`, F15) |
| Outrun the user with sigchain entries | recovery root `revoke` with `trusted_until` voids later entries and devices the thief added (F15, S3)           |
| Undo a start over                     | revoked devices never reclaim (F16, S5)                                                                         |
| Sign log entries from a `data` device | `data` devices hold no ARK and their log and sigchain entries are rejected (F6, L4, S2)                         |

Residual:

- Keeps all local plaintext and every key on it. Stage 1 alone is a server block: the device still opens wraps to the identity it obtains through A2 or a breach.
- Can revoke the user's other devices or approve its own requests (Q10). Its cells between theft and revoke stay valid (Q11).
- No recovery key and no other device: the thief can undo a start over within 28 days (F16).
- Locked: OS disk encryption and keychain only. After first unlock, forensic tools can read files with the default protection class and the notification key (D). No app lock in V1 (`04`).

### A6 Compromised CLI or agent with a TTY

On the app's machine the CLI is the same device with the same keys (`08`).

| Attack                                                                                                | Stopped by                                                                                      |
| ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| Destructive op (remove member, delete Space, transfer, revoke device, rekey, start over, revoke link) | app machine: approval in the app UI only; TTY confirmation only on headless manage devices (F7) |
| Insert an unsigned log row into the outbox                                                            | entries signed in the Rust core at confirmation, outbox holds only signed entries (F7, X4)      |
| Steal the recovery key from argv or env                                                               | recovery key only from a TTY or a file; `NOOKLY_DEVICE_PASSPHRASE_FILE` (`08`, F33)             |
| Misuse a headless device                                                                              | default scope `data`, optional `not_after` (`08`, F6)                                           |

Residual: reads all local plaintext. Writes any cell through the CLI or `sqlite3`, the app signs and pushes; answer is trash, 28 days of overwritten ciphertext and the owner undo tool (F7). Copies `device.key` and passphrase file and acts as that device elsewhere until revoked. On a headless manage device a pty (`script`, `expect`) passes the TTY check. GUI automation can click an approval (non goal).

### A7 Removed member (B)

| Attack                  | Stopped by                                                                                                 |
| ----------------------- | ---------------------------------------------------------------------------------------------------------- |
| Read new data           | `remove` plus rotation to e+1, wraps only to remaining members (`02` rotation); server stops pulls at once |
| Keep writing            | server ACL; receivers check membership at `log_seq` (C10)                                                  |
| Use an old instant link | rotation voids keys wrapped into open links (F23, W4)                                                      |

Residual (said in the UI): keeps everything read plus the archive. With server ciphertext (A2, breach) reads every epoch up to e, including cells written under e while the rotation is pending (owner offline, `04`). Keeps `K_index`, so `rid`, `fid` and `scope_id` stay linkable (Q12). Reads pre removal blobs for 7 days (F8). With A2: backdated writes (Q6). Changes not sent before removal are lost for the Space, kept in the archive (`05`).

### A8 Malicious member per role

| Role          | Can (accepted)                                                                                                                            | Cannot, because                                                                                                                                                             | Residual                                                                                                    |
| ------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Owner         | invite anyone, remove, rotate, purge, delete the Space, release class bindings (F1), moderate comments, rekey (E), undo tool              | remove or demote another owner without a 24 h window others can cancel (F13, L6); reach zero owners (L6); purge before others archived (F8, F25); sign as someone else      | trusted for the Space; the 24 h is server time (Q5); `log_hash` size (Q13)                                  |
| Editor        | overwrite content, structure and `space` fields, create items, tombstone `structure`, conflict rows, prompt injection, spam within budget | tombstone content rows (F1, C17); change a bound class (F1); edit others' comments (F1); invite (`01`); clocks beyond the server skew (`04`); fake clock suffixes (F21, C8) | destruction within rights until the owner undo tool (`05`); binding griefing (Q1); clock bombs with A2 (Q2) |
| Commenter (C) | own comments, mentions, mailbox entries                                                                                                   | write other classes (`03`, C10, C11); edit others' comments (F1, C18)                                                                                                       | notification spam within rate limits; forged notification context (Q16)                                     |
| Viewer        | read everything, own `self` rows, mailbox entries, export                                                                                 | write other classes (`03`, C10); another member's `self` row (F22, C18)                                                                                                     | read only is not secrecy (`04`); binding griefing with `self` (Q1)                                          |
| Guest (E)     | granted items and their domain                                                                                                            | SRK, `space` and `admin` classes, other scopes (server ACL, `kd` in AAD, `kcv_kd`, `03`)                                                                                    | keeps what was read; guest removal rotates, old cells keep their keys (`02`)                                |

### A9 Apple and Google

Push (D): learn device token, time, size (2 KiB sealed entry or an id, F17), frequency; can drop and delay. Content sealed to the account notification key (`05`). Device backups: Q14. Residual: who gets notified when. Forged entries: Q16.

### A10 Self hoster

Is A1 and A2 for its users. `REQUIRE_E2EE` defaults to off and the server keeps accepting plaintext from old clients (`07`): migrated clients must never fall back (Q9, X1). The minimum client version is the server's choice, so receivers enforce role rules from the signed `rules_version` (C10, L8). The official iOS app pushes through the Nookly relay, so Nookly gets A9's metadata for self hosted users.

### A11 Recovery key

Finder: with the words and a way into the account (password or email reset) gets the ARK, identity and every Space, and signs as recovery root: signs devices out at once, revokes, reclaims (`06`). Only defence: every device is told (mailbox event). Replacing a leaked key: Q17.

User without the key: loses everything once all devices are gone, by design (`04`). Defences: confirmation with three random positions plus a test decrypt (F31), 3 month check, "only 1 device" warning; owners can wrap shared Spaces to a new identity. With a stolen only device: F16.

## 4. Non goals for V1

- Post compromise security beyond rotation and stage 2: no ratchet; a key thief reads until the next rotation (`02`, `06`).
- Forward secrecy for stored data: the backward chain keeps every epoch readable on purpose (`02`).
- Backward secrecy for joiners: new members read the whole Space (`01`).
- Encrypting old data again on removal ("strict removal", V1.x).
- Post quantum crypto: later suite (`01`).
- Metadata hiding: section 2 stays visible; no blob padding, no traffic shaping, no hidden membership or timing.
- MLS or TreeKEM (F39).
- Availability against a malicious server: the answer is local copies, archives and `reclaim`.
- Deniability: signatures prove authorship to members.
- Encrypted local database or app lock (`04`, V1.x).
- Read only as secrecy: viewers and removed members can copy what they see.
- A compromised OS account, malware, or a malicious build or dependency.
- Anonymity towards the server (IPs, accounts).
- Key transparency beyond sigchain pins, gossip and optional fingerprints.
- Protecting members from the owners of their Space.

## 5. Invariants

Checked on every received object before use. A failed cell check never applies, never acks and never blocks the cursor; only a marker is stored (`04` quarantine). Reason in brackets.

### Cells

| #   | Check                                                                                                                                                         | On failure                                        |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| C1  | Deterministic CBOR that encodes back to the same bytes; field sizes exact; `ct` at most 1 MiB; `kd` at most 17 B (F20)                                        | `scope`                                           |
| C2  | `v` and `suite` known                                                                                                                                         | `unknown` if a newer release exists, else `scope` |
| C3  | `suite` equals the suite of `epoch`                                                                                                                           | `scope` (Q18)                                     |
| C4  | `dataset` equals the dataset it was pulled from                                                                                                               | `scope`                                           |
| C5  | `sig` = Ed25519 over `"nookly/cell/v1" \|\| u32be(len(aad)) \|\| aad \|\| nonce \|\| SHA-256(ct)` by the key of `device_id` (F34)                             | `scope`                                           |
| C6  | `device_id` valid in a verified sigchain: not `legacy_device`, not revoked or voided, within `not_after` (F15, F21)                                           | `scope` (Q11)                                     |
| C7  | Author = account owning `device_id`; equals the stamp `author_account`                                                                                        | `scope` (F22)                                     |
| C8  | Device in the `clock` suffix belongs to the author's account (device or `legacy_device`)                                                                      | `scope` (F21)                                     |
| C9  | `log_seq` at most the verified head and `log_hash` equals entry `log_seq`; a higher `log_seq` first fetches and verifies the log                              | fork alarm (Q4)                                   |
| C10 | Author is a member at `log_seq` whose role allows `class` and `op` under the `rules_version` in force there (`03`)                                            | `role`                                            |
| C11 | `class` equals the expected class of (table, field); `overlay` only in the own personal dataset; personal dataset cells only from own devices                 | `role`; wrong dataset kind `scope`                |
| C12 | Key for (`epoch`, `kd`) known; `kd` is `space` in V1                                                                                                          | `key` (parked, cursor moves on, F26)              |
| C13 | `epoch` is current, or older within 30 days by a current member                                                                                               | `role` (Q5)                                       |
| C14 | AEAD opens with `IK_e(item)` or `DK_e(kd)` and the AAD                                                                                                        | `decrypt` (F27)                                   |
| C15 | `rid`, `fid` recomputed from the plaintext `{table, pk, field}` match                                                                                         | `scope`                                           |
| C16 | `scope_id = HMAC(K_index, "scope" \|\| entity_id)[0:16]`, empty for Space tables (F11)                                                                        | `scope`                                           |
| C17 | Upsert has `ct` and `fid`; tombstone has empty `fid`, `ct` opens to `{table, pk}`, author is owner or editor with only `structure` classes on that `rid` (F1) | `scope` or `role`                                 |
| C18 | `self`: `pk` equals the author's account. `comment`: `author_account` equals the author on create, later edits by that author or an owner (F1, F22)           | `role`                                            |
| C19 | `rekey`: owner, same clock as local, `prev_ct_hash` equals the local ciphertext hash, value equals the local value (`02` hardening)                           | `decrypt`                                         |
| C20 | `clock` not ahead of local time by more than the skew limit                                                                                                   | proposal (Q2)                                     |

### Log entries

| #   | Check                                                                                                                                                         | On failure                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------- |
| L1  | Signature over the entry including `dataset`, `v`, `suite` (`02` hardening)                                                                                   | reject entry and all after it |
| L2  | `seq` = previous + 1, `prev_hash` = hash of previous; verified from entry 1 on join, from the pinned head otherwise (F12)                                     | reject                        |
| L3  | Head never below the pinned `seq`; never a second entry at a pinned `seq`                                                                                     | fork alarm (Q4)               |
| L4  | Signer device has `manage` scope and is valid in its sigchain (F6)                                                                                            | reject                        |
| L5  | Op allowed for the signer: owner for add, remove, role, rotate, delete, restore; `offered` plus `accept_owner` by both for transfer; self for leave (`03`)    | reject                        |
| L6  | At least 1 and at most 5 owners, at most 10 members; remove or demote of another owner stays `pending` 24 h and is void if cancelled (F13, `05`)              | reject                        |
| L7  | `rotate`: `from` = current epoch, `to` = `from` + 1, `members` = full list at that `seq`, grants complete; `kcv` and every `kcv_kd` match after unwrap (`02`) | reject, keep last epoch       |
| L8  | `rules_version` known                                                                                                                                         | park (`unknown`)              |
| L9  | Joiner: dataset id and head hash equal the link's; the inviter's fingerprint is an owner in the verified log (F12)                                            | refuse to join                |

### Wraps, keys, sigchain

| #   | Check                                                                                                                                                                                        | On failure                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| W1  | SRK wrap opens with the own identity (or, on a `data` device, the device key with a wrap signed by an own `manage` device, F6), bound to `dataset` and `epoch`; SRK matches the signed `kcv` | discard wrap, stay parked |
| W2  | Chain row `AEAD(SRK_{e+1}, SRK_e)` opens and `SRK_e` matches epoch e's `kcv`                                                                                                                 | discard                   |
| W3  | ARK, notification keypair, passkey PRF wrap only inside a sigchain entry signed by a valid `manage` device or the recovery root, `kcv_ark` matches (F4)                                      | discard                   |
| W4  | A key wrapped into an instant access link is for the current epoch                                                                                                                           | plain invite path (F23)   |
| W5  | Guest grant: `kcv_kd` matches (E)                                                                                                                                                            | discard                   |
| S1  | Sigchain contiguous, chained, signed; pinned head never shorter                                                                                                                              | reject, alarm             |
| S2  | Entry signed by a valid `manage` device or the recovery root; never by a `data` or `legacy_device`                                                                                           | reject (F6, F21)          |
| S3  | Recovery root `revoke(D, trusted_until)` voids D's later entries and devices D added after                                                                                                   | (F15)                     |
| S4  | Identity rotation signed by old identity and recovery root shows "renewed keys"; a new root without them is a start over: "verify in person", no auto approval                               | (F15, F2)                 |
| S5  | `reclaim` signed by the old recovery root or an old device never revoked; `void_from` revokes keys added after it                                                                            | reject (F14, F16)         |

### Acks, mailbox, blobs

| #   | Check                                                                                                                                                                                                    | On failure                |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------- |
| K1  | `key-ack` and `archived` signed by a device of a current member, with `dataset`, `epoch`, `log_seq`, `kcv`; `archive_root` covers applied cells, quarantined and parked envelopes and blob ids (F8, F25) | ignore                    |
| M1  | Mailbox entry signed by a current member of a Space shared with the recipient; rendered by a fixed template from the sealed context (F18)                                                                | show "new activity" (Q16) |
| B1  | Blob opens with the key from its file row and its plaintext hash equals the row's `sha256`; chunk order and count bound (Q19)                                                                            | keep the old file, retry  |

### Own writes

| #   | Rule                                                                                                                   |
| --- | ---------------------------------------------------------------------------------------------------------------------- |
| X1  | An account in state `on` never pushes plaintext, whatever the server reports (Q9)                                      |
| X2  | Encrypt under the highest verified epoch; decrypt round trip before push (`04`)                                        |
| X3  | No server answer deletes local data; every end of session archives first (F5)                                          |
| X4  | Log, grant and rotation entries are signed in the Rust core at confirmation; the outbox holds only signed entries (F7) |
| X5  | Pushing again after a restore sends the original envelopes, never signed again (`03`)                                  |

## 6. Open questions

1. Binding griefing (F1): bindings are first write wins per `(rid, fid)`, and per `rid` for `comment` and `self`. Every member knows every item id, so a viewer or editor can write a wrong class to a field never written yet, or a `self` cell to an existing row's `rid`, and the server then refuses the honest writes. Should a `rid` with `content` or `structure` bindings refuse `self` and `comment`, and does the `rid` author binding block other classes on that `rid`?
2. Clock bombs: the skew limit (15 min shared, 1 day personal) is checked by the server only. A member with a colluding or compromised server writes a clock far in the future and owns that field forever. Should receivers hold cells whose clock is ahead of their own time by more than the limit (C20)?
3. Omission and rollback of cells: only log entries are chained into signatures. The dataset hash chain (`03`) is computed by the server and catches accidents only (`superseded.md`). A malicious server can withhold any cell, blob or Yjs update from any device, or hand a new device an older signed value. Accept, or add a signed per device sequence or gossip `(seq, h_seq)` between devices and members?
4. Fork handling: what does a client do on an unknown `log_hash` or a second entry at a pinned `seq`: quarantine (`scope`?), stop log writes, warn, report to owners? Not specified.
5. Unsigned server time: `received_at` decides the 24 h owner removal window (F13), the 30 day old epoch window, "stricter of arrival time and `log_seq`" (`04`) and quarantine timers. Which of these must hold against a malicious server, and how?
6. Backdating with a colluding server: a removed member still holds `SRK_e` and signs cells with an old `log_seq`, `log_hash` and clock; the server delivers them as if sent before the `remove`. Bound it (for example refuse a signer's cells with `log_seq` below their `remove` once that entry is older than N days locally), or accept?
7. Fake `account_deleted` (F24): the server posts the notice and the next owner device signs `remove` plus rotation without asking, so a malicious server can remove any member. Require a signature by the deleted identity or recovery root, or an owner confirmation?
8. Pairing substitution: is the security number compare mandatory, and does the pairing code bind the new device's public key (commitment or PAKE)? Otherwise the server swaps in its own device key and the approving device signs a genuine ARK wrap to it; F4 does not help.
9. Plaintext downgrade: clients "stay in plaintext mode" against a server without `capabilities.e2ee` (`07`). Confirm that an account in state `on` never pushes plaintext again on any device, whatever the server or a self hosted `REQUIRE_E2EE` off says (X1).
10. Device against device: a stolen unlocked manage device can sign `device_revoke` for the user's other devices or approve its own sign out requests. Should revoking a manage device need a third device or a cancel window like owner removal? Only the recovery root beats both today (F15).
11. `trusted_until` for cells: F15 voids sigchain entries after a sigchain `seq`, but cells carry a Space `log_seq`. How does a receiver decide which cells of a revoked device are void, and what happens to them?
12. `K_index` never rotates (`HKDF(SRK_0, "index")`). A removed member keeps it and can link `rid`, `fid` and `scope_id` of known items and every Space table field in later server data. Accept, or rotate it with strict removal later?
13. `log_hash` is 8 bytes. An owner (alone or with the server) finds two log branches with equal `log_hash` in about 2^32 tries, so cells cannot tell the forks apart. Worth 16 bytes?
14. Plaintext in device backups: nothing excludes `nookly.db`, archives or the migration backup from iCloud device backup, Android auto backup or Time Machine (`04` even relies on an iCloud restore bringing data back). Apple, Google or anyone with the cloud account then reads all content outside E2EE. Exclude, or document?
15. Device certificate fields: which of name, platform, scope and `not_after` are plaintext to the server? Device names often carry real names ("Anna's iPhone").
16. Notification authenticity (D): anyone can seal to the public notification key, the server and push providers included, and the extension never opens the database (F18), so it cannot check the sender against the sigchain. Pin member signing keys in the shared keychain, or render unverified entries as "new activity" only?
17. Replacing a leaked recovery key: the recovery root is the top authority of the sigchain. How does a user rotate it, and how do clients accept the new root when the leaker can sign a competing one with the same old root? Stage 2 "re-wraps the recovery wrap" but never makes new words.
18. Suite per epoch: where is the suite of an epoch recorded, so receivers refuse a cell with another `suite` once two suites exist (C3)?
19. Formats outside the cell: `02` specifies cells only. Blob chunks (index, last chunk flag, blob id, dataset in AAD against reorder and truncation), Yjs updates, snapshots, awareness and mailbox entries need their AAD and signatures frozen in P1. A snapshot counts "after a second device decrypted it" but nobody checks it equals the merged updates: should the second device compare state?
20. Passkey: P3 lists "passkey (comfort)", V1.x lists "passkey PRF comfort". Does a passkey in release A wrap the ARK (then W3 applies and the passkey provider holds a key), or is it a login only?
21. Public links (D): `09` says "public link copies are plaintext on purpose", `05` says the copy is encrypted under a link key in the fragment. Which?
22. `unknown` against `scope` (`02` hardening): if the client learns the latest release from the sync server, a malicious server can turn honest newer cells into `scope` that users may discard. Where does that version come from?
