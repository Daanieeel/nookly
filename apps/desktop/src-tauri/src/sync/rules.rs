//! Who may change what in a shared Space (encryption plan, `03-server-datasets-rights.md`,
//! "Classes and operations"). Every synced table says, in the registry, which class each
//! of its columns belongs to, and the role table says which classes each role may write.
//! Both are exported to `packages/shared/src/generated/rules.json`, where the sync engine
//! checks every change it receives; here they make [`guard_write`], which the database
//! layer and the CLI use to refuse a write the person's role does not allow.

use serde::Serialize;

/// The coarse kind of a change. The server sees it in plain text and checks it against
/// the writer's role; receiving clients check it against the class the registry expects
/// for the table and field.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Class {
    /// What a page says: its title, its text, a task's dates.
    Content,
    /// Where things are and how they hang together: moving, ordering, trash and
    /// restore, relationships, label assignments.
    Structure,
    /// Comments.
    Comment,
    /// The Space's shared vocabulary an editor may grow: labels, modules added.
    Space,
    /// Changes only an owner makes: the Space itself, deleting vocabulary, purging,
    /// retyping or moving pages.
    Admin,
    /// The person's own data in their personal dataset: settings, pins, order.
    Overlay,
}

pub const CLASSES: &[Class] = &[
    Class::Content,
    Class::Structure,
    Class::Comment,
    Class::Space,
    Class::Admin,
    Class::Overlay,
];

/// What a change does to a cell.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Op {
    /// Writes a field's value.
    Upsert,
    /// Removes the whole row from sync. People delete by a soft delete field; a
    /// tombstone is a purge, or the removal of a link between two things.
    Tombstone,
    /// Encrypts a cell again under another key, as the owner does when sharing changes.
    Rekey,
}

/// The hash of each version of the rules (see `sync::export_tests`), oldest first. The
/// rules version, recorded with every change in a shared Space, is this list's length.
/// Append only: a change keeps being judged by the rules of the version it was made
/// under.
pub const RULES_HASHES: &[&str] =
    &["f1b07f924a0a8ef2936270ac8b07300070cc7cb75027d408e979e2cb09f262da"];

pub const OPS: &[Op] = &[Op::Upsert, Op::Tombstone, Op::Rekey];

/// A member's role in a Space. Guests are people with access to single items only.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Role {
    Owner,
    Editor,
    Commenter,
    Viewer,
    GuestEditor,
    GuestCommenter,
    GuestViewer,
}

/// What a role may do.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Rights {
    pub role: Role,
    /// The classes it may write.
    pub write: &'static [Class],
    /// The classes of rows it may tombstone.
    pub tombstone: &'static [Class],
    /// Whether it may encrypt cells again under another key.
    pub rekey: bool,
    /// A guest role, which writes only tables shared with guests.
    pub guest: bool,
}

use Class::{Admin, Comment, Content, Overlay, Space, Structure};

/// The role table. An owner may do everything. An editor writes content and structure,
/// comments and grows the vocabulary, and tombstones only rows that are pure structure
/// (relationships, label assignments). A commenter only comments, a viewer writes
/// nothing. The `space` class for editors follows the plan's final operation table,
/// which lets them create and rename labels and add modules.
pub const ROLES: &[Rights] = &[
    Rights {
        role: Role::Owner,
        write: CLASSES,
        tombstone: CLASSES,
        rekey: true,
        guest: false,
    },
    Rights {
        role: Role::Editor,
        write: &[Content, Structure, Comment, Space],
        tombstone: &[Structure],
        rekey: false,
        guest: false,
    },
    Rights {
        role: Role::Commenter,
        write: &[Comment],
        tombstone: &[],
        rekey: false,
        guest: false,
    },
    Rights {
        role: Role::Viewer,
        write: &[],
        tombstone: &[],
        rekey: false,
        guest: false,
    },
    Rights {
        role: Role::GuestEditor,
        write: &[Content, Comment],
        tombstone: &[],
        rekey: false,
        guest: true,
    },
    Rights {
        role: Role::GuestCommenter,
        write: &[Comment],
        tombstone: &[],
        rekey: false,
        guest: true,
    },
    Rights {
        role: Role::GuestViewer,
        write: &[],
        tombstone: &[],
        rekey: false,
        guest: true,
    },
];

