# Envelope v1

The byte level specification of the end to end encryption formats of Nookly (release A). The code is the source of truth: the crate `crates/nookly-crypto` implements everything here, and the test vectors in `packages/shared/src/generated/crypto-vectors.json` come from it. Where this file and the code disagree, the code wins and this file is a bug. TypeScript and the phone verify against the vectors.

Numbers like `FINDINGS 20` and `T13` point to `collab-e2ee-plan/FINDINGS.md` (the numbered findings and the section "Answers to the threat model gaps", T1 to T22). Spike 5 is in `collab-e2ee-plan/10-open-items.md`.

## Conventions

- Integers inside byte strings are big endian (`u32be`, `u64be`). `||` is concatenation.
- `Id16` is 16 bytes: dataset, account, device, `scope_id`, `rid`, `fid`, entity, share, blob, update, snapshot and entry ids.
- Hex in vectors is lowercase.
- A **frame** is `u16be(len) || bytes` for every part, the label included. `frame(a, b)` is `u16be(len(a)) || a || u16be(len(b)) || b`. No part may exceed 65,535 bytes (callers bound them; see Limits).
- `HKDF(ikm, info)` is HKDF-SHA-256 with an empty salt (RFC 5869: a zero salt), `ikm` the parent key, `info` a frame, 32 bytes out.
- `HMAC16(key, msg)` is the first 16 bytes of HMAC-SHA-256.
- A `SecretKey` is 32 bytes, wiped on drop and never printed.
- A **signature** covers `domain || u32be(len(body)) || body || tail` (FINDINGS 34). `domain` is a constant string (not framed). No domain is a prefix of another. Ed25519 verification is strict (no small order keys, canonical `S`).
- `v` is 1 and `suite` is 1 everywhere. Suite 1: XChaCha20-Poly1305 (24 byte nonce, 16 byte tag), Ed25519, HKDF-SHA-256, HMAC-SHA-256, HPKE base mode (RFC 9180) with DHKEM(X25519, HKDF-SHA256), HKDF-SHA256 and ChaCha20-Poly1305.

### Deterministic CBOR

Every structure is deterministic CBOR (RFC 8949 section 4.2.1), restricted to unsigned integers, byte strings, text strings, arrays and maps. Maps use small unsigned integer keys. The encoder writes the shortest head and sorts map keys by their encoded bytes. The decoder accepts nothing else and fails on:

- indefinite lengths, heads longer than needed, tags, negative integers, floats and simple values;
- map keys that are not sorted or are repeated, and non integer map keys in structures;
- text that is not UTF-8, bytes after the value, a length larger than the bytes left;
- nesting deeper than 8 levels (envelope structures use 3).

So one value has one encoding and decoding then encoding returns the same bytes. A reader takes each known key once and fails when keys are left over: an unknown field is never ignored.

Two shapes repeat. A **signed pair** is `[body: bstr, sig: bstr 64]`. A **multi signed entry** is `[body: bstr, [sig: bstr 64, ...]]`.

## Value types

| Type              | Wire form                                                                                               |
| ----------------- | ------------------------------------------------------------------------------------------------------- |
| `class`           | uint: 1 content, 2 structure, 3 comment, 4 space, 5 admin, 6 overlay (personal datasets only), 7 self   |
| `op`              | uint: 1 upsert, 2 tombstone, 3 rekey, 4 yjs_update, 5 snapshot                                          |
| `kd` (key domain) | bstr, 1 to 17 bytes: `0x00` the whole Space; `0x01 \|\| share_id`; `0x02 \|\| hash16` of several shares |
| `clock`           | bstr 28: `u64be millis \|\| u32be counter \|\| device`                                                  |

**Row families** (T1): `content`, `structure`, `space` and `admin` form the shared family, `comment`, `overlay` and `self` each only mix with themselves. `Class::family()` returns it. The server binds a `rid` to one family; the crate only exposes the mapping.

**`kd` of several shares**: `0x02 || SHA-256(frame("nookly/kd-shares/v1", id_1, ..., id_n))[0:16]` with the share ids sorted ascending and without duplicates. No share is `0x00`, one share is `0x01`.

**Clock**: byte order is clock order. `millis` is at most 9,999,999,999,999 and `counter` at most 999,999, so the text form of the sync engine (`<13 digits>-<6 digits>-<device>`) holds every binary clock. The device `ff ff ... ff` (16 bytes of `0xff`) is the text device `server`, which sorts after every hex device id. The text form accepts a device of 32 lowercase hex digits or `server`, nothing else.

## Key schedule

Every label is frozen with v1. `dataset`, `epoch` (`u32be`), `kd` (bytes), `scope_id` and similar are frame parts.

| Key or id                                               | Derivation                                                                                                   |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `DK_e(kd)`, domain key                                  | `HKDF(SRK_e, frame("nookly/domain/v1", dataset, epoch, kd))`                                                 |
| `IK_e(item)`, cell key of an item                       | `HKDF(DK, frame("nookly/item/v1", scope_id))`                                                                |
| Cell key of Space tables (no `scope_id`)                | `HKDF(DK, frame("nookly/space-cells/v1"))`                                                                   |
| `K_index`, members only                                 | `HKDF(SRK_0, frame("nookly/index/v1", dataset))`, stable across epochs                                       |
| `K_idx_item`                                            | `HKDF(K_index, frame("nookly/index-item/v1", scope_id))`, handed to guests                                   |
| `scope_id` of an entity                                 | `HMAC16(K_index, frame("nookly/scope/v1", entity_id))` (FINDINGS 11)                                         |
| `rid` of a row                                          | `HMAC16(index_key, frame("nookly/rid/v1", table, u16be(pk parts), pk_1, ..., pk_n))`                         |
| `fid` of a field                                        | `HMAC16(index_key, frame("nookly/fid/v1", table, field))`                                                    |
| `rid` of a Yjs update                                   | `HMAC16(index_key, frame("nookly/yjs/v1", update_id))`                                                       |
| `rid` of a snapshot                                     | `HMAC16(index_key, frame("nookly/snapshot/v1", snapshot_id))`                                                |
| `kcv` of `SRK_e`                                        | `HMAC16(SRK_e, frame("nookly/kcv/v1", dataset, epoch))`                                                      |
| `kcv_kd` of `DK_e(kd)`                                  | `HMAC16(DK, frame("nookly/kcv-kd/v1", dataset, epoch, kd))`                                                  |
| Device name key                                         | `HKDF(ARK, frame("nookly/device-name/v1"))`                                                                  |
| Awareness key                                           | `HKDF(item_key, frame("nookly/awareness/v1", epoch))`, never stored                                          |
| `kcv_wrapped` (ARK, device data keys, notification key) | `HMAC16(secret, frame("nookly/kcv-wrap/v1", [purpose], scope, generation))`; `kcv_ark` is the purpose 3 case |
| Identity fingerprint                                    | `SHA-256(frame("nookly/identity/v1", x25519 public, ed25519 public))`                                        |
| Recovery wrap key                                       | `HKDF(entropy, frame("nookly/recovery/wrap"))`                                                               |
| Recovery root seed                                      | `HKDF(entropy, frame("nookly/recovery/root"))`, the Ed25519 seed of the recovery root                        |

