//! Who may sign which log entry, the pending rules, the time rule and the rules hash
//! (FINDINGS E4, E5, E11, 13 and S2).

use super::*;
use crate::{Delivery, LIVE_WINDOW_MS, PENDING_MS};

const T0: u64 = 1_765_000_000_000;
const HOUR: u64 = 3_600_000;
const FAR: u64 = T0 + 400 * 24 * HOUR;
const LIMITS: EpochLimits = EpochLimits {
    cell_suite: 1,
    max_v: 1,
    rules_version: 2,
};

fn acct(n: u8) -> Id16 {
    [n; 16]
}
fn dev(n: u8) -> Id16 {
    [0x80 | n; 16]
}
fn ident(n: u8) -> [u8; 32] {
    [n; 32]
}
fn accounts(device: &Id16, _at_ms: u64) -> Option<Id16> {
    (device[0] & 0x80 != 0).then(|| [device[0] & 0x7f; 16])
}

/// A log under test: builds the next entry and applies it as history, at `time`.
struct Log {
    state: LogState,
    head: Option<LogEntry>,
    time: u64,
}

impl Log {
    fn new() -> Log {
        Log {
            state: LogState::new([1; 16]).with_pending_rules(false),
            head: None,
            time: T0,
        }
    }

    fn with_pending() -> Log {
        Log {
            state: LogState::new([1; 16]).with_pending_rules(true),
            ..Log::new()
        }
    }

    /// Account 1 owns the Space, 2 and 3 are editors.
    fn trio(mut self) -> Log {
        self.create(1);
        self.ok(&[1], add(2, Role::Editor));
        self.ok(&[1], add(3, Role::Editor));
        self
    }

    /// Accounts 1 and 2 own, 3 is an editor.
    fn two_owners(mut self) -> Log {
        self = self.trio();
        self.ok(&[1, 2], LogOp::Transfer.with_subject(2));
        self
    }

    fn create(&mut self, owner: u8) {
        let op = LogOp::Create {
            identity: ident(owner),
            limits: LIMITS,
        };
        self.ok(&[owner], Step::new(op, Some(owner), None));
    }

    fn entry(&self, signers: &[u8], step: &Step) -> LogEntry {
        let epoch = match &step.op {
            LogOp::Create { .. } => 0,
            LogOp::Rotate(r) => r.to,
            _ => self.state.epoch(),
        };
        LogEntry {
            dataset: [1; 16],
            seq: self.head.as_ref().map_or(0, |h| h.seq + 1),
            prev_hash: self.head.as_ref().map_or(GENESIS_PREV_HASH, |h| h.hash()),
            op: step.op.clone(),
            subject: step.subject.map(acct),
            epoch,
            role: step.role,
            signers: signers.iter().map(|n| dev(*n)).collect(),
            time: self.time,
        }
    }

    fn apply_with(
        &mut self,
        signers: &[u8],
        step: &Step,
        delivery: Delivery,
    ) -> Result<(), LogError> {
        let entry = self.entry(signers, step);
        let result = self.state.apply(&entry, &accounts, delivery);
        if result.is_ok() {
            self.head = Some(entry);
        }
        result
    }

    fn try_apply(&mut self, signers: &[u8], step: impl Into<Step>) -> Result<(), LogError> {
        let delivery = Delivery::Catchup { now_ms: FAR };
        self.apply_with(signers, &step.into(), delivery)
    }

    fn ok(&mut self, signers: &[u8], step: impl Into<Step>) {
        self.try_apply(signers, step).unwrap();
    }

    fn err(&mut self, signers: &[u8], step: impl Into<Step>) -> LogError {
        self.try_apply(signers, step).unwrap_err()
    }

    fn later(&mut self, ms: u64) {
        self.time += ms;
    }

    fn seq(&self) -> u64 {
        self.head.as_ref().unwrap().seq
    }

    fn role(&self, who: u8) -> Option<Role> {
        self.state.role_at(&acct(who), self.time)
    }
}

