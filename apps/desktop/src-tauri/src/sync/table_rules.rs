//! The class of every column of every synced table (see `rules`), named here and used
//! by `registry::SYNCED_TABLES`. Where the plan leaves a column open, it gets the
//! stricter class.

use super::rules::{
    admin_rows, content_rows, overlay_rows, structure_rows, Class::*, Fields, Rules, NO_FIELDS,
};

/// The Space row itself. Its `position` is the old shared copy of the person's own
/// Space order, kept for old clients.
pub const SPACES: Rules = admin_rows(&[
    "id",
    "name",
    "icon",
    "color",
    "created_at",
    "updated_at",
    "position",
]);

/// An editor adds a module to a Space, only an owner removes it (`hidden_at`) or
/// reorders it for everyone (`position`, the old shared copy of the person's order).
pub const SPACE_MODULES: Rules = Rules {
    class: Space,
    create: &[Space],
    fields: Fields {
        space: &[
            "space_id",
            "module_key",
            "added_at",
            "position",
            "hidden_at",
        ],
        ..NO_FIELDS
    },
    admin_change: &["position", "hidden_at"],
    ..admin_rows(&[])
};

/// Vocabulary: an editor creates, renames and recolors a label; deleting one is the
/// owner's (a purge).
pub const LABELS: Rules = Rules {
    class: Space,
    create: &[Space],
    fields: Fields {
        space: &["id", "space_id", "name", "color", "created_at"],
        ..NO_FIELDS
    },
    admin_change: &["space_id"],
    ..admin_rows(&[])
};

/// Fixed lists the migrations seed alike everywhere: nobody changes them.
pub const TASK_STATUSES: Rules = admin_rows(&["id", "name", "color", "doneness", "position"]);
pub const RECIPE_TAGS: Rules = admin_rows(&["id", "name", "icon", "color", "position"]);

/// A page. Making one takes content and structure. Its type, its Space and its key are
/// structure an editor sets once, which only an owner changes later (retyping, a move
/// to another Space). `pinned` and `hidden_at` are the old shared copy of the person's
/// own overlay: whoever changed them would change them for everyone.
pub const ENTITIES: Rules = Rules {
    class: Structure,
    create: &[Content, Structure],
    fields: Fields {
        content: &["title", "icon", "updated_at"],
        structure: &[
            "id",
            "space_id",
            "type",
            "created_at",
            "deleted_at",
            "key_prefix",
            "key_number",
            "pinned",
            "hidden_at",
        ],
        ..NO_FIELDS
    },
    admin_change: &[
        "space_id",
        "type",
        "key_prefix",
        "key_number",
        "pinned",
        "hidden_at",
    ],
    guest: true,
    ..content_rows(&[])
};

pub const RELATIONSHIPS: Rules = Rules {
    admin_change: &["from_entity_id"],
    ..structure_rows(&[
        "id",
        "from_entity_id",
        "to_entity_id",
        "relationship_type",
        "from_block_id",
        "to_block_id",
        "created_at",
    ])
};

pub const ENTITY_LABELS: Rules = structure_rows(&["entity_id", "label_id"]);

pub const TASKS: Rules = Rules {
    guest: true,
    ..content_rows(&[
        "entity_id",
        "status_id",
        "start_date",
        "due_date",
        "completed_at",
        "effort",
        "repeat_rule",
    ])
};

/// A page's text. The order of blocks is content, not structure: a guest editor adds
/// and moves paragraphs. Blocks have no soft delete, so removing one is a purge.
pub const BLOCKS: Rules = Rules {
    admin_change: &["entity_id"],
    guest: true,
    ..content_rows(&[
        "id",
        "entity_id",
        "position",
        "block_type",
        "content",
        "created_at",
        "updated_at",
        "language",
        "filename",
        "attrs",
    ])
};

pub const NOTE_SETTINGS: Rules = Rules {
    guest: true,
    ..content_rows(&["entity_id", "code_language"])
};

pub const COURSES: Rules = content_rows(&["entity_id", "professor", "room"]);

/// `manual_position` orders semesters: structure.
pub const SEMESTERS: Rules = Rules {
    create: &[Content, Structure],
    fields: Fields {
        content: &[
            "entity_id",
            "start_date",
            "end_date",
            "term_type",
            "year",
            "is_current",
        ],
        structure: &["manual_position"],
        ..NO_FIELDS
    },
    ..content_rows(&[])
};

pub const SESSION_TEMPLATES: Rules = content_rows(&[
    "entity_id",
    "weekday",
    "start_time",
    "end_time",
    "location",
    "anchor_date",
    "series_end",
    "legacy_filled",
]);

/// `template_id` ties an occurrence to its series, a link between two pages: structure.
pub const SESSIONS: Rules = Rules {
    create: &[Content, Structure],
    fields: Fields {
        content: &[
            "entity_id",
            "date",
            "start_time",
            "end_time",
            "cancelled",
            "location",
            "notes",
            "overridden_fields",
        ],
        structure: &["template_id"],
        ..NO_FIELDS
    },
    ..content_rows(&[])
};

