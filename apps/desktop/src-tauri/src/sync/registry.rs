//! Which tables sync and how. The source of `packages/shared/src/generated/desktop-schema.json`.

use super::rules::Rules;
use super::table_rules as T;
use crate::error::AppResult;
use rusqlite::Connection;
use serde::Serialize;

/// How a row of a synced table belongs to an entity, which is what sharing hands
/// out: a shared page carries every row scoped to it. A row that belongs to no single
/// entity says whose it is (encryption plan, phase 0b): the Space's, shared with its
/// members later, the person's own, which never is, or nobody's: a fixed list.
#[derive(Debug, Clone, Copy, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum Scope {
    /// Belongs to a Space as a whole (the Space itself, its modules, labels).
    Space,
    /// A fixed list the migrations seed alike on every device (task statuses, recipe
    /// tags): nobody can change it, so it is nobody's content.
    Catalog,
    /// The person's own, whatever Space it is about (settings, the personal overlay).
    Account,
    /// This column holds the id of the entity the row belongs to.
    Column { column: &'static str },
    /// This column points at a row of `table`, whose `scope_column` holds the entity.
    Via {
        column: &'static str,
        table: &'static str,
        #[serde(rename = "scopeColumn")]
        scope_column: &'static str,
    },
}

impl Scope {
    pub fn column(&self) -> Option<&'static str> {
        match self {
            Scope::Space | Scope::Account | Scope::Catalog => None,
            Scope::Column { column } | Scope::Via { column, .. } => Some(column),
        }
    }
}

/// How two concurrent edits of one row combine.
#[derive(Debug, Clone, Copy, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Merge {
    /// Each field keeps its newest value.
    Field,
    /// The newest edit takes the whole row, for rows whose fields only make sense
    /// together (a card's review schedule).
    Record,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncedTable {
    pub name: &'static str,
    pub pk: &'static [&'static str],
    pub scope: Scope,
    pub merge: Merge,
    /// Columns that only mean something on this device, like a path into its data
    /// folder. They never leave it and a remote change never touches them.
    pub local_columns: &'static [&'static str],
    /// For rows a device works out from other data, so any device can work them out
    /// again: an edit that loses is not kept as a conflict. Names the columns that say
    /// what the row's local columns hold a copy of; when another device changes one of
    /// them, the copy is dropped. Empty for everything a person writes.
    pub derived: &'static [&'static str],
    /// Who may change what: the class of every synced column (see `rules`), exported
    /// on its own to `rules.json`.
    #[serde(skip)]
    pub rules: Rules,
}

const fn table(
    name: &'static str,
    pk: &'static [&'static str],
    scope: Scope,
    rules: Rules,
) -> SyncedTable {
    SyncedTable {
        name,
        pk,
        scope,
        rules,
        merge: Merge::Field,
        local_columns: &[],
        derived: &[],
    }
}

const ENTITY_ID: Scope = Scope::Column {
    column: "entity_id",
};
const ID: &[&str] = &["id"];
const ENTITY_PK: &[&str] = &["entity_id"];

