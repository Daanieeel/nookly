//! Export and import of one Deck as an Anki package (`.apkg`).
//!
//! Import creates a new Deck whose cards are its own cards, never a separate Anki collection.
//! A note becomes one card, as its note type's first template lays it out: the question is the
//! front and the answer, without the question repeated, the back (`anki_template`). A note type
//! with no template Nookly can read (or one that shows nothing) falls back to the first two
//! fields, which is what Basic is. Pictures come along as new Files in the chosen Space, the way the pictures of a
//! `nookly-deck` file do, and so do sounds, as audio blocks. A picture the package does not
//! hold becomes a paragraph with its name. Everything Anki keeps about studying (scheduling,
//! review history, the study options of a deck) stays behind: imported cards start as new.
//!
//! What it does not import is said, never dropped quietly: the preview counts the notes it
//! leaves out (cloze deletions and notes with fewer than two fields). The cards of several
//! Anki decks in one package land in one Deck, titled after the first.
//!
//! Export writes the oldest package layout (`collection.anki2`, a JSON list of media), which
//! every version of Anki still opens. Import reads that layout and the newest one, whose
//! collection and media are compressed with zstd.
//!
//! Both directions work on the file in place. A package with pictures can be far larger than
//! what is kept in memory: only the collection and one picture at a time are read.

use crate::db::anki_html::{self, Piece};
use crate::db::anki_template;
use crate::db::decks::{self, Face};
use crate::db::entities::Entity;
use crate::db::page_json::BlockJson;
use crate::db::portable::{first_line, ArchiveDef, PortablePreview, PreviewItem};
use crate::db::portable_files::{self, FILE_MENTION};
use crate::error::{AppError, AppResult};
use rusqlite::Connection;
use serde_json::{json, Value};
use std::collections::{HashMap, HashSet};
use std::fs::File;
use std::io::{self, Read, Write};
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;
use zip::{CompressionMethod, ZipArchive, ZipWriter};

pub const EXTENSION: &str = "apkg";
/// The largest package an import opens.
const MAX_PACKAGE_BYTES: u64 = 1024 * 1024 * 1024;
/// The most a collection or one media file may grow to when it is decompressed.
const MAX_COLLECTION_BYTES: u64 = 2 * 1024 * 1024 * 1024;
const MAX_MEDIA_BYTES: u64 = 256 * 1024 * 1024;
/// Cards the import preview lists; the count is always the real one.
const PREVIEW_ITEMS: usize = 500;

fn bad(detail: impl std::fmt::Display) -> AppError {
    AppError::InvalidInput(format!("this Anki file is not valid ({detail})"))
}

fn io_err(err: impl std::fmt::Display) -> AppError {
    AppError::Io(err.to_string())
}

// --- protobuf ----------------------------------------------------------------------
//
// The newest packages describe their media (and a note type's kind) as protocol buffers. The
// two messages needed are small enough to read by hand.

fn varint(bytes: &[u8], at: &mut usize) -> Option<u64> {
    let mut value = 0u64;
    let mut shift = 0;
    loop {
        let byte = *bytes.get(*at)?;
        *at += 1;
        value |= u64::from(byte & 0x7f) << shift;
        if byte & 0x80 == 0 {
            return Some(value);
        }
        shift += 7;
        if shift > 63 {
            return None;
        }
    }
}

enum Wire<'a> {
    Varint(u64),
    Bytes(&'a [u8]),
}

/// The fields of a message that are numbers or byte strings, in order.
fn proto_fields(bytes: &[u8]) -> Vec<(u64, Wire<'_>)> {
    let mut fields = Vec::new();
    let mut at = 0;
    while at < bytes.len() {
        let Some(tag) = varint(bytes, &mut at) else {
            break;
        };
        match tag & 7 {
            0 => {
                let Some(value) = varint(bytes, &mut at) else {
                    break;
                };
                fields.push((tag >> 3, Wire::Varint(value)));
            }
            1 => at += 8,
            2 => {
                let Some(len) = varint(bytes, &mut at).and_then(|l| usize::try_from(l).ok()) else {
                    break;
                };
                let Some(end) = at.checked_add(len).filter(|end| *end <= bytes.len()) else {
                    break;
                };
                fields.push((tag >> 3, Wire::Bytes(&bytes[at..end])));
                at = end;
            }
            5 => at += 4,
            _ => break,
        }
    }
    fields
}

/// The media of a newest package: each name, with the name of the zip entry that holds it
/// (its position in the list, unless the entry says otherwise).
fn media_of_proto(bytes: &[u8]) -> Vec<(String, String)> {
    proto_fields(bytes)
        .into_iter()
        .filter_map(|(field, wire)| match (field, wire) {
            (1, Wire::Bytes(entry)) => Some(entry),
            _ => None,
        })
        .enumerate()
        .filter_map(|(index, entry)| {
            let mut name = None;
            let mut entry_name = index.to_string();
            for (field, wire) in proto_fields(entry) {
                match (field, wire) {
                    (1, Wire::Bytes(n)) => name = Some(String::from_utf8_lossy(n).into_owned()),
                    (255, Wire::Varint(n)) => entry_name = n.to_string(),
                    _ => {}
                }
            }
            name.map(|name| (name, entry_name))
        })
        .collect()
}

// --- reading a package ----------------------------------------------------------------

struct Package {
    zip: ZipArchive<File>,
    /// The newest layout: zstd compressed collection, media list and media files.
    modern: bool,
    collection: &'static str,
}

/// A file in the temporary folder that is removed again when it goes out of scope.
struct Scratch(PathBuf);

