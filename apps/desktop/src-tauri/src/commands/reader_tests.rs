use super::*;
use crate::extract::Outcome;
use tauri::test::{mock_builder, mock_context, noop_assets};
use tauri::Listener;

struct Fake;

impl FileReader for Fake {
    fn read(&mut self, path: &Path) -> Outcome {
        Outcome::Text {
            text: std::fs::read_to_string(path).unwrap_or_default(),
        }
    }
}

#[test]
fn a_file_added_while_the_app_runs_becomes_searchable_by_itself() {
    let app = mock_builder()
        .manage(DbState(std::sync::Mutex::new(crate::db::test_conn())))
        .build(mock_context(noop_assets()))
        .unwrap();
    let dir = std::env::temp_dir().join(format!("nookly-reader-{}", crate::db::new_id()));
    std::fs::create_dir_all(&dir).unwrap();
    let source = dir.join("notes.txt");
    std::fs::write(&source, "background quokka").unwrap();
    let (told, heard) = std::sync::mpsc::channel();
    app.listen_any(TEXT_CHANGED_EVENT, move |_| {
        told.send(()).ok();
    });
    let space = {
        let state = app.state::<DbState>();
        let conn = state.conn().unwrap();
        files::read_in_background(&conn).unwrap();
        crate::db::test_space(&conn, "Work").id
    };
    start(app.handle(), Fake);

    let store = dir.join("store");
    let file = tauri::async_runtime::block_on(crate::commands::files::blocking_db(
        app.handle(),
        move |conn| files::import_file(conn, &store, space, &source),
    ))
    .unwrap();
    assert!(
        file.needs_reindex,
        "adding a File does not wait for its text"
    );

    let deadline = std::time::Instant::now() + Duration::from_secs(10);
    loop {
        let found = {
            let state = app.state::<DbState>();
            let conn = state.conn().unwrap();
            crate::db::search::search(&conn, "quokka", None).unwrap()
        };
        if found.iter().any(|hit| hit.entity_id == file.entity.id) {
            break;
        }
        assert!(deadline > std::time::Instant::now(), "never read");
        let _ = heard.recv_timeout(Duration::from_millis(100));
    }
    let _ = std::fs::remove_dir_all(dir);
}

/// Opens with the password "secret" only.
struct Locked;

impl FileReader for Locked {
    fn read(&mut self, _path: &Path) -> Outcome {
        Outcome::failed(crate::extract::FailReason::Locked)
    }

    fn read_locked(&mut self, path: &Path, password: &str) -> Outcome {
        match password {
            "secret" => Fake.read(path),
            _ => self.read(path),
        }
    }
}

#[test]
fn the_password_a_file_was_opened_with_makes_it_searchable() {
    let app = mock_builder()
        .manage(DbState(std::sync::Mutex::new(crate::db::test_conn())))
        .build(mock_context(noop_assets()))
        .unwrap();
    let dir = std::env::temp_dir().join(format!("nookly-unlock-{}", crate::db::new_id()));
    std::fs::create_dir_all(&dir).unwrap();
    let source = dir.join("notes.txt");
    std::fs::write(&source, "guarded numbat").unwrap();
    let file = {
        let state = app.state::<DbState>();
        let conn = state.conn().unwrap();
        files::read_in_background(&conn).unwrap();
        let space = crate::db::test_space(&conn, "Work").id;
        files::import_file(&conn, &dir.join("store"), space, &source).unwrap()
    };

    read_with_password(app.handle(), &file.entity.id, "secret", &mut Locked);

    let state = app.state::<DbState>();
    let conn = state.conn().unwrap();
    let found = crate::db::search::search(&conn, "numbat", None).unwrap();
    assert!(found.iter().any(|hit| hit.entity_id == file.entity.id));
    let _ = std::fs::remove_dir_all(dir);
}
