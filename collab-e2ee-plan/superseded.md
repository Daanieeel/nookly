# Superseded statements (do not implement these)

When two statements disagree, this list and the later dated sections win. The statements below may still appear in `history.md`.

## Listed in round 5

**Superseded statements (do not implement these)**

- "Encryption first, collaboration data born encrypted": phase 0 runs first in plaintext, collaboration tables exist empty and are filled only after the crypto phases.
- Passkey as alternative: recovery key is always mandatory, passkey is comfort only.
- "Device deletes its local copy on removal": archive first, never a wipe without an archive.
- "Share = container of members plus items" and `own:v2` for everything: a Space is a dataset, the personal dataset holds only account data, overlay and settings.
- Assignee in the overlay: the assignee is shared; the overlay holds pins, hidden, space order, `last_opened_at`, read state, FSRS.
- `item_epoch`, derived item key, stable random item key plus keybag: key domains replace them (guest removal is a Space rotation without re-keying old cells).
- Blob dedupe and `HMAC(K_index, sha256)` names: random blob ids and keys, no dedupe. `files` gets `blob_id` and `blob_key` (additive columns), the `sha256` stays as an encrypted field for local dedupe and the `file_texts` check; the eviction rule must use `(dataset, blob_id)`. During `migrating` v1 and v2 count twice against quota, every file is re-uploaded: a temporary quota allowance is needed.
- Public link "revoke bumps item_epoch" and live items: published copy with its own link key.
- Space delete purge "after 30 days alone": the server purges only after every member sent `archived` (or was removed), an owner can force it after a warning. The 30 day grace is a minimum.
- Notification key per device (HPKE per device): one account notification keypair in the shared keychain plus the mailbox. Rotated on re-key.
- Rule shares belong to the creator: they belong to the Space.
- "Invitee reads at once": the invitee reads only after an owner device wraps the key (see decisions below for the optional instant access).
- Skew limit 15 minutes applies to shared datasets only, personal stays 1 day.
- Timed dates "instant plus zone": the existing data is floating, no migration.
- Hash chain per dataset detects restores (accidents), not malicious omission. Say so in the text.

## Found later (round 6 and 2026-12-08)

- "Start over only after a 14 day wait", "no start over while a device was active in the last 30 days" and the device re-push after a generation mismatch (rounds 5 and earlier): replaced by `reclaim` for 28 days (`06-identity-devices-recovery.md`, `01-decisions.md`).
- "The CLI cannot sign, the registry marks log operations `cli: read`": replaced by the CLI as a device (`08-cli.md`).
- Legacy share conversion (`dataset_grants` with `legacy_share_id`, local guest Space from conversion, "accounts with shares migrate after P7", P7 as a prerequisite of P10, release B parity with old shares): not needed, there are no real shares (`07-migration-and-release.md`).
- The first merged phase plan in round 1 and `own:v2` as the parallel dataset: replaced by the final phase plan and one dataset per Space.
- Guest key by "anchor epoch", derived item keys and a stable random item key plus keybag: replaced by key domains (`02-crypto-keys-envelope.md`).
- Two half token model for cross Space links (round 1 item 10): replaced by `to_box` (`05-collaboration.md`).
- Blob names `HMAC(K_index, sha256)` and server side dedupe (round 2): random blob ids and keys.
- "Waiting invitee reads right away": the invitee reads only after an owner device wraps the key (instant access is optional per invite).
- Release A as "first major" and B as "second major" without numbers: desktop, CLI and mobile 2.0.0 (encryption), 3.0.0 (collaboration), 4.0.0 (public beta). Server 2.0.0 only with "gate and closing".
- Backup retention "at most 30 days" and an S3 lifecycle of "at most 30 days": the real values are about 8 daily Heroku backups plus manual backups that are deleted by hand, and a 28 day bucket rule (`09-ops-pricing-privacy.md`).
- The text in `history.md` line 5 ("The Final plan section at the end is the current state"): this folder is the current state.