impl Scratch {
    fn new(label: &str) -> Self {
        Scratch(std::env::temp_dir().join(format!("nookly-anki-{}-{label}", crate::db::new_id())))
    }
}

impl Drop for Scratch {
    fn drop(&mut self) {
        for suffix in ["", "-journal", "-wal", "-shm"] {
            let mut name = self.0.clone().into_os_string();
            name.push(suffix);
            let _ = std::fs::remove_file(name);
        }
    }
}

impl Package {
    fn open(path: &Path) -> AppResult<Self> {
        let size = std::fs::metadata(path).map_err(io_err)?.len();
        if size > MAX_PACKAGE_BYTES {
            return Err(AppError::InvalidInput(format!(
                "this file is too large to import (the limit is {} MB)",
                MAX_PACKAGE_BYTES / (1024 * 1024)
            )));
        }
        let zip = ZipArchive::new(File::open(path).map_err(io_err)?).map_err(|_| {
            AppError::InvalidInput("this is not an Anki deck file (it is not a package)".into())
        })?;
        let has = |name: &str| zip.index_for_name(name).is_some();
        let (collection, modern) = if has("collection.anki21b") {
            ("collection.anki21b", true)
        } else if has("collection.anki21") {
            ("collection.anki21", false)
        } else if has("collection.anki2") {
            ("collection.anki2", false)
        } else {
            return Err(AppError::InvalidInput(
                "this is not an Anki deck file (it holds no collection)".into(),
            ));
        };
        Ok(Package {
            zip,
            modern,
            collection,
        })
    }

    /// An entry of the package, decompressed when the layout says it is, as a stream.
    fn entry(&mut self, name: &str) -> AppResult<Box<dyn Read + '_>> {
        let modern = self.modern;
        let entry = self
            .zip
            .by_name(name)
            .map_err(|_| bad(format!("{name} is missing")))?;
        Ok(if modern {
            Box::new(zstd::stream::read::Decoder::new(entry).map_err(io_err)?)
        } else {
            Box::new(entry)
        })
    }

    fn read_entry(&mut self, name: &str, limit: u64) -> AppResult<Vec<u8>> {
        let mut bytes = Vec::new();
        self.entry(name)?
            .take(limit + 1)
            .read_to_end(&mut bytes)
            .map_err(|e| bad(format!("{name} cannot be read: {e}")))?;
        if bytes.len() as u64 > limit {
            return Err(bad(format!("{name} is too large")));
        }
        Ok(bytes)
    }

    /// Opens the collection (a SQLite database inside the package) and runs `read` on it.
    fn with_collection<T>(
        &mut self,
        read: impl FnOnce(&Connection) -> AppResult<T>,
    ) -> AppResult<T> {
        let scratch = Scratch::new("collection.sqlite");
        {
            let name = self.collection;
            let mut file = File::create(&scratch.0).map_err(io_err)?;
            let copied = io::copy(
                &mut self.entry(name)?.take(MAX_COLLECTION_BYTES + 1),
                &mut file,
            )
            .map_err(|e| bad(format!("the collection cannot be read: {e}")))?;
            if copied > MAX_COLLECTION_BYTES {
                return Err(bad("the collection is too large"));
            }
        }
        let db = Connection::open(&scratch.0).map_err(bad)?;
        let result = read(&db);
        drop(db);
        result
    }

    /// The media of the package: each name as notes write it, with the zip entry that holds it.
    fn media(&mut self) -> AppResult<HashMap<String, String>> {
        if self.zip.index_for_name("media").is_none() {
            return Ok(HashMap::new());
        }
        let bytes = self.read_entry("media", 64 * 1024 * 1024)?;
        if self.modern {
            return Ok(media_of_proto(&bytes).into_iter().collect());
        }
        let list: Value = serde_json::from_slice(&bytes).map_err(|e| bad(format!("media: {e}")))?;
        Ok(list
            .as_object()
            .into_iter()
            .flatten()
            .filter_map(|(entry, name)| name.as_str().map(|n| (n.to_string(), entry.clone())))
            .collect())
    }
}

/// A note read from the collection: its two sides, and the deck its card is in.
struct Note {
    front: Vec<Piece>,
    back: Vec<Piece>,
    deck: String,
}

/// What a collection holds, as far as Nookly reads it.
struct Collection {
    notes: Vec<Note>,
    /// Cloze deletions, which Nookly has no card for.
    cloze: usize,
    /// Notes with fewer than two fields, or with both empty.
    incomplete: usize,
}

fn has_table(db: &Connection, name: &str) -> bool {
    db.query_row(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?1",
        [name],
        |_| Ok(()),
    )
    .is_ok()
}

/// The ids of the note types that are cloze deletions.
fn cloze_models(db: &Connection) -> AppResult<HashSet<i64>> {
    let mut found = HashSet::new();
    if has_table(db, "notetypes") {
        // The newest layout: the kind is the first field of the note type's config.
        let mut stmt = db
            .prepare("SELECT id, config FROM notetypes")
            .map_err(bad)?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Vec<u8>>(1)?)))
            .map_err(bad)?;
        for row in rows {
            let (id, config) = row.map_err(bad)?;
            if proto_fields(&config)
                .iter()
                .any(|(field, wire)| *field == 1 && matches!(wire, Wire::Varint(1)))
            {
                found.insert(id);
            }
        }
    } else {
        let models: String = db
            .query_row("SELECT models FROM col", [], |r| r.get(0))
            .map_err(bad)?;
        if let Ok(Value::Object(models)) = serde_json::from_str::<Value>(&models) {
            for (id, model) in models {
                if let (Ok(id), Some(1)) = (id.parse(), model["type"].as_i64()) {
                    found.insert(id);
                }
            }
        }
    }
    Ok(found)
}

