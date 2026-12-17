//! Tests of the Anki package import and export (`db::anki`). The packages the import reads are
//! built here, in both layouts Anki writes, so what is checked is the format and not just the
//! exporter reading its own files.

use super::anki::*;
use super::decks::{create_card, create_deck, list_cards};
use super::page_json::BlockJson;
use super::portable_files::test_images;
use super::{fixture, Fixture};
use crate::error::AppError;
use rusqlite::Connection;
use serde_json::{json, Value};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use zip::write::SimpleFileOptions;

const BASIC: i64 = 1001;
const CLOZE: i64 = 1002;
const ONE_FIELD: i64 = 1003;
/// A note type with its own fields and templates, as a custom Anki note type has.
const TEMPLATED: i64 = 1004;
const DECK: i64 = 2001;
const OTHER_DECK: i64 = 2002;
const DEFAULT_DECK: i64 = 1;

fn scratch() -> PathBuf {
    let dir = std::env::temp_dir().join(format!("nookly-anki-test-{}", crate::db::new_id()));
    std::fs::create_dir_all(&dir).unwrap();
    dir
}

fn count(conn: &Connection, table: &str) -> i64 {
    conn.query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0))
        .unwrap()
}

fn block(block_type: &str, content: &str) -> BlockJson {
    BlockJson {
        block_type: block_type.into(),
        content: content.into(),
        language: None,
        filename: None,
        attrs: Default::default(),
    }
}

/// A note of a test package: its note type, its fields and the deck its card is in.
struct TestNote {
    model: i64,
    fields: Vec<&'static str>,
    deck: i64,
}

/// The fields, and the question and answer templates, of `TEMPLATED`.
const TEMPLATED_FIELDS: [&str; 5] = ["ID", "Frage", "Bild", "Antwort", "Kapitel"];
const TEMPLATED_QUESTION: &str = "<div class=\"kap\">{{Kapitel}} \u{b7} {{ID}}</div>\
    <div class=\"frage\">{{Frage}}</div>{{#Bild}}<div class=\"bild\">{{Bild}}</div>{{/Bild}}";
const TEMPLATED_ANSWER: &str =
    "{{FrontSide}}<hr id=\"answer\"><div class=\"antwort\">{{Antwort}}</div>\
    {{^Bild}}<div>No picture</div>{{/Bild}}";
/// A second template (the reverse card) the import leaves to Anki.
const TEMPLATED_REVERSE: &str = "{{Antwort}}";

