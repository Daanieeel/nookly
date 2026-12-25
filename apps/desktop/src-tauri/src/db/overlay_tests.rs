//! The personal overlay (migration 56): pins, hidden pages and the order of Spaces and
//! modules, kept in tables of their own so they can later stay personal in a shared
//! Space. Until then the old columns stay and are written in parallel, so a device on
//! an older release still sees the same pins and order.

use super::migrations::MIGRATIONS;
use super::test_conn;
use rusqlite::{params, Connection};

/// The schema version right before the overlay.
const BEFORE: usize = 55;

fn space(conn: &Connection, id: &str, position: i64) {
    conn.execute(
        "INSERT INTO spaces (id, name, color, created_at, updated_at, position)
         VALUES (?1, ?1, '#000', '2026-01-01', '2026-01-01', ?2)",
        params![id, position],
    )
    .unwrap();
}

fn module(conn: &Connection, space: &str, key: &str, position: i64) {
    conn.execute(
        "INSERT INTO space_modules (space_id, module_key, added_at, position)
         VALUES (?1, ?2, '2026-01-01', ?3)",
        params![space, key, position],
    )
    .unwrap();
}

fn entity(conn: &Connection, id: &str, pinned: i64, hidden: Option<&str>, deleted: Option<&str>) {
    conn.execute(
        "INSERT INTO entities (id, space_id, type, title, pinned, hidden_at, created_at, updated_at, deleted_at)
         VALUES (?1, 's1', 'note', ?1, ?2, ?3, '2026-01-01', '2026-01-01', ?4)",
        params![id, pinned, hidden, deleted],
    )
    .unwrap();
}

fn entity_state(conn: &Connection) -> Vec<(String, i64, Option<String>)> {
    let mut stmt = conn
        .prepare("SELECT entity_id, pinned, hidden_at FROM user_entity_state ORDER BY entity_id")
        .unwrap();
    stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap()
}

fn entity_columns(conn: &Connection, id: &str) -> (i64, Option<String>) {
    conn.query_row(
        "SELECT pinned, hidden_at FROM entities WHERE id = ?1",
        [id],
        |r| Ok((r.get(0)?, r.get(1)?)),
    )
    .unwrap()
}

fn space_state(conn: &Connection) -> Vec<(String, i64)> {
    let mut stmt = conn
        .prepare("SELECT space_id, position FROM user_space_state ORDER BY space_id")
        .unwrap();
    stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap()
}

fn module_state(conn: &Connection) -> Vec<(String, String, i64)> {
    let mut stmt = conn
        .prepare(
            "SELECT space_id, module_key, position FROM user_module_state ORDER BY space_id, module_key",
        )
        .unwrap();
    stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap()
}

fn dirty(conn: &Connection) -> Vec<(String, String)> {
    let mut stmt = conn
        .prepare("SELECT tbl, pk FROM sync_dirty ORDER BY tbl, pk")
        .unwrap();
    stmt.query_map([], |r| Ok((r.get(0)?, r.get(1)?)))
        .unwrap()
        .collect::<Result<_, _>>()
        .unwrap()
}

/// A database from the release before the overlay, with pins, hidden and trashed
/// pages and a custom order of Spaces and modules.
fn before_overlay() -> Connection {
    let mut conn = Connection::open_in_memory().unwrap();
    MIGRATIONS.to_version(&mut conn, BEFORE).unwrap();
    space(&conn, "s1", 1);
    space(&conn, "s2", 0);
    module(&conn, "s1", "tasks", 2);
    module(&conn, "s1", "notes", 0);
    entity(&conn, "pinned", 1, None, None);
    entity(&conn, "hidden", 0, Some("2026-02-01"), None);
    entity(&conn, "trashed-pin", 1, None, Some("2026-03-01"));
    entity(&conn, "plain", 0, None, None);
    conn
}