/// What a note type shows: the names of its fields and its first template.
#[derive(Default)]
struct NoteType {
    fields: Vec<String>,
    question: String,
    answer: String,
}

/// The items of a note type's `flds` or `tmpls` list, in the order of their `ord`.
fn by_order(list: &Value) -> Vec<&Value> {
    let mut items: Vec<&Value> = list.as_array().into_iter().flatten().collect();
    items.sort_by_key(|item| item["ord"].as_i64().unwrap_or(0));
    items
}

fn text(item: Option<&Value>, key: &str) -> String {
    item.and_then(|i| i[key].as_str()).unwrap_or("").to_string()
}

/// The note types by id. Those whose fields or template cannot be read are left out.
fn note_types(db: &Connection) -> AppResult<HashMap<i64, NoteType>> {
    let mut found: HashMap<i64, NoteType> = HashMap::new();
    if has_table(db, "notetypes") {
        // The newest layout: fields and templates are tables of their own.
        if has_table(db, "fields") {
            let mut stmt = db
                .prepare("SELECT ntid, name FROM fields ORDER BY ntid, ord")
                .map_err(bad)?;
            let rows = stmt
                .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
                .map_err(bad)?;
            for row in rows {
                let (id, name) = row.map_err(bad)?;
                found.entry(id).or_default().fields.push(name);
            }
        }
        if has_table(db, "templates") {
            let mut stmt = db
                .prepare("SELECT ntid, config FROM templates ORDER BY ntid, ord")
                .map_err(bad)?;
            let rows = stmt
                .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, Vec<u8>>(1)?)))
                .map_err(bad)?;
            let mut seen = HashSet::new();
            for row in rows {
                let (id, config) = row.map_err(bad)?;
                if !seen.insert(id) {
                    continue;
                }
                let note_type = found.entry(id).or_default();
                for (field, wire) in proto_fields(&config) {
                    if let Wire::Bytes(text) = wire {
                        let text = String::from_utf8_lossy(text).into_owned();
                        match field {
                            1 => note_type.question = text,
                            2 => note_type.answer = text,
                            _ => {}
                        }
                    }
                }
            }
        }
    } else {
        let models: String = db
            .query_row("SELECT models FROM col", [], |r| r.get(0))
            .map_err(bad)?;
        if let Ok(Value::Object(models)) = serde_json::from_str::<Value>(&models) {
            for (id, model) in models {
                let Ok(id) = id.parse() else { continue };
                let template = by_order(&model["tmpls"]);
                found.insert(
                    id,
                    NoteType {
                        fields: by_order(&model["flds"])
                            .into_iter()
                            .map(|f| f["name"].as_str().unwrap_or("").to_string())
                            .collect(),
                        question: text(template.first().copied(), "qfmt"),
                        answer: text(template.first().copied(), "afmt"),
                    },
                );
            }
        }
    }
    found.retain(|_, t| !t.fields.is_empty() && !t.question.trim().is_empty());
    Ok(found)
}

/// The two sides of a note: what its note type's first template shows, or its first two fields
/// when the note type has none Nookly can read or the template shows nothing.
fn sides(note_type: Option<&NoteType>, fields: &[&str]) -> (Vec<Piece>, Vec<Piece>) {
    if let Some(note_type) = note_type {
        let values: HashMap<&str, &str> = note_type
            .fields
            .iter()
            .map(String::as_str)
            .zip(fields.iter().copied())
            .collect();
        let front = anki_template::render(&note_type.question, &values, "");
        // The answer repeats the question as `{{FrontSide}}`; the back is what it adds.
        let back = anki_template::render(&note_type.answer, &values, "");
        let (front, back) = (
            anki_html::parse_field(&front),
            anki_html::parse_field(&back),
        );
        if !front.is_empty() || !back.is_empty() {
            return (front, back);
        }
    }
    (
        anki_html::parse_field(fields[0]),
        anki_html::parse_field(fields[1]),
    )
}

/// The names of the decks by id.
fn deck_names(db: &Connection) -> AppResult<HashMap<i64, String>> {
    let mut names = HashMap::new();
    if has_table(db, "decks") {
        let mut stmt = db.prepare("SELECT id, name FROM decks").map_err(bad)?;
        let rows = stmt
            .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, String>(1)?)))
            .map_err(bad)?;
        for row in rows {
            let (id, name) = row.map_err(bad)?;
            // The newest layout separates a deck from its parent with a control character.
            names.insert(id, name.replace('\u{1f}', "::"));
        }
    } else {
        let decks: String = db
            .query_row("SELECT decks FROM col", [], |r| r.get(0))
            .map_err(bad)?;
        if let Ok(Value::Object(decks)) = serde_json::from_str::<Value>(&decks) {
            for (id, deck) in decks {
                if let (Ok(id), Some(name)) = (id.parse(), deck["name"].as_str()) {
                    names.insert(id, name.to_string());
                }
            }
        }
    }
    Ok(names)
}