fn templated(fields: [&'static str; 5]) -> TestNote {
    TestNote {
        model: TEMPLATED,
        fields: fields.to_vec(),
        deck: DECK,
    }
}

fn basic(front: &'static str, back: &'static str) -> TestNote {
    TestNote {
        model: BASIC,
        fields: vec![front, back],
        deck: DECK,
    }
}

#[derive(Clone, Copy, PartialEq)]
enum Layout {
    /// `collection.anki2` and a JSON list of media.
    Legacy,
    /// `collection.anki21b`, zstd compressed, and a protobuf list of media.
    Newest,
}

fn legacy_collection(db: &Connection, notes: &[TestNote]) {
    db.execute_batch(SCHEMA_FOR_TESTS).unwrap();
    let models = json!({
        BASIC.to_string(): { "name": "Basic", "type": 0 },
        CLOZE.to_string(): { "name": "Cloze", "type": 1 },
        ONE_FIELD.to_string(): { "name": "One", "type": 0 },
        TEMPLATED.to_string(): {
            "name": "ACN", "type": 0,
            "flds": TEMPLATED_FIELDS.iter().enumerate()
                .map(|(ord, name)| json!({ "name": name, "ord": ord }))
                .collect::<Vec<_>>(),
            // Listed out of order: the template with `ord` 0 is the first.
            "tmpls": [
                { "name": "Reverse", "ord": 1, "qfmt": TEMPLATED_REVERSE, "afmt": "{{FrontSide}}" },
                { "name": "Main", "ord": 0, "qfmt": TEMPLATED_QUESTION, "afmt": TEMPLATED_ANSWER },
            ],
        },
    });
    let decks = json!({
        DEFAULT_DECK.to_string(): { "name": "Default" },
        DECK.to_string(): { "name": "Biology::Cells" },
        OTHER_DECK.to_string(): { "name": "Chemistry" },
    });
    db.execute(
        "INSERT INTO col VALUES (1, 0, 0, 0, 11, 0, 0, 0, '{}', ?1, ?2, '{}', '{}')",
        [models.to_string(), decks.to_string()],
    )
    .unwrap();
    insert_notes(db, notes);
}

fn newest_collection(db: &Connection, notes: &[TestNote]) {
    db.execute_batch(SCHEMA_FOR_TESTS).unwrap();
    db.execute_batch(
        "CREATE TABLE notetypes (id integer primary key, name text not null, mtime_secs integer not null,
           usn integer not null, config blob not null);
         CREATE TABLE decks (id integer primary key, name text not null);",
    )
    .unwrap();
    // The kind of a note type is the first field of its config: 1 is cloze.
    for (id, name, config) in [
        (BASIC, "Basic", vec![0x10u8, 0x02]),
        (CLOZE, "Cloze", vec![0x08, 0x01]),
        (ONE_FIELD, "One", vec![]),
        (TEMPLATED, "ACN", vec![]),
    ] {
        db.execute(
            "INSERT INTO notetypes VALUES (?1, ?2, 0, 0, ?3)",
            rusqlite::params![id, name, config],
        )
        .unwrap();
    }
    db.execute_batch(
        "CREATE TABLE fields (ntid integer not null, ord integer not null, name text not null,
           config blob not null);
         CREATE TABLE templates (ntid integer not null, ord integer not null, name text not null,
           mtime_secs integer not null, usn integer not null, config blob not null);",
    )
    .unwrap();
    for (ord, name) in TEMPLATED_FIELDS.iter().enumerate() {
        db.execute(
            "INSERT INTO fields VALUES (?1, ?2, ?3, x'')",
            rusqlite::params![TEMPLATED, ord as i64, name],
        )
        .unwrap();
    }
    // A template's config holds its question (field 1) and its answer (field 2).
    for (ord, name, question, answer) in [
        (1i64, "Reverse", TEMPLATED_REVERSE, "{{FrontSide}}"),
        (0, "Main", TEMPLATED_QUESTION, TEMPLATED_ANSWER),
    ] {
        let mut config = proto_string(1, question);
        config.extend(proto_string(2, answer));
        db.execute(
            "INSERT INTO templates VALUES (?1, ?2, ?3, 0, 0, ?4)",
            rusqlite::params![TEMPLATED, ord, name, config],
        )
        .unwrap();
    }
    for (id, name) in [
        (DEFAULT_DECK, "Default"),
        (DECK, "Biology\u{1f}Cells"),
        (OTHER_DECK, "Chemistry"),
    ] {
        db.execute(
            "INSERT INTO decks VALUES (?1, ?2)",
            rusqlite::params![id, name],
        )
        .unwrap();
    }
    // The newest layout keeps no models in the `col` row.
    db.execute(
        "INSERT INTO col VALUES (1, 0, 0, 0, 18, 0, 0, 0, '', '', '', '', '')",
        [],
    )
    .unwrap();
    insert_notes(db, notes);
}

fn insert_notes(db: &Connection, notes: &[TestNote]) {
    for (index, note) in (1i64..).zip(notes) {
        db.execute(
            "INSERT INTO notes VALUES (?1, ?2, ?3, 0, -1, '', ?4, '', 0, 0, '')",
            rusqlite::params![
                index,
                format!("g{index}"),
                note.model,
                note.fields.join("\u{1f}")
            ],
        )
        .unwrap();
        db.execute(
            "INSERT INTO cards VALUES (?1, ?1, ?2, 0, 0, -1, 0, 0, ?1, 0, 0, 0, 0, 0, 0, 0, 0, '')",
            rusqlite::params![index, note.deck],
        )
        .unwrap();
    }
}

/// The tables both layouts have, as `db::anki::SCHEMA` makes them.
const SCHEMA_FOR_TESTS: &str = super::anki::SCHEMA;

/// A string field of a protobuf message.
fn proto_string(field: u8, text: &str) -> Vec<u8> {
    let mut out = vec![field << 3 | 2];
    let mut len = text.len();
    while len >= 0x80 {
        out.push((len & 0x7f) as u8 | 0x80);
        len >>= 7;
    }
    out.push(len as u8);
    out.extend(text.as_bytes());
    out
}

/// One entry of the protobuf list of media: its name.
fn proto_media(names: &[&str]) -> Vec<u8> {
    let mut list = Vec::new();
    for name in names {
        let mut entry = vec![0x0a, name.len() as u8];
        entry.extend(name.as_bytes());
        // A size and a checksum the import ignores.
        entry.extend([0x10, 0x01, 0x1a, 0x01, 0x00]);
        list.extend([0x0a, entry.len() as u8]);
        list.extend(entry);
    }
    list
}

