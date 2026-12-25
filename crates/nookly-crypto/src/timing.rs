//! The time rule of signed log and sigchain entries (FINDINGS E4 and E11).
//!
//! `time` is the signer's own clock. A receiver never takes time from the server. `now_ms` is
//! the receiver's own clock, passed in by the caller. It can only make a receiver hold an
//! entry; it never changes what an accepted entry does.

/// How far an entry's `time` may be from the receiver's `now_ms`.
pub const LIVE_WINDOW_MS: u64 = 60 * 60 * 1000;
/// How long an owner removal, an owner demotion and a Space delete wait.
pub const PENDING_MS: u64 = 24 * 60 * 60 * 1000;

/// How an entry reaches a receiver.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Delivery {
    /// A fresh entry, received while the device follows the log: its `time` must be within
    /// the live window of `now_ms`.
    Live { now_ms: u64 },
    /// History (a device that was offline, a new device): it trusts the signed `time`, but an
    /// entry from the future is still held.
    Catchup { now_ms: u64 },
}

impl Delivery {
    pub fn now_ms(&self) -> u64 {
        match self {
            Delivery::Live { now_ms } | Delivery::Catchup { now_ms } => *now_ms,
        }
    }
}

/// Why an entry's time is not accepted.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum TimeProblem {
    /// Held: too far ahead, or (live only) too far behind. The receiver retries a future
    /// entry as time passes and shows an entry that is too old.
    Hold,
    /// Lower than the previous entry's time: the entry is invalid.
    Backwards,
}

/// `previous` is the `time` of the entry before. `live_lower` turns on the lower bound of a
/// live entry: the log needs it for `ack` only (a pending entry is never held for being old,
/// FINDINGS P1), the sigchain for every entry.
pub(crate) fn check_time(
    time: u64,
    previous: Option<u64>,
    delivery: Delivery,
    live_lower: bool,
) -> Result<(), TimeProblem> {
    if previous.is_some_and(|p| time < p) {
        return Err(TimeProblem::Backwards);
    }
    let now = delivery.now_ms();
    if time > now.saturating_add(LIVE_WINDOW_MS) {
        return Err(TimeProblem::Hold);
    }
    if live_lower
        && matches!(delivery, Delivery::Live { .. })
        && time.saturating_add(LIVE_WINDOW_MS) < now
    {
        return Err(TimeProblem::Hold);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const NOW: u64 = 1_765_000_000_000;

    #[test]
    fn live_entries_sit_within_an_hour_of_now() {
        let live = Delivery::Live { now_ms: NOW };
        assert_eq!(check_time(NOW, None, live, true), Ok(()));
        assert_eq!(check_time(NOW - LIVE_WINDOW_MS, None, live, true), Ok(()));
        assert_eq!(check_time(NOW + LIVE_WINDOW_MS, None, live, true), Ok(()));
        assert_eq!(
            check_time(NOW - LIVE_WINDOW_MS - 1, None, live, true),
            Err(TimeProblem::Hold)
        );
        assert_eq!(
            check_time(NOW + LIVE_WINDOW_MS + 1, None, live, true),
            Err(TimeProblem::Hold)
        );
    }

    #[test]
    fn the_lower_bound_is_for_the_caller_to_ask() {
        let live = Delivery::Live { now_ms: NOW };
        assert_eq!(check_time(NOW - 5 * PENDING_MS, None, live, false), Ok(()));
        assert_eq!(
            check_time(NOW + LIVE_WINDOW_MS + 1, None, live, false),
            Err(TimeProblem::Hold)
        );
    }

    #[test]
    fn history_trusts_the_past_but_not_the_future() {
        let catchup = Delivery::Catchup { now_ms: NOW };
        assert_eq!(
            check_time(NOW - 40 * PENDING_MS, None, catchup, true),
            Ok(())
        );
        assert_eq!(
            check_time(NOW + LIVE_WINDOW_MS + 1, None, catchup, true),
            Err(TimeProblem::Hold)
        );
    }

    #[test]
    fn time_never_goes_back() {
        let catchup = Delivery::Catchup { now_ms: NOW };
        assert_eq!(check_time(NOW - 5, Some(NOW - 5), catchup, true), Ok(()));
        assert_eq!(
            check_time(NOW - 6, Some(NOW - 5), catchup, true),
            Err(TimeProblem::Backwards)
        );
    }
}
