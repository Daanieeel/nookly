# Membership log: rights and pending rules

Design note for the audit. It describes who may sign which membership log entry, and the 24 hour wait for the three entries that can take a Space away from its owners (coup protection). The audit reviews this before the pending part is switched on. Source: `collab-e2ee-plan/FINDINGS.md` E4, E5, E11, 13 and S2. Code: `crates/nookly-crypto/src/log.rs`. Byte layout: `envelope-v1.md`.

## What is protected

A malicious owner (stolen device, or a person who turned) with a colluding or malicious server must not be able to take over a Space in one step. The log is signed, so the server cannot forge entries. What it can do: withhold entries, reorder delivery, drop entries. The owner can sign anything an owner may sign.

The three entries that take rights away from other owners, or destroy the Space for everyone, are the dangerous ones:

| Entry                                    | Why it is dangerous                                 |
| ---------------------------------------- | --------------------------------------------------- |
| `remove` of an owner                     | the other owners lose the Space                     |
| `role` that demotes an owner             | same, without leaving the member list               |
| `space_delete` while other members exist | everyone loses the Space (server purge after grace) |

These are **pending**: they take effect 24 hours after the time written in the entry, and any other owner can `cancel` them in between.

## Switch (S2)

Until the audit approved this note, `LogState` refuses the three pending entries with `LogError::PendingUnsupported` and nothing else changes. Self demotion (while another owner remains) and `leave` stay allowed. The switch is the constant `PENDING_RULES` in `log.rs` (false now) and `LogState::with_pending_rules(bool)` for tests. Everything below the switch is implemented and tested with it on, so turning it on is one line.

## Inputs of a decision

`LogState::apply(entry, accounts, delivery)`:

- `entry`: the verified entry (signatures already checked by `LogEntry::verify`).
- `accounts(device, at_ms)`: the account a signer device belongs to, or none when that device may not sign log entries at that time (unknown, revoked, not a `manage` device). The caller builds it from the sigchains (`ChainState::log_signer`).
- `delivery`: `Live { now_ms }` or `Catchup { now_ms }`. `now_ms` is the receiver's own clock, never a server value. Live is a fresh entry that arrives while the device is following the log. Catchup is history (a device that was offline, a new device).

**The outcome of an entry depends only on the log, never on `now_ms`.** `now_ms` can only make a receiver hold an entry (`Clock`), never change what an accepted entry does. So every client that accepts the same entries reaches the same state.

## Time rules

- `time` of an entry is the signer's own clock in milliseconds.
- Never lower than the previous entry's `time`, in every delivery (`Time`, the entry is invalid). An honest writer takes `max(now, head.time)`.
- Never more than 1 hour ahead of `now_ms`, in every delivery (`Clock`, held, retried as time passes).
- Live only: never more than 1 hour behind `now_ms` (`Clock`, held). A catching up device trusts the signed time, it cannot judge.
- A pending entry takes effect at `time + 24 h`. A backdating owner can therefore shorten the wait by at most 1 hour for live receivers (23 hours).

## State

Per dataset a receiver keeps: the hash of every entry (pinned), the epoch, the limits per epoch, the members (account, role, identity fingerprint), the removals, the head `time`, a flag `deleted`, the list of pending entries, and the active rules `(version, hash)`.

A pending entry: `seq`, kind (`remove_owner(subject)`, `demote_owner(subject, role)`, `space_delete`), the signing account, `time`, `effective = time + 24 h`.

## Settlement

Before an entry is checked, every pending entry with `effective <= entry.time` takes effect, in log order, using the entry's own `time`. This is the only way pending entries take effect, so it is a function of the log:

- `remove_owner`: the subject leaves the members and is recorded as removed, with `effective` as the time from which its cells are void.
- `demote_owner`: the subject gets the role.
- `space_delete`: `deleted` is set.

A pending entry whose subject is no longer a member (left meanwhile) is dropped, and so is one whose signer is no longer an owner when it would take effect (it stepped down or left meanwhile): a signer that lost its rights cannot finish its own coup. Queries for "now" settle virtually: `role_at(account, at_ms)` and `removal_at(account, at_ms)` give the answer as of `at_ms` without waiting for another entry.

## Ops, signers and rules

"Owner" means a member with role owner whose account signs with a device the `accounts` function accepts. "Frozen" is defined below.

| Op              | Signers                                 | Needs                                                                                                                 | Effect                                                                                                |
| --------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `create`        | one device of the subject               | seq 0                                                                                                                 | subject is the first owner, epoch 0                                                                   |
| `add`           | one owner, not frozen                   | subject not a member, at most 10 members, role not owner (checked by shape)                                           | member with role and `identity`                                                                       |
| `remove`        | one owner, not frozen                   | subject is a member and not the signer                                                                                | non owner: immediate. Owner: pending `remove_owner`                                                   |
| `leave`         | one device of the subject               | subject is a member; an owner needs another owner left after all pendings                                             | immediate; also allowed for a frozen owner                                                            |
| `role`          | one owner, not frozen                   | subject is a member, role not owner (shape), role differs                                                             | non owner: immediate. Another owner: pending `demote_owner`. Self: immediate if another owner remains |
| `transfer`      | `[offering owner, subject]` in order    | offering owner not frozen; subject is an editor, other account; fewer than 5 owners                                   | subject becomes owner. One entry with two signatures: an offer without acceptance cannot exist        |
| `rotate`        | one owner, not frozen                   | `from` is the epoch; limits do not go down; `members` is exactly the identity fingerprints of the members now, sorted | epoch + 1                                                                                             |
| `space_delete`  | one owner, not frozen                   | not deleted, no pending delete                                                                                        | only the signer is a member: immediate. Otherwise pending `space_delete`                              |
| `space_restore` | one owner, not frozen                   | deleted                                                                                                               | `deleted` cleared, immediate                                                                          |
| `rules`         | one owner, not frozen                   | version not below the active one, not above the epoch's `rules_version`                                               | active rules set. A hash this client does not know is "newer client needed", never hostile            |
| `cancel`        | one owner, not the signer of the target | the target is still pending after settlement with this entry's `time`                                                 | the pending entry is gone. Allowed for a frozen owner                                                 |