/// A package at `dir/name` holding `notes` and the media `(name, bytes)`.
fn package(dir: &Path, layout: Layout, notes: &[TestNote], media: &[(&str, &[u8])]) -> PathBuf {
    let db_path = dir.join(format!("{}.sqlite", crate::db::new_id()));
    {
        let db = Connection::open(&db_path).unwrap();
        match layout {
            Layout::Legacy => legacy_collection(&db, notes),
            Layout::Newest => newest_collection(&db, notes),
        }
    }
    let collection = std::fs::read(&db_path).unwrap();
    std::fs::remove_file(&db_path).unwrap();
    let path = dir.join(format!("{}.apkg", crate::db::new_id()));
    let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
    let options = SimpleFileOptions::default();
    let squash = |bytes: &[u8]| match layout {
        Layout::Legacy => bytes.to_vec(),
        Layout::Newest => zstd::stream::encode_all(bytes, 0).unwrap(),
    };
    let (collection_name, media_list) = match layout {
        Layout::Legacy => (
            "collection.anki2",
            Value::Object(
                media
                    .iter()
                    .enumerate()
                    .map(|(i, (name, _))| (i.to_string(), json!(name)))
                    .collect(),
            )
            .to_string()
            .into_bytes(),
        ),
        Layout::Newest => (
            "collection.anki21b",
            proto_media(&media.iter().map(|(n, _)| *n).collect::<Vec<_>>()),
        ),
    };
    zip.start_file(collection_name, options).unwrap();
    zip.write_all(&squash(&collection)).unwrap();
    zip.start_file("media", options).unwrap();
    zip.write_all(&squash(&media_list)).unwrap();
    for (index, (_, bytes)) in media.iter().enumerate() {
        zip.start_file(index.to_string(), options).unwrap();
        zip.write_all(&squash(bytes)).unwrap();
    }
    zip.finish().unwrap();
    path
}

fn texts(conn: &Connection, deck: &str) -> Vec<(String, String)> {
    list_cards(conn, deck, false)
        .unwrap()
        .into_iter()
        .map(|c| (c.front, c.back))
        .collect()
}

#[test]
fn both_layouts_import_the_front_and_back_of_each_note_as_new_cards() {
    for layout in [Layout::Legacy, Layout::Newest] {
        let fx = fixture();
        let dir = scratch();
        let path = package(
            &dir,
            layout,
            &[
                basic("Capital of France", "<b>Paris</b>"),
                basic("1 &lt; 2<br>and more", "\\(x^2\\)"),
                TestNote {
                    model: BASIC,
                    fields: vec!["Atom", "Smallest unit", "extra field"],
                    deck: OTHER_DECK,
                },
            ],
            &[],
        );
        let deck = import_apkg_into(&fx.conn, &dir.join("files"), &fx.other_space, &path).unwrap();
        assert_eq!(deck.entity_type, "index_card_deck");
        assert_eq!(deck.space_id, fx.other_space);
        // Titled after the first note's deck, at its top level.
        assert_eq!(deck.title, "Biology");
        assert_eq!(
            texts(&fx.conn, &deck.id),
            vec![
                ("Capital of France".into(), "**Paris**".into()),
                ("1 < 2\nand more".into(), "$x^2$".into()),
                ("Atom".into(), "Smallest unit".into()),
            ]
        );
        let cards = list_cards(&fx.conn, &deck.id, false).unwrap();
        assert!(cards
            .iter()
            .all(|c| c.state == "new" && c.reps == 0 && c.last_review_at.is_none()));
    }
}

#[test]
fn a_note_type_with_its_own_templates_imports_what_its_card_shows() {
    // Bug: the first two fields were taken as front and back, so a custom note type whose first
    // field is an id made the id the front and the question the back, and the answer was lost.
    for layout in [Layout::Legacy, Layout::Newest] {
        let fx = fixture();
        let dir = scratch();
        let png = test_images::png();
        let path = package(
            &dir,
            layout,
            &[
                templated([
                    "k1-01",
                    "<p>What is <b>latency</b>?</p>",
                    "",
                    "<p>Delay.</p>",
                    "K1",
                ]),
                templated([
                    "k1-02",
                    "<p>Name the layers.</p>",
                    "<img src=\"layers.png\">",
                    "<ul><li>One</li><li>Two</li></ul>",
                    "K1",
                ]),
                // Nothing the question shows is empty: the note is still a card.
                templated(["", "", "", "Only an answer", ""]),
            ],
            &[("layers.png", &png)],
        );
        let preview = preview_apkg(&path).unwrap();
        assert_eq!(preview.items[0].text, "K1 \u{b7} k1-01");
        let deck = import_apkg_into(&fx.conn, &dir.join("files"), &fx.other_space, &path).unwrap();
        let cards = list_cards(&fx.conn, &deck.id, false).unwrap();
        assert_eq!(cards.len(), 3);

        // The question as the template lays it out, the answer without the question again.
        assert_eq!(cards[0].front, "K1 \u{b7} k1-01\nWhat is **latency**?");
        assert_eq!(cards[0].back, "Delay.\nNo picture");

        let front = cards[1].front_blocks.as_ref().unwrap();
        assert_eq!(front[0].block_type, "paragraph");
        assert_eq!(front[0].content, "K1 \u{b7} k1-02\nName the layers.");
        assert_eq!(front[1].block_type, "image");
        assert!(front[1].content.starts_with("[layers.png](mention:"));
        let back = cards[1].back_blocks.as_ref().unwrap();
        assert_eq!(back[0].block_type, "bulleted_list");
        assert_eq!(back[0].content, "One\nTwo");
        // The `{{^Bild}}` section stays out when there is a picture.
        assert_eq!(back.len(), 1);

        assert_eq!(cards[2].back, "Only an answer\nNo picture");
    }
}

