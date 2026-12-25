# Membership log: rights and pending rules

Design note, final rules after the audit review (FINDINGS "Review of the log pending rules", P1 and the six answers). It describes who may sign which membership log entry, and the 24 hour wait for the three entries that can take a Space away from its owners (coup protection). Source: `collab-e2ee-plan/FINDINGS.md` E4, E5, E11, 13, S2 and that review. Code: `crates/nookly-crypto/src/log.rs`. Byte layout: `envelope-v1.md`.

## What is protected

A malicious owner (stolen device, or a person who turned) with a colluding or malicious server must not be able to take over a Space in one step. The log is signed, so the server cannot forge entries. What it can do: withhold entries, reorder delivery, drop entries. The owner can sign anything an owner may sign. A malicious owner can always remove any non owner at once and rotate: that is the owner's power by design, not a coup.

Three entries take rights away from other owners, or destroy the Space for everyone:

| Entry                                    | Why it is dangerous                                 |
| ---------------------------------------- | --------------------------------------------------- |
| `remove` of an owner                     | the other owners lose the Space                     |
| `role` that demotes an owner             | same, without leaving the member list               |
| `space_delete` while another owner lives | everyone loses the Space (server purge after grace) |

These are **pending**: another owner must see them (`ack`), they take effect 24 hours after the first ack, and any owner can `cancel` them until they are settled.

## Switch (S2)

Until the audit has seen the finished crate, `LogState` refuses the three pending entries with `LogError::PendingUnsupported` and nothing else changes. Self demotion (while another owner remains) and `leave` stay allowed. The switch is the constant `PENDING_RULES` in `log.rs` (false now) and `LogState::with_pending_rules(bool)` for tests. Everything below is implemented and tested with it on, so turning it on is one line.

## Inputs of a decision

`LogState::apply(entry, view, delivery)`:

- `entry`: the verified entry (signatures already checked by `LogEntry::verify`).
- `view`: what the members' sigchains say (`SigchainView`, built as a `ChainSet`): the account of a signer device at a time (only `manage` devices that are not revoked then; `data` devices sign no log entry, `leave` included, so a headless agent cannot take its owner out of a Space), the hash of an account's `account_closed` entry, whether the chain has an `identity_rotate` entry with a given hash and fingerprint, and whether a device is void from a cut.
- `delivery`: `Live { now_ms }` or `Catchup { now_ms }`. `now_ms` is the receiver's own clock, never a server value. Live is a fresh entry that arrives while the device follows the log. Catchup is history.

**The outcome of an entry depends only on the log, never on `now_ms`.** `now_ms` can only make a receiver hold an entry (`Clock`), never change what an accepted entry does. So every client that accepts the same entries reaches the same state.

## Time rules

- `time` of an entry is the signer's own clock in milliseconds.
- Never lower than the previous entry's `time`, for every delivery (`Time`, the entry is invalid). An honest writer takes `max(now, head.time)`.
- Never more than 1 hour ahead of `now_ms`, for every entry and every delivery (`Clock`, held, retried as time passes).
- A live `ack` is never more than 1 hour behind `now_ms` (`Clock`). No other entry has a lower bound: **a pending entry is never held for being old**, so no device holds what another applies.
- The `time` of a pending entry decides nothing. The wait starts with the first `ack`.

## State

Per dataset a receiver keeps: the hash of every entry (pinned), the epoch, the limits per epoch, the members (account, role, identity fingerprint), the removals, the head `time`, a flag `deleted`, the pending entries, the cooldowns, a flag `keys_stale` and the active rules `(version, hash)`.

A pending entry: `seq`, kind (`remove_owner(subject)`, `demote_owner(subject, role)`, `space_delete`), the signing account, `time`, and `ack_time`, the `time` of the first ack. `effective = ack_time + 24 h`, or never while there is no ack.

## Ack (P1)