pub fn rights(role: Role) -> &'static Rights {
    // `ROLES` lists the roles in the order they are declared in (a test checks).
    &ROLES[role as usize]
}

/// The columns of a table, by class. Every synced column is in exactly one list, the
/// device's own columns in none (a test checks), so adding a column forces a decision.
#[derive(Debug, Clone, Copy)]
pub struct Fields {
    pub content: &'static [&'static str],
    pub structure: &'static [&'static str],
    pub comment: &'static [&'static str],
    pub space: &'static [&'static str],
    pub admin: &'static [&'static str],
    pub overlay: &'static [&'static str],
}

pub const NO_FIELDS: Fields = Fields {
    content: &[],
    structure: &[],
    comment: &[],
    space: &[],
    admin: &[],
    overlay: &[],
};

impl Fields {
    pub fn by_class(&self) -> [(Class, &'static [&'static str]); 6] {
        [
            (Content, self.content),
            (Structure, self.structure),
            (Comment, self.comment),
            (Space, self.space),
            (Admin, self.admin),
            (Overlay, self.overlay),
        ]
    }

    pub fn class_of(&self, field: &str) -> Option<Class> {
        self.by_class()
            .into_iter()
            .find(|(_, names)| names.contains(&field))
            .map(|(class, _)| class)
    }

    /// Every classified column with its class.
    pub fn all(&self) -> impl Iterator<Item = (&'static str, Class)> {
        self.by_class()
            .into_iter()
            .flat_map(|(class, names)| names.iter().map(move |name| (*name, class)))
    }
}

/// The rules of one synced table.
#[derive(Debug, Clone, Copy)]
pub struct Rules {
    /// The class of the row itself: of its key columns, written once when it is made.
    pub class: Class,
    /// The classes a role needs, all of them, to make a new row.
    pub create: &'static [Class],
    /// The class of a tombstone of a row. Only a table whose every column is
    /// `structure` may say `structure`, the one class an editor tombstones.
    pub purge: Class,
    pub fields: Fields,
    /// Columns only an owner may change once the row exists (retyping a page, moving
    /// a row to another page). Each still declares its own class, which stays the same
    /// for the life of the cell; the stricter check is the honest client's.
    pub admin_change: &'static [&'static str],
    /// The column naming the account that wrote the row, for rows only their author
    /// may change (comments, later). None for everything today.
    pub author: Option<&'static str>,
    /// Whether the table is on the guest whitelist: a guest share carries its rows and
    /// guest roles may write them.
    pub guest: bool,
}

impl Rules {
    /// The class a user's delete declares: the soft delete column's, or the purge.
    pub fn delete(&self) -> Class {
        self.fields.class_of("deleted_at").unwrap_or(self.purge)
    }

    /// The class a change declares for a field, or None when the field is unknown.
    pub fn expected(&self, field: Option<&str>, op: Op) -> Option<Class> {
        match op {
            Op::Tombstone => Some(self.purge),
            Op::Upsert | Op::Rekey => self.fields.class_of(field?),
        }
    }
}

/// A table whose columns are all `content`: what most page types keep.
pub const fn content_rows(content: &'static [&'static str]) -> Rules {
    Rules {
        class: Content,
        create: &[Content],
        purge: Admin,
        fields: Fields {
            content,
            ..NO_FIELDS
        },
        admin_change: &[],
        author: None,
        guest: false,
    }
}

/// A table of links between things, all `structure`: an editor adds and removes them.
pub const fn structure_rows(structure: &'static [&'static str]) -> Rules {
    Rules {
        class: Structure,
        create: &[Structure],
        purge: Structure,
        fields: Fields {
            structure,
            ..NO_FIELDS
        },
        admin_change: &[],
        author: None,
        guest: false,
    }
}