struct Step {
    op: LogOp,
    subject: Option<u8>,
    role: Option<Role>,
}

impl Step {
    fn new(op: LogOp, subject: Option<u8>, role: Option<Role>) -> Step {
        Step { op, subject, role }
    }
}

trait WithSubject {
    fn with_subject(self, subject: u8) -> Step;
}
impl WithSubject for LogOp {
    fn with_subject(self, subject: u8) -> Step {
        Step::new(self, Some(subject), None)
    }
}
impl From<LogOp> for Step {
    fn from(op: LogOp) -> Step {
        Step::new(op, None, None)
    }
}

fn add(who: u8, role: Role) -> Step {
    Step::new(
        LogOp::Add {
            identity: ident(who),
        },
        Some(who),
        Some(role),
    )
}
fn remove(who: u8) -> Step {
    Step::new(
        LogOp::Remove {
            reason: RemoveReason::Removed,
        },
        Some(who),
        None,
    )
}
fn role(who: u8, role: Role) -> Step {
    Step::new(LogOp::Role, Some(who), Some(role))
}
fn leave(who: u8) -> Step {
    Step::new(LogOp::Leave, Some(who), None)
}
fn transfer(to: u8) -> Step {
    Step::new(LogOp::Transfer, Some(to), None)
}
fn cancel(target_seq: u64) -> Step {
    Step::new(LogOp::Cancel { target_seq }, None, None)
}
fn rotate(from: u32, members: &[u8]) -> LogOp {
    rotate_with(from, members, LIMITS)
}
fn rotate_with(from: u32, members: &[u8], limits: EpochLimits) -> LogOp {
    let mut idents: Vec<[u8; 32]> = members.iter().map(|n| ident(*n)).collect();
    idents.sort();
    LogOp::Rotate(Rotation {
        limits,
        from,
        to: from + 1,
        kcv: [4; 16],
        members: idents,
        grants: vec![],
    })
}

// ---- Basics: the log state --------------------------------------------------------------

#[test]
fn state_pins_the_log_and_flags_forks() {
    let mut log = Log::new().trio();
    let head = log.head.clone().unwrap();
    assert_eq!(log.state.head(), Some((2, head.hash())));
    log.state
        .apply(&head, &accounts, Delivery::Catchup { now_ms: FAR })
        .unwrap(); // idempotent
    assert_eq!(log.state.check_ref(2, &head.log_hash()), LogRef::Known);
    assert_eq!(log.state.check_ref(2, &[0; 16]), LogRef::Fork);
    assert_eq!(log.state.check_ref(3, &[0; 16]), LogRef::Ahead);

    // A second entry at a pinned seq is a fork; the pinned head stays.
    let other = LogEntry {
        subject: Some(acct(9)),
        op: LogOp::Add { identity: ident(9) },
        ..head.clone()
    };
    let catchup = Delivery::Catchup { now_ms: FAR };
    assert_eq!(
        log.state.apply(&other, &accounts, catchup),
        Err(LogError::Fork(2))
    );
    assert_eq!(log.state.fork(), Some(2));
    assert_eq!(log.state.head(), Some((2, head.hash())));
    let on_other = LogEntry {
        seq: 3,
        prev_hash: other.hash(),
        ..other.clone()
    };
    assert_eq!(
        log.state.apply(&on_other, &accounts, catchup),
        Err(LogError::Fork(3))
    );
    let gap = LogEntry { seq: 9, ..head };
    assert_eq!(
        log.state.apply(&gap, &accounts, catchup),
        Err(LogError::Chain)
    );
}