`index_key` is `K_idx_item(scope_id)` for a cell with a `scope_id` and `K_index` for a Space table. A member computes `K_idx_item` from `K_index`. A guest takes it from the encrypted `item_index_keys` cell and never holds `K_index`. A member holds `SRK_e` for the epochs it can read; `SRK_0` also gives `K_index`. A guest holds `DK_e(kd)` grants.

**Backward chain row** of epoch `e`: `seal_box(SRK_{e+1}, aad = frame("nookly/chain/v1", dataset, u32be(e)), SRK_e)`. 72 bytes.

**Box** (`seal_box`): `nonce (24, random) || XChaCha20-Poly1305(key, nonce, aad, plaintext)`. Shorter than 40 bytes or a wrong tag opens as nothing.

**ARK box**: `seal_box(ARK, aad = frame("nookly/ark-box/v1", [purpose], account, u32be(generation)), plaintext)`. Purpose 1 holds the identity secrets (`x25519 secret (32) || ed25519 seed (32)`), purpose 2 the personal dataset key.

**Recovery box**: `seal_box(recovery wrap key, aad = frame("nookly/recovery-ark/v1", account, u32be(generation)), ARK)`.

## Cell envelope

A cell is one field of one row, a row tombstone, a rekey, one Yjs update or one snapshot.

### Wire form

```
envelope = CBOR [ aad: bstr, nonce: bstr 24, ct: bstr, sig: bstr 64 ]
```

- `aad` is the deterministic CBOR of the header map. The server reads it and cannot change it: it is the AEAD associated data and signed.
- `ct = XChaCha20-Poly1305(cell key, nonce, aad, padded plaintext)`, at least 16 bytes (the tag), at most 1 MiB.
- `sig = Ed25519(device key, domain || u32be(len(aad)) || aad || nonce || SHA-256(ct))`.
- `domain` is `nookly/cell/v1` for ops 1 to 3, `nookly/yjs-update/v1` for op 4, `nookly/snapshot-cell/v1` for op 5. The op is read from the header before verifying, so a cell cannot move between domains: changing the op breaks the signature.
- The nonce is 24 random bytes per cell.

The cell key is `IK` of the cell's `scope_id` under `DK_epoch(kd)`, or the Space cells key without `scope_id`.

### Header map (`aad`)

| Key | Name           | Type              | Notes                                        |
| --- | -------------- | ----------------- | -------------------------------------------- |
| 1   | `v`            | uint              | 1                                            |
| 2   | `suite`        | uint              | 1                                            |
| 3   | `dataset`      | bstr 16           |                                              |
| 4   | `scope_id`     | bstr 16 or empty  | empty for Space tables                       |
| 5   | `class`        | uint              |                                              |
| 6   | `op`           | uint              |                                              |
| 7   | `rid`          | bstr 16           |                                              |
| 8   | `fid`          | bstr 16 or empty  | empty for tombstones and document ops        |
| 9   | `epoch`        | uint, fits `u32`  |                                              |
| 10  | `kd`           | bstr              | 1 to 17 bytes                                |
| 11  | `clock`        | bstr 28           |                                              |
| 12  | `base_clock`   | bstr 28, optional | absent unless needed (spike 5)               |
| 13  | `log_seq`      | uint              | the membership log entry the writer had seen |
| 14  | `log_hash`     | bstr 16           | first 16 bytes of that entry's hash (T13)    |
| 15  | `device_id`    | bstr 16           | the signing device                           |
| 16  | `prev_ct_hash` | bstr 32, optional | only for op 3                                |

Shape rules (a header that breaks one is malformed):

| Op           | `fid`   | `prev_ct_hash` | Other                                                |
| ------------ | ------- | -------------- | ---------------------------------------------------- |
| 1 upsert     | present | absent         |                                                      |
| 2 tombstone  | empty   | absent         |                                                      |
| 3 rekey      | either  | present        | `fid` follows the cell it replaces                   |
| 4 yjs_update | empty   | absent         | no `base_clock`, `scope_id` present, class `content` |
| 5 snapshot   | empty   | absent         | the same as op 4                                     |

### Plaintext map

All plaintexts are deterministic CBOR maps whose last entry (key 5) is a zero pad.

| Op                                  | Keys                                                                                         |
| ----------------------------------- | -------------------------------------------------------------------------------------------- |
| 1 upsert, 3 rekey with a field      | 1 `table` text, 2 `pk` array of text, 3 `field` text, 4 `value` bstr, 5 `pad`                |
| 2 tombstone, 3 rekey of a tombstone | 1, 2 and 5 only: field and value are absent together                                         |
| 4 yjs_update                        | 1 `update_id` bstr 16, 2 `update` bstr (at most 512 KiB), 5 `pad`                            |
| 5 snapshot                          | 1 `snapshot_id` bstr 16, 2 `state_vector` bstr, 3 `content_hash` bstr 32, 4 `state`, 5 `pad` |

`value` is the sync engine's encoding of the value (its JSON text today). The crate keeps it opaque.

**Snapshot `state`** (E6) is exactly one of two shapes under key 4: a byte string with the Yjs state inline (at most 512 KiB, `MAX_SNAPSHOT_INLINE_LEN`), or a pointer map `{5 blob_id (16), 6 blob_key (32), 7 size (uint, plaintext bytes)}` to a blob stream (see Blob streams) for a bigger state. Any other type, a pointer with a missing, extra or wrongly sized key, or an inline state over the limit is refused (`BadPlaintext`, `TooLarge` for the inline limit). `content_hash` and the second device ack work the same for both shapes.

**Content rules**: `table` and `field` are 1 to 64 bytes. `pk` has 1 to 4 parts of 1 to 512 bytes each. `field` and `value` are both present or both absent.

**Padding**: Let `U` be the length of the plaintext encoded with an empty pad (`5: h''`, two bytes). If `U >= 4096` the pad is empty. Otherwise the pad is zero bytes, sized so the whole plaintext is the smallest multiple of 32 that is at least `U` and that a pad can reach exactly (a pad of `p` bytes takes `head_len(p) + p` bytes). A receiver recomputes the pad length: a pad with a non zero byte or the wrong length is `BadPadding`.

**`rid` and `fid` bind the plaintext**: the receiver recomputes `rid` from `(table, pk)` (or `update_id`, `snapshot_id`) and `fid` from `(table, field)` and compares them with the header (protection against swapping). Tombstones carry `table` and `pk` in `ct` for this (FINDINGS 1).

**Class `self`** (T1): the header `scope_id` equals the signer's account id and the first `pk` part equals the account id as a lowercase UUID with dashes.

### Sealing

`seal_cell(keys, draft, signer, rng)` checks the content limits (`SealError::Content`), the op against the body (`Shape`), takes the index and cell keys (`MissingKey`), builds the header with `rid` and `fid` from the content, and refuses a ciphertext over 1 MiB (`TooLarge`). `seal_parts` builds an envelope from raw parts with no checks, for tests and negative vectors only.

### Receiver order

`open_cell(bytes, ctx)` runs these steps in order; the first failure is the result.

