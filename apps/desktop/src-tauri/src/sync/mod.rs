//! Sync, the desktop's side (see docs/development/sync-protocol.md).
//!
//! Sync is opt in and the app never needs it. While it is on, triggers (migration
//! 42) mark every changed row of a synced table in `sync_dirty`. The sync engine
//! itself is shared TypeScript (`packages/shared/src/sync`) that runs in the
//! frontend for the desktop and in the mobile app; here are only the pieces it
//! needs from the desktop: which tables sync and how (`registry`, exported to
//! `packages/shared` by `export_tests`), a command that runs its SQL in one
//! transaction (`batch`), rebuilding search and mentions after remote changes
//! land, and the account's refresh token in the keychain.

pub mod batch;
#[cfg(test)]
mod export_tests;
pub mod loopback;
// The registry is what `export_tests` writes to `packages/shared`, which is where
// the engine reads it. The app itself needs only its rules, for `rules::guard_write`,
// which no write path calls until Spaces get roles.
#[cfg_attr(not(test), allow(dead_code))]
mod registry;
#[cfg_attr(not(test), allow(dead_code))]
pub mod rules;
#[cfg(test)]
mod rules_tests;
pub mod secrets;
#[cfg(test)]
mod sync_tests;
#[cfg_attr(not(test), allow(dead_code))]
mod table_rules;

use crate::db::DbState;
use crate::error::AppResult;
use rusqlite::Connection;

/// How long [`reindex_releasing`] leaves the database alone between two entities, so a
/// command that is waiting for it gets in before the next entity is taken.
const REINDEX_PAUSE: std::time::Duration = std::time::Duration::from_millis(1);

/// [`reindex`] for one entity at a time, taking the database lock for each and letting go
/// of it in between. A pull can bring thousands of entities (and a File's text is read
/// from disk for each); in one go they held the lock for minutes, and opening a page
/// waited for all of them. `pause` runs between two entities, with the lock free.
pub fn reindex_releasing(
    state: &DbState,
    entity_ids: &[String],
    mut pause: impl FnMut(),
) -> AppResult<()> {
    for id in entity_ids {
        {
            let conn = state.conn()?;
            reindex(&conn, std::slice::from_ref(id))?;
        }
        pause();
    }
    Ok(())
}

/// Lets a waiting command take the lock: a released `Mutex` is often taken straight back
/// by the thread that released it.
pub fn let_others_in() {
    std::thread::sleep(REINDEX_PAUSE);
}

/// Rebuilds what each device derives from synced rows for these entities, after
/// remote changes landed: the search index (title and body) and the mentions.
pub fn reindex(conn: &Connection, entity_ids: &[String]) -> AppResult<()> {
    for id in entity_ids {
        let Ok(entity) = crate::db::entities::get_entity(conn, id) else {
            continue;
        };
        crate::db::search::index_entity_title(conn, &entity.id, &entity.space_id, &entity.title)?;
        let has_blocks: bool = conn.query_row(
            "SELECT EXISTS (SELECT 1 FROM blocks WHERE entity_id = ?1)",
            [id],
            |row| row.get(0),
        )?;
        if has_blocks {
            crate::db::notes::reindex_page(conn, id)?;
        }
        if entity.entity_type == "file" {
            crate::db::file_texts::refresh_search(conn, id)?;
        }
    }
    Ok(())
}