fn read_collection(db: &Connection) -> AppResult<Collection> {
    let cloze = cloze_models(db)?;
    let note_types = note_types(db)?;
    let names = deck_names(db)?;
    // The deck of a note is the one its first card is in (the original one, for a card that
    // sits in a filtered deck right now).
    let mut deck_of: HashMap<i64, i64> = HashMap::new();
    let mut stmt = db
        .prepare("SELECT nid, CASE WHEN odid != 0 THEN odid ELSE did END FROM cards ORDER BY id")
        .map_err(bad)?;
    let rows = stmt
        .query_map([], |r| Ok((r.get::<_, i64>(0)?, r.get::<_, i64>(1)?)))
        .map_err(bad)?;
    for row in rows {
        let (note, deck) = row.map_err(bad)?;
        deck_of.entry(note).or_insert(deck);
    }
    let mut collection = Collection {
        notes: Vec::new(),
        cloze: 0,
        incomplete: 0,
    };
    let mut stmt = db
        .prepare("SELECT id, mid, flds FROM notes ORDER BY id")
        .map_err(bad)?;
    let rows = stmt
        .query_map([], |r| {
            Ok((
                r.get::<_, i64>(0)?,
                r.get::<_, i64>(1)?,
                r.get::<_, String>(2)?,
            ))
        })
        .map_err(bad)?;
    for row in rows {
        let (id, model, fields) = row.map_err(bad)?;
        if cloze.contains(&model) {
            collection.cloze += 1;
            continue;
        }
        let fields: Vec<&str> = fields.split('\u{1f}').collect();
        if fields.len() < 2 {
            collection.incomplete += 1;
            continue;
        }
        let (front, back) = sides(note_types.get(&model), &fields);
        if front.is_empty() && back.is_empty() {
            collection.incomplete += 1;
            continue;
        }
        let deck = deck_of
            .get(&id)
            .and_then(|d| names.get(d))
            .cloned()
            .unwrap_or_default();
        collection.notes.push(Note { front, back, deck });
    }
    Ok(collection)
}

/// The top level of a deck's name: `Biology::Cells` is filed under `Biology`.
fn top_deck(name: &str) -> &str {
    name.split("::").next().unwrap_or("").trim()
}

/// What the new Deck is called: the first note's deck, or the file's name when that is the
/// empty `Default` deck every collection has.
fn title_of(collection: &Collection, path: &Path) -> String {
    let named = collection
        .notes
        .first()
        .map(|n| top_deck(&n.deck))
        .filter(|name| !name.is_empty() && !name.eq_ignore_ascii_case("default"));
    named.map(str::to_string).unwrap_or_else(|| {
        path.file_stem()
            .map(|s| s.to_string_lossy().trim().to_string())
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "Anki deck".into())
    })
}

/// A collection and the media list of a package, read once.
struct Loaded {
    collection: Collection,
    media: HashMap<String, String>,
}

fn load(package: &mut Package) -> AppResult<Loaded> {
    Ok(Loaded {
        collection: package.with_collection(read_collection)?,
        media: package.media()?,
    })
}

/// The entry of the package a picture or sound's `src` names, if it holds one.
fn media_entry<'a>(media: &'a HashMap<String, String>, src: &str) -> Option<(&'a str, &'a str)> {
    let decoded = anki_html::percent_decode(src);
    let found = [src, decoded.as_str()]
        .into_iter()
        .find_map(|name| media.get_key_value(name))
        .map(|(name, entry)| (name.as_str(), entry.as_str()));
    found
}

fn is_web(src: &str) -> bool {
    src.starts_with("http://") || src.starts_with("https://")
}

fn pieces_of(note: &Note) -> impl Iterator<Item = &Piece> {
    note.front.iter().chain(&note.back)
}

fn preview_of(path: &Path) -> AppResult<PortablePreview> {
    let mut package = Package::open(path)?;
    let loaded = load(&mut package)?;
    let Loaded { collection, media } = &loaded;
    if collection.notes.is_empty() {
        return Err(nothing_to_import(collection));
    }
    let mut files: HashSet<&str> = HashSet::new();
    let mut missing: HashSet<&str> = HashSet::new();
    for piece in collection.notes.iter().flat_map(pieces_of) {
        let src = match piece {
            Piece::Image(src) | Piece::Sound(src) => src.as_str(),
            _ => continue,
        };
        if is_web(src) {
            continue;
        }
        match media_entry(media, src) {
            Some((name, _)) => files.insert(name),
            None => missing.insert(src),
        };
    }
    let items: Vec<PreviewItem> = collection
        .notes
        .iter()
        .take(PREVIEW_ITEMS)
        .map(|n| PreviewItem {
            label: "Card".into(),
            text: first_line(&{
                let shown = preview_text(&n.front);
                if shown.trim().is_empty() {
                    preview_text(&n.back)
                } else {
                    shown
                }
            }),
            converted: false,
        })
        .collect();
    let mut facts = vec!["Cards arrive as new, with no review history".to_string()];
    facts.extend(portable_files::files_fact(files.len(), "media file"));
    if !missing.is_empty() {
        facts.push(format!(
            "{} missing from the file, so {} becomes text",
            count_of(
                missing.len(),
                "picture or sound is",
                "pictures and sounds are"
            ),
            if missing.len() == 1 { "it" } else { "they" }
        ));
    }
    if collection.cloze > 0 {
        facts.push(format!(
            "{} not imported",
            count_of(collection.cloze, "cloze note is", "cloze notes are")
        ));
    }
    if collection.incomplete > 0 {
        facts.push(format!(
            "{} not imported",
            count_of(collection.incomplete, "empty note is", "empty notes are")
        ));
    }
    let decks: HashSet<&str> = collection.notes.iter().map(|n| top_deck(&n.deck)).collect();
    if decks.len() > 1 {
        facts.push(format!(
            "Cards of {} Anki decks arrive in one deck",
            decks.len()
        ));
    }
    Ok(PortablePreview {
        format: EXTENSION.into(),
        kind: "deck".into(),
        title: title_of(collection, path),
        facts,
        count: collection.notes.len(),
        count_label: "card".into(),
        items,
        converted: 0,
        parent_type: None,
    })
}

