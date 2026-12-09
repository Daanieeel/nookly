# Open items and waiting

What is not decided, on hold or waiting for the owner. Check here before starting any phase.

## Waiting for the owner or an outside event

- P1 spikes: approved, not started. They start only on the owner's explicit go.
- Terraform lifecycle rule (28 days): approved, no code change until the owner says so.
- Apple developer account: the 24 MB notification extension spike waits for it. The Apple support case is open.
- Pricing details: fair use or price for large classes, annual billing, Stripe build time, usage based pricing above 2 TB.
- Privacy text: drafted later, then checked by a lawyer (28 day retention included).
- VAT: the owner checks the small business limit with a tax advisor.
- Legal check of the `reclaim` retention wording.
- CLI naming (`member create` and so on) is a taste call that can still change.
- Plan hygiene: before implementation starts, fold this plan into the permanent docs (`docs/development/sync-protocol.md`, `server.md`, `06-decisions-log.md`, `07-deferred-scope.md`) and drop the superseded text. Happens when P0 starts.

## P1 spikes without the Apple account (approved 2026-12-08)

Status: started 2026-12-09 on the owner's go (order: P0, then these spikes). Reports below, under "Spike reports".

Five of the six P1 spikes do not need the Apple developer account and run first, on throwaway branches (no production code, nothing lands in the app). Each ends in a short report in this file: "works", "works with effort" or "does not work, plan B".

1. HPKE and bulk decrypt speed on Hermes (iOS simulator, about 100,000 cells as on the real account), with a margin because the simulator runs on the Mac CPU.
2. One Rust crypto library for desktop, phone and CLI versus three implementations with shared test vectors: does it build for iOS and Android in the Expo setup, binary size, speed across the bridge.
3. Headless CLI sync without GUI libraries (hidden window, a Bun or Node sidecar, or a Rust engine).
4. SQLite for app plus CLI on one file: WAL or not, `busy_timeout`, concurrent writes, the backup code with `-wal` and `-shm`.
5. Per cell overhead of the envelope on real data (cell count from the real account, projected size and sync time).

Spike 7 (optional, after the six): MLS feasibility (OpenMLS or `mls-rs` in the Expo build, 50 leaves, epoch retention, exporter secret as `SRK_e` with our backward chain). V1 stays on the own design, see `FINDINGS.md` 39.

The sixth spike (memory in the 24 MB notification extension) waits for the account, see "OPEN until the Apple developer account is available" at the end. The crypto suite is frozen only after all six are in.

## Spike reports

### Spike 4: SQLite for app plus CLI on one file (2026-12-09)

Result: **works with effort.** Use WAL, but only after two fixes.

Measured with a throwaway program (two connections, 300 transactions each that read and then write, as sync apply does) and the existing `perf_wal_contention` benchmark:

| Journal        | Transaction      | `busy_timeout`         | Failed (of 600)     |
| -------------- | ---------------- | ---------------------- | ------------------- |
| DELETE (today) | deferred (today) | 5 s (rusqlite default) | 19                  |
| DELETE         | immediate        | 5 s                    | 0                   |
| WAL            | deferred         | 5 s                    | 225                 |
| WAL            | immediate        | 5 s                    | 0, worst wait 23 ms |

- A deferred transaction that reads first and then writes gets `SQLITE_BUSY` at once when the other connection writes; the busy timeout does not help (lock upgrade). Every write transaction in the desktop is deferred today (`sync/batch.rs` `run_batch`, five more), so the CLI writing while the app syncs already fails batches now, rarely. Fix: `BEGIN IMMEDIATE` for every write transaction, independent of WAL.
- WAL writes were about 5 times faster (500 task creations: 4.6 s against 23.9 s, debug build) and readers are never blocked.
- WAL makes a plain file copy lose data: with 500 rows still in `-wal`, `fs::copy` of `nookly.db` held 2,000 of 2,500 rows. `db::upgrade` (`upgrade_copy`) and `backup_before_migration` copy with `fs::copy`, so switching to WAL without changing them loses data on the next upgrade. `VACUUM INTO` (`backup::write_backup`) and a copy after `PRAGMA wal_checkpoint(TRUNCATE)` were complete. Fix before WAL: checkpoint with `TRUNCATE` while holding the only connection, or copy with `VACUUM INTO` / the backup API; restore must move `-wal` and `-shm` together with the file (a stale `-wal` from another file was ignored by SQLite in the test, salt mismatch, but do not rely on it).
- The phone already runs WAL (`apps/mobile/src/data/database.ts`).
- `journal_mode=WAL` is stored in the file, so older releases open it in WAL too (fine since SQLite 3.7).

Order: `BEGIN IMMEDIATE` first (a fix on its own), then WAL with the copy fixes and a test that upgrades a WAL database with unwritten `-wal` content.

