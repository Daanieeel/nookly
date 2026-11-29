//! Which text a File's search uses, and which Files this device still has to read.

use super::*;
use crate::db::files;

struct Setup {
    conn: Connection,
    space: String,
    dir: PathBuf,
}

impl Drop for Setup {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.dir);
    }
}

/// A database as the app uses it: nothing is read when a File is added.
fn setup() -> Setup {
    let conn = crate::db::test_conn();
    files::read_in_background(&conn).unwrap();
    let space = crate::db::test_space(&conn, "Work").id;
    let dir = std::env::temp_dir().join(format!("nookly-texts-{}", crate::db::new_id()));
    std::fs::create_dir_all(&dir).unwrap();
    Setup { conn, space, dir }
}

impl Setup {
    fn add(&self, name: &str, contents: &[u8]) -> Job {
        let source = self.dir.join(name);
        std::fs::write(&source, contents).unwrap();
        let file = files::import_file(
            &self.conn,
            &self.dir.join("store"),
            self.space.clone(),
            &source,
        )
        .unwrap();
        Job {
            entity_id: file.entity.id,
            path: file.local_path.unwrap(),
        }
    }

    fn state(&self, job: &Job) -> (Option<TextState>, Option<String>) {
        let file = files::get_file(&self.conn, &job.entity_id).unwrap();
        (file.text_state, file.text_error)
    }

    fn content(&self, job: &Job) -> String {
        files::content(&self.conn, &job.entity_id).unwrap()
    }

    fn save(&self, job: &Job, platform: &str, source: &str, engine: i64, text: Option<&str>) {
        save_result(&self.conn, &job.entity_id, platform, source, engine, text).unwrap();
    }

    fn found(&self, job: &Job) -> Vec<TextResult> {
        results(&self.conn, &job.entity_id).unwrap()
    }

    fn pending(&self) -> Vec<String> {
        pending(&self.conn)
            .unwrap()
            .into_iter()
            .map(|job| job.entity_id)
            .collect()
    }
}

/// Answers each read with the next outcome.
struct Answers(Vec<Outcome>, usize);

impl Answers {
    fn new(outcomes: Vec<Outcome>) -> Self {
        Self(outcomes, 0)
    }
}

impl FileReader for Answers {
    fn read(&mut self, _path: &Path) -> Outcome {
        self.1 += 1;
        self.0.remove(0)
    }
}

fn words(text: &str) -> Outcome {
    Outcome::Text { text: text.into() }
}

fn source_of(job: &Job) -> String {
    hash_file(Path::new(&job.path)).unwrap()
}

#[test]
fn a_new_file_waits_until_it_is_read() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF one");
    assert_eq!(s.state(&job), (Some(TextState::Waiting), None));
    assert_eq!(s.pending(), vec![job.entity_id.clone()]);

    let reading = begin(&s.conn, &job, &source_of(&job)).unwrap().unwrap();
    assert_eq!(s.state(&job), (Some(TextState::Reading), None));
    assert!(s.pending().is_empty(), "someone is reading it");
    finish(&s.conn, &reading, &words("periwinkle")).unwrap();

    assert_eq!(s.state(&job), (Some(TextState::Searchable), None));
    assert_eq!(s.content(&job), "periwinkle");
    assert!(s.pending().is_empty());
    let found = s.found(&job);
    assert_eq!(found.len(), 1);
    assert_eq!(found[0].platform, extract::PLATFORM);
    assert_eq!(found[0].source_blob, source_of(&job));
    let path = found[0].path.as_deref().unwrap();
    assert_eq!(read_text(Path::new(path)).as_deref(), Some("periwinkle"));
}

#[test]
fn no_words_is_a_result_of_its_own() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF blank");
    assert!(!read_now(&s.conn, &job, &mut Answers::new(vec![Outcome::Empty])).unwrap());
    assert_eq!(s.state(&job), (Some(TextState::NoText), None));
    assert_eq!(s.found(&job)[0].status, STATUS_EMPTY);
    assert!(s.pending().is_empty());
}

