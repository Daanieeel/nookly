# Crypto, keys and envelope

Key hierarchy, key domains, envelope v1, rotation, signatures and hardening. Read for anything that encrypts, signs, wraps or rotates.

## Key hierarchy (current)

The recovery key (24 words) wraps the account root key (ARK). The ARK wraps the identity (X25519 for wraps, Ed25519 for signatures) and the personal dataset key. Each Space is one dataset with a Space root key (SRK) per epoch, wrapped per member identity (not per device, so the number of devices does not multiply the wraps). A new SRK wraps the old one (backward chain), so old data stays readable and new members read the whole current Space content. Rotation is serialized by the server with compare and swap on the epoch. Cell keys come from key domains (next section); in V1 the only domain is `space`. Key directory: per user a signed hash chain (sigchain) of devices and identity, clients pin head and sequence, members gossip heads inside the Space. Primitives are listed under Envelope v1.

## Key domains

**Key domains (encryption thread, replaces "derived item key" and "stable random item key")**

- The unit is the key domain `kd`: `space` (no guest share), `s:<share_id>` (one share) or `x:<hash16(sorted share ids)>` (item in several shares). `DK_e(kd) = HKDF(SRK_e, "domain" | kd)`, item key `IK_e(item) = HKDF(DK_e(kd), item_id)`. Members derive everything. A guest gets one HPKE wrap of `DK_e(kd)` per epoch and domain plus a backward chain per domain. A cell has exactly one key, so an item in two shares needs a domain both guest groups hold.
- Rotation cost is members plus (guests x domains) plus one chain row per domain, independent of the number of items. Guest removal is a Space rotation with no re-key of old cells (they were read). Member removal is a rotation whose atomic step contains every guest grant (the server checks by ACL that no grant is missing). An item that enters a share is re-keyed once by an owner device (`op=rekey`, same clock, same `rid`, background job, idempotent, with progress). Big module or rule shares pay that once at creation.
- `K_index = HKDF(SRK_0, "index")` (stable across epochs, members only), `K_idx_item = HKDF(K_index, "item" | item_id)`, handed to guests through the encrypted cell `item_index_keys` per domain (class `admin`, written once when the item enters the domain). `rid`/`fid` of entity scoped tables are `HMAC(K_idx_item, table|pk)` and `HMAC(K_idx_item, table|field)`, of Space tables the same with `K_index`. `scope_id` is the entity uuid (v4, not v7 if the generator uses v7).
- Blobs: random 128 bit id and random blob key per blob. The key sits in the referencing file row, encrypted under the item key. No dedupe on the server (the same PDF in two notes costs quota twice, measure with real data, the app still dedupes locally). Moving between Spaces uses a server side ciphertext copy between datasets (membership in both needed), the key travels in the re-encrypted row. A guest cannot move; "copy to my Nookly" is a copy with a new entity id (decrypt, re-encrypt, download, upload).

## Envelope v1

**Envelope v1**: deterministic CBOR (RFC 8949 4.2). Suite 1 = XChaCha20-Poly1305 (cells), Ed25519, HKDF-SHA-256, HMAC-SHA-256, HPKE (RFC 9180, X25519, HKDF-SHA-256, ChaCha20-Poly1305) for wraps.

| Field                                                             | Type and size                                    | In AAD | Signed           |
| ----------------------------------------------------------------- | ------------------------------------------------ | ------ | ---------------- |
| `v`, `suite`                                                      | u8, u8                                           | yes    | yes              |
| `dataset`                                                         | 16 B                                             | yes    | yes              |
| `scope_id`                                                        | 16 B or empty                                    | yes    | yes              |
| `class`, `op`                                                     | u8, u8 (1 upsert, 2 tombstone, 3 rekey)          | yes    | yes              |
| `rid`                                                             | 32 B                                             | yes    | yes              |
| `fid`                                                             | 32 B (empty for tombstone)                       | yes    | yes              |
| `epoch`                                                           | u32                                              | yes    | yes              |
| `kd`                                                              | up to 16 B                                       | yes    | yes              |
| `clock`, `base_clock`                                             | text up to 64 B (existing format), base optional | yes    | yes              |
| `log_seq`                                                         | u64                                              | yes    | yes              |
| `device_id`                                                       | 16 B                                             | yes    | yes              |
| `nonce`                                                           | 24 B                                             | no     | yes              |
| `ct`                                                              | up to 1 MiB (empty for tombstone)                | no     | yes (as SHA-256) |
| `sig`                                                             | 64 B over `"nookly/cell/v1"                      |        | AAD              |     | nonce |     | SHA-256(ct)` |     |     |
| server stamp (not signed): `author_account`, `seq`, `received_at` |                                                  |        |                  |

