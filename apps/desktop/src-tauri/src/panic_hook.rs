//! What happens when code panics: the app writes down what went wrong and closes.
//!
//! Closing is deliberate. An app that keeps running after a panic looks fine but may not save
//! any more (a poisoned database lock, a command that never answers). The release build used to
//! close through `panic = "abort"`; now the hook does it, because of the one exception: a panic
//! while opening a synced cell, which the crypto crate catches so that one bad cell cannot close
//! the app on every start.

use crate::{crash_report, logging};
use std::path::PathBuf;

/// Appends a record of every panic to `crash.log` in `crash_dir` (capped, oldest records first),
/// then ends the process. The default hook still runs in between, so a debug build keeps its
/// output on stderr, with the backtrace.
pub fn install(crash_dir: Option<PathBuf>) {
    let previous = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        if nookly_crypto::batch::panic_is_caught() {
            // The place only: the message could hold content of the cell.
            let place = info.location().map(ToString::to_string);
            tracing::error!(
                place,
                "opening a synced cell panicked, the cell is kept aside"
            );
            return;
        }
        tracing::error!(panic = %info, "Nookly panicked");
        if let Some(dir) = &crash_dir {
            let record = crash_report::record(
                chrono::Utc::now(),
                env!("CARGO_PKG_VERSION"),
                &info.to_string(),
            );
            let _ =
                logging::append_capped(&dir.join("crash.log"), &record, logging::CRASH_LOG_LIMIT);
        }
        previous(info);
        std::process::abort();
    }));
}

#[cfg(test)]
mod tests {
    use super::*;

    const CRASH_DIR: &str = "NOOKLY_TEST_PANIC_CRASH_DIR";

    /// Not a check of its own: the process the test below starts and watches die.
    #[test]
    fn panicking_child() {
        let Ok(dir) = std::env::var(CRASH_DIR) else {
            return;
        };
        install(Some(dir.into()));
        // Off the main thread and joined: without the hook the process would live on.
        let _ = std::thread::spawn(|| panic!("a bug")).join();
        println!("still running");
    }

    #[test]
    fn a_panic_on_any_thread_is_recorded_and_ends_the_app() {
        let dir = std::env::temp_dir().join(format!("nookly-panic-{}", crate::db::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let out = std::process::Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "panic_hook::tests::panicking_child",
                "--nocapture",
            ])
            .env(CRASH_DIR, &dir)
            .output()
            .unwrap();
        let log = std::fs::read_to_string(dir.join("crash.log")).unwrap_or_default();
        std::fs::remove_dir_all(&dir).unwrap();
        assert!(!out.status.success());
        assert!(!String::from_utf8_lossy(&out.stdout).contains("still running"));
        assert!(log.contains("a bug"), "{log}");
    }
}