/// Every table whose rows sync. Each needs the three `sync_<table>_<op>` triggers,
/// added by a migration (the tests check both).
pub const SYNCED_TABLES: &[SyncedTable] = &[
    table("spaces", ID, Scope::Space, T::SPACES),
    table(
        "space_modules",
        &["space_id", "module_key"],
        Scope::Space,
        T::SPACE_MODULES,
    ),
    table("labels", ID, Scope::Space, T::LABELS),
    table("task_statuses", ID, Scope::Catalog, T::TASK_STATUSES),
    table("recipe_tags", ID, Scope::Catalog, T::RECIPE_TAGS),
    // When a page was last opened is this device's own business (and opening a shared
    // page must not write to its owner's data).
    SyncedTable {
        local_columns: &["last_opened_at"],
        ..table("entities", ID, Scope::Column { column: "id" }, T::ENTITIES)
    },
    table(
        "relationships",
        ID,
        Scope::Column {
            column: "from_entity_id",
        },
        T::RELATIONSHIPS,
    ),
    table(
        "entity_labels",
        &["entity_id", "label_id"],
        ENTITY_ID,
        T::ENTITY_LABELS,
    ),
    table("tasks", ENTITY_PK, ENTITY_ID, T::TASKS),
    table("blocks", ID, ENTITY_ID, T::BLOCKS),
    table("note_settings", ENTITY_PK, ENTITY_ID, T::NOTE_SETTINGS),
    table("courses", ENTITY_PK, ENTITY_ID, T::COURSES),
    table("semesters", ENTITY_PK, ENTITY_ID, T::SEMESTERS),
    table(
        "session_templates",
        ENTITY_PK,
        ENTITY_ID,
        T::SESSION_TEMPLATES,
    ),
    table("sessions", ENTITY_PK, ENTITY_ID, T::SESSIONS),
    table(
        "series_slots",
        &["template_id", "slot_date"],
        Scope::Column {
            column: "template_id",
        },
        T::SERIES_SLOTS,
    ),
    table(
        "calendar_entry_templates",
        ENTITY_PK,
        ENTITY_ID,
        T::CALENDAR_ENTRY_TEMPLATES,
    ),
    table(
        "calendar_entries",
        ENTITY_PK,
        ENTITY_ID,
        T::CALENDAR_ENTRIES,
    ),
    table("exams", ENTITY_PK, ENTITY_ID, T::EXAMS),
    table("study_blocks", ENTITY_PK, ENTITY_ID, T::STUDY_BLOCKS),
    table("assignments", ENTITY_PK, ENTITY_ID, T::ASSIGNMENTS),
    table(
        "index_card_decks",
        ENTITY_PK,
        ENTITY_ID,
        T::INDEX_CARD_DECKS,
    ),
    SyncedTable {
        merge: Merge::Record,
        ..table(
            "index_cards",
            ID,
            Scope::Column {
                column: "deck_entity_id",
            },
            T::INDEX_CARDS,
        )
    },
    table(
        "index_card_reviews",
        ID,
        Scope::Via {
            column: "card_id",
            table: "index_cards",
            scope_column: "deck_entity_id",
        },
        T::INDEX_CARD_REVIEWS,
    ),
    SyncedTable {
        local_columns: &["local_path", "source_path"],
        ..table("files", ENTITY_PK, ENTITY_ID, T::FILES)
    },
    // What a pointer File points at follows the File. Whether it could be reached, and
    // when, is each device's own finding, and its paths stay in `reference_device_paths`.
    SyncedTable {
        local_columns: &["last_seen_at", "last_result"],
        ..table(
            "entity_references",
            ENTITY_PK,
            ENTITY_ID,
            T::ENTITY_REFERENCES,
        )
    },
    // The words read from a File, by each kind of device that read it. The words
    // themselves are a file of their own, carried by file sync.
    SyncedTable {
        merge: Merge::Record,
        local_columns: &["path"],
        derived: &["source_blob", "status"],
        ..table("file_texts", ID, ENTITY_ID, T::FILE_TEXTS)
    },
    SyncedTable {
        local_columns: &["screenshot_path"],
        ..table("bookmarks", ENTITY_PK, ENTITY_ID, T::BOOKMARKS)
    },
    SyncedTable {
        local_columns: &["banner_path"],
        ..table("recipes", ENTITY_PK, ENTITY_ID, T::RECIPES)
    },
    table(
        "recipe_ingredients",
        ID,
        Scope::Column {
            column: "recipe_entity_id",
        },
        T::RECIPE_INGREDIENTS,
    ),
    table(
        "recipe_steps",
        ID,
        Scope::Column {
            column: "recipe_entity_id",
        },
        T::RECIPE_STEPS,
    ),
    table(
        "recipe_tag_links",
        &["recipe_entity_id", "tag_id"],
        Scope::Column {
            column: "recipe_entity_id",
        },
        T::RECIPE_TAG_LINKS,
    ),
    table("views", ENTITY_PK, ENTITY_ID, T::VIEWS),
    // Settings that follow the person, by setting id (migration 43).
    table(
        "account_settings",
        &["key"],
        Scope::Account,
        T::ACCOUNT_SETTINGS,
    ),
    // The personal overlay (migration 56): pins, hidden pages and the order of Spaces
    // and modules, each person's own. Kept equal to the old columns until those stop
    // being written (encryption plan, phase 0a).
    table(
        "user_entity_state",
        ENTITY_PK,
        Scope::Account,
        T::USER_ENTITY_STATE,
    ),
    table(
        "user_space_state",
        &["space_id"],
        Scope::Account,
        T::USER_SPACE_STATE,
    ),
    table(
        "user_module_state",
        &["space_id", "module_key"],
        Scope::Account,
        T::USER_MODULE_STATE,
    ),
];

/// Tables that never sync, and why. A name also covers the tables SQLite makes for
/// it (`blocks_fts_data` for `blocks_fts`).
pub const EXCLUDED_TABLES: &[&str] = &[
    // Search indexes, rebuilt from the synced rows on each device.
    "search_index",
    "blocks_fts",
    // The same for the text of Files on the phone, which keeps its own.
    "file_search",
    // How far this device is with reading each File.
    "file_reads",
    // The backlink index, rebuilt from page content.
    "mentions",
    // Sync's own bookkeeping, per device.
    "sync_meta",
    "sync_dirty",
    "sync_rows",
    "sync_conflicts",
    // Which local file holds which contents, per device (migration 52).
    "blob_files",
    // This device's copy of page documents (migration 53).
    "page_docs",
    // Where a referenced file lives on each device: a path only means something on the
    // computer it was typed on (migration 50).
    "reference_device_paths",
];

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Column {
    pub name: String,
    #[serde(rename = "type")]
    pub sql_type: String,
    pub not_null: bool,
    pub default: Option<String>,
}

/// A table's columns, in order, as SQLite reports them.
pub fn columns(conn: &Connection, table: &str) -> AppResult<Vec<Column>> {
    let mut stmt =
        conn.prepare("SELECT name, type, \"notnull\", dflt_value FROM pragma_table_info(?1)")?;
    let rows = stmt.query_map([table], |row| {
        Ok(Column {
            name: row.get(0)?,
            sql_type: row.get(1)?,
            not_null: row.get::<_, i64>(2)? != 0,
            default: row.get(3)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

/// The rules of a synced table, None for a table that does not sync.
pub fn rules_of(table: &str) -> Option<&'static Rules> {
    SYNCED_TABLES
        .iter()
        .find(|t| t.name == table)
        .map(|t| &t.rules)
}

/// SQL for the milliseconds since 1970 of a timestamp `expr`, in the format the app
/// writes (`db::now`).
pub fn millis_of(expr: &str) -> String {
    format!("CAST(ROUND((julianday({expr}) - 2440587.5) * 86400000.0) AS INTEGER)")
}
