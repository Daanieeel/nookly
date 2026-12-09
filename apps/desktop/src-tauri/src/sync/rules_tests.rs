use super::registry::{columns, Scope, SYNCED_TABLES};
use super::rules::{check, guard_write, Change, Class, Op, Reason, Refusal, Role, CLASSES, ROLES};
use crate::db::test_conn;
use crate::error::AppError;

/// Like every table must be synced or excluded, every synced column must have a class:
/// a new column, or a new table, cannot sync before someone decided who may change it.
#[test]
fn every_synced_column_has_a_class() {
    let conn = test_conn();
    let mut problems = Vec::new();
    for table in SYNCED_TABLES {
        let synced: Vec<String> = columns(&conn, table.name)
            .unwrap()
            .into_iter()
            .map(|c| c.name)
            .filter(|name| !table.local_columns.contains(&name.as_str()))
            .collect();
        for name in &synced {
            if table.rules.fields.class_of(name).is_none() {
                problems.push(format!("{}.{name} has no class", table.name));
            }
        }
        let mut seen = Vec::new();
        for (name, _) in table.rules.fields.all() {
            if !synced.iter().any(|s| s == name) {
                problems.push(format!(
                    "{}.{name} has a class but is not a synced column",
                    table.name
                ));
            }
            if seen.contains(&name) {
                problems.push(format!("{}.{name} has more than one class", table.name));
            }
            seen.push(name);
        }
    }
    assert!(problems.is_empty(), "{}", problems.join("\n"));
}

#[test]
fn every_table_can_be_made_and_purged_by_someone_it_should_be() {
    let mut problems = Vec::new();
    for table in SYNCED_TABLES {
        let rules = &table.rules;
        let name = table.name;
        for pk in table.pk {
            if rules.fields.class_of(pk) != Some(rules.class) {
                problems.push(format!("{name}.{pk} is a key, so its class is the table's"));
            }
        }
        // A role that may make a row may write every column of it.
        for (field, class) in rules.fields.all() {
            if !rules.create.contains(&class) {
                problems.push(format!("{name}.{field} is {class:?}, which `create` lacks"));
            }
        }
        if !rules.create.contains(&rules.class) {
            problems.push(format!("{name}: `create` lacks the table's class"));
        }
        // An editor tombstones `structure`, and only rows nothing else lives in.
        let all_structure = rules.fields.all().all(|(_, c)| c == Class::Structure);
        match rules.purge {
            Class::Structure if !all_structure => problems.push(format!(
                "{name} has columns besides structure, so its purge is admin"
            )),
            Class::Structure | Class::Admin | Class::Overlay => {}
            other => problems.push(format!("{name} is purged as {other:?}")),
        }
        // The person's own data is overlay and nothing else is.
        let account = matches!(table.scope, Scope::Account);
        let overlay = rules.fields.all().all(|(_, c)| c == Class::Overlay)
            && rules.class == Class::Overlay
            && rules.purge == Class::Overlay;
        let any_overlay = rules.fields.all().any(|(_, c)| c == Class::Overlay)
            || rules.class == Class::Overlay
            || rules.purge == Class::Overlay;
        if account != overlay || (!account && any_overlay) {
            problems.push(format!(
                "{name}: overlay is for the person's own tables only"
            ));
        }
        for field in rules.admin_change {
            if rules.fields.class_of(field).is_none() || table.pk.contains(field) {
                problems.push(format!(
                    "{name}.{field} in `admin_change` is not a column that changes"
                ));
            }
        }
        // Moving a row to another page re-scopes it: only an owner does that.
        if let Some(column) = table.scope.column() {
            if !table.pk.contains(&column) && !rules.admin_change.contains(&column) {
                problems.push(format!(
                    "{name}.{column} says whose the row is, so it is in `admin_change`"
                ));
            }
        }
        if let Some(author) = rules.author {
            if rules.fields.class_of(author).is_none() {
                problems.push(format!("{name}.{author} is the author but not a column"));
            }
        }
    }
    assert!(problems.is_empty(), "{}", problems.join("\n"));
}