#[test]
fn the_upgrade_copies_pins_and_order_into_the_overlay() {
    let mut conn = before_overlay();
    MIGRATIONS.to_latest(&mut conn).unwrap();
    assert_eq!(
        entity_state(&conn),
        vec![
            ("hidden".into(), 0, Some("2026-02-01".into())),
            ("pinned".into(), 1, None),
            ("trashed-pin".into(), 1, None),
        ]
    );
    assert_eq!(space_state(&conn), vec![("s1".into(), 1), ("s2".into(), 0)]);
    assert_eq!(
        module_state(&conn),
        vec![
            ("s1".into(), "notes".into(), 0),
            ("s1".into(), "tasks".into(), 2),
        ]
    );
    // The old columns stay exactly as they were.
    assert_eq!(entity_columns(&conn, "pinned"), (1, None));
    assert_eq!(
        entity_columns(&conn, "hidden"),
        (0, Some("2026-02-01".into()))
    );
}

#[test]
fn the_upgrade_marks_the_copied_rows_for_sync_when_sync_is_on() {
    let mut conn = Connection::open_in_memory().unwrap();
    MIGRATIONS.to_version(&mut conn, BEFORE).unwrap();
    space(&conn, "s1", 0);
    entity(&conn, "pinned", 1, None, None);
    conn.execute_batch("INSERT INTO sync_meta (key, value) VALUES ('enabled', '1')")
        .unwrap();
    MIGRATIONS.to_latest(&mut conn).unwrap();
    let marked = dirty(&conn);
    assert!(marked.contains(&("user_entity_state".into(), "pinned".into())));
    assert!(marked.contains(&("user_space_state".into(), "s1".into())));
}

#[test]
fn pinning_and_hiding_a_page_writes_both_places() {
    let conn = test_conn();
    space(&conn, "s1", 0);
    entity(&conn, "e", 0, None, None);
    assert_eq!(
        entity_state(&conn),
        vec![],
        "a plain page needs no overlay row"
    );
    conn.execute("UPDATE entities SET pinned = 1 WHERE id = 'e'", [])
        .unwrap();
    assert_eq!(entity_state(&conn), vec![("e".into(), 1, None)]);
    conn.execute(
        "UPDATE entities SET hidden_at = '2026-04-01' WHERE id = 'e'",
        [],
    )
    .unwrap();
    assert_eq!(
        entity_state(&conn),
        vec![("e".into(), 1, Some("2026-04-01".into()))]
    );
    conn.execute(
        "UPDATE entities SET pinned = 0, hidden_at = NULL WHERE id = 'e'",
        [],
    )
    .unwrap();
    assert_eq!(entity_state(&conn), vec![("e".into(), 0, None)]);
}

#[test]
fn a_page_created_pinned_gets_its_overlay_row() {
    let conn = test_conn();
    space(&conn, "s1", 0);
    entity(&conn, "e", 1, None, None);
    assert_eq!(entity_state(&conn), vec![("e".into(), 1, None)]);
}

#[test]
fn an_overlay_change_from_another_device_reaches_the_old_columns() {
    let conn = test_conn();
    space(&conn, "s1", 0);
    entity(&conn, "e", 0, None, None);
    // As sync writes a record that arrived: straight into the overlay table.
    conn.execute(
        "INSERT INTO user_entity_state (entity_id, pinned, hidden_at) VALUES ('e', 1, NULL)",
        [],
    )
    .unwrap();
    assert_eq!(entity_columns(&conn, "e"), (1, None));
    conn.execute(
        "UPDATE user_entity_state SET hidden_at = '2026-05-01' WHERE entity_id = 'e'",
        [],
    )
    .unwrap();
    assert_eq!(entity_columns(&conn, "e"), (1, Some("2026-05-01".into())));
}

#[test]
fn an_overlay_row_for_a_page_not_here_yet_is_kept() {
    let conn = test_conn();
    space(&conn, "s1", 0);
    conn.execute(
        "INSERT INTO user_entity_state (entity_id, pinned) VALUES ('later', 1)",
        [],
    )
    .unwrap();
    // The page arrives with its own row, written by the same device at the same time.
    entity(&conn, "later", 1, None, None);
    assert_eq!(entity_columns(&conn, "later"), (1, None));
    assert_eq!(entity_state(&conn), vec![("later".into(), 1, None)]);
}