1. Envelope longer than 1 MiB + 1024, or `ct` over 1 MiB: `TooLarge`. Not four byte strings, nonce not 24, signature not 64, `ct` under 16: `Malformed`.
2. Read the header. Wrong `v` or `suite`: `UnknownVersion`, or `AboveLogLimit` when the pinned log's newest limits are lower than the cell's (T22). Unknown class: `UnknownClass`. Unknown op: `UnknownOp`. A non canonical header, a missing or unknown key, wrong lengths or a shape rule broken: `Malformed`.
3. `dataset` differs from the receiver's: `WrongDataset`.
4. Signing device not in the directory: `UnknownSigner` (nothing to verify with, parked as `key`). Device without a signing key (`legacy_device`): `LegacySigner`.
5. Signature does not verify: `BadSignature`. From here on the header is the signer's own word and the result is attributed (E3).
6. The clock's device must belong to the signer's account (FINDINGS 21): else `ForeignClock`.
7. Device revoked and the cell's clock is at or above the cut: `Revoked` (T11).
8. Clock further ahead of the receiver's own time than 1 hour (shared dataset) or 24 hours (personal): `ClockAhead` (T2). The receiver's time is never a server value (T5).
9. With a pinned log: the epoch's suite must be the cell's suite (`SuiteMismatch`, T18); a signer whose account the pinned log removed is `FromRemoved` (T6, R2): when the cell arrives `Live` (after the receiver pinned the removal), when it is `History` and lies after the `remove` in server order, or when its claimed `log_seq` is at or after the removal. The claimed `log_seq` alone never clears a cell; a `log_hash` that differs from the pinned entry at `log_seq` is `LogFork` (T4); a `log_seq` the log has not reached is accepted and reported as `LogRef::Ahead` for the caller to pull the log.
10. No key for the epoch, domain or item: `MissingKey`.
11. AEAD open fails: `Decrypt`. Plaintext malformed: `BadPlaintext`. Padding wrong: `BadPadding`. Content out of limits: `BadPlaintext`. Yjs update over 512 KiB: `TooLarge`.
12. `rid` does not match: `RidMismatch`. Field present on only one side (plaintext against header): `Shape`. `fid` does not match: `FidMismatch`.
13. Class `self` check: `SelfMismatch`.
14. The role check supplied by the caller (`RoleCheck`, generated from the schema registry) gives `Role` or `UnknownTable`.

The result is an `OpenedCell`: header, decoded body, the signer's account from the directory (never the server's stamp, FINDINGS 22), `ct_hash`, and `log_ref`.

**Attribution** (E3). `open_cell_attributed` returns an `OpenResult { result, attributed }`; `open_cell` is the same without the flag. `attributed` is true only after the signature verified (step 5) and the dataset matched (step 3). A failure before that point reads header bytes nobody has verified, and a server can edit them, so it is unattributed: `TooLarge` and `Malformed` of the envelope, the version errors, `WrongDataset`, `UnknownSigner`, `LegacySigner`, `BadSignature` and `Internal`. Counts per author and "report to owner" use only attributed results. `LegacySigner` cannot be moved behind the signature check because a legacy device has no key to verify with: it stays at step 4 and is unattributed.

**Arrival** (R2). The context carries `arrival`: `Live`, or `History { after_removal }`, where `after_removal` says whether the cell lies after the signer's `remove` entry in server order. The caller knows both, the crate never reads server order. A batch is one flag: the engine splits a history range at every pinned `remove`, so each batch lies fully before or fully after the removals it contains.

**Rekey** is two steps (the hardening list of `02`): `open_cell` checks it like any cell, then `check_rekey(opened, local_ct_hash, local_clock, local_value)` requires op 3, `prev_ct_hash` equal to the hash of the ciphertext held locally, the same clock and the same value. Otherwise `RekeyMismatch` (reason `decrypt`). Whether the signer may rekey (an owner) is the `RoleCheck`.

### Errors and receiver reasons

`OpenError::disposition()` returns `Quarantine(reason)` or `Park(Key)`; `reason()` returns the name used in quarantine markers, vectors and batch output.

| Reason    | Handling                                                         | Errors                                                                                                                                                                                         |
| --------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `key`     | park, retry on new keys, devices, app start and sync             | `UnknownSigner`, `MissingKey`                                                                                                                                                                  |
| `decrypt` | quarantine                                                       | `BadSignature`, `Decrypt`, `RekeyMismatch`                                                                                                                                                     |
| `scope`   | quarantine, hostile                                              | `TooLarge`, `Malformed`, `WrongDataset`, `LegacySigner`, `ForeignClock`, `BadPlaintext`, `BadPadding`, `Shape`, `RidMismatch`, `FidMismatch`, `AboveLogLimit`, `SuiteMismatch`, `SelfMismatch` |
| `role`    | quarantine, an owner can adopt                                   | `Role`, `FromRemoved`                                                                                                                                                                          |
| `unknown` | quarantine, never discarded by the user, retried after an update | `UnknownVersion`, `UnknownClass`, `UnknownOp`, `UnknownTable`, `Internal`                                                                                                                      |
| `clock`   | quarantine, retried as time passes                               | `ClockAhead { ahead_ms }`; `needs_adoption()` is true above 24 hours                                                                                                                           |
| `fork`    | quarantine until an owner resolves it                            | `LogFork`                                                                                                                                                                                      |
| `revoked` | quarantine, adoptable by re-signing with a trusted device        | `Revoked`                                                                                                                                                                                      |

`Internal` is the batch API's result for a cell whose opening panicked (see Batch API). The `Debug` text of `OpenError` is the name of the variant only (`OpenError::name()`), and `ClockAhead` does not print its number: error text goes to logs and must never carry a header value, a table, field or primary key name (R3). Seal errors are separate: `SealError::{Content, Shape, MissingKey, TooLarge}`.

## Key wraps