#[test]
fn nothing_to_read_has_no_state() {
    let s = setup();
    let job = s.add("clip.mp4", &[0, 0, 0, 24, 0, 1]);
    let mut reader = Answers::new(vec![]);
    read_now(&s.conn, &job, &mut reader).unwrap();
    assert_eq!(reader.1, 0);
    assert_eq!(s.state(&job), (None, None));
    assert!(s.pending().is_empty());
    assert!(s.found(&job).is_empty());
}

#[test]
fn a_lasting_failure_is_not_tried_again() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF locked");
    let mut reader = Answers::new(vec![Outcome::failed(FailReason::Locked)]);
    read_now(&s.conn, &job, &mut reader).unwrap();
    assert_eq!(
        s.state(&job),
        (Some(TextState::Locked), Some("locked".into()))
    );
    assert!(s.pending().is_empty());
    assert!(s.found(&job).is_empty(), "failures stay on this device");
}

#[test]
fn a_password_makes_a_locked_file_searchable() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF locked");
    let locked = Outcome::failed(FailReason::Locked);
    read_now(&s.conn, &job, &mut Answers::new(vec![locked])).unwrap();

    let source = source_of(&job);
    let reading = begin_unlock(&s.conn, &job, &source).unwrap().unwrap();
    assert_eq!(s.state(&job), (Some(TextState::Reading), None));
    assert!(s.pending().is_empty(), "only the password can read it");
    finish(&s.conn, &reading, &words("periwinkle")).unwrap();

    assert_eq!(s.state(&job), (Some(TextState::Searchable), None));
    assert_eq!(s.content(&job), "periwinkle");
    assert_eq!(s.found(&job).len(), 1);
    assert!(
        begin_unlock(&s.conn, &job, &source).unwrap().is_none(),
        "opening it again reads nothing"
    );
}

#[test]
fn text_read_with_a_password_stays_when_a_later_read_finds_the_file_locked() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF locked");
    let older = extract::ENGINE_VERSION - 1;
    s.save(
        &job,
        extract::PLATFORM,
        &source_of(&job),
        older,
        Some("periwinkle"),
    );
    refresh_search(&s.conn, &job.entity_id).unwrap();

    let locked = Outcome::failed(FailReason::Locked);
    read_now(&s.conn, &job, &mut Answers::new(vec![locked])).unwrap();

    assert_eq!(s.state(&job), (Some(TextState::Searchable), None));
    assert_eq!(s.content(&job), "periwinkle");
}

#[test]
fn a_passing_failure_is_tried_three_times() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF slow");
    let timeout = Outcome::failed(FailReason::Timeout);
    let mut reader = Answers::new(vec![timeout.clone(), timeout.clone(), timeout]);
    for _ in 0..2 {
        read_now(&s.conn, &job, &mut reader).unwrap();
        assert_eq!(s.state(&job), (Some(TextState::Waiting), None));
        assert_eq!(s.pending(), vec![job.entity_id.clone()]);
    }
    read_now(&s.conn, &job, &mut reader).unwrap();
    assert_eq!(
        s.state(&job),
        (Some(TextState::Failed), Some("timeout".into()))
    );
    assert!(s.pending().is_empty());
    assert_eq!(reader.1, 3);
}

#[test]
fn a_file_that_keeps_ending_the_app_is_given_up() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF bomb");
    for _ in 0..MAX_ATTEMPTS {
        assert!(begin(&s.conn, &job, &source_of(&job)).unwrap().is_some());
        // The app ends here, and starts again.
        requeue_interrupted(&s.conn).unwrap();
    }
    assert!(begin(&s.conn, &job, &source_of(&job)).unwrap().is_none());
    assert_eq!(
        s.state(&job),
        (Some(TextState::Failed), Some("crashed".into()))
    );
}

#[test]
fn try_again_reads_a_failed_file_once_more() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF later");
    let mut reader = Answers::new(vec![Outcome::failed(FailReason::Damaged), words("fixed")]);
    read_now(&s.conn, &job, &mut reader).unwrap();

    request(&s.conn, &job).unwrap();
    assert_eq!(s.state(&job), (Some(TextState::Waiting), None));
    assert!(read_now(&s.conn, &job, &mut reader).unwrap());
    assert_eq!(s.content(&job), "fixed");
}

