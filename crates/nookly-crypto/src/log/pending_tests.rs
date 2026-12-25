//! The pending rules with the ack (FINDINGS P1), cooldown, the time rule, identity, evidence,
//! rebuild after a void, and stale keys (FINDINGS E4, 13, S2 and the review of the pending
//! rules).

use super::rights_tests::*;
use super::*;
use crate::{Delivery, LIVE_WINDOW_MS, PENDING_MS};

const DAY: u64 = 24 * HOUR;
const NEVER: u64 = u64::MAX / 2;

/// Accounts 1, 2 and 3 own, 4 is an editor.
fn three_owners() -> Log {
    let mut log = Log::with_pending().trio();
    log.ok(&[1], add(4, Role::Editor));
    log.ok(&[1, 2], transfer(2));
    log.ok(&[1, 3], transfer(3));
    log
}

// ---- The wait starts with the ack ---------------------------------------------------------

#[test]
fn a_removal_waits_until_another_owner_acked_it() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1], remove(2));
    let target = log.seq();
    // Nobody acked: nothing happens, however long it takes.
    assert_eq!(log.state.pending()[0].effective_ms(), None);
    assert_eq!(log.state.role_at(&acct(2), NEVER), Some(Role::Owner));
    log.later(HOUR);
    let at = log.time;
    log.ok(&[2], ack(target));
    assert_eq!(log.state.pending()[0].effective_ms(), Some(at + PENDING_MS));
    assert_eq!(
        log.state.role_at(&acct(2), at + PENDING_MS - 1),
        Some(Role::Owner)
    );
    assert_eq!(log.state.removal_at(&acct(2), at + PENDING_MS - 1), None);
    assert_eq!(log.state.role_at(&acct(2), at + PENDING_MS), None);
    let removal = log.state.removal_at(&acct(2), at + PENDING_MS).unwrap();
    assert_eq!(removal.effective_ms, at + PENDING_MS);
    // The next entry whose time reaches it settles it for good.
    log.time = at + PENDING_MS;
    log.ok(&[1], add(4, Role::Viewer));
    assert_eq!(log.state.removed_at(&acct(2)), Some(log.seq()));
    assert!(log.state.pending().is_empty());
    assert_eq!(log.role(2), None);
}

#[test]
fn only_the_first_ack_counts() {
    let mut log = three_owners();
    log.ok(&[1], remove(2));
    let target = log.seq();
    log.later(HOUR);
    let first = log.time;
    log.ok(&[3], ack(target));
    log.later(HOUR);
    assert_eq!(log.err(&[2], ack(target)), LogError::State);
    assert_eq!(
        log.state.pending()[0].effective_ms(),
        Some(first + PENDING_MS)
    );
}

#[test]
fn who_may_ack() {
    let mut log = three_owners();
    log.ok(&[1], remove(2));
    let target = log.seq();
    // The signer's account, on any of its devices, cannot ack its own entry.
    assert_eq!(log.err(&[1], ack(target)), LogError::Permission);
    assert_eq!(log.err(&[0x11], ack(target)), LogError::Permission);
    // A non owner cannot, a `data` device cannot, nothing to ack is `State`.
    assert_eq!(log.err(&[4], ack(target)), LogError::Permission);
    assert_eq!(log.err(&[0x23], ack(target)), LogError::Permission);
    assert_eq!(log.err(&[3], ack(target + 9)), LogError::State);
    // The target may ack, and so may another owner.
    log.ok(&[2], ack(target));
}

