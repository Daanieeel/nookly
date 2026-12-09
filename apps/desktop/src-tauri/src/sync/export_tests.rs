//! The desktop's schema, as the server and the mobile app read it
//! (`packages/shared/src/generated/desktop-schema.json`): every synced table with
//! its columns and SQL, sync's own tables and triggers, and the registered entity
//! and relationship types. Registering a type, a field or a table here is all it
//! takes for every client to know it. Next to it the rules of who may change what
//! (`rules.json`). After an intended change, rewrite the files and read the diff:
//!
//!     NOOKLY_UPDATE_SNAPSHOTS=1 cargo test --lib sync::export_tests

use super::registry::{columns, SYNCED_TABLES};
use super::rules::{Reason, CLASSES, OPS, ROLES, RULES_HASHES};
use crate::db::test_conn;
use rusqlite::Connection;
use serde_json::{json, Value};
use std::path::PathBuf;

fn export_path(name: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../../packages/shared/src/generated")
        .join(name)
}

fn sql_of(conn: &Connection, kind: &str, filter: &str) -> Vec<String> {
    let mut stmt = conn
        .prepare(&format!(
            "SELECT sql FROM sqlite_master WHERE type = ?1 AND sql IS NOT NULL AND {filter} ORDER BY name"
        ))
        .unwrap();
    stmt.query_map([kind], |row| row.get::<_, String>(0))
        .unwrap()
        .map(Result::unwrap)
        .collect()
}

/// Every object's keys in alphabetical order, whatever order serde_json keeps them in (a
/// dependency can switch it to the order they were written).
fn sorted(value: Value) -> Value {
    match value {
        Value::Object(map) => {
            let mut entries: Vec<(String, Value)> = map.into_iter().collect();
            entries.sort_by(|a, b| a.0.cmp(&b.0));
            Value::Object(entries.into_iter().map(|(k, v)| (k, sorted(v))).collect())
        }
        Value::Array(items) => Value::Array(items.into_iter().map(sorted).collect()),
        other => other,
    }
}

fn export(conn: &Connection) -> Value {
    let tables: Vec<Value> = SYNCED_TABLES
        .iter()
        .map(|table| {
            let name = table.name;
            json!({
                "name": name,
                "pk": table.pk,
                "scope": table.scope,
                "merge": table.merge,
                "localColumns": table.local_columns,
                "derived": table.derived,
                "columns": columns(conn, name).unwrap(),
                "sql": sql_of(conn, "table", &format!("name = '{name}'")).first(),
                "indexes": sql_of(conn, "index", &format!("tbl_name = '{name}'")),
            })
        })
        .collect();
    // Sync's own tables, and the device's bookkeeping of which file holds what.
    let sync_tables =
        "name IN ('sync_meta', 'sync_dirty', 'sync_rows', 'sync_conflicts', 'blob_files', 'page_docs')";
    let entity_types: Vec<Value> = crate::db::schema::all()
        .iter()
        .map(|def| {
            json!({
                "entityType": def.entity_type,
                "description": def.description,
                "keyPrefix": crate::db::entities::key_prefix(def.entity_type),
                "moduleKeys": crate::db::space_modules::module_keys_for_entity_type(def.entity_type),
                "supportsBlocks": def.supports_blocks,
                "fields": crate::db::schema::describe_json(def)["fields"],
                "relationshipTypes": def.relationship_types,
            })
        })
        .collect();
    // Rows the migrations seed (the default task statuses), so a new device starts
    // with the same ones and the same ids.
    let seeds: Vec<Value> = SYNCED_TABLES
        .iter()
        .filter_map(|table| {
            let pk = table.pk.join(", ");
            let rows = crate::sync::batch::run_query(
                conn,
                &format!("SELECT * FROM {} ORDER BY {pk}", table.name),
                &[],
            )
            .unwrap();
            (!rows.is_empty()).then(|| json!({ "table": table.name, "rows": rows }))
        })
        .collect();
    let mut relationship_types = crate::db::relationships::list_relationship_types();
    relationship_types.sort_by(|a, b| a.name.cmp(&b.name));
    json!({
        "schemaVersion": crate::db::latest_schema_version(),
        "tables": tables,
        "syncTables": sql_of(conn, "table", sync_tables),
        "syncIndexes": sql_of(conn, "index", "tbl_name LIKE 'sync_%'"),
        "syncTriggers": sql_of(conn, "trigger", "name LIKE 'sync_%' OR name LIKE 'overlay_%'"),
        // Statements that fill new tables from existing rows, run by the phone after it
        // built its schema. Each leaves rows already there alone.
        "backfills": [crate::db::OVERLAY_BACKFILL.trim()],
        "deviceTables": sql_of(conn, "table", "name IN ('file_reads', 'file_search')"),
        "seeds": seeds,
        "entityTypes": entity_types,
        "relationshipTypes": relationship_types,
    })
}

