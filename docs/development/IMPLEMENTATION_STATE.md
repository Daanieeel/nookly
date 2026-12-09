# Implementation state: encryption rebuild (release A), P0 first

> Tick items and update notes after every meaningful step. `NOTES.md` is the user's own file: never edit, format, checkout or restore it. The previous handover (sync sign out, auth strategy) is in git history.

Read `AGENTS.md`, `docs/00-index.md` and `collab-e2ee-plan/README.md` first. Phase details: `collab-e2ee-plan/07-migration-and-release.md`.

## Ground rules

- Branch `t3/e2ee-implementation`. Commit regularly. Open a PR, **do not merge, do not tag, do not deploy**.
- Order asked by the owner (2026-12-09): P0 first, then the P1 spikes, then the rest of release A (P2 to P5).
- P0 to P4 ship as minors of 1.x. Release A (P5, migration) is 2.0.0: report and wait, never bump a major.
- Versions on this branch: desktop 1.9.0, mobile 1.6.0, server 1.8.0 (one bump for the whole branch). P0 is invisible: CHANGELOG section, no `whats-new.json` entry.
- Server first: a new synced table is refused by an older server (`unknown table`), the device keeps it dirty and retries. Deploy order is server, then clients.

## P0 plaintext preparation (done but for the plan hygiene)

- [x] 0a Overlay: `user_entity_state` (pinned, hidden_at), `user_space_state` (position), `user_module_state` (position). Migration 56, synced, backfilled; triggers keep old columns and overlay equal both ways (dual write, old releases see the same pins).
- [x] 0b Classification: registry scope kind `space` / `account` / `catalog` (replaces `none`), snapshot. `spaces.local_only` left out: it was for the local guest Space of the legacy share conversion, dropped (`07`, no real shares).
- [~] 0c Dropped (audit thread answer 2026-12-09, owner still to confirm): task statuses and recipe tags are fixed seeded lists nobody can edit, ids wired into the code. They stay one catalog with the same ids everywhere, scope kind `catalog`. Own statuses per Space later as a new feature, born in the Space with a `category`, no migration.
- [x] 0d Already true: mentions are stored as `mention:<id>` on desktop (`db/mention_keys.rs`, keys turned into ids on save) and phone (`editor/commands.ts`); no migration rewrites old text.
- [~] 0e Dropped (audit thread 2026-12-09): no column design exists yet, a guessed schema binds append-only migrations, and a synced table created now could push plaintext before P5. Each table is created by the phase that first writes it (`members` P6, `comments` and `inbox` P8 and P9, `quarantine` and `move_jobs` P4 to P6, `archive` P6).
- [x] FINDINGS 5 already fixed on the server: every ended session is remembered (`drizzle/0008`, trigger) and answered 403 `forbidden` unless signed out from the devices list; test `test/signed-out.test.ts` "keeps its data after a password reset".
- [ ] Plan hygiene: after the owner confirms FINDINGS (otherwise the folded text changes again). Include FINDINGS 29 and drop 0c and 0e from `07`.
- [ ] Checks: lint, format, typecheck, test, `cargo test`, duplication.

## P1 spikes (owner's go: 2026-12-09)

Throwaway code only (scratchpad or `spike/*` branches), nothing lands in the app, nothing is frozen. Each ends in a short report in `collab-e2ee-plan/10-open-items.md`. Measure the format as FINDINGS changes it: `scope_id` as HMAC (11), binary `kd` of 17 B (20), signature with length prefix (34).

- [ ] 4 SQLite for app plus CLI on one file (WAL, `busy_timeout`, concurrent writes, backup with `-wal`/`-shm`).
- [ ] 5 Per cell overhead of the envelope on real data.
- [ ] 3 Headless CLI sync without GUI libraries.
- [ ] 2 One Rust crypto library for desktop, phone and CLI versus three implementations.
- [ ] 1 HPKE and bulk decrypt speed on Hermes (iOS simulator, about 100,000 cells).

## Decisions taken while building (tell the owner)

- 0c dropped and `catalog` added, see above. Contradicts `01-decisions.md` (statuses and recipe tags belong to the Space): the owner confirms, then the audit thread updates `01`, `07` 0c and FINDINGS 9.

- 0a: `last_opened_at` stays a device local column of `entities` for now (it already never leaves the device, so it is already per person). Moving it to the synced overlay would sync recents across devices, a visible change; left for when shared Spaces need it.
- 0a: reads stay on the old columns. Triggers keep old columns and overlay identical in both directions, so reading either gives the same answer; switching reads to the overlay belongs to P5, when the old columns stop being shared.

## Carried into later phases

- Catalog growth: tasks join `task_statuses` with inner joins (`db/tasks.rs`) and `tasks.status_id` references it, so a status a newer release adds would hide or block tasks on an older one. Before the catalog ever grows: fall back to an open status for unknown ids.

- P5 (FINDINGS 10): the 2.0.0 migration drops the `overlay_*` triggers (columns stay). Adding a second member to a dataset needs a client without them (schema version check), so a shared Space never meets the dual write.
- P1: `collab-e2ee-plan/FINDINGS.md` items 1, 4, 11, 20, 21, 34 and 36 change the envelope, `kd`, `scope_id`, tombstones, ARK wraps and the recovery key (12 BIP39 words) before the format is frozen.

## Notes

- `collab-e2ee-plan/FINDINGS.md` is the owner's review (2026-12-09), to be followed while building. Left untracked and unedited.
- Rust tests build fast with `CARGO_TARGET_DIR` pointed at the main checkout's `apps/desktop/src-tauri/target`.
- 0a: migration 56 (`db/overlay_tests.rs`, `sync/engine.overlay.test.ts`, phone backfill in `local-schema.ts` from `desktop-schema.json` `backfills`). Overlay rows count as unsent changes (a new Space is 2).