#[test]
fn the_role_table_lists_each_role_once_in_order() {
    let roles = [
        Role::Owner,
        Role::Editor,
        Role::Commenter,
        Role::Viewer,
        Role::GuestEditor,
        Role::GuestCommenter,
        Role::GuestViewer,
    ];
    assert_eq!(ROLES.len(), roles.len());
    for (i, role) in roles.into_iter().enumerate() {
        assert_eq!(ROLES[i].role, role);
        assert_eq!(role as usize, i);
    }
    assert_eq!(ROLES[0].write, CLASSES);
}

fn verdict(
    role: Role,
    table: &str,
    field: Option<&str>,
    op: Op,
    declared: Class,
    create: bool,
) -> Result<(), Reason> {
    let change = Change {
        role,
        table,
        field,
        op,
        declared,
        create,
    };
    check(&change)
}

fn upsert(role: Role, table: &str, field: &str, declared: Class) -> Result<(), Reason> {
    verdict(role, table, Some(field), Op::Upsert, declared, false)
}

#[test]
fn a_viewer_writes_nothing() {
    use Class::*;
    let cells = [
        ("entities", "title", Content),
        ("entities", "deleted_at", Structure),
        ("labels", "name", Space),
        ("spaces", "name", Admin),
    ];
    for (table, field, class) in cells {
        assert_eq!(
            upsert(Role::Viewer, table, field, class),
            Err(Reason::Role),
            "{table}.{field}"
        );
        assert_eq!(
            upsert(Role::GuestViewer, table, field, class),
            Err(Reason::Role)
        );
    }
    assert_eq!(
        verdict(
            Role::Viewer,
            "relationships",
            None,
            Op::Tombstone,
            Structure,
            false
        ),
        Err(Reason::Role)
    );
}

#[test]
fn an_editor_writes_content_structure_and_vocabulary_but_not_admin() {
    use Class::*;
    assert_eq!(upsert(Role::Editor, "entities", "title", Content), Ok(()));
    assert_eq!(
        upsert(Role::Editor, "entities", "deleted_at", Structure),
        Ok(())
    );
    assert_eq!(upsert(Role::Editor, "labels", "name", Space), Ok(()));
    assert_eq!(
        upsert(Role::Editor, "spaces", "name", Admin),
        Err(Reason::Role)
    );
    // Retyping a page is the owner's, though the cell declares structure.
    assert_eq!(
        upsert(Role::Editor, "entities", "type", Structure),
        Err(Reason::Role)
    );
    assert_eq!(upsert(Role::Owner, "entities", "type", Structure), Ok(()));
    // Making a page sets its type.
    assert_eq!(
        verdict(
            Role::Editor,
            "entities",
            Some("type"),
            Op::Upsert,
            Structure,
            true
        ),
        Ok(())
    );
}

#[test]
fn an_editor_tombstones_only_links() {
    use Class::*;
    let tombstone = |role, table, class| verdict(role, table, None, Op::Tombstone, class, false);
    assert_eq!(tombstone(Role::Editor, "relationships", Structure), Ok(()));
    assert_eq!(tombstone(Role::Editor, "entity_labels", Structure), Ok(()));
    assert_eq!(
        tombstone(Role::Editor, "entities", Admin),
        Err(Reason::Role)
    );
    assert_eq!(tombstone(Role::Editor, "labels", Admin), Err(Reason::Role));
    assert_eq!(tombstone(Role::Owner, "entities", Admin), Ok(()));
    assert_eq!(
        tombstone(Role::Commenter, "relationships", Structure),
        Err(Reason::Role)
    );
}

#[test]
fn a_commenter_writes_no_content() {
    assert_eq!(
        upsert(Role::Commenter, "blocks", "content", Class::Content),
        Err(Reason::Role)
    );
}