#[test]
fn asked_for_files_go_first_then_the_newest() {
    let s = setup();
    let old = s.add("old.pdf", b"%PDF old");
    let middle = s.add("middle.pdf", b"%PDF middle");
    let new = s.add("new.pdf", b"%PDF new");
    s.conn
        .execute(
            "UPDATE entities SET created_at = CASE id WHEN ?1 THEN '2026-01-01' \
             WHEN ?2 THEN '2026-02-01' ELSE '2026-03-01' END",
            params![old.entity_id, middle.entity_id],
        )
        .unwrap();
    assert_eq!(
        s.pending(),
        vec![
            new.entity_id.clone(),
            middle.entity_id.clone(),
            old.entity_id.clone()
        ]
    );
    request(&s.conn, &old).unwrap();
    assert_eq!(s.pending()[0], old.entity_id);
}

#[test]
fn a_better_reader_reads_again() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF again");
    read_now(
        &s.conn,
        &job,
        &mut Answers::new(vec![Outcome::failed(FailReason::Damaged)]),
    )
    .unwrap();
    s.conn
        .execute("UPDATE file_reads SET engine_version = 0", [])
        .unwrap();
    assert_eq!(s.pending(), vec![job.entity_id.clone()]);
}

#[test]
fn only_the_mac_reads_what_another_kind_of_device_already_read() {
    let found = |platform: &str, engine| TextResult {
        platform: platform.into(),
        source_blob: "a".into(),
        status: STATUS_TEXT.into(),
        engine_version: engine,
        path: None,
    };
    let current = extract::ENGINE_VERSION;
    assert!(!is_satisfied(&[found("ios", current)], "macos", "a"));
    assert!(is_satisfied(&[found("macos", current)], "macos", "a"));
    assert!(is_satisfied(&[found("macos", current)], "ios", "a"));
    assert!(is_satisfied(&[found("ios", current)], "other", "a"));
    assert!(
        !is_satisfied(&[found("macos", current - 1)], "macos", "a"),
        "its own older result"
    );
    assert!(
        !is_satisfied(&[found("macos", current)], "ios", "b"),
        "other contents"
    );
}

#[test]
fn a_result_from_elsewhere_saves_the_reading() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF theirs");
    s.save(
        &job,
        extract::PLATFORM,
        &source_of(&job),
        extract::ENGINE_VERSION,
        Some("from another computer"),
    );
    let mut reader = Answers::new(vec![]);
    assert!(read_now(&s.conn, &job, &mut reader).unwrap());
    assert_eq!(reader.1, 0);
    assert_eq!(s.content(&job), "from another computer");
}

#[test]
fn search_uses_the_best_result_of_the_current_contents() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF best");
    let source = source_of(&job);
    let pick = || {
        refresh_search(&s.conn, &job.entity_id).unwrap();
        s.content(&job)
    };
    s.conn
        .execute(
            "UPDATE files SET blob = ?1 WHERE entity_id = ?2",
            params![source, job.entity_id],
        )
        .unwrap();
    s.save(&job, "other", &source, 1, Some("windows"));
    assert_eq!(pick(), "windows");
    s.save(&job, "ios", &source, 1, Some("phone"));
    assert_eq!(pick(), "phone");
    s.save(&job, "macos", &source, 1, None);
    assert_eq!(pick(), "phone", "words beat none");
    s.save(&job, "macos", &source, 2, Some("mac"));
    assert_eq!(pick(), "mac");
    s.save(&job, "macos", "other contents", 9, Some("stale"));
    assert_eq!(pick(), "phone");
}

#[test]
fn search_text_is_never_removed_by_a_result_without_text() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF keep");
    crate::db::search::index_entity_content(&s.conn, &job.entity_id, "kept words").unwrap();
    s.save(&job, extract::PLATFORM, &source_of(&job), 1, None);
    assert!(!refresh_search(&s.conn, &job.entity_id).unwrap());
    assert_eq!(s.content(&job), "kept words");
}

#[test]
fn a_result_is_not_made_worse() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF worse");
    s.save(&job, "macos", "a", 2, Some("good"));
    s.save(&job, "macos", "a", 1, Some("older reader"));
    s.save(&job, "macos", "a", 3, None);
    let found = s.found(&job);
    assert_eq!(found[0].engine_version, 2);
    let path = found[0].path.as_deref().unwrap();
    assert_eq!(read_text(Path::new(path)).as_deref(), Some("good"));
    // New contents are another matter.
    s.save(&job, "macos", "b", 1, None);
    assert_eq!(s.found(&job)[0].status, STATUS_EMPTY);
}

