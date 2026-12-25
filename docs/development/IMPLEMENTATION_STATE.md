# Implementation state: encryption rebuild (release A)

> **Keep this file up to date.** It is the handover between agents: whoever works on this branch updates it after every meaningful step (a step done, a decision, a finding, a question asked) and commits it together with that step. Another agent must be able to continue from this file alone. `NOTES.md` is the user's own file: never edit, format, checkout or restore it. The previous handover (sync sign out, auth strategy) is in git history.

## Where we are now

- Last updated: 2026-12-25.
- Done: P0 (0a, 0b; 0c, 0d, 0e settled, see below). P1 spikes 1 to 5 (reports in `collab-e2ee-plan/10-open-items.md`, "Spike reports"). P1 threat model. `BEGIN IMMEDIATE` fix.
- Resumed 2026-12-24 (owner: "keep going"). Developers run on Sonnet 5.5, effort high, each in its own thread and worktree. They hit the usage limit once and continued on 2026-12-25 at 0:50.
  - [x] Freeze A folded in (`b77bfa4f` to `4927ca91`): E1, E3, E6, E8, E9, E10, R2, R3. Worktree and branch removed.
  - [x] E2 desktop side: the release profile unwinds, but `panic_hook.rs` still aborts on every panic except one inside `batch::open_guarded` (`panic_is_caught()`). Reason: an app living on after a panic has a poisoned database lock or a command that never answers, so it could stop saving unnoticed. Still open: the engine crash guard (spec, next step 1).
  - [x] Freeze B folded in: R1, E4, E5, E11, S2 (pending rules built, switched off with `PENDING_RULES`).
  - Audit reviewed `log-pending-rules.md`: FINDINGS "Review of the log pending rules". Backdating defeats the 24 hours as built, so the switch stays off until P1 there is built. **Three byte changes before the freeze:** op `ack` (12), op `identity` (13), `evidence` in `remove`.
  - [x] Log round 2 folded in (`02d0c33a` to `714ac6d1`): `ack`, `identity`, `evidence`, cooldown, `rebuild`, `keys_stale()`, vectors regenerated, whole crate green. `PENDING_RULES` still off. Sent to the audit 2026-12-25 with 8 readings to confirm; its answer (FINDINGS "Second review of the log pending rules") decides the format freeze and the switch. Worktree `t3-d809a24c-8d4dee534ebe0240` kept until then.
  - Running, phone binding: `t3-182b54b1-b5734b035ed440a9`, branch `t3/e2ee-crypto-ffi`: simulator proof left (`proof-probe.ts` and the change in `_layout.tsx` must not be committed). Skip its 4 cherry-picked crate commits when folding.
  - Running, desktop crypto host: `t3-404469d0-94af821f3c9943b0`, branch `t3/crypto-host-interface`: nothing committed yet.
  - Running, P3 server directory: `t3-8abd64db-6eb921e86c04c780`, branch `t3/e2ee-key-directory-server`: `f175bb89` (directory, sigchain, migration 0011); left: pairing relay, wraps, S1, S3.
  - After the freeze: refresh the server fixture `apps/server/test/fixtures/crypto-vectors.json` (a smaller copy made for the server tests, not the whole file) and the phone fixtures.
  - Later, from the audit: a fork resolution rule (own note before P6), and the automatic "complete the removal" rotation.
  - `origin/main` (1.8.4) merged in on 2026-12-25.
  - Worktrees hold uncommitted work: never remove them before the developer committed or the lead saved it.