`ack` (op 12, body `{1 target_seq}`) is signed by a `manage` device of an owner whose account did not sign the pending entry. The target may ack, and so may a frozen owner. It applies only to a pending entry that has no ack yet. Every owner device sends the ack by itself when it first sees a pending entry live, with no user action, and the target's own device acks too, so the target always has 24 hours from its own first sight.

Without an ack nothing happens: a server that keeps the entry from every other owner cannot cause the removal, it only stalls it. This replaces the old rule "24 hours from the entry's own time", which a malicious owner defeated by writing `remove(B)` with the previous entry's `time` after the log was idle: live devices held the entry (nothing to cancel), devices that caught up applied it.

## Settlement

Before an entry is checked, every acked pending entry with `effective <= entry.time` takes effect, in log order, using the entry's own `time`. This is the only way pending entries take effect, so it is a function of the log. **A `cancel` does not settle first**: it is valid as long as the target is not yet settled in log order, whatever its own `time` says, so a cancel cannot be "too late" through a clever time.

- `remove_owner`: the subject leaves the members and is recorded as removed, with `effective` as the time from which its cells are void.
- `demote_owner`: the subject gets the role.
- `space_delete`: `deleted` is set.

A pending entry whose subject is no longer a member is dropped, and so is one whose signer is no longer an owner when it would take effect: a signer that lost its rights cannot finish its own coup. Queries for "now" settle virtually: `role_at(account, at_ms)` and `removal_at(account, at_ms)` give the answer as of `at_ms` without waiting for another entry.

An entry written 1 hour ahead of the receiver's clock is accepted, so a settling entry can come 1 hour early: the wait is at least 23 hours of real time. Clients show the deadline as `effective - 1 h`.

## Ops, signers and rules

"Owner" means a member with role owner whose account signs with a device the view accepts. "Frozen" is defined below.

| Op              | Signers                                       | Needs                                                                                                        | Effect                                                                                                |
| --------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| `create`        | one device of the subject                     | seq 0                                                                                                        | subject is the first owner, epoch 0                                                                   |
| `add`           | one owner, not frozen                         | subject not a member, at most 10 members, role never owner (shape)                                           | member with role and `identity`                                                                       |
| `remove`        | one owner, not frozen                         | subject is a member and not the signer                                                                       | non owner: immediate. Owner: pending `remove_owner`. Reason 2 with matching `evidence`: immediate     |
| `leave`         | one device of the subject                     | subject is a member; an owner needs another owner left after all pendings                                    | immediate; also allowed for a frozen owner                                                            |
| `role`          | one owner, not frozen                         | subject is a member, role not owner (shape), role differs                                                    | non owner: immediate. Another owner: pending `demote_owner`. Self: immediate if another owner remains |
| `transfer`      | `[offering owner, subject]` in order          | offering owner not frozen; subject is an editor, other account; fewer than 5 owners                          | subject becomes owner. One entry with two signatures: an offer without acceptance cannot exist        |
| `rotate`        | one owner, not frozen                         | `from` is the epoch; limits do not go down; `members` is exactly the member set                              | epoch + 1; clears `keys_stale`                                                                        |
| `space_delete`  | one owner, not frozen                         | not deleted, no pending delete                                                                               | another owner exists: pending. Sole owner: immediate (`space_restore` undoes it)                      |
| `space_restore` | one owner, not frozen                         | deleted                                                                                                      | `deleted` cleared, immediate                                                                          |
| `rules`         | one owner, not frozen                         | version not below the active one, not above the epoch's `rules_version`                                      | active rules set. A hash this client does not know is "newer client needed", never hostile            |
| `cancel`        | any owner, the signer included                | the target is still pending (not settled)                                                                    | the pending entry is gone; the cooldown starts. Allowed for a frozen owner                            |
| `ack`           | an owner who did not sign the target          | the target is pending and has no ack                                                                         | the wait starts. Allowed for a frozen owner                                                           |
| `identity`      | a device of the subject, any role, not frozen | the fingerprint is new; the caller's sigchain has the `identity_rotate` entry with this hash and fingerprint | the member's fingerprint is replaced, no pending                                                      |