Plaintext in `ct` is CBOR `{table, pk[], field, value, pad}`; the receiver recomputes `rid` and `fid` and compares (protection against swapping); padding to 32 byte multiples below 4 KiB. A tombstone has empty `ct` and `fid`, the server sets `deletedClock = clock`. A rekey swaps the ciphertext only with the same clock and an owner signature and the server keeps the old ciphertext 30 days. Limits: push up to 500 changes and 8 MiB, Yjs update 512 KiB, awareness 2 KiB, mailbox entry 4 KiB, log entry 4 KiB, wrap 256 B, blob chunk 1 MiB. Test vectors come from one Rust reference implementation as JSON, verified by TS and React Native, with negative vectors (wrong signature, AAD, class, truncated ciphertext).

## Rotation

**Rotation**: log entry `{op: rotate, from: e, to: e+1, kcv, members: [fingerprints], grants: [(guest, kd)]}` signed by an owner, `kcv = HMAC(SRK_{e+1}, "kcv" || dataset || epoch)[0:16]` in the signed log (not in the wrap). Compare and swap on `from`, atomic with all member wraps and guest grants. One chain row per epoch `AEAD(SRK_{e+1}, SRK_e)`. A CAS loser rebuilds the rotation from the log head (full current member list), not from its own view. Receivers verify the kcv and send a signed `key-ack {dataset, epoch, device_id, kcv}` (the first one per account counts). No ack after 7 days and the member was active: owner hint "X cannot read new changes" with a re-wrap action; if the member was not active: info only. Old epochs are accepted for 30 days for current members, then `stale-epoch` (the client re-encrypts and resends). A cell of epoch n+1 without a wrap is parked with reason `key` (ciphertext stays local, the cursor moves on, nothing applied), retried on a new wrap or grant, app start and every sync, limit 50,000 cells or 256 MiB per dataset (above that the client holds the cursor, never discards). UI chip "waiting for a new key from an owner", items dimmed with a lock, editing stays possible under the last known epoch. Wrong tag with a known key is quarantine `decrypt`, separate from `key`.

- Rotation protects new writes only. Old ciphertext is not re-encrypted. A removed member who already read data keeps it, and a removed member with server access could decrypt old ciphertext. The UI says so. An optional "strict removal" background job can come later.

## Membership log and awareness key

- Membership log entry: `{seq, prev_hash, op, subject, epoch, role, signer, sig}` with ops add, remove, role, transfer, rotate. Changes: `{v, dataset, rid, fid, epoch, clock, log_seq, device_id, ct, nonce, sig}`, canonical binary format. Ed25519 cost is fine on a phone. Server acceptance order decides races, not clocks.

Note: the change format at the end of that entry is replaced by Envelope v1 above. The membership log entry format stays.

- Awareness key `HKDF(item_key, "awareness", epoch)`, not stored, signed, account id stamped by the server.

## Crypto agility and misc

- Crypto agility (suite id in every envelope, new suite means new epoch, a test keeps two suites alive), key time bombs (backward chain permanent, yearly readability scrub), device limit (proposal 10), stolen device needs ARK and identity rotation (not just sign out), logging rule "no envelope field in logs" with a test, a test that nothing in the server reads `records.fields`, export is plaintext and says so (optional export encrypted with the recovery key), iOS notification extension has about 24 MB and 30 s so decrypt only, own keychain access group, app store export compliance and a privacy policy that names the metadata (a lawyer should check), self hosting becomes easier (document minimum client version and dual mode for self hosters).

## Security hardening (accepted)

**Security hardening added (encryption thread, accepted)**

- Log entries and acks carry `dataset`, `v`, `suite` inside the signature (replay across Spaces). `key-ack`, `archived` and wraps carry dataset and epoch, acks also `log_seq`.
- Each client pins the highest log head seen and never accepts a shorter one. Every change carries `log_seq` and an 8 byte `log_hash` in AAD and signature, so withheld or forked logs show up as "unknown hash". `add_member` carries the log head so a joiner does not trust the first pull blindly.
- `archived` ack carries `{dataset, space_delete log_seq, archive_root, count}`, `archive_root` = hash over the sorted `(rid, fid, clock)` of the archive, the server compares it with its own inventory without decrypting, and the client sends it only after `PRAGMA integrity_check` and fsync.
- Per author byte and rate budget on the server, owners see bytes per author. `unknown` only when the cell's `v` and `suite` are known but the client is older than the latest release; if the client is current it counts as hostile (`scope`) and can be discarded.
- Rekey carries `prev_ct_hash` in the AAD, and the decrypted new value must equal the locally known value of the same clock, otherwise quarantine `decrypt`. The rekeying owner shows as stamp, the original authorship does not live on in history (documented).
- Each rotate entry carries `kcv_kd = HMAC(DK_e(kd), "kcv" || dataset || epoch || kd)` per grant so a server cannot hand a guest a wrong domain key.