- Next: fold the developers' branches in as they report, then bindings (desktop direct, phone Expo module with batch C call, wasm for the CLI host), the format freeze with the audit thread on the finished spec, plan hygiene once the owner confirmed FINDINGS, then P3.
- Resumed 2026-12-09 evening. Owner: parallelize hard, subagents are extra developers.
- Running in parallel (each on its own branch and worktree off this branch; the lead folds them in here, then deletes branch and worktree):
  - [x] P1 Rust crypto crate `crates/nookly-crypto` folded in (commits `5cb0a80a` to `4b9d47e0`): envelope v1, keys, wraps, recovery key, log, sigchain, blob streams, awareness, mailbox, snapshot acks, pairing, device names, batch open (max 500 cells, 8 MiB), vectors `packages/shared/src/generated/crypto-vectors.json`, spec `docs/development/envelope-v1.md` (22 decisions, 12 open questions), CI steps in `ci.yml`, desktop path dependency. The spec and its open questions went to the audit thread for the format freeze (2026-12-09 ~23:50). One departure from T19: blob chunks are plain XChaCha20-Poly1305, not libsodium secretstream (open question 1).
  - Running: phone binding (own worktree, branch named in its report): `crates/nookly-crypto-ffi` C ABI with `catch_unwind` and bounds checks, iOS build script, Expo module `apps/mobile/modules/nookly-crypto` with batches of 500, simulator proof against the vectors. Built on the cherry-picked crate commits above (they are already on this branch under other SHAs: skip them when folding). Told to build the iOS library with unwinding (desktop release profile is `panic = "abort"`, spec open question 2).
  - Format freeze: the audit reviewed `envelope-v1.md` (FINDINGS "Review of envelope v1", E1 to E12, R1 to R3, commit `5aedd227`): freeze after two byte changes (R1 drop `signed_by_old_key`; E6 snapshot inline state up to 512 KiB or blob pointer) plus behaviour changes (E1 canonical blob chunks, E2 unwinding instead of `panic = "abort"` and an engine crash guard, E3 verify first and `attributed`, E4 log and sigchain rights in the crate, R2 arrival based `FromRemoved`, R3 no header values in reasons). Two developers running in own worktrees: freeze A (envelope, formats, batch, desktop panic profile) and freeze B (log, sigchain, pending rules; its design note `docs/development/log-pending-rules.md` goes to the audit before folding). Then regenerate vectors once on this branch and tell the phone binding and desktop host developers.
  - Running: P3 server key directory (own worktree): per account sigchain storage (opaque, chain checks only), device count, pairing relay with 5 attempts and expiry (T8), ARK and recovery wrap storage, rollback extension. Server questions answered by the audit: FINDINGS "Server questions from P2" S1 to S3 (commit `de8f0687`). S1: the dataset's signed log sets the limit (`cell_suite`, `max_v` from the last `create` or `rotate`), above it a new code `format-too-new` (client holds, never discards); datasets without a log use a server setting advertised in `hello`. S3 goes to this developer too. S2 (crate refuses owner removal or demotion of another owner with `PendingUnsupported`) went to freeze B.
  - Running: desktop crypto host (own worktree): shared `CryptoHost` interface in `packages/shared` with a fake and a vector driven contract suite, Tauri commands over `nookly-crypto` with native key handles, frontend adapter, `docs/development/crypto-host.md`.
  - [x] P2 server dual mode folded in (5 commits, 402 server tests pass with `E2EE` off and `TEST_E2EE=true`). Migrations `0009_e2ee_v2`, `0010_e2ee_account_state`; rollback `apps/server/scripts/rollback-v2.sql` with a test that v1 comes out identical. Env `E2EE` (default off), `SERVER_GENERATION`, `V2_AUTHOR_CHANGES_PER_MINUTE`, `V2_AUTHOR_BYTES_PER_HOUR`. `POST /v2/sync/hello` always; with the flag: `/v2/sync/push` (CBOR, 500 changes, 8 MiB), `/v2/sync/pull`, `/v2/datasets/create`, `log/append`, `log/read`, `release`, `/v2/account/e2ee`. FINDINGS 1: first family and class per `rid` bind, comments stay the author's, editor tombstone only on pure `structure` rows, history table, owner `release`. T1 `self` rows stored per author (`rid||scope_id`). T9 at account level, also with the flag off, 403 `e2ee_on`. Real v1.0.3 client tested (`test/v2-old-clients.test.ts`, needs git tags in CI). Docs: `docs/development/server.md` "Encrypted sync (v2)".
  - P2 follow ups: refresh `apps/server/test/fixtures/crypto-vectors.json` after the freeze; blob endpoints for `blobs_v2` and the Yjs relay for `doc_updates` (P4); owner removal or demotion of another owner refused until the 24 h pending rules exist; per dataset `on` with P5; `format-too-new` above the log's `max_v` and `cell_suite` (S1, with P3); quota counted, not enforced (FINDINGS 35); guest grant endpoints later; CI must fetch tags for the old client test.
  - [x] Role matrix (commits `e4b105a0`, `30d92968`): every synced table and column has a class in `sync/registry.rs` (test `every_synced_column_has_a_class`), `packages/shared/src/generated/rules.json` (`rules_version` 1 plus hash, snapshot), TS `sync/rules.ts` (`checkChange` gives `role` or `unknown`, unknown never `role`; T1 `checkRowFamily`, `checkSelfRow`), Rust `guard_write` (pure, not wired). Stricter choices: `recipe_tags`, `task_statuses`, `spaces` are `admin`; owner only columns on existing rows include `entities` type, space_id, pinned, hidden_at, key_*; `space_modules` hidden_at, position (the overlay columns: revisit when P5 reads the overlay). `self` is a TS only row family so far, not a registry class. Row family tests were written after the code.
  - [x] P1 threat model `docs/development/e2ee-threat-model.md` (commit `2cb032a2`). Its 22 open questions were answered by the audit thread: FINDINGS "Answers to the threat model gaps" T1 to T22 (commit `9f1e1920`). Buildable now: T1, T2, T4 to T9, T11, T13, T15 to T22 (passed to the crypto and server developers). Waiting for the owner: T3 (signed checkpoints against omission), T10 (user presence for destructive `manage` signatures), T14 (exclude `nookly.db` from device backups).
  - Working assumption for all of them: FINDINGS are applied as written (owner: "beachte diese während deiner umsetzung"); the freeze still waits for the owner and the audit thread.