#[test]
fn what_nookly_cannot_make_a_card_of_is_counted_and_left_out() {
    let fx = fixture();
    let dir = scratch();
    let path = package(
        &dir,
        Layout::Legacy,
        &[
            basic("kept", "yes"),
            TestNote {
                model: CLOZE,
                fields: vec!["The {{c1::heart}} pumps", ""],
                deck: DECK,
            },
            TestNote {
                model: ONE_FIELD,
                fields: vec!["alone"],
                deck: DECK,
            },
            basic("<br>", "&nbsp;"),
        ],
        &[],
    );
    let preview = preview_apkg(&path).unwrap();
    assert_eq!(
        (
            preview.format.as_str(),
            preview.kind.as_str(),
            preview.title.as_str(),
            preview.count,
            preview.count_label.as_str()
        ),
        ("apkg", "deck", "Biology", 1, "card")
    );
    assert!(preview
        .facts
        .iter()
        .any(|f| f.contains("no review history")));
    assert!(preview
        .facts
        .iter()
        .any(|f| f == "1 cloze note is not imported"));
    assert!(preview
        .facts
        .iter()
        .any(|f| f == "2 empty notes are not imported"));
    let deck = import_apkg_into(&fx.conn, &dir.join("files"), &fx.space, &path).unwrap();
    assert_eq!(
        texts(&fx.conn, &deck.id),
        vec![("kept".into(), "yes".into())]
    );

    // Nothing to import says why, and creates nothing.
    let only_cloze = package(
        &dir,
        Layout::Newest,
        &[TestNote {
            model: CLOZE,
            fields: vec!["{{c1::a}}", ""],
            deck: DECK,
        }],
        &[],
    );
    let entities = count(&fx.conn, "entities");
    for result in [
        preview_apkg(&only_cloze).map(|_| ()),
        import_apkg_into(&fx.conn, &dir.join("files"), &fx.space, &only_cloze).map(|_| ()),
    ] {
        let err = result.unwrap_err();
        assert!(matches!(err, AppError::InvalidInput(_)));
        assert!(err.to_string().contains("1 cloze note"), "{err}");
    }
    assert_eq!(count(&fx.conn, "entities"), entities);
}

#[test]
fn pictures_and_sounds_come_along_as_new_files_in_the_chosen_space() {
    for layout in [Layout::Legacy, Layout::Newest] {
        let fx = fixture();
        let dir = scratch();
        let png = test_images::png();
        let path = package(
            &dir,
            layout,
            &[
                basic("Name this<br><img src=\"cell.png\">", "A <b>cell</b>"),
                basic(
                    "Same picture",
                    "<img src=\"cell.png\"><br>and <img src=\"my%20pic.jpg\">",
                ),
                basic(
                    "[sound:ding.mp3]Listen",
                    "<img src=\"gone.png\"> <img src=\"https://example.com/web.png\">",
                ),
            ],
            &[
                ("cell.png", &png),
                ("my pic.jpg", b"jpeg bytes"),
                ("ding.mp3", b"mp3 bytes"),
            ],
        );
        let preview = preview_apkg(&path).unwrap();
        assert!(
            preview
                .facts
                .iter()
                .any(|f| f == "3 media files arrive as new Files"),
            "{:?}",
            preview.facts
        );
        assert!(
            preview
                .facts
                .iter()
                .any(|f| f.contains("1 picture or sound is missing")),
            "{:?}",
            preview.facts
        );
        assert_eq!(preview.items[0].text, "Name this");

        let files = count(&fx.conn, "files");
        let target = dir.join("files");
        let deck = import_apkg_into(&fx.conn, &target, &fx.other_space, &path).unwrap();
        // One File for each picture however many cards show it.
        assert_eq!(count(&fx.conn, "files"), files + 3);
        let cards = list_cards(&fx.conn, &deck.id, false).unwrap();

        let front = cards[0].front_blocks.as_ref().unwrap();
        assert_eq!(front[0].block_type, "paragraph");
        assert_eq!(front[0].content, "Name this");
        assert_eq!(front[1].block_type, "image");
        let caps = super::portable_files::FILE_MENTION
            .captures(&front[1].content)
            .unwrap();
        assert_eq!(&caps[1], "cell.png");
        let file = crate::db::files::get_file(&fx.conn, &caps[2]).unwrap();
        assert_eq!(file.entity.space_id, fx.other_space);
        test_images::assert_same_image(&png, &std::fs::read(file.local_path.unwrap()).unwrap());
        assert_eq!(cards[0].back, "A **cell**");
        assert!(cards[0].back_blocks.is_none());

        // The second card shows the same File, and a name with a space and a percent sign.
        let second = cards[1].back_blocks.as_ref().unwrap();
        assert!(second[0].content.contains(&caps[2]));
        assert_eq!(second[1].content, "and");
        assert!(
            second[2].content.starts_with("[my pic.jpg](mention:"),
            "{:?}",
            second[2]
        );

        // A sound is an audio block, a missing picture a paragraph with its name and an address
        // on the web stays an address.
        let third_front = cards[2].front_blocks.as_ref().unwrap();
        assert_eq!(third_front[0].block_type, "audio");
        assert!(third_front[0].content.starts_with("[ding.mp3](mention:"));
        assert_eq!(third_front[1].content, "Listen");
        let third_back = cards[2].back_blocks.as_ref().unwrap();
        assert_eq!(
            (
                third_back[0].block_type.as_str(),
                third_back[0].content.as_str()
            ),
            ("paragraph", "gone.png")
        );
        assert_eq!(
            (
                third_back[1].block_type.as_str(),
                third_back[1].content.as_str()
            ),
            ("image", "https://example.com/web.png")
        );
    }
}

