# Implementation state: encryption rebuild (release A), P0 first

> Tick items and update notes after every meaningful step. `NOTES.md` is the user's own file: never edit, format, checkout or restore it. The previous handover (sync sign out, auth strategy) is in git history.

Read `AGENTS.md`, `docs/00-index.md` and `collab-e2ee-plan/README.md` first. Phase details: `collab-e2ee-plan/07-migration-and-release.md`.

## Ground rules

- Branch `t3/e2ee-implementation`. Commit regularly. Open a PR, **do not merge, do not tag, do not deploy**.
- Order asked by the owner (2026-12-09): P0 first, then the P1 spikes, then the rest of release A (P2 to P5).
- P0 to P4 ship as minors of 1.x. Release A (P5, migration) is 2.0.0: report and wait, never bump a major.
- Versions on this branch: desktop 1.9.0, mobile 1.6.0, server 1.8.0 (one bump for the whole branch). P0 is invisible: CHANGELOG section, no `whats-new.json` entry.
- Server first: a new synced table is refused by an older server (`unknown table`), the device keeps it dirty and retries. Deploy order is server, then clients.

## P0 plaintext preparation

- [x] 0a Overlay: `user_entity_state` (pinned, hidden_at), `user_space_state` (position), `user_module_state` (position). Migration 56, synced, backfilled; triggers keep old columns and overlay equal both ways (dual write, old releases see the same pins).
- [x] 0b Classification: registry scope kind `space` / `account` (replaces `none`), snapshot. `spaces.local_only` left out: it was for the local guest Space of the legacy share conversion, dropped (`07`, no real shares).
- [ ] 0c Statuses and recipe tags per Space with mapping table, tasks re-pointed in one transaction. Ids are deterministic (FINDINGS 9): `UUIDv5("nookly/space-clone/v1", space_id || old_id)`, mapping rows too; test: two databases migrate apart, sync, counts match.
- [ ] 0d Mentions store ids, typed keys never rewritten.
- [ ] 0e Empty tables: `comments`, `inbox`, `members`, local `move_jobs`, `quarantine`, `archive`; CLI snapshots.
- [ ] Server fix (FINDINGS 5): sessions revoked by a password reset answer 403 `forbidden` (device keeps everything), not 401; table of revoked session ids with reason, 30 days.
- [ ] Plan hygiene (include the contradictions of FINDINGS 29): fold the plan into `sync-protocol.md`, `server.md`, `06-decisions-log.md`, `07-deferred-scope.md`.
- [ ] Checks: lint, format, typecheck, test, `cargo test`, duplication.

## Decisions taken while building (tell the owner)

- 0a: `last_opened_at` stays a device local column of `entities` for now (it already never leaves the device, so it is already per person). Moving it to the synced overlay would sync recents across devices, a visible change; left for when shared Spaces need it.
- 0a: reads stay on the old columns. Triggers keep old columns and overlay identical in both directions, so reading either gives the same answer; switching reads to the overlay belongs to P5, when the old columns stop being shared.

## Carried into later phases

- P5 (FINDINGS 10): the 2.0.0 migration drops the `overlay_*` triggers (columns stay). Adding a second member to a dataset needs a client without them (schema version check), so a shared Space never meets the dual write.
- P1: `collab-e2ee-plan/FINDINGS.md` items 1, 4, 11, 20, 21, 34 and 36 change the envelope, `kd`, `scope_id`, tombstones, ARK wraps and the recovery key (12 BIP39 words) before the format is frozen.

## Notes

- `collab-e2ee-plan/FINDINGS.md` is the owner's review (2026-12-09), to be followed while building. Left untracked and unedited.
- Rust tests build fast with `CARGO_TARGET_DIR` pointed at the main checkout's `apps/desktop/src-tauri/target`.
- 0a: migration 56 (`db/overlay_tests.rs`, `sync/engine.overlay.test.ts`, phone backfill in `local-schema.ts` from `desktop-schema.json` `backfills`). Overlay rows count as unsent changes (a new Space is 2).