- Waiting for the owner: confirm dropping 0c and 0e (contradicts `01-decisions.md`), confirm `collab-e2ee-plan/FINDINGS.md`, decide T3, T10, T14 (FINDINGS answers); then the plan hygiene.
- Draft PR from this branch to `main`, opened 2026-12-25. Owner: checks run on the PR (GitHub's runners), not on this machine. Locally only the isolated tests of the change being written. Push after folding a developer's branch in, then read the PR checks. Never merge.

## How to continue

1. Read `AGENTS.md`, `docs/00-index.md`, `collab-e2ee-plan/README.md`, then this file. Phase details: `collab-e2ee-plan/07-migration-and-release.md`. Review findings to follow while building: `collab-e2ee-plan/FINDINGS.md`.
2. **Questions go to other threads, not to the owner directly** (owner's instruction, 2026-12-09): encryption and security to the audit thread `68b53d7d-e89a-4b4a-87f9-b3117b589e9f` ("Collab E2EE security audit"); plan, scope, order and collaboration to the planning thread `a97e040c-9571-44f8-b5a3-62c7a51c3bbf` (it offered itself as first contact). Use T3 `t3_thread_send`, then `t3_thread_wait` and `t3_thread_read`. Decisions only the owner can take are collected under "Waiting for the owner" and reported at the end.
3. Pick the next open item below, test first, update this file, commit.

## Ground rules

- Branch `t3/e2ee-implementation`. Commit regularly. Open a PR, **do not merge, do not tag, do not deploy**.
- Order asked by the owner (2026-12-09): P0 first, then the P1 spikes, then the rest of release A (P2 to P5).
- P0 to P4 ship as minors of 1.x. Release A (P5, migration) is 2.0.0: report and wait, never bump a major.
- Versions on this branch: desktop 1.9.0, mobile 1.6.0, server 1.8.0 (one bump for the whole branch, already done; fold later work into the 1.9.0 CHANGELOG section). P0 is invisible: CHANGELOG section, no `whats-new.json` entry.
- Server first: a new synced table is refused by an older server (`unknown table`), the device keeps it dirty and retries. Deploy order is server, then clients.
- Spikes are throwaway: code in the scratchpad or `spike/*` branches, never in the app; only their reports land.

## P0 plaintext preparation (done but for the plan hygiene)

- [x] 0a Overlay: `user_entity_state` (pinned, hidden_at), `user_space_state` (position), `user_module_state` (position). Migration 56, synced, backfilled; triggers keep old columns and overlay equal both ways (dual write, old releases see the same pins). Commit `49701b27`.
- [x] 0b Classification: registry scope kind `space` / `account` / `catalog` (replaces `none`), snapshot. `spaces.local_only` left out: it was for the local guest Space of the legacy share conversion, dropped (`07`, no real shares). Commits `a65feb51`, `1cb81cfc`.
- [~] 0c Dropped (audit thread 2026-12-09, owner still to confirm): task statuses and recipe tags are fixed seeded lists nobody can edit, ids wired into the code. They stay one catalog with the same ids everywhere, scope kind `catalog`. Own statuses per Space later as a new feature, born in the Space with a `category`, no migration.
- [x] 0d Already true: mentions are stored as `mention:<id>` on desktop (`db/mention_keys.rs`, keys turned into ids on save) and phone (`editor/commands.ts`); no migration rewrites old text.
- [~] 0e Dropped (audit thread 2026-12-09): no column design exists yet, a guessed schema binds append-only migrations, and a synced table created now could push plaintext before P5. Each table is created by the phase that first writes it (`members` P6, `comments` and `inbox` P8 and P9, `quarantine` and `move_jobs` P4 to P6, `archive` P6).
- [x] FINDINGS 5 already fixed on the server: every ended session is remembered (`drizzle/0008`, trigger) and answered 403 `forbidden` unless signed out from the devices list; test `test/signed-out.test.ts` "keeps its data after a password reset". The audit thread corrected FINDINGS 5.
- [ ] Plan hygiene: after the owner confirms FINDINGS (otherwise the folded text changes again). Fold the plan into `docs/development/sync-protocol.md`, `server.md`, `06-decisions-log.md`, `07-deferred-scope.md`; include FINDINGS 29; drop 0c and 0e from `07`.
- [x] Checks 2026-12-09 after P0: lint, format, typecheck, duplication pass; shared 650 tests pass; `cargo test` for `db::`, `sync::`, `backup::` pass. Under full load `bun run test` failed two slow tests (`apps/mobile/src/shell/tab-cost.test.tsx`, `packages/frontend/src/components/sidebar.test.tsx`) that pass alone; `search_stays_within_its_budget_on_20000_entities` likewise (known).

## P1 spikes (owner's go: 2026-12-09)

Each ends in a short report in `collab-e2ee-plan/10-open-items.md` under "Spike reports". Measure the format as FINDINGS changes it: `scope_id` as HMAC (11), binary `kd` of 17 B (20), signature with length prefix (34). Nothing is frozen until all six spikes and the owner's FINDINGS decision are in.

- [x] 4 SQLite for app plus CLI on one file: works with effort. Every write transaction is deferred today and fails at once under a concurrent writer; `BEGIN IMMEDIATE` fixes it. WAL is 5 times faster but `fs::copy` in `db::upgrade` and `backup_before_migration` would lose `-wal` content. Program in the scratchpad (`spike4`), not kept.
- [x] 5 Per cell overhead: 136,812 cells on the owner's desktop, about 466 B per cell (64 MB against 14.7 MB today); with 16 B `rid`/`fid`, binary clocks and optional `base_clock` about 350 B (48 MB). Native verify and decrypt of all cells 9.8 s on one M5 core.
- [x] 3 Headless CLI sync: works. Run the existing TypeScript engine inside the Rust binary with QuickJS (`rquickjs`): full push and pull of the real account 3.1 s, test host 3.5 MB. A Bun sidecar is faster (1.5 s) but adds 65 MB. Throwaway code in the scratchpad (`spike3`), not kept.
- [x] 2 One Rust crypto library: works for iOS device and simulator, macOS and wasm (about 330 KB linked, wasm 484 KB), with a batch C call for the Expo module. Android not checked (app is Apple only, no NDK here). The `aarch64-apple-ios` and `-sim` Rust targets are now installed on this Mac.
- [x] 1 Hermes speed: native across the Expo bridge works, the whole account opens in 2.6 s in batches of 500 (19 µs per cell, simulator on M5); 500 per call is the sweet spot. Pure JavaScript on the app's own Hermes: about 68 min. Lesson: batch FFI must bounds check, never panic. Throwaway branch, worktree and simulator app removed.
- Spike 6 (24 MB notification extension) waits for the Apple developer account.
- Spike 7 (optional, MLS with OpenMLS or `mls-rs`, Keyhive and Beelay): only on the owner's go. V1 keeps its own design (FINDINGS 39).

## Fixes found on the way (not built yet, each its own small change)

- [x] `BEGIN IMMEDIATE` (commit `77596641`): `db::write_transaction` and `WriteScope` (savepoint inside an open transaction, immediate transaction otherwise); `atomically` (37 callers), `run_batch`, `premerge` rewind and restore, the CLI (`dispatch_atomic` uses the shared `atomically`, own copy deleted) and `remove_space_module` use them. Busy timeout is rusqlite's default 5 s. Note: every CLI command, reads included, now runs in one locked write, so a CLI read waits up to 5 s while the app saves. CHANGELOG 1.9.0 `### Fixed` line added.

## Decisions taken while building (tell the owner)

- 0c dropped and `catalog` added, see above. Contradicts `01-decisions.md` (statuses and recipe tags belong to the Space): the owner confirms, then the audit thread updates `01`, `07` 0c and FINDINGS 9.
- 0e dropped, see above.
- 0a: `last_opened_at` stays a device local column of `entities` for now (it already never leaves the device, so it is already per person). Moving it to the synced overlay would sync recents across devices, a visible change; left for when shared Spaces need it.
- 0a: reads stay on the old columns. Triggers keep old columns and overlay identical in both directions, so reading either gives the same answer; switching reads to the overlay belongs to P5, when the old columns stop being shared.

## Carried into later phases

- P5 (FINDINGS 10): the 2.0.0 migration drops the `overlay_*` triggers (columns stay). Adding a second member to a dataset needs a client without them (schema version check), so a shared Space never meets the dual write.
- P1 freeze: FINDINGS 1, 4, 11, 20, 21, 34 and 36 change the envelope, `kd`, `scope_id`, tombstones, ARK wraps and the recovery key (12 BIP39 words). Spike 5 proposes 16 B `rid`/`fid`, binary clocks with the device inside, optional `base_clock`.
- WAL (spike 4): before switching, copy with `VACUUM INTO` or after `wal_checkpoint(TRUNCATE)` in `db::upgrade` and `backup_before_migration`, move `-wal`/`-shm` with the file on restore, and test an upgrade of a WAL database with unwritten `-wal` content.
- Catalog growth: tasks join `task_statuses` with inner joins (`db/tasks.rs`) and `tasks.status_id` references it, so a status a newer release adds would hide or block tasks on an older one. Before the catalog ever grows: fall back to an open status for unknown ids.

## Notes

- `collab-e2ee-plan/FINDINGS.md` is the owner's review (2026-12-09), written and kept by the audit thread; committed with this branch. Do not edit it from here, ask the audit thread. Owner already has FINDINGS 5 (server part solved) and 36 (recovery key: 12 BIP39 words).
- Rust tests build fast with `CARGO_TARGET_DIR` pointed at the main checkout's `apps/desktop/src-tauri/target`.
- 0a: migration 56 (`db/overlay_tests.rs`, `sync/engine.overlay.test.ts`, phone backfill in `local-schema.ts` from `desktop-schema.json` `backfills`). Overlay rows count as unsent changes (a new Space is 2).