### Spike 5: per cell overhead on real data (2026-12-09)

Result: **works with effort.** The format as written costs about 4 times today's sync size; three cheap changes bring it near 3.3 times.

Data: a copy of the owner's desktop database (counts only): 16,282 records, 136,812 cells (8.4 fields per record), values 3.8 MB (median 24 B, p99 267 B). Blocks are 66 percent of the cells, entities 12, relationships 8. Clocks are 53 characters.

|                                                                                                         | Size                              |
| ------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Today, v1 records (fields and clocks as JSON)                                                           | 14.7 MB                           |
| Envelope v1 as written (with FINDINGS 11, 20, 34), about 466 B per cell, 331 B fixed                    | 63.8 MB                           |
| With 16 B `rid` and `fid`, clocks as 28 B binary (time, counter, device), no `base_clock` unless needed | about 48 MB, about 350 B per cell |

- The fixed part is the cost: signature 64 B, `rid` plus `fid` 64 B, two clocks 106 B as text, nonce 24 B, dataset, scope and device 48 B. Values are small.
- Time on one core of an Apple M5 (Rust, `ed25519-dalek`, `chacha20poly1305`): verify and decrypt all 136,812 cells 9.8 s, encrypt and sign 4.3 s. Spread over cores, and Ed25519 batch verification, about 2 to 3 s. The migration (P5) signs every cell once: about 5 s of crypto plus the upload of 48 to 64 MB.
- Download of a full account at 50 Mbit/s: 7 to 10 s against 2.4 s today.
- A bigger lever, for the owner to weigh: one envelope per record instead of per cell would divide the fixed part by 8.4 (about 10 MB), but the server could no longer keep the newest value per field, so two devices editing different fields of one row at the same time would need the client to merge before every push. Not proposed for V1.

Proposal for the frozen format: 16 B `rid` and `fid` (128 bit HMAC, collisions irrelevant within one dataset), binary clock `(u64 millis, u32 counter, 16 B device)` (the device stays inside the clock: the migration keeps clocks of the account's older devices, FINDINGS 21), `base_clock` optional. Phone numbers come from spike 1.

## OPEN until the Apple developer account is available: P1 spikes

- Status: not started. Everything below is on hold, nothing in P1 is frozen (envelope, suite, log format).
- What the account blocks: the notification extension spike (memory in the 24 MB extension limit). Real push and an App Group need a paid account. Without it only a rough measure is possible (the decrypt code in a normal app on a device with a free Personal Team, compared with 24 MB), which is a hint and not proof.
- What does not need the account and can run earlier on the Mac and the iOS simulator: HPKE and bulk decrypt speed on Hermes, one Rust crypto library versus three implementations, headless CLI sync without GUI libraries, WAL and `busy_timeout` for app plus CLI on one file, per cell overhead on real data. They are approved to run before the account arrives, but only start on the owner's explicit go (see "Start here" at the top).
- Related: the Apple support case on enrollment is still open and also blocks Sign in with Apple and the iOS release.
- Rule: P1 is not closed and the crypto suite is not frozen until the extension spike has a real device result. If the extension does not fit, plan B is a native crypto path for the extension (CryptoKit HPKE on iOS 17 and later) and no Hermes in the extension.

## Open before building starts

Status as of 2026-12-08: item 1 is done (see the production check in `07-migration-and-release.md`), item 3 is decided (see `06-identity-devices-recovery.md`), item 5 is decided (see `09-ops-pricing-privacy.md`).

1. Run the production query on `shares` (status counts, open invites) and `documents`.
2. P1 spike: HPKE on Hermes and in the 24 MB notification extension, one Rust crypto library versus three implementations, headless sync without GUI libraries (WAL and `busy_timeout` check), cost of per cell overhead on real data.
3. Check whether "sign out device" deletes locally today and whether "start over" can use the 403 path without violating D110.
4. Legal check of retention (28 days) and the privacy text; real backup retention at Heroku and Scaleway.
5. Quota defaults and the 110 percent text overshoot; the owner-lost freeze (180 days) and Space delete with several owners (one starts, any other cancels) are decided.

6. Plan hygiene: this file is chronological. Before implementation starts, fold it into the permanent docs (`docs/development/sync-protocol.md`, `server.md`, `06-decisions-log.md`, `07-deferred-scope.md`) and drop the superseded text.

## Small open questions from round 5

- Open: do guests count towards the 10 members? Which key and context encrypts Space tables (labels, modules, statuses)? Proposal: `DK_e("space")`. The `datasets.kind` list must include `mailbox`. The migration creates a dataset for every existing Space even beyond the 50 Space limit (the limit applies on creation only).