#[test]
fn a_backdated_removal_gets_its_24_hours_from_the_ack() {
    // FINDINGS P1: one malicious owner signs `remove(B)` with the time of the previous entry
    // after the log was idle for weeks. Before: the wait was already over, live devices held
    // the entry and devices that caught up applied it. Now: it is a pending entry like any
    // other, no device holds it, and it waits for an ack from another owner.
    let mut log = Log::with_pending().two_owners();
    let idle = 21 * DAY;
    let now = T0 + idle;
    assert_eq!(
        log.apply_with(&[1], &remove(2), Delivery::Live { now_ms: now }),
        Ok(())
    );
    let target = log.seq();
    assert_eq!(log.head.as_ref().unwrap().time, T0);

    // A tries to settle it by writing more entries: the wait has not started.
    log.time = now;
    log.apply_with(&[1], &add(4, Role::Viewer), Delivery::Live { now_ms: now })
        .unwrap();
    assert_eq!(log.state.role_at(&acct(2), NEVER), Some(Role::Owner));
    assert_eq!(log.err(&[1], rotate(0, &[1, 3, 4])), LogError::Members);

    // B is online, sees it and acks: the wait starts now, and B can still cancel.
    log.apply_with(&[2], &ack(target), Delivery::Live { now_ms: now })
        .unwrap();
    assert_eq!(
        log.state.pending()[0].effective_ms(),
        Some(now + PENDING_MS)
    );
    log.time = now + 5 * HOUR;
    log.apply_with(
        &[2],
        &cancel(target),
        Delivery::Live {
            now_ms: now + 5 * HOUR,
        },
    )
    .unwrap();
    assert_eq!(log.state.role_at(&acct(2), NEVER), Some(Role::Owner));
    // And A cannot start it again for 7 days.
    log.time = now + 6 * HOUR;
    assert_eq!(
        log.apply_with(&[1], &remove(2), Delivery::Live { now_ms: log.time }),
        Err(LogError::Cooldown)
    );
}

#[test]
fn live_and_catching_up_devices_reach_the_same_state() {
    // The backdated entry is not held by anybody, so no device sees another log.
    let build = |delivery_of: &dyn Fn(u64) -> Delivery| {
        let mut log = Log::with_pending().two_owners();
        log.apply_with(&[1], &remove(2), delivery_of(T0 + 21 * DAY))
            .unwrap();
        log.time = T0 + 21 * DAY;
        log.apply_with(&[2], &ack(4), delivery_of(T0 + 21 * DAY))
            .unwrap();
        (log.state.pending().to_vec(), log.state.head())
    };
    let live = build(&|now_ms| Delivery::Live { now_ms });
    let catchup = build(&|now_ms| Delivery::Catchup { now_ms });
    assert_eq!(live, catchup);
}

#[test]
fn a_cancel_is_valid_until_the_entry_is_settled_whatever_its_time() {
    let mut log = three_owners();
    log.ok(&[1], remove(2));
    let target = log.seq();
    log.later(HOUR);
    let at = log.time;
    log.ok(&[3], ack(target));
    // Far later than the 24 hours, but nothing settled the entry yet: B can cancel.
    let mut copy = Log {
        state: log.state.clone(),
        head: log.head.clone(),
        time: at + 3 * DAY,
        view: View::default(),
        history: Vec::new(),
    };
    copy.ok(&[2], cancel(target));
    assert_eq!(copy.role(2), Some(Role::Owner));
    // Once another entry reached the effective time, it is settled first.
    log.time = at + PENDING_MS;
    log.ok(&[1], add(5, Role::Viewer));
    assert_eq!(log.role(2), None);
    assert_eq!(log.err(&[3], cancel(target)), LogError::State);
}

#[test]
fn settling_can_come_an_hour_early_and_no_more() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1], remove(2));
    let target = log.seq();
    log.later(HOUR);
    let at = log.time;
    log.ok(&[2], ack(target));
    // An entry written one hour ahead of the receiver's clock is the earliest settler.
    log.time = at + PENDING_MS;
    let now = log.time - LIVE_WINDOW_MS;
    let mut early = Log {
        state: log.state.clone(),
        head: log.head.clone(),
        time: log.time,
        view: View::default(),
        history: Vec::new(),
    };
    early
        .apply_with(&[1], &add(4, Role::Viewer), Delivery::Live { now_ms: now })
        .unwrap();
    assert_eq!(early.role(2), None);
    assert_eq!(
        log.apply_with(
            &[1],
            &add(4, Role::Viewer),
            Delivery::Live { now_ms: now - 1 }
        ),
        Err(LogError::Clock)
    );
}