#[test]
fn a_failed_import_leaves_nothing_behind() {
    let fx = fixture();
    let dir = scratch();
    let target = dir.join("files");
    // The second picture is in the list of media but not in the package.
    let good = package(
        &dir,
        Layout::Legacy,
        &[
            basic("<img src=\"a.png\">", "ok"),
            basic("<img src=\"b.png\">", "broken"),
        ],
        &[("a.png", b"aaa"), ("b.png", b"bbb")],
    );
    let broken = {
        let path = dir.join("broken.apkg");
        let mut source = zip::ZipArchive::new(std::fs::File::open(&good).unwrap()).unwrap();
        let mut out = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
        for name in ["collection.anki2", "media", "0"] {
            let mut bytes = Vec::new();
            source
                .by_name(name)
                .unwrap()
                .read_to_end(&mut bytes)
                .unwrap();
            out.start_file(name, SimpleFileOptions::default()).unwrap();
            out.write_all(&bytes).unwrap();
        }
        out.finish().unwrap();
        path
    };
    let (entities, cards, files) = (
        count(&fx.conn, "entities"),
        count(&fx.conn, "index_cards"),
        count(&fx.conn, "files"),
    );
    let err = import_apkg_into(&fx.conn, &target, &fx.space, &broken).unwrap_err();
    assert!(err.to_string().contains("not valid"), "{err}");
    assert_eq!(
        (
            count(&fx.conn, "entities"),
            count(&fx.conn, "index_cards"),
            count(&fx.conn, "files")
        ),
        (entities, cards, files)
    );
    // The File of the first picture was written and taken back.
    assert_eq!(std::fs::read_dir(&target).map_or(0, Iterator::count), 0);
}

#[test]
fn a_file_that_is_not_a_package_is_refused_clearly() {
    let fx = fixture();
    let dir = scratch();
    let entities = count(&fx.conn, "entities");
    let text = dir.join("text.apkg");
    std::fs::write(&text, "{ \"format\": \"nookly-deck\" }").unwrap();
    let empty_zip = dir.join("empty.apkg");
    zip::ZipWriter::new(std::fs::File::create(&empty_zip).unwrap())
        .finish()
        .unwrap();
    let no_collection = {
        let path = dir.join("other.apkg");
        let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
        zip.start_file("notes.txt", SimpleFileOptions::default())
            .unwrap();
        zip.write_all(b"hi").unwrap();
        zip.finish().unwrap();
        path
    };
    let garbage_collection = {
        let path = dir.join("garbage.apkg");
        let mut zip = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
        zip.start_file("collection.anki2", SimpleFileOptions::default())
            .unwrap();
        zip.write_all(b"this is not a database at all, not at all")
            .unwrap();
        zip.finish().unwrap();
        path
    };
    for (path, expected) in [
        (&text, "not an Anki deck file"),
        (&empty_zip, "no collection"),
        (&no_collection, "no collection"),
        (&garbage_collection, "not valid"),
        (&dir.join("missing.apkg"), "file error"),
    ] {
        for err in [
            import_apkg_into(&fx.conn, &dir.join("files"), &fx.space, path).unwrap_err(),
            preview_apkg(path).unwrap_err(),
        ] {
            assert!(
                err.to_string().contains(expected),
                "{}: {err}",
                path.display()
            );
        }
    }
    assert_eq!(count(&fx.conn, "entities"), entities);
}

#[test]
fn importing_twice_makes_two_decks_and_changes_nothing_that_exists() {
    let fx = fixture();
    let dir = scratch();
    let path = package(&dir, Layout::Legacy, &[basic("q", "a")], &[]);
    let first = import_apkg_into(&fx.conn, &dir.join("files"), &fx.space, &path).unwrap();
    let second = import_apkg_into(&fx.conn, &dir.join("files"), &fx.space, &path).unwrap();
    assert_ne!(first.id, second.id);
    assert_eq!(texts(&fx.conn, &first.id), texts(&fx.conn, &second.id));
}