#[test]
fn a_change_declaring_another_class_than_expected_is_role() {
    // An editor may write admin's neighbor classes, but a title is content.
    assert_eq!(
        upsert(Role::Owner, "entities", "title", Class::Structure),
        Err(Reason::Role)
    );
    assert_eq!(
        upsert(Role::Owner, "entities", "title", Class::Overlay),
        Err(Reason::Role)
    );
}

#[test]
fn an_unknown_table_or_field_is_unknown_never_role() {
    assert_eq!(
        upsert(Role::Viewer, "comments", "body", Class::Comment),
        Err(Reason::Unknown)
    );
    assert_eq!(
        upsert(Role::Viewer, "entities", "cover", Class::Content),
        Err(Reason::Unknown)
    );
    // A device's own column never syncs.
    assert_eq!(
        upsert(Role::Owner, "entities", "last_opened_at", Class::Structure),
        Err(Reason::Unknown)
    );
}

#[test]
fn a_guest_writes_only_whitelisted_tables() {
    use Class::*;
    assert_eq!(
        upsert(Role::GuestEditor, "blocks", "content", Content),
        Ok(())
    );
    assert_eq!(
        upsert(Role::GuestEditor, "entities", "title", Content),
        Ok(())
    );
    assert_eq!(
        upsert(Role::GuestEditor, "exams", "grade", Content),
        Err(Reason::Role)
    );
    assert_eq!(
        upsert(Role::GuestEditor, "entities", "deleted_at", Structure),
        Err(Reason::Role)
    );
    // Guests make no pages in V1, but add blocks to the page they were given.
    assert_eq!(
        verdict(
            Role::GuestEditor,
            "entities",
            Some("title"),
            Op::Upsert,
            Content,
            true
        ),
        Err(Reason::Role)
    );
    assert_eq!(
        verdict(
            Role::GuestEditor,
            "blocks",
            Some("position"),
            Op::Upsert,
            Content,
            true
        ),
        Ok(())
    );
    assert_eq!(
        upsert(Role::GuestCommenter, "blocks", "content", Content),
        Err(Reason::Role)
    );
}

#[test]
fn only_the_person_writes_their_overlay_and_only_an_owner_rekeys() {
    use Class::*;
    assert_eq!(
        upsert(Role::Owner, "user_entity_state", "pinned", Overlay),
        Ok(())
    );
    assert_eq!(
        upsert(Role::Editor, "user_entity_state", "pinned", Overlay),
        Err(Reason::Role)
    );
    let rekey = |role| verdict(role, "blocks", Some("content"), Op::Rekey, Content, false);
    assert_eq!(rekey(Role::Owner), Ok(()));
    assert_eq!(rekey(Role::Editor), Err(Reason::Role));
}

#[test]
fn the_write_guard_refuses_a_viewer_and_lets_an_editor_through() {
    assert_eq!(
        guard_write(
            Role::Editor,
            "tasks",
            &["status_id", "due_date"],
            Op::Upsert,
            false
        ),
        Ok(())
    );
    assert_eq!(
        guard_write(Role::Owner, "entities", &[], Op::Tombstone, false),
        Ok(())
    );
    let refusal = guard_write(Role::Viewer, "tasks", &["due_date"], Op::Upsert, false).unwrap_err();
    assert_eq!(
        refusal,
        Refusal {
            reason: Reason::Role,
            table: "tasks".into(),
            field: Some("due_date".into()),
        }
    );
    let AppError::InvalidInput(message) = AppError::from(refusal) else {
        panic!("a refusal is invalid input");
    };
    assert_eq!(
        message,
        "your role in this Space doesn't allow changing tasks.due_date"
    );
    assert_eq!(
        guard_write(Role::Editor, "entities", &[], Op::Tombstone, false).map_err(|r| r.reason),
        Err(Reason::Role)
    );
    assert_eq!(
        guard_write(Role::Owner, "tasks", &["cover"], Op::Upsert, false).map_err(|r| r.reason),
        Err(Reason::Unknown)
    );
    assert_eq!(
        guard_write(Role::Owner, "comments", &["body"], Op::Upsert, true).map_err(|r| r.reason),
        Err(Reason::Unknown)
    );
}