#[test]
fn a_retraction_works_and_the_cooldown_lasts_seven_days() {
    let mut log = three_owners();
    log.ok(&[1], remove(2));
    let target = log.seq();
    // The signer takes its own entry back.
    log.later(HOUR);
    let at = log.time;
    log.ok(&[1], cancel(target));
    assert!(log.state.pending().is_empty());
    // Same account, same subject: cooling down. Another subject is fine.
    log.time = at + 7 * DAY - 1;
    assert_eq!(log.err(&[1], remove(2)), LogError::Cooldown);
    assert_eq!(log.err(&[1], role(2, Role::Viewer)), LogError::Cooldown);
    log.ok(&[1], remove(3));
    // Another account is not held back.
    let second = log.seq();
    log.ok(&[2], cancel(second));
    log.ok(&[3], remove(2));
    // After 7 days of log time the first account may start again.
    log.time = at + 7 * DAY;
    log.ok(&[3], cancel(log.seq()));
    log.time = at + 7 * DAY + 1;
    log.ok(&[1], remove(2));
}

#[test]
fn a_cancelled_space_delete_cools_down_too() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1], LogOp::SpaceDelete);
    let target = log.seq();
    log.ok(&[2], cancel(target));
    assert_eq!(log.err(&[1], LogOp::SpaceDelete), LogError::Cooldown);
    assert!(!log.state.deleted_at(NEVER));
}

// ---- Demotion, delete, frozen -------------------------------------------------------------

#[test]
fn a_demotion_of_an_owner_is_pending_too() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1], role(2, Role::Viewer));
    let target = log.seq();
    assert_eq!(log.role(2), Some(Role::Owner));
    log.later(HOUR);
    let at = log.time;
    log.ok(&[2], ack(target));
    assert_eq!(
        log.state.role_at(&acct(2), at + PENDING_MS),
        Some(Role::Viewer)
    );
    assert_eq!(log.state.removal_at(&acct(2), at + PENDING_MS), None);
    log.time = at + PENDING_MS;
    log.ok(&[1], add(4, Role::Viewer));
    assert_eq!(log.role(2), Some(Role::Viewer));
}

#[test]
fn a_space_delete_with_another_owner_is_pending_a_sole_owners_is_at_once() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1], LogOp::SpaceDelete);
    let target = log.seq();
    assert!(!log.state.deleted_at(NEVER));
    assert_eq!(log.err(&[1], LogOp::SpaceDelete), LogError::State);
    log.later(HOUR);
    let at = log.time;
    log.ok(&[2], ack(target));
    assert!(!log.state.deleted_at(at + PENDING_MS - 1));
    assert!(log.state.deleted_at(at + PENDING_MS));
    // Settled by the next entry; then only restore, leave, remove, cancel and ack stay.
    log.time = at + PENDING_MS;
    log.ok(&[1], remove(3));
    assert_eq!(log.err(&[1], add(5, Role::Viewer)), LogError::State);
    assert_eq!(log.err(&[1], rotate(0, &[1, 2])), LogError::State);
    log.ok(&[1], LogOp::SpaceRestore);
    log.ok(&[1], add(5, Role::Viewer));

    // One owner and other members: at once, and `space_restore` undoes it.
    let mut sole = Log::with_pending().trio();
    sole.ok(&[1], LogOp::SpaceDelete);
    assert!(sole.state.deleted_at(sole.time));
    assert!(sole.state.pending().is_empty());
    sole.ok(&[1], LogOp::SpaceRestore);
    assert!(!sole.state.deleted_at(sole.time));
}

