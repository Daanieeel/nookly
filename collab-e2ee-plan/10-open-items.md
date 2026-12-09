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

### Spike 3: headless CLI sync without GUI libraries (2026-12-09)

Result: **works.** Recommended: run the existing TypeScript sync engine inside the Rust binary with an embedded JavaScript engine (QuickJS through `rquickjs`). No second engine, no sidecar, no window.

The engine (`packages/shared/src/sync/engine.ts`, `runtime.ts`) has no browser dependency: SQL, network, files and the clock are passed in (the phone already runs it on Hermes). Measured on a copy of the owner's desktop database (16,282 records, upgraded by `ensureSchema` from schema 55 on the way), full round trip: device A turns sync on and pushes everything to an in memory server, an empty device B pulls everything, row counts match per table.

| Option                                                                                   | Round trip | Size added                                                                |
| ---------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------- |
| Bun, `bun:sqlite` driver                                                                 | 1.5 s      | about 65 MB as a compiled sidecar (the app binary is 61.5 MB)             |
| QuickJS in Rust, `rusqlite` driver through two host functions (`query`, `batch` as JSON) | 3.1 s      | the whole test host is 3.5 MB; the bundled engine is 560 KB of JavaScript |
| Hidden Tauri window                                                                      | not built  | needs a window server; fails over SSH and on Linux without a display      |
| A second engine in Rust                                                                  | not built  | two implementations of merge, clocks and conflicts to keep equal          |

- Still to wire for real use: the API client (`fetch`, the live WebSocket) as host functions over `reqwest`, files (`BlobPlatform`) over the existing Rust blob code, the session token from the keychain (Rust already reads it). The CLI waits for no daemon: one run syncs until idle (`sync run`, `08-cli.md`).
- The batch host function used `BEGIN IMMEDIATE` (see spike 4).
- Same binary for app and CLI keeps one schema, one migration path and one device key on a machine with the app.

### Spike 2: one Rust crypto library for desktop, phone and CLI (2026-12-09)

Result: **works** (iOS and macOS checked; Android not checked: the app is Apple only today and no Android NDK is installed here).

A throwaway crate with the suite of envelope v1: XChaCha20-Poly1305, Ed25519 (`ed25519-dalek`), HKDF and HMAC SHA-256, HPKE base mode X25519, HKDF-SHA-256, ChaCha20-Poly1305 (`hpke` 0.12); the signed message with length prefix (FINDINGS 34); a C function that opens a batch of cells in one call (`[aad][nonce][ct][sig]` records in, `[ok][len][plaintext]` out). Round trip, tamper and wrap test pass.

| Target                                                                           | Builds | Code added when linked                                                            |
| -------------------------------------------------------------------------------- | ------ | --------------------------------------------------------------------------------- |
| `aarch64-apple-ios`, `aarch64-apple-ios-sim` (static library for an Expo module) | yes    | about 330 KB (as a dynamic library; the 20 MB `.a` is the archive before linking) |
| `aarch64-apple-darwin` (desktop and CLI, linked directly)                        | yes    | about 350 KB                                                                      |
| `wasm32-unknown-unknown` (if the engine stays in the desktop webview)            | yes    | 484 KB                                                                            |

- Recommended: one Rust crate for all three, called on the phone through an Expo module (Swift, like `modules/nookly-keys`) with batches of a few hundred cells per call, so the bridge is crossed rarely. Test vectors are still written (JSON from this crate), but checked against one implementation instead of three.
- Speed across the bridge on the phone is measured with spike 1 (it needs the app built in the simulator); the native cost per cell is in spike 5.
- Release builds of the iOS app need the two Rust targets (`rustup target add aarch64-apple-ios aarch64-apple-ios-sim`) and an XCFramework step in the module's podspec; EAS cloud builds need the Rust toolchain in their image or a prebuilt XCFramework checked in. To decide with P1.

### Spike 1: HPKE and bulk decrypt speed on Hermes (2026-12-09)

Result: **pure JavaScript does not work, native crypto across the Expo bridge does: the whole account opens in 2.6 s in batches of 500** (simulator on an M5; a phone is slower, estimate 2 to 4 times).

Measured with `@noble/ciphers`, `@noble/curves`, `@noble/hashes` 2.0, the cell format of spike 2 (200 B AAD, 96 B plaintext), on an Apple M5 (the simulator runs on the Mac CPU, a phone is slower). Hermes is a CLI build 0.14.1 (from another project's pods, older than the Hermes of Nookly's React Native 0.88), code transpiled like Metro does.

| Per cell                                       | Hermes 0.14      | Node (V8 JIT) | Rust native (spike 5) |
| ---------------------------------------------- | ---------------- | ------------- | --------------------- |
| XChaCha20-Poly1305 open                        | 0.10 ms          | 0.009 ms      |                       |
| SHA-256 of the ciphertext                      | 0.05 ms          | 0.003 ms      |                       |
| Ed25519 verify                                 | 14.2 ms          | 0.79 ms       |                       |
| Ed25519 sign                                   | 3.2 ms           | 0.18 ms       |                       |
| Verify and open, whole account (136,812 cells) | **about 33 min** | 110 s         | 9.8 s (one core)      |
| HPKE open (one wrap)                           | 8.3 ms           | 0.5 ms        |                       |

- Ed25519 verification is the cost; HPKE wraps are few (per Space and epoch) and fine even in JavaScript.

Second half: the app itself (Release build, Static Hermes `260318099.0.5`, bytecode, no JIT) on the iPhone 17 simulator, with the spike 2 crate (opt-level 3) as a throwaway Expo module: one synchronous JSI function `openCells(key, vk, cells, out)` taking `Uint8Array`s without copying (`rawPointer`), the plaintexts written into a buffer JavaScript passes in. 136,812 cells with 120 B AAD and 80 B plaintext (42.4 MB), sealed natively in 1.3 s; JavaScript walks the batch layout and reads every plaintext back.

| Cells per call | Calls   | Whole account | Per call | Per cell |
| -------------- | ------- | ------------- | -------- | -------- |
| 1              | 136,812 | 5.6 s         | 0.041 ms | 40.7 µs  |
| 50             | 2,737   | 4.1 s         | 1.5 ms   | 29.8 µs  |
| **500**        | 274     | **2.6 s**     | 9.5 ms   | 19.1 µs  |
| 5,000          | 28      | 5.5 s         | 198 ms   | 40.6 µs  |

- 500 is the sweet spot: one crossing costs about 20 µs, and 5,000 per call is slower again (cache size of input and output). A call of 500 blocks the JS thread for about 10 ms, short enough to sync in the foreground with UI in between.
- A tampered cell (one AAD byte) fails alone: 499 of 500 opened.
- Pure JavaScript on the app's own Hermes is worse than on the old CLI: Ed25519 verify 29.8 ms, decrypt 0.18 ms per cell, **about 68 min for the account** (native is about 1,500 times faster).
- Lesson for the real binding: a batch whose last cell was cut off made the Rust code read past the end and abort the app (panic across FFI). The batch function must check every length and report a broken cell or batch as an error, never panic; the C entry point catches panics as a second line.
- Build notes: a static library in the module needs the simulator slices for arm64 and x86_64 (Release builds both), `vendored_libraries` worked where the XCFramework did not link; Metro's cache in the shared temp folder broke a build from a second checkout (set `TMPDIR`).
- Throwaway: branch `spike/hermes-native-crypto` and its worktree removed, app `app.nookly.mobile.spike1` deleted from the simulator.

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