fn count_of(count: usize, one: &str, many: &str) -> String {
    if count == 1 {
        format!("1 {one}")
    } else {
        format!("{count} {many}")
    }
}

fn nothing_to_import(collection: &Collection) -> AppError {
    let mut why = Vec::new();
    if collection.cloze > 0 {
        why.push(count_of(collection.cloze, "cloze note", "cloze notes"));
    }
    if collection.incomplete > 0 {
        why.push(count_of(collection.incomplete, "empty note", "empty notes"));
    }
    AppError::InvalidInput(if why.is_empty() {
        "this Anki file has no cards".into()
    } else {
        format!(
            "this Anki file has no cards Nookly can import ({}). Nookly reads notes with a front and a back",
            why.join(", ")
        )
    })
}

/// What a side reads as in the import dialog.
fn preview_text(pieces: &[Piece]) -> String {
    pieces
        .iter()
        .map(|p| match p {
            Piece::Text(t) => t.clone(),
            Piece::Image(src) => format!("Image: {}", file_name(src)),
            Piece::Sound(src) => format!("Sound: {}", file_name(src)),
            Piece::Bullets(items) | Piece::Numbered(items) => items.join("\n"),
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn file_name(src: &str) -> String {
    anki_html::percent_decode(src.rsplit('/').next().unwrap_or(src))
}

// --- import ----------------------------------------------------------------------------

fn block(block_type: &str, content: impl Into<String>) -> BlockJson {
    BlockJson {
        block_type: block_type.into(),
        content: content.into(),
        language: None,
        filename: None,
        attrs: Default::default(),
    }
}

/// Stores the media a card shows as new Files, once each.
struct MediaStore<'a> {
    conn: &'a Connection,
    package: &'a mut Package,
    media: &'a HashMap<String, String>,
    files_dir: &'a Path,
    space_id: &'a str,
    /// Package name to the File made for it: its id and name.
    stored: HashMap<String, (String, String)>,
    /// What was written to the files folder, to take back if the import fails.
    written: &'a mut Vec<String>,
}

impl MediaStore<'_> {
    fn file(&mut self, name: &str, entry: &str) -> AppResult<(String, String)> {
        if let Some(known) = self.stored.get(name) {
            return Ok(known.clone());
        }
        let bytes = self.package.read_entry(entry, MAX_MEDIA_BYTES)?;
        let clean = crate::db::files::sanitize(&file_name(name)).unwrap_or_else(|| "file".into());
        let created = crate::db::files::store_file(
            self.conn,
            self.files_dir,
            self.space_id.to_string(),
            &clean,
            &bytes,
            None,
        )?;
        self.written.extend(created.local_path);
        let made = (created.entity.id, clean);
        self.stored.insert(name.to_string(), made.clone());
        Ok(made)
    }

    /// The block that shows the picture or sound `src` names: the new File, the address on the
    /// web, or the name as a paragraph when the package does not hold it.
    fn show(&mut self, block_type: &str, src: &str) -> AppResult<BlockJson> {
        if is_web(src) {
            return Ok(block(block_type, src));
        }
        let media = self.media;
        match media_entry(media, src) {
            Some((name, entry)) => {
                let (id, clean) = self.file(name, entry)?;
                Ok(block(block_type, format!("[{clean}](mention:{id})")))
            }
            None => Ok(block("paragraph", file_name(src))),
        }
    }

    fn face(&mut self, pieces: &[Piece]) -> AppResult<Face> {
        match pieces {
            [] => return Ok(Face::Text(String::new())),
            [Piece::Text(text)] => return Ok(Face::Text(text.clone())),
            _ => {}
        }
        let mut blocks = Vec::new();
        for piece in pieces {
            blocks.push(match piece {
                Piece::Text(text) => block("paragraph", text.clone()),
                Piece::Bullets(items) => block("bulleted_list", items.join("\n")),
                Piece::Numbered(items) => block("numbered_list", items.join("\n")),
                Piece::Image(src) => self.show("image", src)?,
                Piece::Sound(src) => {
                    let kind = if is_video(src) { "video" } else { "audio" };
                    self.show(kind, src)?
                }
            });
        }
        Ok(Face::Blocks(blocks))
    }
}

fn is_video(name: &str) -> bool {
    let name = name.to_ascii_lowercase();
    [".mp4", ".webm", ".mov", ".mkv", ".avi", ".m4v"]
        .iter()
        .any(|ext| name.ends_with(ext))
}

/// Creates a new Deck, with the notes of the package as new cards, in `space_id`. Files go in
/// the app's files folder.
pub fn import_apkg(conn: &Connection, space_id: &str, path: &Path) -> AppResult<Entity> {
    import_apkg_into(conn, &portable_files::files_dir()?, space_id, path)
}

/// `import_apkg` with the folder the Files are stored in. If anything fails, the Files already
/// written are removed again and nothing else is left behind.
pub fn import_apkg_into(
    conn: &Connection,
    files_dir: &Path,
    space_id: &str,
    path: &Path,
) -> AppResult<Entity> {
    let mut package = Package::open(path)?;
    let loaded = load(&mut package)?;
    if loaded.collection.notes.is_empty() {
        return Err(nothing_to_import(&loaded.collection));
    }
    let title = title_of(&loaded.collection, path);
    let mut written: Vec<String> = Vec::new();
    let result = crate::db::atomically(conn, || {
        let deck = decks::create_deck(conn, space_id.to_string(), title, None)?;
        let mut store = MediaStore {
            conn,
            package: &mut package,
            media: &loaded.media,
            files_dir,
            space_id,
            stored: HashMap::new(),
            written: &mut written,
        };
        for note in &loaded.collection.notes {
            let front = store.face(&note.front)?;
            let back = store.face(&note.back)?;
            decks::create_card(conn, deck.id.clone(), front, back)?;
        }
        crate::db::entities::get_entity(conn, &deck.id)
    });
    if result.is_err() {
        for file in written {
            let _ = std::fs::remove_file(file);
        }
    }
    result
}

pub fn preview_apkg(path: &Path) -> AppResult<PortablePreview> {
    preview_of(path)
}

// --- export ----------------------------------------------------------------------------

/// The Files the cards show, named the way the package will hold them.
#[derive(Default)]
struct ExportMedia {
    /// File id to the name in the package, `None` for one that cannot travel.
    names: HashMap<String, Option<String>>,
    taken: HashSet<String>,
    /// Name and where the bytes are, in the order the package numbers them.
    list: Vec<(String, PathBuf)>,
    /// Files that could not go in, whose blocks became a paragraph with the name.
    left_as_text: Vec<String>,
}

impl ExportMedia {
    fn name_for(&mut self, conn: &Connection, id: &str) -> Option<String> {
        if let Some(known) = self.names.get(id) {
            return known.clone();
        }
        let name = self.register(conn, id);
        self.names.insert(id.to_string(), name.clone());
        name
    }

    fn register(&mut self, conn: &Connection, id: &str) -> Option<String> {
        let file = crate::db::files::get_file(conn, id).ok()?;
        let path = PathBuf::from(file.local_path.or(file.source_path)?);
        std::fs::metadata(&path).ok()?;
        let base = file
            .original_filename
            .as_deref()
            .and_then(crate::db::files::sanitize)
            .or_else(|| crate::db::files::sanitize(&file.entity.title))
            .unwrap_or_else(|| "file".into());
        let name = self.unique(&base);
        self.list.push((name.clone(), path));
        Some(name)
    }

    /// `base`, or `base-2.ext` and so on when two Files share a name.
    fn unique(&mut self, base: &str) -> String {
        let path = Path::new(base);
        let stem = path
            .file_stem()
            .map_or(base.to_string(), |s| s.to_string_lossy().into_owned());
        let extension = path
            .extension()
            .map(|e| format!(".{}", e.to_string_lossy()))
            .unwrap_or_default();
        let mut name = base.to_string();
        let mut n = 2;
        while !self.taken.insert(name.to_lowercase()) {
            name = format!("{stem}-{n}{extension}");
            n += 1;
        }
        name
    }

    fn left(&mut self, label: &str) {
        let label = if label.trim().is_empty() {
            "a file"
        } else {
            label
        };
        if !self.left_as_text.iter().any(|l| l == label) {
            self.left_as_text.push(label.to_string());
        }
    }
}

fn attr(text: &str) -> String {
    anki_html::escape(text).replace('"', "&quot;")
}

/// A block that shows a File, as the HTML of an Anki field.
fn media_html(conn: &Connection, block: &BlockJson, media: &mut ExportMedia) -> String {
    let content = block.content.trim();
    let kind = block.block_type.as_str();
    if is_web(content) {
        return match kind {
            "image" => format!("<div><img src=\"{}\"></div>", attr(content)),
            _ => format!("<div><a href=\"{0}\">{0}</a></div>", attr(content)),
        };
    }
    let Some(found) = FILE_MENTION.captures(content) else {
        return format!("<div>{}</div>", anki_html::inline_html(content));
    };
    let label = &found[1];
    if kind == "file" {
        // A file that is not a picture or a sound has no place on a card.
        return format!("<div>{}</div>", anki_html::escape(label));
    }
    match media.name_for(conn, &found[2]) {
        Some(name) if kind == "image" => format!("<div><img src=\"{}\"></div>", attr(&name)),
        Some(name) => format!("<div>[sound:{name}]</div>"),
        None => {
            media.left(label);
            format!("<div>{}</div>", anki_html::escape(label))
        }
    }
}

fn list_html(tag: &str, content: &str) -> String {
    let items: String = content
        .lines()
        .filter(|l| !l.trim().is_empty())
        .map(|l| format!("<li>{}</li>", anki_html::inline_html(l.trim())))
        .collect();
    format!("<{tag}>{items}</{tag}>")
}

fn block_html(conn: &Connection, block: &BlockJson, media: &mut ExportMedia) -> String {
    let content = &block.content;
    match block.block_type.as_str() {
        "image" | "video" | "audio" | "file" => media_html(conn, block, media),
        "bulleted_list" => list_html("ul", content),
        "numbered_list" => list_html("ol", content),
        "code" => format!("<pre><code>{}</code></pre>", anki_html::escape(content)),
        "quote" => format!(
            "<blockquote>{}</blockquote>",
            anki_html::inline_html(content)
        ),
        "equation" | "math" => format!("<div>\\[{}\\]</div>", anki_html::escape(content)),
        "divider" => "<hr>".into(),
        t if t.starts_with("heading") => {
            let level = t[7..].parse::<u8>().unwrap_or(2).clamp(1, 6);
            format!("<h{level}>{}</h{level}>", anki_html::inline_html(content))
        }
        _ if content.trim().is_empty() => String::new(),
        _ => format!("<div>{}</div>", anki_html::inline_html(content)),
    }
}

/// A side of a card as the HTML of an Anki field.
fn face_html(
    conn: &Connection,
    text: &str,
    blocks: Option<&[BlockJson]>,
    media: &mut ExportMedia,
) -> String {
    match blocks {
        Some(blocks) => blocks.iter().map(|b| block_html(conn, b, media)).collect(),
        None => anki_html::inline_html(text),
    }
}

/// The text of a field with no HTML, which Anki sorts and checks duplicates by.
fn plain(html: &str) -> String {
    static TAG: std::sync::LazyLock<regex::Regex> =
        std::sync::LazyLock::new(|| crate::error::literal_regex(r"<[^>]*>"));
    anki_html::decode_entities(&TAG.replace_all(html, ""))
}

/// Anki's checksum of a note's first field: the first four bytes of the SHA-1 of its text.
fn checksum(first: &str) -> i64 {
    use sha1::{Digest, Sha1};
    let digest = Sha1::digest(plain(first).as_bytes());
    i64::from(u32::from_be_bytes([
        digest[0], digest[1], digest[2], digest[3],
    ]))
}

struct ExportedNote {
    /// What the note is known by, so importing the same card again updates it.
    guid: String,
    front: String,
    back: String,
}

pub(crate) const SCHEMA: &str = "
CREATE TABLE col (id integer primary key, crt integer not null, mod integer not null,
  scm integer not null, ver integer not null, dty integer not null, usn integer not null,
  ls integer not null, conf text not null, models text not null, decks text not null,
  dconf text not null, tags text not null);
CREATE TABLE notes (id integer primary key, guid text not null, mid integer not null,
  mod integer not null, usn integer not null, tags text not null, flds text not null,
  sfld integer not null, csum integer not null, flags integer not null, data text not null);
CREATE TABLE cards (id integer primary key, nid integer not null, did integer not null,
  ord integer not null, mod integer not null, usn integer not null, type integer not null,
  queue integer not null, due integer not null, ivl integer not null, factor integer not null,
  reps integer not null, lapses integer not null, left integer not null, odue integer not null,
  odid integer not null, flags integer not null, data text not null);
CREATE TABLE revlog (id integer primary key, cid integer not null, usn integer not null,
  ease integer not null, ivl integer not null, lastIvl integer not null, factor integer not null,
  time integer not null, type integer not null);
CREATE TABLE graves (usn integer not null, oid integer not null, type integer not null);
CREATE INDEX ix_notes_usn on notes (usn);
CREATE INDEX ix_cards_usn on cards (usn);
CREATE INDEX ix_revlog_usn on revlog (usn);
CREATE INDEX ix_cards_nid on cards (nid);
CREATE INDEX ix_cards_sched on cards (did, queue, due);
CREATE INDEX ix_revlog_cid on revlog (cid);
CREATE INDEX ix_notes_csum on notes (csum);
";

/// The id of Nookly's note type. Fixed, so decks exported at different times share one type
/// in a person's Anki instead of adding a new one each time.
const MODEL_ID: i64 = 1_733_270_400_001;

fn deck_json(id: i64, name: &str, now: i64) -> Value {
    json!({
        "id": id, "name": name, "mod": now, "usn": -1, "desc": "", "dyn": 0, "conf": 1,
        "collapsed": false, "browserCollapsed": false, "extendNew": 0, "extendRev": 50,
        "lrnToday": [0, 0], "newToday": [0, 0], "revToday": [0, 0], "timeToday": [0, 0],
    })
}

fn model_json(deck_id: i64, now: i64) -> Value {
    let field = |name: &str, ord: i64| {
        json!({
            "name": name, "ord": ord, "sticky": false, "rtl": false, "font": "Arial",
            "size": 20, "media": [],
        })
    };
    json!({ MODEL_ID.to_string(): {
        "id": MODEL_ID, "name": "Nookly Basic", "type": 0, "mod": now, "usn": -1, "sortf": 0,
        "did": deck_id, "tags": [], "vers": [], "latexsvg": false,
        "css": ".card {\n  font-family: arial;\n  font-size: 20px;\n  text-align: center;\n  color: black;\n  background-color: white;\n}\n",
        "latexPre": "\\documentclass[12pt]{article}\n\\special{papersize=3in,5in}\n\\usepackage[utf8]{inputenc}\n\\usepackage{amssymb,amsmath}\n\\pagestyle{empty}\n\\setlength{\\parindent}{0in}\n\\begin{document}\n",
        "latexPost": "\\end{document}",
        "req": [[0, "all", [0]]],
        "flds": [field("Front", 0), field("Back", 1)],
        "tmpls": [{
            "name": "Card 1", "ord": 0, "did": null, "bfont": "", "bsize": 0, "bqfmt": "",
            "bafmt": "", "qfmt": "{{Front}}",
            "afmt": "{{FrontSide}}\n\n<hr id=answer>\n\n{{Back}}",
        }],
    }})
}

fn config_json() -> Value {
    json!({
        "activeDecks": [1], "curDeck": 1, "newSpread": 0, "collapseTime": 1200, "timeLim": 0,
        "estTimes": true, "dueCounts": true, "curModel": MODEL_ID.to_string(), "nextPos": 1,
        "sortType": "noteFld", "sortBackwards": false, "addToCur": true,
    })
}

fn deck_config_json() -> Value {
    json!({ "1": {
        "id": 1, "mod": 0, "name": "Default", "usn": 0, "maxTaken": 60, "autoplay": true,
        "timer": 0, "replayq": true, "dyn": false,
        "new": { "bury": false, "delays": [1, 10], "initFactor": 2500, "ints": [1, 4, 7], "order": 1, "perDay": 20 },
        "rev": { "bury": false, "ease4": 1.3, "ivlFct": 1, "maxIvl": 36500, "perDay": 200, "hardFactor": 1.2 },
        "lapse": { "delays": [10], "leechAction": 1, "leechFails": 8, "minInt": 1, "mult": 0 },
    }})
}

/// The collection of a package with `notes` in a deck called `title`, as the bytes of the
/// SQLite database.
fn build_collection(title: &str, notes: &[ExportedNote]) -> AppResult<Vec<u8>> {
    let scratch = Scratch::new("export.sqlite");
    let db = Connection::open(&scratch.0)?;
    db.execute_batch(SCHEMA)?;
    let now_ms = chrono::Utc::now().timestamp_millis();
    let now = now_ms / 1000;
    // Anki ids are millisecond timestamps, so the notes count up from one.
    let deck_id = now_ms;
    let decks = json!({ "1": deck_json(1, "Default", now), deck_id.to_string(): deck_json(deck_id, title, now) });
    db.execute(
        "INSERT INTO col VALUES (1, ?1, ?2, ?3, 11, 0, 0, 0, ?4, ?5, ?6, ?7, '{}')",
        rusqlite::params![
            now,
            now_ms,
            now_ms,
            config_json().to_string(),
            model_json(deck_id, now).to_string(),
            decks.to_string(),
            deck_config_json().to_string(),
        ],
    )?;
    for (index, note) in (0i64..).zip(notes) {
        let id = now_ms + index + 1;
        let first = if note.front.trim().is_empty() {
            "(empty)"
        } else {
            &note.front
        };
        let fields = format!("{first}\u{1f}{}", note.back);
        db.execute(
            "INSERT INTO notes VALUES (?1, ?2, ?3, ?4, -1, ' ', ?5, ?6, ?7, 0, '')",
            rusqlite::params![
                id,
                note.guid,
                MODEL_ID,
                now,
                fields,
                plain(first),
                checksum(first)
            ],
        )?;
        db.execute(
            "INSERT INTO cards VALUES (?1, ?1, ?2, 0, ?3, -1, 0, 0, ?4, 0, 0, 0, 0, 0, 0, 0, 0, '')",
            rusqlite::params![id, deck_id, now, index + 1],
        )?;
    }
    drop(db);
    std::fs::read(&scratch.0).map_err(io_err)
}

/// Writes the deck as an Anki package at `path`: its cards in order, without the ones in the
/// trash, as notes of a front and a back. Scheduling and review history stay behind, so the
/// cards arrive in Anki as new. Pictures and sounds go in the package. Returns the names of the
/// Files that could not (missing or unreadable), whose blocks became a paragraph with the name.
pub fn export_apkg(conn: &Connection, entity_id: &str, path: &Path) -> AppResult<Vec<String>> {
    let entity = crate::db::entities::get_entity(conn, entity_id)?;
    if entity.entity_type != "index_card_deck" {
        return Err(AppError::InvalidInput(format!(
            "only a deck can be exported as an Anki deck, not a {}",
            entity.entity_type
        )));
    }
    let mut media = ExportMedia::default();
    let mut notes = Vec::new();
    for card in decks::list_cards(conn, entity_id, false)? {
        notes.push(ExportedNote {
            guid: format!("nookly-{}", card.id),
            front: face_html(conn, &card.front, card.front_blocks.as_deref(), &mut media),
            back: face_html(conn, &card.back, card.back_blocks.as_deref(), &mut media),
        });
    }
    let title = if entity.title.trim().is_empty() {
        "Untitled"
    } else {
        entity.title.trim()
    };
    let collection = build_collection(title, &notes)?;
    // Written next to its destination and moved over it, so a failure never leaves half a file.
    let mut partial = path.as_os_str().to_owned();
    partial.push(".part");
    let partial = PathBuf::from(partial);
    let written = write_package(&partial, &collection, &media);
    if let Err(e) = written.and_then(|()| std::fs::rename(&partial, path).map_err(io_err)) {
        let _ = std::fs::remove_file(&partial);
        return Err(e);
    }
    Ok(media.left_as_text)
}

fn write_package(path: &Path, collection: &[u8], media: &ExportMedia) -> AppResult<()> {
    let options = |method| {
        SimpleFileOptions::default()
            .compression_method(method)
            .large_file(true)
    };
    let mut zip = ZipWriter::new(File::create(path).map_err(io_err)?);
    zip.start_file("collection.anki2", options(CompressionMethod::Deflated))
        .map_err(io_err)?;
    zip.write_all(collection).map_err(io_err)?;
    let list: serde_json::Map<String, Value> = media
        .list
        .iter()
        .enumerate()
        .map(|(index, (name, _))| (index.to_string(), Value::String(name.clone())))
        .collect();
    zip.start_file("media", options(CompressionMethod::Deflated))
        .map_err(io_err)?;
    zip.write_all(Value::Object(list).to_string().as_bytes())
        .map_err(io_err)?;
    for (index, (name, source)) in media.list.iter().enumerate() {
        // Pictures and sounds are compressed already.
        zip.start_file(index.to_string(), options(CompressionMethod::Stored))
            .map_err(io_err)?;
        let mut file = File::open(source).map_err(|e| io_err(format!("{name}: {e}")))?;
        io::copy(&mut file, &mut zip).map_err(io_err)?;
    }
    zip.finish().map_err(io_err)?.sync_all().map_err(io_err)
}

inventory::submit! {
    ArchiveDef {
        entity_type: "index_card_deck",
        extension: EXTENSION,
        noun: "Anki deck",
        export: export_apkg,
        preview: preview_apkg,
        import: import_apkg,
    }
}