#[test]
fn an_owner_under_a_pending_entry_may_only_cancel_leave_and_ack() {
    let mut log = three_owners();
    log.ok(&[1], remove(2));
    let removal = log.seq();
    log.ok(&[1], role(3, Role::Viewer));
    let demotion = log.seq();
    log.later(HOUR);
    assert_eq!(log.err(&[2], add(5, Role::Viewer)), LogError::Permission);
    assert_eq!(log.err(&[2], role(4, Role::Viewer)), LogError::Permission);
    assert_eq!(log.err(&[2], remove(4)), LogError::Permission);
    assert_eq!(log.err(&[2], LogOp::SpaceDelete), LogError::Permission);
    assert_eq!(
        log.err(&[2], rotate(0, &[1, 2, 3, 4])),
        LogError::Permission
    );
    assert_eq!(log.err(&[2, 4], transfer(4)), LogError::Permission);
    assert_eq!(log.err(&[2], identity(2, 9, [7; 32])), LogError::Permission);
    // It may ack someone else's pending entry, and cancel.
    log.ok(&[2], ack(demotion));
    log.ok(&[2], cancel(removal));
    log.ok(&[2], add(5, Role::Viewer));
}

#[test]
fn a_frozen_owner_may_leave() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1], remove(2));
    log.ok(&[2], leave(2));
    assert!(log.state.pending().is_empty());
    assert_eq!(log.role(2), None);
}

#[test]
fn nobody_can_remove_the_last_owner_through_pending_entries() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1, 3], transfer(3));
    log.ok(&[1], remove(2));
    log.ok(&[3], remove(1));
    assert_eq!(log.err(&[3], leave(3)), LogError::State);
    assert_eq!(log.err(&[1], remove(3)), LogError::Permission);
}

#[test]
fn an_owner_already_pending_cannot_be_targeted_twice() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1, 3], transfer(3));
    log.ok(&[1], remove(2));
    assert_eq!(log.err(&[3], remove(2)), LogError::State);
    assert_eq!(log.err(&[3], role(2, Role::Viewer)), LogError::State);
}

#[test]
fn a_pending_entry_of_someone_who_is_no_longer_an_owner_is_dropped() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1, 3], transfer(3));
    log.ok(&[1], remove(3));
    let target = log.seq();
    log.later(HOUR);
    let at = log.time;
    log.ok(&[2], ack(target));
    // The signer steps down before the 24 hours are over.
    log.later(HOUR);
    log.ok(&[1], role(1, Role::Editor));
    log.time = at + PENDING_MS;
    log.ok(&[2], add(4, Role::Viewer));
    assert_eq!(log.role(3), Some(Role::Owner));
    assert!(log.state.pending().is_empty());
}

#[test]
fn a_pending_target_who_left_drops_the_entry() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1], remove(2));
    log.ok(&[2], leave(2));
    assert!(log.state.pending().is_empty());
    log.ok(&[1], add(2, Role::Viewer));
    assert_eq!(log.role(2), Some(Role::Viewer));
}

#[test]
fn a_failed_entry_leaves_no_trace() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1], remove(2));
    let before = (log.state.head(), log.state.pending().to_vec());
    assert_eq!(log.err(&[2], add(4, Role::Viewer)), LogError::Permission);
    assert_eq!((log.state.head(), log.state.pending().to_vec()), before);
}

// ---- Time ---------------------------------------------------------------------------------

#[test]
fn only_an_ack_has_a_live_lower_bound() {
    let mut log = Log::with_pending().two_owners();
    let now = T0 + 10 * DAY;
    // An old entry is not held when it arrives live, an ack is.
    log.apply_with(&[1], &remove(2), Delivery::Live { now_ms: now })
        .unwrap();
    let target = log.seq();
    log.later(1);
    assert_eq!(
        log.apply_with(&[2], &ack(target), Delivery::Live { now_ms: now }),
        Err(LogError::Clock)
    );
    // The same ack as history, or when it is fresh, is fine.
    let mut fresh = Log {
        state: log.state.clone(),
        head: log.head.clone(),
        time: now - LIVE_WINDOW_MS,
        view: View::default(),
        history: Vec::new(),
    };
    fresh
        .apply_with(&[2], &ack(target), Delivery::Live { now_ms: now })
        .unwrap();
    log.ok(&[2], ack(target));
}