/// A table only an owner writes.
pub const fn admin_rows(admin: &'static [&'static str]) -> Rules {
    Rules {
        class: Admin,
        create: &[Admin],
        purge: Admin,
        fields: Fields { admin, ..NO_FIELDS },
        admin_change: &[],
        author: None,
        guest: false,
    }
}

/// A table of the person's own data, in their personal dataset.
pub const fn overlay_rows(overlay: &'static [&'static str]) -> Rules {
    Rules {
        class: Overlay,
        create: &[Overlay],
        purge: Overlay,
        fields: Fields {
            overlay,
            ..NO_FIELDS
        },
        admin_change: &[],
        author: None,
        guest: false,
    }
}

/// Why a change is not allowed: the quarantine reasons the rules give.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum Reason {
    /// The writer's role may not make it, or it declares another class than expected.
    Role,
    /// A table, field or class this version does not know, likely from a newer client.
    Unknown,
}

/// One change as the rules see it.
#[derive(Debug, Clone, Copy)]
pub struct Change<'a> {
    pub role: Role,
    pub table: &'a str,
    /// None for a tombstone, which is about the whole row.
    pub field: Option<&'a str>,
    pub op: Op,
    /// The class the change declares.
    pub declared: Class,
    /// Whether it makes a new row.
    pub create: bool,
}

/// Whether `change` is allowed. The same check as `checkChange` in
/// `packages/shared/src/sync/rules.ts`, which receiving clients run.
pub fn check(change: &Change) -> Result<(), Reason> {
    let rules = super::registry::rules_of(change.table).ok_or(Reason::Unknown)?;
    let expected = rules
        .expected(change.field, change.op)
        .ok_or(Reason::Unknown)?;
    let rights = rights(change.role);
    let allowed = change.declared == expected
        && (!rights.guest || rules.guest)
        && match change.op {
            Op::Tombstone => rights.tombstone.contains(&expected),
            Op::Rekey => rights.rekey,
            Op::Upsert if change.create => {
                rights.write.contains(&expected)
                    && rules.create.iter().all(|c| rights.write.contains(c))
            }
            Op::Upsert => {
                rights.write.contains(&expected)
                    && (change
                        .field
                        .is_none_or(|f| !rules.admin_change.contains(&f))
                        || rights.write.contains(&Admin))
            }
        };
    if allowed {
        Ok(())
    } else {
        Err(Reason::Role)
    }
}

/// A local write the rules refuse.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Refusal {
    pub reason: Reason,
    pub table: String,
    pub field: Option<String>,
}

impl From<Refusal> for crate::error::AppError {
    fn from(refusal: Refusal) -> Self {
        let what = match &refusal.field {
            Some(field) => format!("{}.{field}", refusal.table),
            None => refusal.table.clone(),
        };
        crate::error::AppError::InvalidInput(match refusal.reason {
            Reason::Role => format!("your role in this Space doesn't allow changing {what}"),
            Reason::Unknown => format!("{what} is not a synced table or field"),
        })
    }
}

/// Whether the person, with `role` in the Space, may write `fields` of a row of
/// `table` (a whole row for a tombstone, whose `fields` are ignored). For the database
/// layer and the CLI to refuse a write before it happens, so a viewer's change never
/// reaches the outbox. Not called yet: Spaces get roles with sharing.
pub fn guard_write(
    role: Role,
    table: &str,
    fields: &[&str],
    op: Op,
    create: bool,
) -> Result<(), Refusal> {
    let rules = super::registry::rules_of(table);
    let refuse = |reason, field: Option<&str>| Refusal {
        reason,
        table: table.to_string(),
        field: field.map(str::to_string),
    };
    let one = |field: Option<&str>| {
        let declared = rules
            .and_then(|r| r.expected(field, op))
            .ok_or_else(|| refuse(Reason::Unknown, field))?;
        let change = Change {
            role,
            table,
            field,
            op,
            declared,
            create,
        };
        check(&change).map_err(|reason| refuse(reason, field))
    };
    if op == Op::Tombstone {
        return one(None);
    }
    fields.iter().try_for_each(|field| one(Some(field)))
}