#[test]
fn a_deck_with_many_anki_decks_lands_in_one_deck_and_says_so() {
    let fx = fixture();
    let dir = scratch();
    let path = package(
        &dir,
        Layout::Legacy,
        &[
            basic("a", "1"),
            TestNote {
                model: BASIC,
                fields: vec!["b", "2"],
                deck: OTHER_DECK,
            },
        ],
        &[],
    );
    assert!(preview_apkg(&path)
        .unwrap()
        .facts
        .iter()
        .any(|f| f == "Cards of 2 Anki decks arrive in one deck"));
    let deck = import_apkg_into(&fx.conn, &dir.join("files"), &fx.space, &path).unwrap();
    assert_eq!(texts(&fx.conn, &deck.id).len(), 2);

    // The empty Default deck is no title: the file's name is.
    let default_only = package(
        &dir,
        Layout::Legacy,
        &[TestNote {
            model: BASIC,
            fields: vec!["q", "a"],
            deck: DEFAULT_DECK,
        }],
        &[],
    );
    let named = dir.join("My Spanish.apkg");
    std::fs::rename(&default_only, &named).unwrap();
    assert_eq!(preview_apkg(&named).unwrap().title, "My Spanish");
}

// --- export ----------------------------------------------------------------------------

fn stored(fx: &Fixture, dir: &Path, name: &str, bytes: &[u8]) -> crate::db::files::FileEntity {
    crate::db::files::store_file(&fx.conn, dir, fx.space.clone(), name, bytes, None).unwrap()
}

fn mention(file: &crate::db::files::FileEntity) -> String {
    format!("[{}](mention:{})", file.entity.title, file.entity.id)
}

/// The collection and the media of a package written by the export.
fn open_package(path: &Path) -> (Connection, serde_json::Map<String, Value>, PathBuf) {
    let dir = scratch();
    let mut zip = zip::ZipArchive::new(std::fs::File::open(path).unwrap()).unwrap();
    let mut collection = Vec::new();
    zip.by_name("collection.anki2")
        .unwrap()
        .read_to_end(&mut collection)
        .unwrap();
    let db_path = dir.join("collection.anki2");
    std::fs::write(&db_path, collection).unwrap();
    let mut media = String::new();
    zip.by_name("media")
        .unwrap()
        .read_to_string(&mut media)
        .unwrap();
    (
        Connection::open(&db_path).unwrap(),
        serde_json::from_str::<Value>(&media)
            .unwrap()
            .as_object()
            .unwrap()
            .clone(),
        dir,
    )
}