pub const SERIES_SLOTS: Rules = content_rows(&["template_id", "slot_date"]);

pub const CALENDAR_ENTRY_TEMPLATES: Rules = content_rows(&[
    "entity_id",
    "recurrence",
    "start_time",
    "end_time",
    "all_day",
    "location",
    "description",
    "anchor_date",
    "series_end",
    "legacy_filled",
]);

pub const CALENDAR_ENTRIES: Rules = Rules {
    create: &[Content, Structure],
    fields: Fields {
        content: &[
            "entity_id",
            "date",
            "start_time",
            "end_time",
            "all_day",
            "cancelled",
            "location",
            "description",
            "end_date",
            "overridden_fields",
        ],
        structure: &["template_id"],
        ..NO_FIELDS
    },
    ..content_rows(&[])
};

pub const EXAMS: Rules = content_rows(&[
    "entity_id",
    "exam_date",
    "weight",
    "grade",
    "status",
    "room",
    "exam_time",
]);

pub const STUDY_BLOCKS: Rules = content_rows(&["entity_id", "date", "start_time", "end_time"]);

pub const ASSIGNMENTS: Rules = content_rows(&[
    "entity_id",
    "due_date",
    "status",
    "grade",
    "due_session_offset_days",
    "weight",
    "ungraded",
    "evaluated_at",
    "due_session_after",
]);

pub const INDEX_CARD_DECKS: Rules = content_rows(&["entity_id"]);

/// A card: which deck it is in and whether it is in the trash are structure.
pub const INDEX_CARDS: Rules = Rules {
    create: &[Content, Structure],
    fields: Fields {
        content: &[
            "id",
            "front",
            "back",
            "due_at",
            "created_at",
            "updated_at",
            "state",
            "stability",
            "difficulty",
            "elapsed_days",
            "scheduled_days",
            "reps",
            "lapses",
            "last_review_at",
            "front_blocks",
            "back_blocks",
        ],
        structure: &["deck_entity_id", "deleted_at"],
        ..NO_FIELDS
    },
    admin_change: &["deck_entity_id"],
    ..content_rows(&[])
};

pub const INDEX_CARD_REVIEWS: Rules = Rules {
    admin_change: &["card_id"],
    ..content_rows(&[
        "id",
        "card_id",
        "rating",
        "state",
        "elapsed_days",
        "scheduled_days",
        "previous",
        "reviewed_at",
    ])
};

/// Files embedded in a block go with a guest share.
pub const FILES: Rules = Rules {
    guest: true,
    ..content_rows(&[
        "entity_id",
        "provider",
        "url",
        "original_filename",
        "origin",
        "blob",
    ])
};

pub const ENTITY_REFERENCES: Rules = content_rows(&[
    "entity_id",
    "provider",
    "remote_id",
    "last_known_title",
    "origin_device_id",
]);

/// Worked out by a device from a File; only roles that write content publish them.
pub const FILE_TEXTS: Rules = Rules {
    admin_change: &["entity_id"],
    ..content_rows(&[
        "id",
        "entity_id",
        "platform",
        "source_blob",
        "status",
        "engine_version",
        "blob",
        "updated_at",
    ])
};

pub const BOOKMARKS: Rules = content_rows(&[
    "entity_id",
    "url",
    "fetched_title",
    "favicon_url",
    "preview_image_url",
    "description",
    "metadata_fetched_at",
    "preferred_image",
    "screenshot_blob",
]);

pub const RECIPES: Rules = content_rows(&["entity_id", "kind", "duration_minutes", "banner_blob"]);

/// A recipe's ingredients and steps: their order and their trash are structure.
pub const RECIPE_INGREDIENTS: Rules = Rules {
    create: &[Content, Structure],
    fields: Fields {
        content: &["id", "text", "created_at", "updated_at"],
        structure: &["recipe_entity_id", "position", "deleted_at"],
        ..NO_FIELDS
    },
    admin_change: &["recipe_entity_id"],
    ..content_rows(&[])
};

pub const RECIPE_STEPS: Rules = Rules {
    fields: Fields {
        content: &["id", "text", "duration_minutes", "created_at", "updated_at"],
        ..RECIPE_INGREDIENTS.fields
    },
    ..RECIPE_INGREDIENTS
};

pub const RECIPE_TAG_LINKS: Rules = structure_rows(&["recipe_entity_id", "tag_id"]);

/// A saved view: which module it shows and where it sits are structure.
pub const VIEWS: Rules = Rules {
    create: &[Content, Structure],
    fields: Fields {
        content: &["entity_id", "config"],
        structure: &["module", "position"],
        ..NO_FIELDS
    },
    ..content_rows(&[])
};

pub const ACCOUNT_SETTINGS: Rules = overlay_rows(&["key", "value", "updated_at"]);
pub const USER_ENTITY_STATE: Rules = overlay_rows(&["entity_id", "pinned", "hidden_at"]);
pub const USER_SPACE_STATE: Rules = overlay_rows(&["space_id", "position"]);
pub const USER_MODULE_STATE: Rules = overlay_rows(&["space_id", "module_key", "position"]);