#[test]
fn state_never_lets_suite_or_limits_go_down() {
    let mut log = Log::new().trio();
    let up = EpochLimits {
        cell_suite: 2,
        max_v: 2,
        rules_version: 3,
    };
    log.ok(&[1], rotate_with(0, &[1, 2, 3], up));
    assert_eq!(log.state.epoch(), 1);
    assert_eq!(log.state.limits_at(0), Some(&LIMITS));
    assert_eq!(log.state.limits_at(1), Some(&up));
    assert_eq!(log.state.newest_limits(), Some(&up));
    for down in [
        EpochLimits {
            cell_suite: 1,
            ..up
        },
        EpochLimits { max_v: 1, ..up },
        EpochLimits {
            rules_version: 2,
            ..up
        },
    ] {
        let mut copy = Log {
            state: log.state.clone(),
            head: log.head.clone(),
            time: log.time,
        };
        assert_eq!(
            copy.err(&[1], rotate_with(1, &[1, 2, 3], down)),
            LogError::Downgrade
        );
    }
    // A rotation from another epoch than the current one.
    assert_eq!(log.err(&[1], rotate(0, &[1, 2, 3])), LogError::State);
}

#[test]
fn state_remembers_removals_until_a_new_add() {
    let mut log = Log::new().trio();
    assert_eq!(log.state.removed_at(&acct(2)), None);
    log.ok(&[1], remove(2));
    assert_eq!(log.state.removed_at(&acct(2)), Some(3));
    assert_eq!(log.role(2), None);
    log.ok(&[1], add(2, Role::Viewer));
    assert_eq!(log.state.removed_at(&acct(2)), None);
    assert_eq!(log.role(2), Some(Role::Viewer));
}

// ---- Who signs what ---------------------------------------------------------------------

#[test]
fn create_is_signed_by_its_subject() {
    let mut log = Log::new();
    let op = LogOp::Create {
        identity: ident(1),
        limits: LIMITS,
    };
    assert_eq!(
        log.err(&[2], Step::new(op.clone(), Some(1), None)),
        LogError::Permission
    );
    log.ok(&[1], Step::new(op, Some(1), None));
    assert_eq!(log.role(1), Some(Role::Owner));
}

#[test]
fn a_signer_the_directory_does_not_know_may_not_sign() {
    let mut log = Log::new().trio();
    let entry = LogEntry {
        signers: vec![[1; 16]], // an id with no account
        ..log.entry(&[1], &add(4, Role::Viewer))
    };
    assert_eq!(
        log.state
            .apply(&entry, &accounts, Delivery::Catchup { now_ms: FAR }),
        Err(LogError::Permission)
    );
}

#[test]
fn only_owners_add_and_never_as_owner() {
    let mut log = Log::new().trio();
    assert_eq!(log.err(&[2], add(4, Role::Viewer)), LogError::Permission);
    assert_eq!(log.err(&[9], add(4, Role::Viewer)), LogError::Permission);
    assert_eq!(log.err(&[1], add(2, Role::Viewer)), LogError::State);
    // Owners arrive only through transfer: the shape refuses an owner role.
    let entry = log.entry(&[1], &add(4, Role::Owner));
    assert!(!entry.is_well_formed());
    log.ok(&[1], add(4, Role::Commenter));
    assert_eq!(log.role(4), Some(Role::Commenter));
}

#[test]
fn a_space_has_at_most_ten_members() {
    let mut log = Log::new();
    log.create(1);
    for n in 2..=10 {
        log.ok(&[1], add(n, Role::Viewer));
    }
    assert_eq!(log.err(&[1], add(11, Role::Viewer)), LogError::State);
    log.ok(&[1], remove(10));
    log.ok(&[1], add(11, Role::Viewer));
}

#[test]
fn remove_is_immediate_for_non_owners_and_never_for_oneself() {
    let mut log = Log::new().trio();
    assert_eq!(log.err(&[2], remove(3)), LogError::Permission);
    assert_eq!(log.err(&[1], remove(1)), LogError::State);
    assert_eq!(log.err(&[1], remove(9)), LogError::State);
    log.ok(&[1], remove(3));
    assert_eq!(log.role(3), None);
    assert_eq!(log.err(&[3], add(5, Role::Viewer)), LogError::Permission);
}