#[test]
fn every_entry_is_held_when_it_is_over_an_hour_ahead() {
    let mut log = Log::with_pending().trio();
    let now = log.time + DAY;
    log.time = now + LIVE_WINDOW_MS + 1;
    for delivery in [
        Delivery::Live { now_ms: now },
        Delivery::Catchup { now_ms: now },
    ] {
        assert_eq!(
            log.apply_with(&[1], &add(4, Role::Viewer), delivery),
            Err(LogError::Clock)
        );
    }
    log.time = now + LIVE_WINDOW_MS;
    log.apply_with(&[1], &add(4, Role::Viewer), Delivery::Live { now_ms: now })
        .unwrap();
}

#[test]
fn history_trusts_the_past() {
    let mut log = Log::new();
    log.create(1);
    log.later(HOUR);
    log.apply_with(
        &[1],
        &add(2, Role::Viewer),
        Delivery::Catchup {
            now_ms: T0 + 90 * DAY,
        },
    )
    .unwrap();
}

#[test]
fn time_never_goes_back() {
    let mut log = Log::new().trio();
    log.time -= 1;
    assert_eq!(log.err(&[1], add(4, Role::Viewer)), LogError::Time);
    log.time += 1;
    log.ok(&[1], add(4, Role::Viewer));
}

// ---- Identity and evidence ------------------------------------------------------------------

#[test]
fn a_member_renews_its_identity_with_the_chain_backing_it() {
    let mut log = Log::new().trio();
    let hash = [5; 32];
    // The chain does not know the renewal: no proof.
    assert_eq!(log.err(&[2], identity(2, 9, hash)), LogError::Evidence);
    log.view.rotation = Some((acct(2), hash, ident(9)));
    // Only the member itself, and not to the same fingerprint.
    assert_eq!(log.err(&[1], identity(2, 9, hash)), LogError::Permission);
    assert_eq!(log.err(&[2], identity(2, 2, hash)), LogError::State);
    assert_eq!(log.err(&[9], identity(9, 9, hash)), LogError::State);
    log.ok(&[2], identity(2, 9, hash));
    assert_eq!(log.state.members()[&acct(2)].identity, ident(9));
    // A rotate lists the new fingerprint, not the old one.
    assert_eq!(log.err(&[1], rotate(0, &[1, 2, 3])), LogError::Members);
    log.ok(&[1], rotate_idents(0, &[ident(1), ident(9), ident(3)]));
    // A viewer renews too, and the entry carries no pending rule.
    log.ok(&[1], role(3, Role::Viewer));
    log.view.rotation = Some((acct(3), hash, ident(8)));
    log.ok(&[3], identity(3, 8, hash));
}

fn rotate_idents(from: u32, idents: &[[u8; 32]]) -> LogOp {
    let mut members = idents.to_vec();
    members.sort();
    LogOp::Rotate(Rotation {
        limits: LIMITS,
        from,
        to: from + 1,
        kcv: [4; 16],
        members,
        grants: vec![],
    })
}

#[test]
fn a_removal_for_a_deleted_account_needs_the_closed_entry_hash() {
    let mut log = Log::with_pending().two_owners();
    let evidence = [6; 32];
    // The shape: evidence exactly for reason 2.
    let shaped = log.entry(&[1], &remove_closed(2, None));
    assert!(!shaped.is_well_formed());
    let with_reason_1 = LogEntry {
        op: LogOp::Remove {
            reason: RemoveReason::Removed,
            evidence: Some(evidence),
        },
        ..log.entry(&[1], &remove(2))
    };
    assert!(!with_reason_1.is_well_formed());
    // No proof from the chain, or another hash: refused.
    assert_eq!(
        log.err(&[1], remove_closed(2, Some(evidence))),
        LogError::Evidence
    );
    log.view.closed = Some((acct(2), [7; 32]));
    assert_eq!(
        log.err(&[1], remove_closed(2, Some(evidence))),
        LogError::Evidence
    );
    // With the proof an owner leaves at once, like with `leave`.
    log.view.closed = Some((acct(2), evidence));
    log.ok(&[1], remove_closed(2, Some(evidence)));
    assert_eq!(log.role(2), None);
    assert!(log.state.pending().is_empty());
    assert!(log.state.keys_stale());
}

