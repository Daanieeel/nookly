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

Status: approved, not started. They start only on the owner's explicit go.

Five of the six P1 spikes do not need the Apple developer account and run first, on throwaway branches (no production code, nothing lands in the app). Each ends in a short report in this file: "works", "works with effort" or "does not work, plan B".

1. HPKE and bulk decrypt speed on Hermes (iOS simulator, about 100,000 cells as on the real account), with a margin because the simulator runs on the Mac CPU.
2. One Rust crypto library for desktop, phone and CLI versus three implementations with shared test vectors: does it build for iOS and Android in the Expo setup, binary size, speed across the bridge.
3. Headless CLI sync without GUI libraries (hidden window, a Bun or Node sidecar, or a Rust engine).
4. SQLite for app plus CLI on one file: WAL or not, `busy_timeout`, concurrent writes, the backup code with `-wal` and `-shm`.
5. Per cell overhead of the envelope on real data (cell count from the real account, projected size and sync time).

The sixth spike (memory in the 24 MB notification extension) waits for the account, see "OPEN until the Apple developer account is available" at the end. The crypto suite is frozen only after all six are in.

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