#[test]
fn leave_is_signed_by_the_subject_and_refused_for_the_last_owner() {
    let mut log = Log::new().trio();
    assert_eq!(log.err(&[1], leave(2)), LogError::Permission);
    assert_eq!(log.err(&[1], leave(1)), LogError::State);
    log.ok(&[2], leave(2));
    assert_eq!(log.state.removed_at(&acct(2)), Some(3));
    assert_eq!(log.err(&[2], leave(2)), LogError::State);
}

#[test]
fn role_changes_are_for_owners_and_never_to_owner() {
    let mut log = Log::new().trio();
    assert_eq!(log.err(&[2], role(3, Role::Viewer)), LogError::Permission);
    assert_eq!(log.err(&[1], role(9, Role::Viewer)), LogError::State);
    assert_eq!(log.err(&[1], role(2, Role::Editor)), LogError::State);
    log.ok(&[1], role(2, Role::Commenter));
    assert_eq!(log.role(2), Some(Role::Commenter));
    let entry = log.entry(&[1], &role(2, Role::Owner));
    assert!(!entry.is_well_formed());
}

#[test]
fn self_demotion_is_immediate_while_another_owner_remains() {
    let mut log = Log::new().trio();
    assert_eq!(log.err(&[1], role(1, Role::Editor)), LogError::State);
    let mut log = Log::new().two_owners();
    log.ok(&[1], role(1, Role::Editor));
    assert_eq!(log.role(1), Some(Role::Editor));
    assert_eq!(log.err(&[2], role(2, Role::Viewer)), LogError::State);
}

#[test]
fn an_owner_may_leave_while_another_owner_remains() {
    let mut log = Log::new().two_owners();
    log.ok(&[1], leave(1));
    assert_eq!(log.role(1), None);
    assert_eq!(log.role(2), Some(Role::Owner));
}

#[test]
fn transfer_needs_both_signers_in_order_and_an_editor() {
    let mut log = Log::new().trio();
    log.ok(&[1], role(3, Role::Commenter));
    assert_eq!(log.err(&[1, 3], transfer(3)), LogError::State);
    assert_eq!(log.err(&[2, 3], transfer(3)), LogError::Permission);
    assert_eq!(log.err(&[1, 1], transfer(1)), LogError::State);
    assert_eq!(log.err(&[3, 2], transfer(2)), LogError::Permission);
    // The subject device must belong to the subject's account.
    assert_eq!(log.err(&[1, 3], transfer(2)), LogError::Permission);
    assert_eq!(log.err(&[1, 9], transfer(9)), LogError::State);
    log.ok(&[1, 2], transfer(2));
    assert_eq!(log.role(2), Some(Role::Owner));
    assert_eq!(log.err(&[1, 2], transfer(2)), LogError::State);
}

#[test]
fn a_space_has_at_most_five_owners() {
    let mut log = Log::new();
    log.create(1);
    for n in 2..=6 {
        log.ok(&[1], add(n, Role::Editor));
    }
    for n in 2..=5 {
        log.ok(&[1, n], transfer(n));
    }
    assert_eq!(log.err(&[1, 6], transfer(6)), LogError::State);
}

#[test]
fn rotate_members_are_exactly_the_member_set() {
    let mut log = Log::new().trio();
    assert_eq!(log.err(&[2], rotate(0, &[1, 2, 3])), LogError::Permission);
    assert_eq!(log.err(&[1], rotate(0, &[1, 2])), LogError::Members);
    assert_eq!(log.err(&[1], rotate(0, &[1, 2, 3, 4])), LogError::Members);
    assert_eq!(log.err(&[1], rotate(0, &[1, 2, 5])), LogError::Members);
    log.ok(&[1], rotate(0, &[1, 2, 3]));
    // A member who left is no longer in the set, a new one is.
    log.ok(&[3], leave(3));
    log.ok(&[1], add(4, Role::Viewer));
    assert_eq!(log.err(&[1], rotate(1, &[1, 2, 3])), LogError::Members);
    log.ok(&[1], rotate(1, &[1, 2, 4]));
    assert_eq!(log.state.epoch(), 2);
}