`remove` carries `evidence` (SHA-256 of the account's `account_closed` sigchain entry) exactly when its reason is 2. The closure is the owner's own act, so it is as good as a `leave`: immediate, but only with proof. Without evidence (an operator deletion) the ordinary `remove` of an owner applies: pending, with an ack.

While `deleted`, `add`, `role`, `transfer`, `rotate`, `rules` and `space_delete` are refused (`State`). `remove`, `leave`, `cancel`, `ack`, `identity` and `space_restore` stay.

Counts and invariants, after every accepted entry:

- At least 1 owner remains after all pending entries take effect. An entry that would break this is refused (`State`).
- At most 5 owners, at most 10 members.
- `members` of a rotate is the member set with all pendings still counted: a pending target stays in the set until it settles, so it receives any rotation written meanwhile. After the settlement `keys_stale()` is true until a `rotate` leaves the removed owner out.

## Frozen owner

An owner that is the subject of a pending `remove_owner` or `demote_owner` may sign only `cancel`, `leave` and `ack` (an ack of someone else's pending entry harms nobody). Reason: otherwise it could use its 24 hours to appoint a successor (`transfer`), add allies, rotate keys or renew its identity, and keep a foothold after the removal. It can always cancel, which unfreezes it. Cell writes are not affected.

## Cancel and cooldown

`cancel` names `target_seq`. Any owner may sign it: another owner, the target of the entry, and the signer itself (a retraction harms nobody). The target of a pending removal is such an owner, so it can cancel its own removal. After a cancel, the account that signed the cancelled entry cannot start a pending entry against the same subject (for `space_delete`: any Space delete) for 7 days of log time (`Cooldown`). That also stops a retract and re-issue loop.

## Identity renewal

`identity` (op 13, subject the member's account, body `{1 identity, 2 sigchain_hash}`) replaces the member's fingerprint after a renewal of its keys (FINDINGS 15). The crate checks through the view that the member's chain has an `identity_rotate` entry with that hash carrying that fingerprint. A start over (a different genesis) never uses this op: it is `remove` plus `add` and shows "verify in person". After the op, owner devices wrap the current key to the new identity key; if the renewal was a theft response, owners are asked to rotate (the app always offers it).

## Void entries after a sigchain cut

An applied entry cannot be taken back, so `LogState::rebuild(entries, voids, view, now_ms)` folds all stored entries again. Voided entries (signed by a device with `time` at or after the cut) are skipped but stay pinned (hash and `seq`), so the chain and every later `prev_hash` are unchanged. Entries that fail in the rebuilt state (for example a `rotate` whose `members` lists a member a voided `add` brought in) are skipped as dependent. Entries only depend on earlier ones, so one pass in order is the fixpoint. The result lists every skipped entry for the UI and the owners. The epoch never goes back: a skipped `rotate` keeps its epoch (cells may be encrypted under it) with the limits of the epoch before, only its membership effect is gone, and `keys_stale()` is true so owners write a new `rotate`. Wraps given to an identity that a voided `add` brought in are void and a new epoch is mandatory. Residual: a thief can backdate an entry's `time` below the cut, bounded by "`time` never below the previous entry's" and the 1 hour window.

## What a client shows

- On first sight of a pending entry: send the `ack` at once, and show every owner a banner: "X wants to remove Y as owner (or: demote Y, or: delete the Space). It happens 24 hours after the first ack [date, time minus 1 hour]. Cancel." with a Cancel button, and a mailbox notice to every owner. Members see it in the Members screen, read only.
- Before any ack: "waiting for another owner to see it". It does nothing.
- The target sees: "You lose owner rights on [date]" and that it can only cancel, leave or ack until then.
- A held entry (`Clock`): "an entry with a wrong time from X", with the head code, never silently dropped.
- After it took effect: "X is no longer an owner" in the log view, and "keys not yet changed" while `keys_stale()` is true. The first owner device that sees the settlement writes the `rotate`.
- After a rebuild: the list of void and dependent entries, and the request to write a new `rotate`.
- A cooldown: "X cancelled this on [date]; you can start it again on [date]".
- `deleted`: "Space deleted by X, copy in archive", restore for owners.
- The countdown uses `effective`, which comes from the signed `time` of the first ack, not from the receiver's clock.

## Attacks and what stops them

| Attack                                                                | Result                                                                                                         |
| --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| A malicious owner removes the other owner, one entry                  | pending: nothing happens until another owner acked, then 24 hours, any owner cancels                           |
| Backdated `time` (the time of the previous entry) to shorten the wait | the entry is not held, but its time decides nothing: the wait starts at the ack. Tested as the review's attack |
| A held entry that live devices drop and catching up devices apply     | gone: no pending entry is held for being old, every device applies it and every device waits for the ack       |
| A server keeps the entry from every other owner                       | no ack, no removal: it stalls                                                                                  |
| `time` of an entry far ahead to push a cancel out of reach            | held on every receiver while it is more than 1 hour ahead; a cancel does not depend on its own time            |
| An entry written 1 hour ahead settles early                           | bounded: the wait is at least 23 hours real time                                                               |
| `time` lower than the previous entry                                  | `Time`, invalid                                                                                                |
| Two owners remove each other                                          | the second is refused, one owner remains                                                                       |
| The to be removed owner appoints a successor, adds allies or rotates  | frozen: only cancel, leave and ack                                                                             |
| The signer retracts and issues again in a loop                        | a cancel starts a cooldown of 7 days for that account and subject                                              |
| A cancel after the 24 hours                                           | valid until a later entry settled the target; after that `State`                                               |
| Rotate that leaves out a member, or smuggles one in                   | `Members`: `members` must be exactly the member set                                                            |
| A server fakes an owner removal, demotion or Space delete             | it cannot sign. Until pending is enabled: `PendingUnsupported` even for a valid signature                      |
| An agent device (`data` scope) removes or leaves                      | no log entry is accepted from a `data` device                                                                  |
| A removal for a deleted account without proof                         | `Evidence`: reason 2 needs the hash of the account's `account_closed` entry                                    |
| A device the sigchain voided wrote entries before the cut was known   | `rebuild` skips them and what depended on them, the epoch stays, owners rotate                                 |

## Residual risks

- **A malicious owner can veto its own removal.** The target is an owner and can cancel, so a pending removal of an owner never succeeds against one who is online. The rule protects against a takeover and equally against a legitimate removal of a malicious owner. What is left is the cooldown (7 days) and out of band resolution (the fork rule the audit wants as its own note before P6).
- **All other owners offline for 24 hours** after an ack. The removal then takes effect. That is the price of a wait with no third party.
- **Two colluding owners** are outside the model: the acker's time is trusted (a backdated ack by a second malicious owner).
- **A backdated or future entry written by a malicious owner** can hold the log for receivers (a future entry is held and later entries chain on it). Owners resolve it out of band (head code), the same way as a fork.
- **A fork by one owner** freezes membership operations for everybody (T4). A resolution rule is missing, see the audit.
- **Stolen owner device.** Entries it signs before the owner revokes it in the sigchain stay valid until `rebuild`; entries from the cut on are void.

## Readings chosen where the review left a choice

- A frozen owner may also `ack`, as the review says; `identity` stays refused for it (the review lists only cancel, leave and ack).
- `cancel` by any owner includes the signer, the target and a frozen owner.
- The cooldown applies to the account that signed the cancelled entry, whoever cancelled, and to the same subject (any `space_delete` for a delete).
- `space_delete` is pending only while another owner exists, whether or not other members exist. A sole owner's delete is immediate even with other members.
- Evidence (reason 2) is required for non owners too, because the shape says so, and is checked against the view for both.
- A removal with reason 2 that would leave no owner is refused (`State`).
- A skipped `rotate` takes the limits of the epoch before it, so a thief's raised `max_v` or suite does not survive a rebuild.
- `identity` is allowed while the Space is deleted, and by any role.
