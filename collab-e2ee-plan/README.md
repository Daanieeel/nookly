# Collaboration and encryption plan (index)

Plan for collaboration (Notion inspired) and end to end encryption in Nookly. This folder is the working copy for coding agents. The original chronological file is kept as `history.md` and must not be implemented from, because later rounds override earlier text there.

Status as of 2026-12-08: planning only, nothing of the plan is built yet. The P1 spikes are approved but not started. No code, infrastructure or migration changes happen until the owner says so.

Hard constraint: user data is never lost. Every step below needs a safe migration, a rollback path and a test that proves existing data survives.

## How to use this folder

1. Read this file.
2. Read `01-decisions.md` and `superseded.md` (short).
3. Read only the file for your task (table below).

Cross references inside moved text such as "see Quota above" or "see Pricing" point to sections that now live in another file. Use the file map to find them.

## Which file for which task

| Task                                                                          | Read                               |
| ----------------------------------------------------------------------------- | ---------------------------------- |
| Any task, what was decided                                                    | `01-decisions.md`, `superseded.md` |
| Encrypt, sign, wrap, rotate, envelope format                                  | `02-crypto-keys-envelope.md`       |
| Server tables, endpoints, role checks, limits, quota enforcement              | `03-server-datasets-rights.md`     |
| Sync engine, offline, conflicts, quarantine, time zones, local storage        | `04-sync-offline-quarantine.md`    |
| Spaces, members, invites, leave, delete, public links, notifications, screens | `05-collaboration.md`              |
| Recovery key, stolen device, start over, remote sign out                      | `06-identity-devices-recovery.md`  |
| Migrating existing users, phases P0 to P10, releases, versions, tests matrix  | `07-migration-and-release.md`      |
| `nookly cli`, schema registry, agent safety                                   | `08-cli.md`                        |
| Backups, bucket, quota numbers, pricing, Stripe, privacy text                 | `09-ops-pricing-privacy.md`        |
| What is open or waiting                                                       | `10-open-items.md`                 |
| History of the discussion (do not implement from it)                          | `history.md`                       |

## Current state in short

- End to end encryption is always on. The simpler variant (TLS plus encryption at rest) was weighed and rejected.
- A Space is one dataset (a private Space is a dataset with one member). The personal dataset holds only account data, overlay and settings.
- Phases P0 (plaintext preparation) to P10 (gate and closing); releases 0 (invisible), A (encryption), B (shared Spaces, no guests), C (comments, mentions), D (push, public links), E (rule and module shares, guests, decks).
- Versions: desktop, CLI and mobile 2.0.0 is encryption (A), 3.0.0 is collaboration (B), 4.0.0 is the public beta. The server goes to 2.0.0 only with "gate and closing". An agent never bumps a major, it reports and waits.
- The CLI is a device and covers every feature. Destructive operations need a typed confirmation or an approval in the app.
- Beta pricing (not final): Free 2 GB, paid is a base price plus a storage class. Stripe is the payment provider.
- Deleted data is never lost silently: archive first, quarantine instead of discarding, 28 day windows for `reclaim` and bucket versions.

## Glossary

**Glossary**: Space = what the user sees and, technically, one dataset (a private Space is a dataset with one member). Dataset = the unit of sync, keys, membership and quota (kinds `personal`, `space`, `public`, `mailbox`). Share = a guest, rule or module set with a key domain, never a second kind of Space. Grant = a guest's wrapped domain key. Domain (`kd`) = the key scope of a cell. `mailbox` = the server side dataset, `inbox` = the local table fed from it.