#[test]
fn the_export_is_a_package_anki_opens_with_the_cards_as_new_notes() {
    let fx = fixture();
    let dir = scratch();
    let cell = stored(&fx, &dir, "cell.png", &test_images::png());
    let deck = create_deck(&fx.conn, fx.space.clone(), "Biology & more".into(), None).unwrap();
    create_card(
        &fx.conn,
        deck.id.clone(),
        "What is **hello**?".into(),
        "a $x<y$ with `code` and\na second line".into(),
    )
    .unwrap();
    create_card(
        &fx.conn,
        deck.id.clone(),
        vec![
            block("paragraph", "Name this"),
            block("image", &mention(&cell)),
        ]
        .into(),
        vec![
            block("heading2", "Answer"),
            block("bulleted_list", "one\n**two**"),
            block("code", "a < b"),
        ]
        .into(),
    )
    .unwrap();
    let trashed = create_card(&fx.conn, deck.id.clone(), "gone".into(), "gone".into()).unwrap();
    crate::db::decks::delete_card(&fx.conn, &trashed.id).unwrap();

    let out = dir.join("biology.apkg");
    let left = export_apkg(&fx.conn, &deck.id, &out).unwrap();
    assert!(left.is_empty());
    assert!(!dir.join("biology.apkg.part").exists());

    let (db, media, _keep) = open_package(&out);
    // The shape Anki's own importer checks.
    let (version, models, decks): (i64, String, String) = db
        .query_row("SELECT ver, models, decks FROM col", [], |r| {
            Ok((r.get(0)?, r.get(1)?, r.get(2)?))
        })
        .unwrap();
    assert_eq!(version, 11);
    let models: Value = serde_json::from_str(&models).unwrap();
    let model = models.as_object().unwrap().values().next().unwrap();
    assert_eq!(model["flds"].as_array().unwrap().len(), 2);
    assert_eq!(model["tmpls"][0]["qfmt"], "{{Front}}");
    let decks: Value = serde_json::from_str(&decks).unwrap();
    let names: Vec<&str> = decks
        .as_object()
        .unwrap()
        .values()
        .map(|d| d["name"].as_str().unwrap())
        .collect();
    assert!(
        names.contains(&"Biology & more") && names.contains(&"Default"),
        "{names:?}"
    );
    assert_eq!(count(&db, "notes"), 2, "the trashed card stays behind");
    assert_eq!(count(&db, "cards"), 2);
    assert_eq!(
        db.query_row(
            "SELECT COUNT(*) FROM cards WHERE type = 0 AND queue = 0 AND reps = 0",
            [],
            |r| r.get::<_, i64>(0)
        )
        .unwrap(),
        2,
        "new cards: no scheduling travels"
    );

    let notes: Vec<(String, String, i64, String)> = db
        .prepare("SELECT flds, sfld, csum, guid FROM notes ORDER BY id")
        .unwrap()
        .query_map([], |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)))
        .unwrap()
        .map(Result::unwrap)
        .collect();
    let first: Vec<&str> = notes[0].0.split('\u{1f}').collect();
    assert_eq!(first[0], "What is <b>hello</b>?");
    assert_eq!(
        first[1],
        "a \\(x&lt;y\\) with <code>code</code> and<br>a second line"
    );
    assert_eq!(notes[0].1, "What is hello?");
    assert!(notes[0].3.starts_with("nookly-"));
    // The checksum Anki finds duplicates by: the start of the SHA-1 of the plain text.
    let (_, _, hello_sum, _) = &notes[0];
    assert_eq!(
        *hello_sum,
        i64::from(u32::from_str_radix(&hex_sha1("What is hello?")[..8], 16).unwrap())
    );

    let second: Vec<&str> = notes[1].0.split('\u{1f}').collect();
    assert_eq!(
        second[0],
        "<div>Name this</div><div><img src=\"cell.png\"></div>"
    );
    assert_eq!(
        second[1],
        "<h2>Answer</h2><ul><li>one</li><li><b>two</b></li></ul><pre><code>a &lt; b</code></pre>"
    );
    // The picture is in the package under the name the note uses.
    assert_eq!(media.len(), 1);
    assert_eq!(media["0"], "cell.png");
    let mut zip = zip::ZipArchive::new(std::fs::File::open(&out).unwrap()).unwrap();
    let mut bytes = Vec::new();
    zip.by_name("0").unwrap().read_to_end(&mut bytes).unwrap();
    test_images::assert_same_image(&test_images::png(), &bytes);
}

fn hex_sha1(text: &str) -> String {
    use sha1::{Digest, Sha1};
    Sha1::digest(text.as_bytes())
        .iter()
        .map(|b| format!("{b:02x}"))
        .collect()
}

#[test]
fn a_deck_survives_the_trip_through_anki_s_format() {
    let fx = fixture();
    let dir = scratch();
    let png = test_images::png();
    let cell = stored(&fx, &dir, "cell.png", &png);
    let sound = stored(&fx, &dir, "ding.mp3", b"mp3 bytes");
    let deck = create_deck(&fx.conn, fx.space.clone(), "Round trip".into(), None).unwrap();
    create_card(
        &fx.conn,
        deck.id.clone(),
        "Force".into(),
        "mass $\\times$ acceleration".into(),
    )
    .unwrap();
    create_card(
        &fx.conn,
        deck.id.clone(),
        vec![
            block("paragraph", "Name this"),
            block("image", &mention(&cell)),
            block("audio", &mention(&sound)),
        ]
        .into(),
        vec![
            block("paragraph", "A **cell**"),
            block("numbered_list", "one\ntwo"),
        ]
        .into(),
    )
    .unwrap();
    create_card(
        &fx.conn,
        deck.id.clone(),
        "Same picture".into(),
        vec![block("image", &mention(&cell))].into(),
    )
    .unwrap();

    let out = dir.join("trip.apkg");
    export_apkg(&fx.conn, &deck.id, &out).unwrap();
    let (db, media, _keep) = open_package(&out);
    assert_eq!(media.len(), 2, "once per File however many cards show it");
    drop(db);

    let target = dir.join("imported");
    let files = count(&fx.conn, "files");
    let imported = import_apkg_into(&fx.conn, &target, &fx.other_space, &out).unwrap();
    assert_eq!(imported.title, "Round trip");
    assert_eq!(count(&fx.conn, "files"), files + 2);
    let cards = list_cards(&fx.conn, &imported.id, false).unwrap();
    assert_eq!(
        (cards[0].front.as_str(), cards[0].back.as_str()),
        ("Force", "mass $\\times$ acceleration")
    );
    let front = cards[1].front_blocks.as_ref().unwrap();
    assert_eq!(
        front
            .iter()
            .map(|b| b.block_type.as_str())
            .collect::<Vec<_>>(),
        ["paragraph", "image", "audio"]
    );
    let image_id = &super::portable_files::FILE_MENTION
        .captures(&front[1].content)
        .unwrap()[2];
    let file = crate::db::files::get_file(&fx.conn, image_id).unwrap();
    assert_eq!(file.entity.space_id, fx.other_space);
    test_images::assert_same_image(&png, &std::fs::read(file.local_path.unwrap()).unwrap());
    let back = cards[1].back_blocks.as_ref().unwrap();
    assert_eq!(
        back.iter()
            .map(|b| (b.block_type.as_str(), b.content.as_str()))
            .collect::<Vec<_>>(),
        [("paragraph", "A **cell**"), ("numbered_list", "one\ntwo")]
    );
    // The same picture on a later card is the same new File.
    let again = &cards[2].back_blocks.as_ref().unwrap()[0].content;
    assert!(again.contains(image_id));
    // The original deck is untouched.
    assert_eq!(texts(&fx.conn, &deck.id).len(), 3);
}