While `deleted`, `add`, `role`, `transfer`, `rotate`, `rules` and `space_delete` are refused (`State`). `remove`, `leave`, `cancel` and `space_restore` stay.

Counts and invariants, after every accepted entry:

- At least 1 owner remains after all pending entries take effect. An entry that would break this is refused (`State`). Two owners removing each other cannot leave nobody.
- At most 5 owners, at most 10 members.
- `members` of a rotate is the member set with all pendings still counted (a member leaves the set only when settled).

## Frozen owner

An owner that is the subject of a pending `remove_owner` or `demote_owner` may sign only `cancel` and `leave`. Reason: otherwise it could use its 24 hours to appoint a successor (`transfer`), add allies or rotate keys, and keep a foothold after the removal. It can always cancel, which unfreezes it. This is an addition of this note to E4, for the audit to confirm.

## Cancel

`cancel` names `target_seq`. It is valid only when:

1. the target is a pending entry that has not taken effect, judged with the cancel's own `time` (so a cancel with `time >= target.time + 24 h` is too late, `State`);
2. the signer is an owner and not the account that signed the target (`Permission`).

The target of a pending removal is such an owner, so it can cancel its own removal. The signer of a pending entry cannot retract it (open question 2).

## What a client shows

- On first sight of a pending entry: a banner for every owner: "X wants to remove Y as owner (or: demote Y, or: delete the Space). It happens on [date, time]. Cancel." with a Cancel button, and a mailbox notice to every owner. Members see it in the Members screen, read only.
- The target sees: "You lose owner rights on [date]" and that it can only cancel or leave until then.
- A pending entry that first arrives more than 1 hour after its `time`: "This request was held back for N hours. Compare with the other owners in person". It can mean the server or the signer withheld it. Live receivers hold such an entry (`Clock`) and show it; only a catching up device applies it.
- A held entry (`Clock`) is shown as "an entry with a wrong time from X", with the head code, never silently dropped.
- After it took effect: "X is no longer an owner" in the log view, with the old entry and its time.
- The countdown uses `effective`, which comes from the signed `time`, not from the receiver's clock.
- `deleted`: "Space deleted by X, copy in archive", restore for owners.

## Attacks and what stops them

| Attack                                                      | Result                                                                                    |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| A malicious owner removes the other owner, one entry        | pending 24 hours, any other owner cancels                                                 |
| The same, then the target is frozen and cannot act          | it can cancel; nothing else is needed                                                     |
| Backdated `time` to shorten the wait                        | live receivers hold it (`Clock`); at most 1 hour of shortening (within the window)        |
| `time` lower than the previous entry                        | `Time`, invalid                                                                           |
| `time` far ahead to move a later cancel out of reach        | held on every receiver (`Clock`) while it is more than 1 hour ahead                       |
| Two owners remove each other                                | the second is refused, one owner remains                                                  |
| The to be removed owner appoints a successor or adds allies | frozen: only cancel and leave                                                             |
| A cancel by the signer's own second device                  | `Permission`: the account that signed the target cannot cancel it                         |
| A cancel after the 24 hours                                 | `State`: already took effect                                                              |
| Rotate that leaves out a member, or smuggles one in         | `Members`: `members` must be exactly the member set                                       |
| A server fakes an owner removal, demotion or Space delete   | it cannot sign. Until pending is enabled: `PendingUnsupported` even for a valid signature |

## Residual risks

- **Withholding.** A server that keeps a pending entry from every other owner for 24 hours defeats the cancel. Live receivers hold a backdated entry, but a device that was offline takes it as history. Countermeasure: the "held back" warning above and owner devices that stay online. Cannot be fixed by the crate.
- **All other owners offline for 24 hours.** The removal then takes effect. That is the intended price of a wait with no third party.
- **Griefing loop.** An owner can target another owner again and again; each time the target must cancel. A sole defense is removing the grieving owner, which is pending as well. Left for the product.
- **A backdated or future entry written by a malicious owner holds the log** for live receivers (the entry is held and later entries chain on it). Owners resolve it out of band (head code), the same way as a fork.
- **Stolen owner device.** Entries it signs before the owner revokes it in the sigchain stay valid; entries after the cut should be void. The log has no replay for that yet (open question 4). Pending protects the window.

## Open questions for the audit

1. Frozen owner: confirm that a pending target may only `cancel` and `leave`.
2. May the signer cancel its own pending entry (a retraction)? E4 says "an owner other than the signer". This note follows E4. A sole owner who started a Space delete by mistake cannot cancel it and has to `space_restore` after the grace.
3. Identity change of a member: `rotate.members` holds the fingerprint written by `add` or `create`. A member whose identity was renewed (FINDINGS 15) stays under the old fingerprint until removed and added again. A log op for it does not exist.
4. Void log entries: when the sigchain revokes a device with a cut, log entries it signed after the cut are void (FINDINGS 15). `LogState` has no void entries: a caller must rebuild the state from the entries that are left, and entries that depended on void ones fail. Proposal: `apply_void(entry)` that pins the hash and the `seq` without effect.
5. `data` devices sign no log entries (`log_signer` only accepts `manage` devices). Confirm.
6. The `remove` reason `account_deleted` waits 24 hours when the subject is an owner. Fine, or immediate after a verified `account_closed` (T7)?