#[test]
fn space_delete_is_immediate_for_a_space_of_one() {
    let mut log = Log::new();
    log.create(1);
    log.ok(&[1], LogOp::SpaceDelete);
    assert!(log.state.deleted_at(log.time));
    assert_eq!(log.err(&[1], add(2, Role::Viewer)), LogError::State);
    assert_eq!(log.err(&[1], LogOp::SpaceDelete), LogError::State);
    log.ok(&[1], LogOp::SpaceRestore);
    assert!(!log.state.deleted_at(log.time));
    assert_eq!(log.err(&[1], LogOp::SpaceRestore), LogError::State);
    log.ok(&[1], add(2, Role::Viewer));
}

#[test]
fn only_owners_delete_and_restore() {
    let mut log = Log::new();
    log.create(1);
    log.ok(&[1], add(2, Role::Editor));
    assert_eq!(log.err(&[2], LogOp::SpaceDelete), LogError::Permission);
    assert_eq!(log.err(&[2], LogOp::SpaceRestore), LogError::Permission);
}

// ---- S2: pending entries are refused until they are switched on ---------------------------

#[test]
fn pending_entries_are_refused_until_the_rules_are_on() {
    let mut log = Log::new().two_owners();
    assert_eq!(log.err(&[1], remove(2)), LogError::PendingUnsupported);
    assert_eq!(
        log.err(&[1], role(2, Role::Editor)),
        LogError::PendingUnsupported
    );
    assert_eq!(
        log.err(&[1], LogOp::SpaceDelete),
        LogError::PendingUnsupported
    );
    // Nothing changed.
    assert_eq!(log.role(2), Some(Role::Owner));
    assert!(!log.state.deleted_at(FAR));
    assert!(log.state.pending().is_empty());
    // What stays allowed: self demotion and leave with another owner left, removing a
    // non owner, a delete of a Space of one.
    log.ok(&[1], remove(3));
    log.ok(&[1], role(1, Role::Editor));
    assert_eq!(log.role(1), Some(Role::Editor));
}

#[test]
fn the_default_is_the_constant() {
    let state = LogState::new([1; 16]);
    assert_eq!(state.pending_rules(), PENDING_RULES);
}

// ---- Pending rules ----------------------------------------------------------------------

#[test]
fn an_owner_removal_takes_effect_24_hours_after_its_time() {
    let mut log = Log::with_pending().two_owners();
    log.later(HOUR);
    let at = log.time;
    log.ok(&[1], remove(2));
    let seq = log.seq();
    let pending = log.state.pending();
    assert_eq!(pending.len(), 1);
    assert_eq!(pending[0].seq, seq);
    assert_eq!(pending[0].effective_ms(), at + PENDING_MS);
    // Still an owner until then.
    assert_eq!(
        log.state.role_at(&acct(2), at + PENDING_MS - 1),
        Some(Role::Owner)
    );
    assert_eq!(log.state.removal_at(&acct(2), at + PENDING_MS - 1), None);
    assert_eq!(log.state.role_at(&acct(2), at + PENDING_MS), None);
    let removal = log.state.removal_at(&acct(2), at + PENDING_MS).unwrap();
    assert_eq!(removal.effective_ms, at + PENDING_MS);
    // The next entry after that settles it for good.
    log.time = at + PENDING_MS + 5;
    log.ok(&[1], add(4, Role::Viewer));
    assert_eq!(log.state.removed_at(&acct(2)), Some(log.seq()));
    assert!(log.state.pending().is_empty());
    assert_eq!(log.role(2), None);
}

