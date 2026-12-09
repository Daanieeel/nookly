//! The app and the CLI open the same database file. A write that starts as a reader
//! and writes later fails at once with "database is locked" when the other one is
//! writing, because SQLite never waits out a reader turning into a writer. These
//! tests hold a write open on a second connection and check that the app's writes
//! wait for it instead.

use super::*;
use std::time::Duration;

/// How long the other connection keeps its write open before it commits.
const HELD_FOR: Duration = Duration::from_millis(300);

/// A second connection to the same file that is in the middle of a write, the way
/// the CLI is when it saves something while the app is open.
pub(crate) struct OtherWriter {
    dir: std::path::PathBuf,
    thread: Option<std::thread::JoinHandle<()>>,
}

impl OtherWriter {
    /// Opens a new database twice, like the app and the CLI do, and starts a write on
    /// the second connection that commits after `HELD_FOR` on another thread. Returns
    /// the first connection (the app's) and a Space in it.
    pub(crate) fn start() -> (Connection, String, Self) {
        let dir = std::env::temp_dir().join(format!("nookly-write-lock-{}", new_id()));
        let app = connect(&dir).unwrap();
        let space = test_space(&app, "Mine").id;
        let cli = connect(&dir).unwrap();
        cli.execute_batch("BEGIN IMMEDIATE").unwrap();
        test_space(&cli, "From the command line");
        let thread = std::thread::spawn(move || {
            std::thread::sleep(HELD_FOR);
            cli.execute_batch("COMMIT").unwrap();
        });
        let writer = Self {
            dir,
            thread: Some(thread),
        };
        (app, space, writer)
    }

    /// Waits for the other write to land and removes the database.
    pub(crate) fn finish(mut self) {
        if let Some(thread) = self.thread.take() {
            thread.join().unwrap();
        }
        std::fs::remove_dir_all(&self.dir).ok();
    }
}

fn spaces(conn: &Connection) -> i64 {
    conn.query_row("SELECT COUNT(*) FROM spaces", [], |row| row.get(0))
        .unwrap()
}

#[test]
fn a_write_that_reads_first_waits_for_the_other_connection() {
    let (app, space, other) = OtherWriter::start();
    let result = atomically(&app, || {
        // A read first, then a write: the pattern that used to fail at once.
        spaces(&app);
        tasks::create_task(&app, space.clone(), "Waited".into(), None, None)?;
        Ok(())
    });
    other.finish();
    result.unwrap();
    assert!(app.is_autocommit(), "no transaction is left open");
    assert_eq!(spaces(&app), 2, "the other connection's write landed too");
}

#[test]
fn a_failed_write_is_rolled_back_and_leaves_no_transaction_open() {
    let conn = test_conn();
    let space = test_space(&conn, "S").id;
    let result: crate::error::AppResult<()> = atomically(&conn, || {
        tasks::create_task(&conn, space.clone(), "Dropped".into(), None, None)?;
        Err(crate::error::AppError::InvalidInput("stop".into()))
    });
    assert!(result.is_err());
    assert!(conn.is_autocommit());
    let tasks: i64 = conn
        .query_row("SELECT COUNT(*) FROM entities", [], |row| row.get(0))
        .unwrap();
    assert_eq!(tasks, 0);
}

#[test]
fn a_write_inside_a_callers_transaction_only_rolls_back_its_own_part() {
    let conn = test_conn();
    let space = test_space(&conn, "S").id;
    conn.execute_batch("BEGIN IMMEDIATE").unwrap();
    tasks::create_task(&conn, space.clone(), "Kept".into(), None, None).unwrap();
    let result: crate::error::AppResult<()> = atomically(&conn, || {
        tasks::create_task(&conn, space.clone(), "Dropped".into(), None, None)?;
        Err(crate::error::AppError::InvalidInput("stop".into()))
    });
    assert!(result.is_err());
    assert!(
        !conn.is_autocommit(),
        "the caller's transaction is still open"
    );
    conn.execute_batch("COMMIT").unwrap();
    let titles: Vec<String> = conn
        .prepare("SELECT title FROM entities")
        .unwrap()
        .query_map([], |row| row.get(0))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    assert_eq!(titles, vec!["Kept".to_string()]);
}