#[test]
fn the_same_text_is_not_sent_again() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF same");
    let blob = || {
        s.conn
            .query_row("SELECT blob FROM file_texts", [], |row| {
                row.get::<_, Option<String>>(0)
            })
            .unwrap()
    };
    s.save(&job, "macos", "a", 1, Some("words"));
    s.conn
        .execute("UPDATE file_texts SET blob = 'sent'", [])
        .unwrap();
    s.save(&job, "macos", "a", 2, Some("words"));
    assert_eq!(blob().as_deref(), Some("sent"));
    s.save(&job, "macos", "a", 3, Some("more words"));
    assert_eq!(blob(), None);
}

#[test]
fn a_file_replaced_while_it_is_read_keeps_nothing_of_the_old_contents() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF before");
    let reading = begin(&s.conn, &job, &source_of(&job)).unwrap().unwrap();
    let newer = s.dir.join("b.pdf");
    std::fs::write(&newer, b"%PDF after").unwrap();
    files::replace_file(&s.conn, &s.dir.join("store"), &job.entity_id, &newer).unwrap();

    finish(&s.conn, &reading, &words("old words")).unwrap();

    assert_eq!(s.content(&job), "");
    assert_eq!(s.state(&job), (Some(TextState::Waiting), None));
    assert_eq!(s.pending(), vec![job.entity_id.clone()]);
}

#[test]
fn text_on_its_way_from_another_device_is_waited_for() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF coming");
    let source = source_of(&job);
    s.conn
        .execute(
            "INSERT INTO file_texts \
             (id, entity_id, platform, source_blob, status, engine_version, blob, updated_at) \
             VALUES (?1, ?2, ?3, ?4, 'text', 1, 'abc', '2026-01-01')",
            params!["r", job.entity_id, extract::PLATFORM, source],
        )
        .unwrap();
    assert!(!read_now(&s.conn, &job, &mut Answers::new(vec![])).unwrap());
    assert_eq!(s.state(&job), (Some(TextState::Waiting), None));

    let downloaded = write_text(&s.dir, "arrived").unwrap();
    attach_synced(&s.conn, "r", &downloaded.to_string_lossy()).unwrap();

    assert_eq!(s.content(&job), "arrived");
    assert_eq!(s.state(&job), (Some(TextState::Searchable), None));
}

#[test]
fn text_from_earlier_versions_becomes_a_result_and_is_read_again() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF legacy");
    crate::db::search::index_entity_content(&s.conn, &job.entity_id, "from before").unwrap();
    assert_eq!(without_result(&s.conn).unwrap(), vec![job.clone()]);

    keep_existing_text(&s.conn, &job, &source_of(&job)).unwrap();

    assert!(without_result(&s.conn).unwrap().is_empty());
    assert_eq!(s.found(&job)[0].engine_version, 0);
    assert_eq!(s.pending(), vec![job.entity_id.clone()]);
    // A new reading that finds nothing keeps the old words.
    read_now(&s.conn, &job, &mut Answers::new(vec![Outcome::Empty])).unwrap();
    assert_eq!(s.content(&job), "from before");
    assert_eq!(s.state(&job), (Some(TextState::Searchable), None));
}

#[test]
fn a_deleted_file_takes_its_results_along() {
    let s = setup();
    let job = s.add("a.pdf", b"%PDF gone");
    read_now(&s.conn, &job, &mut Answers::new(vec![words("gone")])).unwrap();
    crate::db::entities::soft_delete_entity(&s.conn, &job.entity_id).unwrap();
    assert!(s.pending().is_empty());
    crate::db::entities::hard_delete_entity(&s.conn, &job.entity_id).unwrap();
    for table in ["file_texts", "file_reads", "file_search"] {
        let left: i64 = s
            .conn
            .query_row(&format!("SELECT COUNT(*) FROM {table}"), [], |r| r.get(0))
            .unwrap();
        assert_eq!(left, 0, "{table}");
    }
}