#[test]
fn the_last_owner_cannot_be_removed_even_with_evidence() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1], remove(2));
    log.view.closed = Some((acct(1), [6; 32]));
    // 2 is frozen but may not sign `remove`; 1 closed its account: only 2 is left to sign,
    // and 2 is a pending target, so 1 stays the last lasting owner for 2.
    assert_eq!(
        log.err(&[2], remove_closed(1, Some([6; 32]))),
        LogError::Permission
    );
}

#[test]
fn data_and_voided_devices_sign_nothing() {
    let mut log = Log::new().trio();
    // A `data` device of an owner (device number 0x21) cannot add, leave or anything else.
    assert_eq!(log.err(&[0x21], add(4, Role::Viewer)), LogError::Permission);
    assert_eq!(log.err(&[0x22], leave(2)), LogError::Permission);
    // A device the chain voided from a time on.
    log.view.voided.push((dev(0x11), log.time));
    assert_eq!(log.err(&[0x11], add(4, Role::Viewer)), LogError::Permission);
    log.ok(&[1], add(4, Role::Viewer));
}

// ---- Rebuild after a void -----------------------------------------------------------------

/// Entries of the thief story: account 1 owns, device 0x11 is the thief's. The thief adds
/// account 4, an honest rotate lists it, an honest add follows.
fn thief_story() -> Vec<LogEntry> {
    let mut log = Log::new().trio();
    log.later(1);
    log.ok(&[0x11], add(4, Role::Editor));
    log.later(1);
    log.ok(&[1], rotate(0, &[1, 2, 3, 4]));
    log.later(1);
    log.ok(&[1], add(5, Role::Viewer));
    log.later(1);
    log.ok(&[1], role(4, Role::Viewer));
    log.later(1);
    log.ok(&[1], remove(4));
    entries_of(&log)
}

fn entries_of(log: &Log) -> Vec<LogEntry> {
    log.history.clone()
}

fn voided_thief(entries: &[LogEntry]) -> View {
    View {
        voided: vec![(dev(0x11), entries[3].time)],
        ..View::default()
    }
}

fn rebuild(entries: &[LogEntry], view: &View) -> Result<Rebuilt, LogError> {
    LogState::new([1; 16]).with_pending_rules(true).rebuild(
        entries,
        &|e| signed_by_voided(e, view),
        view,
        FAR,
    )
}

#[test]
fn a_rebuild_without_voids_gives_the_same_state() {
    let entries = thief_story();
    let view = View::default();
    let rebuilt = rebuild(&entries, &view).unwrap();
    assert!(rebuilt.skipped.is_empty());
    let mut replay = Log::with_pending().trio();
    replay.later(1);
    replay.ok(&[0x11], add(4, Role::Editor));
    assert_eq!(rebuilt.state.head().map(|h| h.0), Some(7));
    assert_eq!(rebuilt.state.epoch(), 1);
    assert_eq!(rebuilt.state.members().len(), 4);
}