#[test]
fn another_owner_cancels_before_the_24_hours_are_over() {
    let mut log = Log::with_pending().two_owners();
    log.later(HOUR);
    log.ok(&[1], remove(2));
    let target = log.seq();
    log.later(23 * HOUR);
    // The signer cannot cancel its own entry, a non owner cannot cancel at all.
    assert_eq!(log.err(&[1], cancel(target)), LogError::Permission);
    assert_eq!(log.err(&[3], cancel(target)), LogError::Permission);
    // Nothing to cancel.
    assert_eq!(log.err(&[2], cancel(target + 7)), LogError::State);
    log.ok(&[2], cancel(target));
    assert!(log.state.pending().is_empty());
    log.later(2 * HOUR);
    log.ok(&[1], add(4, Role::Viewer));
    assert_eq!(log.role(2), Some(Role::Owner));
}

#[test]
fn a_cancel_after_the_24_hours_is_too_late() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1, 3], transfer(3));
    log.ok(&[1], remove(2));
    let target = log.seq();
    log.later(PENDING_MS);
    assert_eq!(log.err(&[3], cancel(target)), LogError::State);
    // 2 is not an owner any more, so it cannot cancel or sign anything.
    assert_eq!(log.err(&[2], cancel(target)), LogError::Permission);
    log.ok(&[1], add(4, Role::Viewer));
    assert_eq!(log.err(&[2], add(5, Role::Viewer)), LogError::Permission);
}

#[test]
fn a_cancel_one_millisecond_before_the_end_works() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1], remove(2));
    let target = log.seq();
    log.later(PENDING_MS - 1);
    log.ok(&[2], cancel(target));
}

#[test]
fn a_demotion_of_an_owner_is_pending_too() {
    let mut log = Log::with_pending().two_owners();
    let at = log.time;
    log.ok(&[1], role(2, Role::Viewer));
    assert_eq!(log.role(2), Some(Role::Owner));
    assert_eq!(
        log.state.role_at(&acct(2), at + PENDING_MS),
        Some(Role::Viewer)
    );
    assert_eq!(log.state.removal_at(&acct(2), at + PENDING_MS), None);
    log.later(PENDING_MS);
    log.ok(&[1], add(4, Role::Viewer));
    assert_eq!(log.role(2), Some(Role::Viewer));
}

#[test]
fn an_owner_under_a_pending_entry_may_only_cancel_or_leave() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1], remove(2));
    let target = log.seq();
    log.later(HOUR);
    assert_eq!(log.err(&[2], add(4, Role::Viewer)), LogError::Permission);
    assert_eq!(log.err(&[2], role(3, Role::Viewer)), LogError::Permission);
    assert_eq!(log.err(&[2], remove(3)), LogError::Permission);
    assert_eq!(log.err(&[2], LogOp::SpaceDelete), LogError::Permission);
    assert_eq!(log.err(&[2], rotate(0, &[1, 2, 3])), LogError::Permission);
    assert_eq!(log.err(&[2, 3], transfer(3)), LogError::Permission);
    assert_eq!(log.err(&[2], remove(1)), LogError::Permission);
    // Cancel unfreezes.
    log.ok(&[2], cancel(target));
    log.ok(&[2], add(4, Role::Viewer));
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
    // 1, 2 and 3 own. 1 removes 2, 3 removes 1: 3 is left.
    log.ok(&[1], remove(2));
    log.ok(&[3], remove(1));
    // 3 cannot leave: after the pending entries nobody else is left.
    assert_eq!(log.err(&[3], leave(3)), LogError::State);
    // 1 and 2 cannot name 3 (they are frozen), and 3 cannot be targeted by a live owner.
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
    // 1 starts removing 3, then steps down itself (self demotion is immediate).
    log.ok(&[1], remove(3));
    log.later(HOUR);
    log.ok(&[1], role(1, Role::Editor));
    log.later(PENDING_MS);
    log.ok(&[2], add(4, Role::Viewer));
    assert_eq!(log.role(3), Some(Role::Owner));
    assert!(log.state.pending().is_empty());
}