#[test]
fn a_page_that_arrives_newer_than_its_overlay_row_wins() {
    // A device on the previous release unpinned it after the overlay row was written:
    // the page's own row is the newer word.
    let conn = test_conn();
    space(&conn, "s1", 0);
    conn.execute(
        "INSERT INTO user_entity_state (entity_id, pinned) VALUES ('e', 1)",
        [],
    )
    .unwrap();
    entity(&conn, "e", 0, None, None);
    assert_eq!(entity_columns(&conn, "e"), (0, None));
    assert_eq!(entity_state(&conn), vec![("e".into(), 0, None)]);
}

#[test]
fn deleting_a_page_row_keeps_its_overlay_row() {
    let conn = test_conn();
    space(&conn, "s1", 0);
    entity(&conn, "e", 1, None, None);
    conn.execute("DELETE FROM entities WHERE id = 'e'", [])
        .unwrap();
    assert_eq!(entity_state(&conn), vec![("e".into(), 1, None)]);
}

#[test]
fn space_and_module_order_is_written_both_ways() {
    let conn = test_conn();
    space(&conn, "s1", 0);
    space(&conn, "s2", 1);
    module(&conn, "s1", "tasks", 0);
    module(&conn, "s1", "notes", 1);
    assert_eq!(space_state(&conn), vec![("s1".into(), 0), ("s2".into(), 1)]);
    conn.execute_batch(
        "UPDATE spaces SET position = 5 WHERE id = 's1';
         UPDATE space_modules SET position = 7 WHERE module_key = 'tasks';",
    )
    .unwrap();
    assert_eq!(space_state(&conn), vec![("s1".into(), 5), ("s2".into(), 1)]);
    assert_eq!(
        module_state(&conn),
        vec![
            ("s1".into(), "notes".into(), 1),
            ("s1".into(), "tasks".into(), 7),
        ]
    );
    conn.execute_batch(
        "UPDATE user_space_state SET position = 9 WHERE space_id = 's2';
         UPDATE user_module_state SET position = 3 WHERE module_key = 'notes';",
    )
    .unwrap();
    let (s2, notes): (i64, i64) = conn
        .query_row(
            "SELECT (SELECT position FROM spaces WHERE id = 's2'),
                    (SELECT position FROM space_modules WHERE module_key = 'notes')",
            [],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .unwrap();
    assert_eq!((s2, notes), (9, 3));
}

#[test]
fn a_pin_with_sync_on_is_sent_in_both_forms() {
    let conn = test_conn();
    space(&conn, "s1", 0);
    entity(&conn, "e", 0, None, None);
    conn.execute_batch("INSERT INTO sync_meta (key, value) VALUES ('enabled', '1')")
        .unwrap();
    conn.execute("UPDATE entities SET pinned = 1 WHERE id = 'e'", [])
        .unwrap();
    assert_eq!(
        dirty(&conn),
        vec![
            ("entities".into(), "e".into()),
            ("user_entity_state".into(), "e".into()),
        ]
    );
}

#[test]
fn copying_again_changes_nothing() {
    // The phone builds its overlay with the same statements whenever its schema
    // changes; a second run must leave every row as it is.
    let mut conn = before_overlay();
    MIGRATIONS.to_latest(&mut conn).unwrap();
    conn.execute(
        "UPDATE user_entity_state SET pinned = 0 WHERE entity_id = 'pinned'",
        [],
    )
    .unwrap();
    let before = (entity_state(&conn), space_state(&conn), module_state(&conn));
    conn.execute_batch(super::migrations::OVERLAY_BACKFILL)
        .unwrap();
    assert_eq!(
        (entity_state(&conn), space_state(&conn), module_state(&conn)),
        before
    );
}