/// Who may change what, as every client checks it: the classes, the role table and,
/// per synced table, the class of each column.
fn rules() -> Value {
    let tables: serde_json::Map<String, Value> = SYNCED_TABLES
        .iter()
        .map(|table| {
            let rules = &table.rules;
            let fields: serde_json::Map<String, Value> = rules
                .fields
                .all()
                .map(|(name, class)| (name.into(), json!(class)))
                .collect();
            let change: serde_json::Map<String, Value> = rules
                .admin_change
                .iter()
                .map(|name| ((*name).into(), json!("admin")))
                .collect();
            let value = json!({
                "class": rules.class,
                "create": rules.create,
                "delete": rules.delete(),
                "purge": rules.purge,
                "fields": fields,
                "change": change,
                "author": rules.author,
                "guest": rules.guest,
            });
            (table.name.to_string(), value)
        })
        .collect();
    let roles: serde_json::Map<String, Value> = ROLES
        .iter()
        .map(|rights| {
            (
                json!(rights.role).as_str().unwrap().to_string(),
                json!(rights),
            )
        })
        .collect();
    sorted(json!({
        "classes": CLASSES,
        "ops": OPS,
        "reasons": [Reason::Role, Reason::Unknown],
        "roles": roles,
        "tables": tables,
    }))
}

fn hash_of(rules: &Value) -> String {
    use sha2::{Digest, Sha256};
    let digest = Sha256::digest(serde_json::to_string(rules).unwrap().as_bytes());
    digest.iter().map(|b| format!("{b:02x}")).collect()
}

/// Writes `value` to the generated file `name`, or checks it is what the file says.
fn assert_snapshot(name: &str, value: Value) {
    let actual = format!(
        "{}\n",
        serde_json::to_string_pretty(&sorted(value)).unwrap()
    );
    let path = export_path(name);
    if std::env::var_os("NOOKLY_UPDATE_SNAPSHOTS").is_some() {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, &actual).unwrap();
        return;
    }
    let expected = std::fs::read_to_string(&path)
        .unwrap_or_default()
        .replace("\r\n", "\n");
    assert!(
        expected == actual,
        "packages/shared/src/generated/{name} changed. If that is intended, run\n  NOOKLY_UPDATE_SNAPSHOTS=1 cargo test --lib sync::export_tests\nand commit its diff."
    );
}

#[test]
fn the_shared_schema_matches_the_desktop() {
    assert_snapshot("desktop-schema.json", export(&test_conn()));
}

/// A rules change is a new rules version: the membership log records the version each
/// change was made under, so old changes keep being judged by the rules of their time.
#[test]
fn each_version_of_the_rules_has_its_own_hash() {
    let hash = hash_of(&rules());
    assert!(
        RULES_HASHES.last() == Some(&hash.as_str()),
        "the rules changed. Append \"{hash}\" to RULES_HASHES in sync/rules.rs (that raises rules_version), then update the snapshot."
    );
    for (i, earlier) in RULES_HASHES.iter().enumerate() {
        assert!(
            !RULES_HASHES[i + 1..].contains(earlier),
            "a hash is listed twice"
        );
    }
}

#[test]
fn the_shared_rules_match_the_desktop() {
    let body = rules();
    let mut value = json!({
        "rulesVersion": RULES_HASHES.len(),
        "rulesHash": hash_of(&body),
    });
    value["rules"] = body;
    assert_snapshot("rules.json", value);
}