#[test]
fn a_space_delete_with_other_members_is_pending_and_restorable() {
    let mut log = Log::with_pending().two_owners();
    let at = log.time;
    log.ok(&[1], LogOp::SpaceDelete);
    let target = log.seq();
    assert!(!log.state.deleted_at(at + PENDING_MS - 1));
    assert!(log.state.deleted_at(at + PENDING_MS));
    assert_eq!(log.err(&[3], cancel(target)), LogError::Permission);
    assert_eq!(log.err(&[1], LogOp::SpaceDelete), LogError::State);
    // Cancel keeps the Space.
    let mut copy = Log {
        state: log.state.clone(),
        head: log.head.clone(),
        time: log.time,
    };
    copy.ok(&[2], cancel(target));
    copy.later(2 * PENDING_MS);
    copy.ok(&[1], add(4, Role::Viewer));
    assert!(!copy.state.deleted_at(copy.time));
    // Without a cancel it takes effect; only restore, leave, remove and cancel stay.
    log.later(PENDING_MS);
    log.ok(&[1], remove(3));
    assert!(log.state.deleted_at(log.time));
    assert_eq!(log.err(&[1], add(4, Role::Viewer)), LogError::State);
    assert_eq!(log.err(&[1], role(2, Role::Viewer)), LogError::State);
    assert_eq!(log.err(&[1], rotate(0, &[1, 2])), LogError::State);
    log.ok(&[1], LogOp::SpaceRestore);
    log.ok(&[1], add(4, Role::Viewer));
}

#[test]
fn a_pending_target_who_left_drops_the_entry() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1], remove(2));
    log.ok(&[2], leave(2));
    assert!(log.state.pending().is_empty());
    log.later(2 * PENDING_MS);
    log.ok(&[1], add(2, Role::Viewer));
    assert_eq!(log.role(2), Some(Role::Viewer));
}

#[test]
fn a_failed_entry_leaves_no_trace() {
    let mut log = Log::with_pending().two_owners();
    log.ok(&[1], remove(2));
    let before = (log.state.head(), log.state.pending().to_vec());
    log.later(PENDING_MS);
    assert_eq!(log.err(&[2], add(4, Role::Viewer)), LogError::Permission);
    assert_eq!((log.state.head(), log.state.pending().to_vec()), before);
}

// ---- Time -------------------------------------------------------------------------------

#[test]
fn live_entries_must_be_within_an_hour_of_now() {
    let mut log = Log::new();
    log.create(1);
    let now = T0 + 10 * HOUR;
    for (time, expect) in [
        (now, Ok(())),
        (now - LIVE_WINDOW_MS, Ok(())),
        (now + LIVE_WINDOW_MS, Ok(())),
        (now - LIVE_WINDOW_MS - 1, Err(LogError::Clock)),
        (now + LIVE_WINDOW_MS + 1, Err(LogError::Clock)),
    ] {
        let mut copy = Log {
            state: log.state.clone(),
            head: log.head.clone(),
            time,
        };
        let result = copy.apply_with(&[1], &add(2, Role::Viewer), Delivery::Live { now_ms: now });
        assert_eq!(result, expect, "time {}", time as i64 - now as i64);
    }
}

#[test]
fn history_trusts_the_past_and_holds_the_future() {
    let mut log = Log::new();
    log.create(1);
    let now = T0 + 90 * 24 * HOUR;
    log.later(HOUR);
    log.apply_with(
        &[1],
        &add(2, Role::Viewer),
        Delivery::Catchup { now_ms: now },
    )
    .unwrap();
    log.time = now + LIVE_WINDOW_MS + 1;
    assert_eq!(
        log.apply_with(
            &[1],
            &add(3, Role::Viewer),
            Delivery::Catchup { now_ms: now }
        ),
        Err(LogError::Clock)
    );
    // The same entry is fine once the receiver's clock caught up.
    log.apply_with(
        &[1],
        &add(3, Role::Viewer),
        Delivery::Catchup { now_ms: now + HOUR },
    )
    .unwrap();
}

#[test]
fn time_never_goes_back() {
    let mut log = Log::new().trio();
    log.time -= 1;
    assert_eq!(log.err(&[1], add(4, Role::Viewer)), LogError::Time);
    log.time += 1; // equal is fine
    log.ok(&[1], add(4, Role::Viewer));
}