HPKE base mode (RFC 9180), suite DHKEM(X25519, HKDF-SHA256) with HKDF-SHA256 and ChaCha20-Poly1305. A wrap is `enc (32) || ct (48)` = 80 bytes: the encapsulated key, the 32 byte secret and the tag. Receivers open only exactly 80 bytes (E7: `MAX_WRAP_LEN` of 256 is only the server's cap, left for a later suite).

```
info = frame("nookly/hpke/v1", [purpose])
aad  = frame("nookly/wrap/v1", [purpose], scope, u32be(epoch), kd or empty, recipient, recipient public key)
```

| Purpose           | Value | Secret                                                    | `scope` | `epoch`    | Needs a statement                               |
| ----------------- | ----- | --------------------------------------------------------- | ------- | ---------- | ----------------------------------------------- |
| `SpaceKey`        | 1     | `SRK_e` to a member identity                              | dataset | epoch      | no, checked by `kcv` in the signed rotate entry |
| `DomainKey`       | 2     | `DK_e(kd)` to a guest identity (needs `kd`)               | dataset | epoch      | no, checked by `kcv_kd`                         |
| `Ark`             | 3     | the ARK to a device                                       | account | generation | yes (FINDINGS 4)                                |
| `DeviceDataKey`   | 4     | the personal dataset key or an `SRK_e` to a `data` device | dataset | epoch      | yes                                             |
| `NotificationKey` | 5     | the account's notification private key to a device        | account | generation | yes                                             |

`recipient` is the account (identity wraps) or the device (device wraps). Only purpose 2 has a `kd`; any other combination is `BadContext`.

### Wrap statement

The signed claim that makes a device wrap trustworthy: a `manage` device or the recovery root says "this wrap, to this device, holds the key with this check value".

```
statement = signed pair [ body, sig ], domain "nookly/wrap-statement/v1"
body = { 1 v, 2 suite, 3 purpose, 4 scope, 5 generation, 6 recipient, 7 recipient_public (32),
         8 wrap_hash (SHA-256 of the wrap, 32), 9 kcv (16), 10 signer (device id, or the account id for the root) }
```

`open_authenticated_wrap` verifies the statement with the signer's public key, checks purpose, recipient id, recipient public key and `wrap_hash` (else `Mismatch`), opens the wrap with the context the statement names, and compares `kcv_wrapped` of the opened secret in constant time (else `Kcv`). The caller checks in the sigchain that the signer may vouch (a current `manage` device or the root); the sigchain `wrap` entry carries `SHA-256(statement)`.

### Errors

`WrapError`: `BadContext`, `Length` (not 80 bytes), `Open` (wrong key, binding or garbage), `Statement`, `Signature`, `Mismatch`, `Kcv`.

## Recovery key

12 words of the BIP39 English list (FINDINGS 36). 128 bits of entropy plus a 4 bit checksum (the first 4 bits of `SHA-256(entropy)`), read 11 bits per word, most significant bit first. Only the encoding is BIP39: the entropy is the key material, with no BIP39 passphrase and no PBKDF2 seed. No password hash is used, because the input is 128 bits of random data. Keys come from the two HKDF labels in the key schedule.

`RecoveryKey::parse` accepts any case and any whitespace, and a word of four letters or more may be shortened to its first four letters when that is unique (E10: kept, it is input only, the key is the entropy and nothing else depends on how it was typed). `RecoveryKey::parse_with_words` also returns the 12 full words that were understood, so the app can show them again for the confirmation step. Errors: `WordCount(n)`, `UnknownWord { position (from 1), suggestions }` (up to 5 words that share the first four letters or are one edit away), `Checksum`.

## Identity, devices and pairing

- **Identity**: an X25519 key (wraps) and an Ed25519 key (signatures). `to_bytes` is `x25519 secret || ed25519 seed`, 64 bytes, kept in an ARK box.
- **Pairing code** (T8): `SHA-256(frame("nookly/pairing/v1", ed25519 public, x25519 public))` is the commitment; the code a QR or a long typed code carries is its first 16 bytes. Verification is constant time. The typed short code through a PAKE is not part of the crate.
- **Device name** (T15, E9): `seal_box(device name key, aad = frame("nookly/device-name/v1", device), name)`, 1 to 64 bytes of UTF-8, so a box is at most 104 bytes (the sigchain allows 128). `clean_device_name` trims, normalises to NFC and then checks: not empty, at most 64 bytes, no control (Unicode category Cc) or format character (Cf, this includes the bidi overrides U+202A to U+202E, the isolates U+2066 to U+2069 and the zero width characters), and no line or paragraph separator (U+2028, U+2029). Sealing seals the cleaned name and refuses one that fails; opening validates again and returns nothing for a name another client sealed without the checks. Names appear in approval dialogs, so one that reorders or hides text would be a spoofing tool.

## Membership log

A log entry is a multi signed entry with the domain `nookly/log/v1`. At most 4096 bytes. Hash: `SHA-256("nookly/log-entry/v1" || body)` (the label is not framed). A cell's `log_hash` is the first 16 bytes. The first entry has `prev_hash` of 32 zero bytes.

### Body map

| Key | Name        | Notes                                                                 |
| --- | ----------- | --------------------------------------------------------------------- |
| 1   | `v`         | 1                                                                     |
| 2   | `suite`     | 1                                                                     |
| 3   | `dataset`   | bstr 16                                                               |
| 4   | `seq`       | uint, from 0                                                          |
| 5   | `prev_hash` | bstr 32                                                               |
| 6   | `op`        | uint, below                                                           |
| 7   | `subject`   | bstr 16, empty when the op has none                                   |
| 8   | `epoch`     | the epoch after this entry                                            |
| 9   | `role`      | uint, only for add and role: 1 owner, 2 editor, 3 commenter, 4 viewer |
| 10  | `signers`   | array of device ids, in signature order                               |
| 11  | `body`      | op specific map, absent when the op has none                          |
| 12  | `time`      | uint, the signer's own time in milliseconds (the time rule below, T5) |

| Op            | Code | Subject | Role | Signers | `body` map                                                                                                                                                                       |
| ------------- | ---- | ------- | ---- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| add           | 1    | yes     | yes  | 1       | 1 `identity` bstr 32 (fingerprint)                                                                                                                                               |
| remove        | 2    | yes     | no   | 1       | 1 `reason`: 1 removed, 2 account_deleted; 2 `evidence` (bstr 32, SHA-256 of the account's `account_closed` sigchain entry), required for reason 2, absent otherwise              |
| role          | 3    | yes     | yes  | 1       | none                                                                                                                                                                             |
| transfer      | 4    | yes     | no   | 2       | none                                                                                                                                                                             |
| rotate        | 5    | no      | no   | 1       | 1 `from`, 2 `to`, 3 `kcv` (16), 4 `members` (array of 32 byte fingerprints), 5 `grants` (array of `[guest (16), kd, kcv_kd (16)]`), 6 `cell_suite`, 7 `max_v`, 8 `rules_version` |
| leave         | 6    | yes     | no   | 1       | none                                                                                                                                                                             |
| space_delete  | 7    | no      | no   | 1       | none                                                                                                                                                                             |
| space_restore | 8    | no      | no   | 1       | none                                                                                                                                                                             |
| rules         | 9    | no      | no   | 1       | 1 `version`, 2 `hash` (32)                                                                                                                                                       |
| cancel        | 10   | no      | no   | 1       | 1 `target_seq`                                                                                                                                                                   |
| create        | 11   | yes     | no   | 1       | 1 `identity` (32), 2 `cell_suite`, 3 `max_v`, 4 `rules_version`                                                                                                                  |
| ack           | 12   | no      | no   | 1       | 1 `target_seq`                                                                                                                                                                   |
| identity      | 13   | yes     | no   | 1       | 1 `identity` (32, the new fingerprint), 2 `sigchain_hash` (32, hash of the `identity_rotate` entry)                                                                              |

Well formedness: `seq` 0 is exactly `create`, with the zero `prev_hash` and epoch 0. A rotate has `to = from + 1`, `epoch = to`, a non empty `members` sorted ascending without duplicates, and `grants` sorted ascending (guest, then `kd`, then `kcv_kd`) without duplicates. A `remove` has `evidence` exactly when its reason is 2.

`LogEntry::verify(signed, signer_keys)` checks size, structure, that the signature count equals `signers`, and every signature (`Signature(i)`). Whether a signer may sign the op is `LogState::apply`'s check (below). A `role` or `add` entry with role owner is malformed: owners arrive only through `transfer`.

### `LogState`

What a receiver keeps: the hash of every verified entry (pinned, never replaced), the epoch, the limits per epoch (`cell_suite`, `max_v`, `rules_version`), the members (account, role, identity fingerprint), the pending entries, the removals, the cooldowns, the `time` of the head and the active `rules`. `apply(entry, view, delivery)` is the one implementation of who may sign what (FINDINGS E4); TypeScript and the phone only call it. Design, attack table and what a client shows: `log-pending-rules.md`.

- `view` is a `SigchainView` built from the members' sigchains (`ChainSet`). `log_signer(device, at_ms)` gives the account of a signer device, or none when it may not sign log entries then: only a `manage` device that is not revoked at `at_ms` and whose `not_after` is not over. `data` devices sign no log entry at all, `leave` included. A device with no account is `Permission`. `closed_hash(account)` and `identity_rotation(account, hash, identity)` back the evidence of `remove` and the proof of `identity`; `voided(device, at_ms)` is for `rebuild`.
- `delivery` is `Live { now_ms }` or `Catchup { now_ms }` with the receiver's own clock. It can only make a receiver hold an entry; what an accepted entry does depends on the log alone.
- another dataset: `Chain`; an entry already known with the same hash is accepted again; a different entry at a known `seq`, or a successor whose `prev_hash` is not the head's hash: `Fork(seq)`, remembered (T4); a `seq` that is not head + 1: `Chain`; an entry that is not well formed: `Malformed`.
- **Time rule** (E4, E11, P1): `time` is never lower than the previous entry's (`Time`) and never more than 1 hour ahead of `now_ms` (`Clock`, held, retried as time passes), for every entry and every delivery. The live lower bound (never more than 1 hour behind `now_ms`, `Clock`) applies to `ack` only: no pending entry is ever held for being old. A catching up device trusts the signed past.
- `epoch` must be 0 for create, `to` for rotate, else the current epoch (`State`).

| Op              | Who signs (`Permission` otherwise)                         | Also needs (`State` unless noted)                                                                                                          |
| --------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| `create`        | a device of the subject                                    | seq 0                                                                                                                                      |
| `add`           | an owner                                                   | subject not a member, at most 10 members                                                                                                   |
| `remove`        | an owner                                                   | subject is a member, not the signer. A non owner leaves at once, an owner is pending. Reason 2: the evidence matches (`Evidence`), at once |
| `leave`         | a device of the subject                                    | an owner needs another owner left after all pending entries                                                                                |
| `role`          | an owner                                                   | subject is a member, the role differs. Demoting another owner is pending, self demotion is at once while another owner stays               |
| `transfer`      | `[offering owner, subject]` in that order                  | subject is an editor of another account, fewer than 5 owners                                                                               |
| `rotate`        | an owner                                                   | `from` is the epoch, limits do not go down (`Downgrade`), `members` is exactly the sorted identities of the members (`Members`, E5)        |
| `space_delete`  | an owner                                                   | not deleted, no pending delete. Pending when another owner exists, at once for a sole owner                                                |
| `space_restore` | an owner                                                   | deleted                                                                                                                                    |
| `rules`         | an owner                                                   | not below the active version (`Downgrade`), not above the epoch's `rules_version`                                                          |
| `cancel`        | any owner, the signer and the target of the entry included | the target is still pending (not settled in log order); starts the cooldown                                                                |
| `ack`           | an owner whose account did not sign the target             | the target is pending and has no ack yet                                                                                                   |
| `identity`      | a device of the subject, any role, not frozen              | the subject is a member, the fingerprint is new, the sigchain backs it (`Evidence`)                                                        |

A Space that is `deleted` refuses `add`, `role`, `transfer`, `rotate`, `rules` and `space_delete`. Pending means an owner removal, an owner demotion or a Space delete while another owner exists. The wait starts with the `time` of the first `ack` of another owner and lasts 24 hours; with no ack the entry waits for good. A later entry that is not a `cancel` and whose `time` reaches `ack.time + 24 h` settles it first, so the outcome is a function of the log; a `cancel` is valid as long as the entry is not settled, whatever its own `time` says. After a `cancel`, the account that signed the cancelled entry cannot start a pending entry against the same subject for 7 days of log time (`Cooldown`). An owner under a pending removal or demotion (frozen) may only `cancel`, `leave` and `ack`. At least one owner remains after all pending entries take effect. A pending entry whose signer is no longer an owner when it would take effect is dropped.

`PENDING_RULES` is the switch (FINDINGS S2): while it is off, `remove` of an owner, `role` that demotes another owner and `space_delete` while another owner exists are refused with `PendingUnsupported` and nothing else changes. `LogState::with_pending_rules(true)` turns them on for tests.

`LogState::rebuild(entries, voids, view, now_ms)` folds all stored entries into a fresh state after the sigchain voided a device (FINDINGS T11, 15): entries `voids` names are skipped, entries that fail in the state without them are skipped as dependent (one pass in order is the fixpoint), skipped entries stay pinned (hash and `seq`), so the chain and later `prev_hash` values do not change. A skipped `rotate` keeps its epoch, because cells may be encrypted under it, with the limits of the epoch before it. The result lists every skipped entry and `keys_stale()` is true: owners write a new `rotate`. `keys_stale()` is also true after a member left or was removed until the next `rotate` ("keys not yet changed"), so the first owner device that sees an owner removal settle writes the `rotate` that completes it.

The `rules` hash is `SHA-256("nookly/rules/v1" || RFC 8785 canonical JSON of packages/shared/src/generated/rules.json)` (the whole file). `KNOWN_RULES` lists the versions this client knows; `rules_status()` is `Unset`, `Known` or `NewerClientNeeded` (a hash this client does not know: park what depends on it as `unknown`, never hostile). A test recomputes the hash from the committed file, so changing `rules.json` means updating `KNOWN_RULES`.

Queries: `role_at(account, at_ms)`, `removal_at(account, at_ms)` and `deleted_at(at_ms)` settle pending entries virtually, `removed_at(account)` is the `seq` of the entry that made a removal final, `pending()` lists what waits (with `ack_time` and `effective_ms()`), `members()` the members at the head, `keys_stale()` the state above.

`check_ref(log_seq, log_hash)` is `Known`, `Fork` (hash differs) or `Ahead` (the log has not reached it).

### Key ack

A signed pair `[body, sig]` with domain `nookly/key-ack/v1`, at most 4096 bytes. Body: `{1 v, 2 suite, 3 dataset, 4 epoch, 5 device_id, 6 kcv (16), 7 log_seq}`. A device sends it after checking `kcv` against the rotate entry.

## Account sigchain

A multi signed entry with the domain `nookly/sigchain/v1`, at most 4096 bytes. Hash: `SHA-256("nookly/sigchain-entry/v1" || body)`.

### Body map

| Key  | Name         | Notes                                                               |
| ---- | ------------ | ------------------------------------------------------------------- |
| 1, 2 | `v`, `suite` | 1, 1                                                                |
| 3    | `account`    | bstr 16                                                             |
| 4    | `seq`        | uint, from 0                                                        |
| 5    | `prev_hash`  | bstr 32 (zeros for seq 0)                                           |
| 6    | `time`       | the signer's time in ms                                             |
| 7    | `op`         | uint                                                                |
| 8    | `signers`    | array of bstr: `00` root, `01` identity key, or a 16 byte device id |
| 9    | `body`       | op specific map, absent for ops 8 and 9                             |

| Op              | Code | Allowed signers                                    | `body` map                                                                                                                                                                                                            |
| --------------- | ---- | -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| genesis         | 1    | root (only at seq 0)                               | 1 `root_public`, 2 `identity_wrap`, 3 `identity_sign` (32 each)                                                                                                                                                       |
| device_add      | 2    | one `manage` device or root                        | 1 `device`, 2 `signing_key`, 3 `wrap_key`, 4 `platform` (1 ios, 2 android, 3 mac, 4 windows, 5 linux, 6 cli), 5 `scope` (1 manage, 2 data), 6 `not_after` (ms, 0 none), 7 `created`, 8 `name_box` (at most 128 bytes) |
| legacy_device   | 3    | one device or root                                 | 1 `device` (a pre E2EE id that may appear in clocks, no keys, cannot sign, FINDINGS 21)                                                                                                                               |
| device_revoke   | 4    | one device or root; with `trusted_until` root only | 1 `device`, 2 `trusted_until` (clock, optional, T11)                                                                                                                                                                  |
| identity_rotate | 5    | identity key and root, in that order               | 1 `identity_wrap`, 2 `identity_sign`, 3 `generation`                                                                                                                                                                  |
| root_rotate     | 6    | root and one `manage` device, in that order        | 1 `new_root_public`                                                                                                                                                                                                   |
| wrap            | 7    | one device or root                                 | 1 `statement_hash` (SHA-256 of a signed wrap statement, FINDINGS 4)                                                                                                                                                   |
| account_closed  | 8    | one device or root                                 | none (T7)                                                                                                                                                                                                             |
| e2ee_on         | 9    | one device or root                                 | none, monotonic (T9)                                                                                                                                                                                                  |

### `ChainState`

`from_genesis` takes the first entry, which must verify against the `root_public` in its own body. `apply(signed, delivery)`:

- another account: `Chain`; a known `seq` with the same hash is accepted, a different hash is `Fork(seq)`; a `seq` that is not head + 1 is `Chain`; a `prev_hash` that is not the head's is `Fork`;
- after `account_closed` nothing more is accepted (`Closed`);
- the time rule of the membership log applies (E4, E11): `time` is never lower than the previous entry's (`Time`), never more than 1 hour ahead of the receiver's clock, and for a live entry never more than 1 hour behind it (`Clock`, held). A revoke without `trusted_until` cuts at the signer's `time`, so a cut that is too early only quarantines cells as `revoked` (adoptable), and one that is too late is bounded by the 1 hour window;
- each signer's key comes from the state: root is the current root, identity the current identity signing key, a device must be a current `manage` device that is not revoked and whose `not_after` is 0 or at least the entry's `time`. Otherwise `Permission`. A wrong signature is `Signature(i)`;
- a duplicate device, an unknown device in a revoke, or an identity generation that is not the current plus 1 is `State`. A failing entry leaves the state unchanged.

A `device_revoke` without `trusted_until` cuts at `Clock { millis: entry.time, counter: 0, device: zeros }`. With a cut (root only), every entry the device signed with a `time` at or after the cut's `millis` becomes void, and so does everything that depended on those entries (devices they added, and what those added or signed); the state is rebuilt from the entries left. Void entries stay in the chain and in `void_seqs()`.

`add_to_directory(directory)` produces what cells are checked against: signing key and account per device, devices without keys for legacy ones, and the revoke cut. `genesis_hash()` is what a client pins for the account id; `is_start_over(pinned)` is true when the client had pinned another genesis hash and now sees this one (a fork at seq 0, R1: no flag inside the entry, whoever builds a chain could set it); no pin is first contact. Clients then show "verify in person". `log_signer(device, at_ms)` gives the account for the membership log (`manage` devices only). `e2ee_on()` and `is_closed()` expose the monotonic flags. The recovery key's root seed signs genesis, identity rotation, root rotation and cut revokes.

## Formats outside the cell (T19)

### Blob streams

A blob is cut into chunks of `chunk_size` (1 to 1,048,576 bytes, 1 MiB by default). The stream is canonical (E1), so one plaintext has exactly one valid stream: every chunk but the last holds exactly `chunk_size` bytes; the last holds 1 to `chunk_size` bytes and is empty only for an empty blob, which is one empty last chunk. The sealer refuses an empty last chunk after other chunks and the opener fails it with `ChunkLength`. The key is a random 32 byte blob key kept in the encrypted referencing row (or in a snapshot pointer). A new upload, a re-upload and a re-encryption always take a new blob key and a new stream header, so a nonce never repeats under one key. The stream header is 16 random bytes stored next to the blob.

```
nonce(24) = header (16) || u32be(index) || last (1: 0 or 1) || 00 00 00
aad       = frame("nookly/blob-chunk/v1", dataset, blob_id, u32be(chunk_size), header, u32be(index), [last])
chunk     = XChaCha20-Poly1305(blob key, nonce, aad, plaintext)    (16 bytes longer than the plaintext)
```

`index` starts at 0 and grows after every chunk but the last. Reordering, dropping, repeating, cutting off or changing a chunk fails to open. `BlobOpener::finish` fails with `Truncated` unless the last chunk was opened. The construction is the STREAM scheme (random nonce prefix, a counter and a final flag) on XChaCha20-Poly1305; it is not libsodium `secretstream`, which keeps phones free of a libsodium binding (E1, T19 amended). Errors: `ChunkSize`, `ChunkLength`, `Finished`, `Open`, `Truncated`, `TooMany`.

### Blob manifest

A signed pair with domain `nookly/blob-manifest/v1`. Body `{1 v, 2 suite, 3 dataset, 4 blob_id, 5 chunk_size, 6 total_size (plaintext bytes), 7 header (16), 8 stream_hash, 9 device_id}`. `stream_hash` is SHA-256 over every chunk ciphertext in order. The verifier rejects a `chunk_size` outside 1 to 1 MiB.

### Snapshot ack

A signed pair with domain `nookly/snapshot-ack/v1`. Body `{1 v, 2 suite, 3 dataset, 4 snapshot_id, 5 content_hash (32), 6 device_id}`. A snapshot (op 5) counts only after an ack from a device other than its writer with the same `content_hash` that the acker computed itself (`SnapshotAck::confirms`, constant time compare).

### Awareness frame

A signed pair with domain `nookly/awareness-msg/v1`, at most 2048 bytes in total. Body `{1 v, 2 suite, 3 dataset, 4 scope_id, 5 device_id, 6 epoch, 7 counter, 8 nonce (24), 9 ct}`. The payload is sealed with the awareness key, nonce 24 random bytes and `aad = frame("nookly/awareness/v1", dataset, scope_id, device_id, u32be(epoch), u64be(counter))`. `counter` grows per connection. `open` checks dataset and scope against what the receiver expects (`Binding`), the signature (`Signature`), that the counter is above the last one seen (`Replay`) and the AEAD (`Open`), and stores the new counter only on success. Other errors: `TooLarge`, `Malformed`, `UnknownVersion`.

### Mailbox entry

HPKE (same suite as wraps) sealed to the recipient's notification public key, at most 4096 bytes.

```
info  = frame("nookly/mailbox-info/v1")
aad   = frame("nookly/mailbox-aad/v1", dataset, entry_id, recipient public key)
inner = CBOR { 1 sender_device (16), 2 kind (uint, 1 to 255), 3 payload, 4 sig (64) }
sig   = Ed25519(sender device key, "nookly/mailbox-sender/v1" || u32be(len(statement)) || statement)
statement = frame(recipient public key, dataset, entry_id, [kind], SHA-256(payload))
```

So an entry never replays to another recipient, dataset or entry id (T16). The receiver opens it, finds the sender's key from its pinned directory (`UnknownSender` when missing), and verifies the signature. Errors: `TooLarge`, `Malformed`, `Open`, `UnknownSender`, `Signature`. `kind` is data and its values are not frozen in v1 (E8): the Collab Planner assigns the numbers with the events list, a receiver shows "New activity in Nookly" for a kind it does not know and never treats it as an error, and 0 is invalid (`Malformed`, when sealing and when opening). Entries up to 2048 bytes are pushed inline and larger ones only by id (`MAILBOX_INLINE_MAX`); the crate only exports that constant.

## Limits

| What                               | Limit                      | Where                                     |
| ---------------------------------- | -------------------------- | ----------------------------------------- |
| Ciphertext of a cell               | 1 MiB (1,048,576)          | `MAX_CT_LEN`                              |
| Envelope                           | 1 MiB + 1024               | `MAX_ENVELOPE_LEN`                        |
| Table or field name                | 64 bytes                   | `MAX_NAME_LEN`                            |
| Primary key                        | 4 parts of 512 bytes       | `MAX_PK_PARTS`, `MAX_PK_PART_LEN`         |
| Yjs update                         | 512 KiB                    | `MAX_YJS_UPDATE_LEN`                      |
| Snapshot state, inline             | 512 KiB                    | `MAX_SNAPSHOT_INLINE_LEN`                 |
| Padding                            | multiple of 32 below 4096  | `PAD_TO`, `PAD_BELOW`                     |
| Clock ahead, shared dataset        | 1 hour                     | `MAX_CLOCK_AHEAD_SHARED_MS`               |
| Clock ahead, personal dataset      | 24 hours                   | `MAX_CLOCK_AHEAD_PERSONAL_MS`             |
| Clock ahead, needs adoption        | above 24 hours             | `CLOCK_ADOPT_AHEAD_MS`                    |
| Log entry, key ack, sigchain entry | 4096 bytes                 | `MAX_LOG_ENTRY_LEN`, `MAX_ENTRY_LEN`      |
| Device name, sealed name           | 64 bytes, 128 bytes        | `MAX_DEVICE_NAME_LEN`, `MAX_NAME_BOX_LEN` |
| Wrap                               | exactly 80 bytes (cap 256) | `WRAP_LEN`, `MAX_WRAP_LEN` (E7)           |
| Blob chunk                         | 1 MiB                      | `BLOB_CHUNK_SIZE`                         |
| Awareness frame                    | 2048 bytes                 | `MAX_AWARENESS_LEN`                       |
| Mailbox entry                      | 4096 bytes (inline 2048)   | `MAX_MAILBOX_LEN`, `MAILBOX_INLINE_MAX`   |
| Batch                              | 500 cells, 8 MiB framed    | `MAX_BATCH_CELLS`, `MAX_BATCH_BYTES`      |
| CBOR nesting                       | 8 levels                   | `MAX_DEPTH`                               |
| Recovery key                       | 12 words                   | `WORD_COUNT`                              |

Everything that parses bytes checks its limit before decoding. Every `frame` part in a derivation is bounded by these limits, so the 65,535 byte part limit of `frame` is never reached from received data.

## Batch API

The phone calls `open_cells_framed` through an Expo module so the bridge is crossed once per batch of up to 500 cells. The wrapper only copies bytes in and out.

```
input  = count times ( u32be(len) || envelope )          at most 500 cells and 8 MiB
output = count times ( status u8 || u32be(len) || payload ) in input order
         status 0: payload = OpenedCell CBOR
         status 1: payload = CBOR { 1: reason text, 2: error name text, 3: attributed (uint 0 or 1) }
```

Contract:

- `open_cells_framed(input, ctx) -> Result<Vec<u8>, BatchError>` returns `Err(TooLarge)` for more than 8 MiB or more than 500 cells and `Err(Framing)` for a length that does not fit the bytes left or a cut off length. That is the whole batch failing; no partial output.
- Every length is checked against what is left. The function never panics on any input (random and mutated input is fuzzed in the tests); an envelope over the limit is a status 1 record (`scope`), not an error of the batch.
- One bad cell never stops the rest. A cell that fails is a status 1 record. Even a bug that panics inside one cell is caught and reported as that cell's `Internal` error (`unknown`, unattributed, kept and retried after an update). The catch needs panics to unwind (E2): the desktop release profile no longer sets `panic = "abort"`, a crate test pins that, and the phone module must build the crate with unwinding too.
- `reason` is one of `decrypt`, `scope`, `role`, `unknown`, `clock`, `fork`, `revoked` or `key`. The second field is the name of the error variant and nothing else (R3: never a header value, table, field or primary key name), the third is the attribution of the failure (E3, see Receiver order).
- The context carries the `arrival` for the whole batch (R2, see Receiver order).

`OpenedCell` CBOR keys: 1 `rid`, 2 `fid` (empty for none), 3 `scope_id` (empty for none), 4 `class`, 5 `op`, 6 `epoch`, 7 `kd`, 8 `clock`, 9 `base_clock` (absent if none), 10 `log_seq`, 11 `device_id`, 12 `signer_account`, 13 `ct_hash`, 14 `log_hash`. A row adds 15 `table`, 16 `pk`, and 17 `field` and 18 `value` (absent for tombstones). A Yjs update adds 19 `update_id` and 20 `update`. A snapshot adds 21 `snapshot_id`, 22 `state_vector`, 23 `content_hash` and either 24 `state` (inline) or 25 `blob_id`, 26 `blob_key` and 27 `blob_size` (E6).

`open_cells(envelopes, ctx)` is the same without the framing and returns one `Result<OpenedCell, OpenError>` per envelope.

## Test vectors

`packages/shared/src/generated/crypto-vectors.json` is written by `crates/nookly-crypto/tests/vectors.rs` from fixed seeds (no randomness: every secret and nonce comes from a label). A test fails when the committed file differs from what the generator writes; `NOOKLY_UPDATE_VECTORS=1 cargo test --test vectors` rewrites it after a deliberate format change. Never edit it by hand.

Sections and counts (of the last regeneration; the freeze regenerates them): `cbor` 9 positive and 12 negative, `padding` 18, `key_schedule` (every derived key and id of the table above, 21 groups) with 6 negative, `cells` 14 positive and 40 negative (with 10 receiver contexts), `batch` 4 negative, `wraps` 2 positive and 7 negative plus 2 negative authenticated ARK wraps, `recovery` 3 reference, 4 negative parses and 2 forgiving parses, `log` 3 entries, 4 negative and the `rights` scripts (who may sign what, pending refused or on, the backdated removal, the time rule, identity and evidence, the known rules hashes) with a rebuild after a cut, `sigchain` (entries, hashes, the state after a revoke with a cut, pairing, device name) with 4 negative, `formats` negative cases for blobs (7), awareness (4) and mailbox (4).

## Decisions

Where the implementation follows `FINDINGS.md` or the spike 5 proposals over the older text in `02-crypto-keys-envelope.md`, or makes the consequence of one explicit.

1. **`rid` and `fid` are 16 bytes** (spike 5), not 32 bytes as the table of `02` says.
2. **Clocks are 28 byte binary** `(u64 millis, u32 counter, 16 byte device)` (spike 5), not text up to 64 bytes, and `base_clock` is optional. The device stays inside the clock for the migration (FINDINGS 21). The text form still parses and prints, and its range limits the binary form.
3. **`kd` is binary, 1 tag byte plus 16 bytes, at most 17 bytes** (FINDINGS 20), not `s:<share_id>`.
4. **`scope_id` is `HMAC16(K_index, "scope" | entity_id)`** (FINDINGS 11). As a consequence `K_idx_item` and the item key derive from `scope_id`, not from the entity id as `02` writes it, so a guest never learns an entity id.
5. **The signature has a length prefix** (FINDINGS 34): `domain || u32be(len(aad)) || aad || nonce || SHA-256(ct)`. `aad` is the deterministic CBOR header map.
6. **Tombstones carry a ciphertext** of `{table, pk}` so receivers recompute `rid` (FINDINGS 1). `02` says a tombstone has an empty `ct`.
7. **Every derivation input is framed** with `u16be` lengths and a label, which is more than the plain concatenations of `02`. Labels are frozen with v1.
8. **`log_hash` is 16 bytes** and `log_seq` a `u64`, both in the header and the signature (T13).
9. **Ops 4 and 5 are cells** with their own signature domains, `scope_id` of the document and class `content` (T19). Snapshots count only after a signed ack from a second device (T19).
10. **Quarantine reasons** `clock` (T2), `fork` (T4), `revoked` (T11) and `role` for a removed signer (T6) exist, and `unknown` against `scope` is decided by the pinned log's limits (T22): above the log's `max_v` or suite is `scope`, within it but unreadable is `unknown`. The `unknown` reason is never discarded by the user.
11. **The membership log is the version authority** (T22) and fixes the suite per epoch (T18): `create` and `rotate` carry `cell_suite`, `max_v` and `rules_version`; a rotate may not lower any of them. Sigchain entries carry their own `suite`.
12. **Class `self`** needs the signer's account as plaintext `scope_id` and as the first `pk` part (T1), and row families are exposed for the server (T1).
13. **ARK, data key and notification key wraps need a signed statement** with a key check value, vouched by a sigchain `wrap` entry (FINDINGS 4). `data` devices never get the ARK and cannot sign sigchain entries (FINDINGS 6).
14. **Sigchain**: `trusted_until` is a clock, root only, and voids the device's entries and what depended on them (T11); `root_rotate` needs the old root and a current `manage` device (T17); `account_closed` ends the chain and `e2ee_on` is monotonic (T7, T9); device certificates have plaintext coarse fields and a sealed name under `HKDF(ARK, "device-name")` (T15); `legacy_device` entries carry pre E2EE device ids (FINDINGS 21); the genesis has no `signed_by_old_key` flag, a "start over" is a pinned genesis that changed (R1).
15. **Pairing commits to both public keys** with a 128 bit code (T8).
16. **Mailbox entries** carry the sender's signature over recipient key, dataset, entry id, type and a payload hash (T16).
17. **The recovery key is 12 BIP39 words** with no password hash (FINDINGS 36).
18. **The rekey check** (`prev_ct_hash`, same clock, same value) is the hardening list of the plan; a failing check is `decrypt`.
19. **Receivers take time from their own clock** and never from the server (T5): the crate has no server time input.
20. **Ed25519 verification is strict** (canonical `S`, no small order keys). The plan names Ed25519 only.
21. **`v` and `suite` are CBOR unsigned integers** in every structure; the plan says `u8`.
22. **The blob stream is not libsodium's `secretstream`** (T19 names it): it is XChaCha20-Poly1305 per chunk with the chunk index and a final flag in the nonce and the associated data. This deviates from T19 on purpose (E1). The stream is canonical and every upload takes a new blob key.
23. **Snapshot state is inline or a blob pointer** (E6): at most 512 KiB inline, a bigger state is a chunked, resumable blob stream. No larger cell limit.
24. **Verify before blaming** (E3): `ForeignClock` is decided after the signature, `UnknownSigner` stays before it and parks, and every result carries `attributed`, true only after a verified signature and a matching dataset.
25. **A removed signer is decided by arrival, not by the claimed `log_seq`** (R2).
26. **Failure text is the variant name only** (R3).
27. **Panics unwind** (E2): the per cell catch in the batch API needs it, so the desktop release profile does not abort on panic. The desktop app still ends on every other panic, from its panic hook (`panic_hook.rs`): it lets a panic through only while `batch::panic_is_caught()` is true. An app that lives on after a panic could stop saving without anybody noticing.
28. **Not frozen or kept as is**: mailbox `kind` values (E8), exactly 80 byte wraps with the server's 256 cap (E7), four letter recovery words (E10), the maximum clock of year 2286, which a later `v` can lift (E12), and device names of 64 bytes with the checks above (E9).

## Closed and open questions

Answered by the review of 2026-12-09 (`collab-e2ee-plan/FINDINGS.md`, E1 to E12, R1 to R3). The numbers are the review's.

| Question                             | Answer                                                                                                                                                                   |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Blob stream (E1)                     | Keep the own STREAM construction with the canonical rules above.                                                                                                         |
| Panic safety (E2)                    | Unwind everywhere untrusted bytes are parsed. The desktop profile is changed. The engine crash guard is a next step below.                                               |
| Reason from unsigned data (E3)       | Verify first, `attributed` on every result (Receiver order).                                                                                                             |
| Snapshot size (E6)                   | Inline up to 512 KiB, else a blob pointer.                                                                                                                               |
| `MAX_WRAP_LEN` (E7)                  | The receiver takes exactly 80 bytes, 256 stays the server's cap.                                                                                                         |
| Mailbox `kind` (E8)                  | Not frozen, unknown is "new activity", 0 is invalid.                                                                                                                     |
| Device names (E9)                    | 64 bytes, NFC, no control or format characters, not empty after trimming.                                                                                                |
| Recovery words (E10)                 | Four letters stay, parsing returns the full words for the confirmation.                                                                                                  |
| Maximum clock (E12)                  | Accepted, a later `v` can lift it.                                                                                                                                       |
| Log and sigchain rules (E4, E5, E11) | In the crate: `LogState::apply` and `ChainState::apply`. The pending rules stay off (`PENDING_RULES`, S2) until the audit's changes to `log-pending-rules.md` are built. |

Still open, next steps:

1. **Engine crash guard** (E2, engine side, not in the crate): remember "opening batch (dataset, range)" before a batch; after a crash at start, open that range cell by cell with the same guard and park a cell that crashes as `unknown`.
2. **Phone build** must use unwinding for the crate (the Expo module), like the desktop profile.
3. **Batch arrival** is one flag per batch: the engine has to split a history range at every pinned `remove`.
4. **Vectors** have no `arrival` field yet (the committed contexts are `History` before the removal), and the pointer snapshot and the new failure text are not in the committed file until it is regenerated.