#[test]
fn a_rebuild_skips_voided_entries_and_what_depended_on_them() {
    let entries = thief_story();
    let view = voided_thief(&entries);
    let rebuilt = rebuild(&entries, &view).unwrap();
    let skipped: Vec<(u64, SkipReason)> =
        rebuilt.skipped.iter().map(|s| (s.seq, s.reason)).collect();
    // 3 the thief's add (void); 4 the rotate listing 4 (dependent); 6 and 7 act on a member
    // that never was one (dependent). 5, an honest add, stays.
    assert_eq!(
        skipped,
        vec![
            (3, SkipReason::Void),
            (4, SkipReason::Dependent),
            (6, SkipReason::Dependent),
            (7, SkipReason::Dependent),
        ]
    );
    let state = rebuilt.state;
    let accounts: Vec<Id16> = state.members().keys().copied().collect();
    assert_eq!(accounts, vec![acct(1), acct(2), acct(3), acct(5)]);
    // Chain and pins stay: every entry is still known at its seq, the head is the last one.
    for e in &entries {
        assert_eq!(state.check_ref(e.seq, &e.log_hash()), LogRef::Known);
    }
    assert_eq!(state.head(), Some((7, entries[7].hash())));
    // The epoch never goes back, the keys are stale: owners write a new rotate.
    assert_eq!(state.epoch(), 1);
    assert!(state.keys_stale());
    let mut next = state.clone();
    let rotate = LogEntry {
        seq: 8,
        prev_hash: entries[7].hash(),
        op: rotate(1, &[1, 2, 3, 5]),
        epoch: 2,
        time: entries[7].time,
        subject: None,
        role: None,
        signers: vec![dev(1)],
        ..entries[7].clone()
    };
    next.apply(&rotate, &View::default(), Delivery::Catchup { now_ms: FAR })
        .unwrap();
    assert_eq!(next.epoch(), 2);
    assert!(!next.keys_stale());
}

#[test]
fn a_voided_rotate_keeps_its_epoch_but_not_its_limits() {
    let mut log = Log::new().trio();
    log.later(1);
    let up = EpochLimits {
        cell_suite: 2,
        max_v: 2,
        rules_version: 2,
    };
    log.ok(
        &[0x11],
        LogOp::Rotate(Rotation {
            limits: up,
            from: 0,
            to: 1,
            kcv: [4; 16],
            members: vec![ident(1), ident(2), ident(3)],
            grants: vec![],
        }),
    );
    log.later(1);
    log.ok(&[1], add(5, Role::Viewer));
    let entries = entries_of(&log);
    let view = View {
        voided: vec![(dev(0x11), entries[3].time)],
        ..View::default()
    };
    let rebuilt = rebuild(&entries, &view).unwrap();
    assert_eq!(
        rebuilt.skipped,
        vec![Skipped {
            seq: 3,
            reason: SkipReason::Void
        }]
    );
    assert_eq!(rebuilt.state.epoch(), 1);
    assert_eq!(rebuilt.state.limits_at(1), Some(&LIMITS));
    assert!(rebuilt.state.keys_stale());
}

#[test]
fn rebuild_refuses_a_broken_chain_and_a_used_state() {
    let entries = thief_story();
    let view = View::default();
    let mut gap = entries.clone();
    gap.remove(2);
    assert_eq!(rebuild(&gap, &view).unwrap_err(), LogError::Chain);
    let used = rebuild(&entries, &view).unwrap().state;
    assert_eq!(
        used.rebuild(&entries, &|_| false, &view, FAR).unwrap_err(),
        LogError::State
    );
}

// ---- Keys not yet changed -------------------------------------------------------------------

#[test]
fn keys_are_stale_after_a_settled_owner_removal_until_a_rotate() {
    let mut log = Log::with_pending().two_owners();
    assert!(!log.state.keys_stale());
    log.ok(&[1], remove(2));
    let target = log.seq();
    // The target keeps receiving rotations while the entry waits.
    log.ok(&[1], rotate(0, &[1, 2, 3]));
    log.later(HOUR);
    let at = log.time;
    log.ok(&[2], ack(target));
    assert!(!log.state.keys_stale());
    log.time = at + PENDING_MS;
    log.ok(&[1], add(4, Role::Viewer));
    assert_eq!(log.role(2), None);
    assert!(log.state.keys_stale());
    // The rotate that leaves the removed owner out completes it.
    log.ok(&[1], rotate(1, &[1, 3, 4]));
    assert!(!log.state.keys_stale());
}

#[test]
fn keys_are_stale_after_a_leave_or_an_immediate_removal() {
    let mut log = Log::new().trio();
    assert!(!log.state.keys_stale());
    log.ok(&[3], leave(3));
    assert!(log.state.keys_stale());
    log.ok(&[1], rotate(0, &[1, 2]));
    assert!(!log.state.keys_stale());
    log.ok(&[1], remove(2));
    assert!(log.state.keys_stale());
}