#[test]
fn a_backdated_removal_cannot_shorten_the_wait_for_live_receivers() {
    let mut log = Log::with_pending().two_owners();
    let now = log.time + 30 * HOUR;
    log.later(0);
    // Written at "now - 20 hours": a live receiver holds it.
    log.time = now - 20 * HOUR;
    assert_eq!(
        log.apply_with(&[1], &remove(2), Delivery::Live { now_ms: now }),
        Err(LogError::Clock)
    );
    // At the edge of the window: 23 hours of wait are left, no less.
    log.time = now - LIVE_WINDOW_MS;
    log.apply_with(&[1], &remove(2), Delivery::Live { now_ms: now })
        .unwrap();
    assert_eq!(
        log.state.pending()[0].effective_ms(),
        now - LIVE_WINDOW_MS + PENDING_MS
    );
}

// ---- Rules ------------------------------------------------------------------------------

#[test]
fn the_rules_entry_is_for_owners_and_never_goes_back() {
    let rules = |version: u32, hash: [u8; 32]| LogOp::Rules { version, hash };
    let mut log = Log::new().trio();
    assert_eq!(log.state.rules_status(), RulesStatus::Unset);
    assert_eq!(
        log.err(&[2], rules(1, KNOWN_RULES[0].1)),
        LogError::Permission
    );
    // Above what the epoch allows.
    assert_eq!(log.err(&[1], rules(3, [9; 32])), LogError::State);
    log.ok(&[1], rules(1, KNOWN_RULES[0].1));
    assert_eq!(log.state.rules_status(), RulesStatus::Known);
    log.ok(&[1], rules(2, [9; 32]));
    // A hash this client does not know is "newer client needed", never an error.
    assert_eq!(log.state.rules_status(), RulesStatus::NewerClientNeeded);
    assert_eq!(
        log.err(&[1], rules(1, KNOWN_RULES[0].1)),
        LogError::Downgrade
    );
}

/// RFC 8785 for the values `rules.json` holds (strings, booleans, integers, arrays, objects).
fn canonical(value: &serde_json::Value, out: &mut String) {
    use serde_json::Value;
    match value {
        Value::Null => out.push_str("null"),
        Value::Bool(b) => out.push_str(if *b { "true" } else { "false" }),
        Value::Number(n) => {
            assert!(n.is_u64() || n.is_i64(), "only integers in rules.json");
            out.push_str(&n.to_string());
        }
        Value::String(s) => out.push_str(&serde_json::to_string(s).unwrap()),
        Value::Array(items) => {
            out.push('[');
            for (i, item) in items.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                canonical(item, out);
            }
            out.push(']');
        }
        Value::Object(map) => {
            let mut keys: Vec<&String> = map.keys().collect();
            keys.sort_by_key(|k| k.encode_utf16().collect::<Vec<u16>>());
            out.push('{');
            for (i, key) in keys.iter().enumerate() {
                if i > 0 {
                    out.push(',');
                }
                out.push_str(&serde_json::to_string(key).unwrap());
                out.push(':');
                canonical(&map[*key], out);
            }
            out.push('}');
        }
    }
}

#[test]
fn the_known_rules_hash_is_the_committed_rules_file() {
    let path = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../packages/shared/src/generated/rules.json");
    let json: serde_json::Value =
        serde_json::from_str(&std::fs::read_to_string(path).unwrap()).unwrap();
    let mut text = String::new();
    canonical(&json, &mut text);
    let mut hash = Sha256::new();
    hash.update(b"nookly/rules/v1");
    hash.update(text.as_bytes());
    let hash: [u8; 32] = hash.finalize().into();
    assert_eq!(
        crate::hex(&hash),
        crate::hex(&KNOWN_RULES[0].1),
        "rules.json changed: update KNOWN_RULES and the vectors, or add a rules version"
    );
    assert_eq!(json["rulesVersion"], KNOWN_RULES[0].0);
}