#[test]
fn files_that_cannot_travel_are_named_and_files_with_one_name_stay_apart() {
    let fx = fixture();
    let dir = scratch();
    let one = stored(&fx, &dir, "image.png", b"one");
    let two = stored(&fx, &dir, "image.png", b"two");
    let gone = stored(&fx, &dir, "gone.png", b"x");
    std::fs::remove_file(gone.local_path.as_ref().unwrap()).unwrap();
    let deck = create_deck(&fx.conn, fx.space.clone(), "D".into(), None).unwrap();
    create_card(
        &fx.conn,
        deck.id.clone(),
        vec![
            block("image", &mention(&one)),
            block("image", &mention(&two)),
        ]
        .into(),
        vec![
            block("image", &mention(&gone)),
            block("image", "https://example.com/web.png"),
            block("file", "[report.pdf](mention:whatever)"),
            block("image", "/Users/me/holiday.png"),
        ]
        .into(),
    )
    .unwrap();
    let out = dir.join("d.apkg");
    let left = export_apkg(&fx.conn, &deck.id, &out).unwrap();
    assert_eq!(left, vec!["gone.png".to_string()]);
    let (db, media, _keep) = open_package(&out);
    let names: Vec<&str> = media.values().map(|v| v.as_str().unwrap()).collect();
    assert_eq!(names, vec!["image.png", "image-2.png"]);
    let flds: String = db
        .query_row("SELECT flds FROM notes", [], |r| r.get(0))
        .unwrap();
    let back = flds.split('\u{1f}').nth(1).unwrap();
    assert!(back.contains("<div>gone.png</div>"), "{back}");
    assert!(
        back.contains("<img src=\"https://example.com/web.png\">"),
        "{back}"
    );
    assert!(back.contains("<div>report.pdf</div>"), "{back}");
    assert!(back.contains("/Users/me/holiday.png"), "{back}");
}

#[test]
fn only_a_deck_exports_and_nothing_is_written_when_it_cannot() {
    let fx = fixture();
    let dir = scratch();
    let note =
        crate::db::notes::create_page(&fx.conn, fx.space.clone(), "note", "N".into()).unwrap();
    let out = dir.join("n.apkg");
    assert!(matches!(
        export_apkg(&fx.conn, &note.id, &out),
        Err(AppError::InvalidInput(_))
    ));
    assert!(matches!(
        export_apkg(&fx.conn, "missing", &out),
        Err(AppError::NotFound(_))
    ));
    assert!(!out.exists());

    // An empty deck is a package with no notes.
    let deck = create_deck(&fx.conn, fx.space.clone(), "Empty".into(), None).unwrap();
    export_apkg(&fx.conn, &deck.id, &out).unwrap();
    let (db, media, _keep) = open_package(&out);
    assert_eq!((count(&db, "notes"), media.len()), (0, 0));
    // A destination that cannot be written fails and leaves no partial file.
    let blocked = dir.join("no-such-folder").join("d.apkg");
    assert!(export_apkg(&fx.conn, &deck.id, &blocked).is_err());
}

#[test]
fn the_package_format_is_found_by_its_extension() {
    use crate::db::portable::{archive_for_path, archive_for_path_of, archive_for_type};
    for path in ["deck.apkg", "/a/b/Deck.APKG"] {
        assert_eq!(archive_for_path(path).unwrap().extension, "apkg", "{path}");
    }
    for path in ["deck.json", "deck", "deck.apkg.bak"] {
        assert!(archive_for_path(path).is_none(), "{path}");
    }
    assert_eq!(
        archive_for_type("index_card_deck").unwrap().noun,
        "Anki deck"
    );
    assert!(archive_for_type("task").is_none());
    assert!(archive_for_path_of("index_card_deck", "x.apkg")
        .unwrap()
        .is_some());
    assert!(archive_for_path_of("index_card_deck", "x.json")
        .unwrap()
        .is_none());
    let err = archive_for_path_of("task", "x.apkg").err().unwrap();
    assert!(
        err.to_string().contains("not a task") || err.to_string().contains("index_card_deck"),
        "{err}"
    );
    assert!(crate::db::portable::preview_archive("x.txt").is_err());
}
