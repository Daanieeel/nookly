//! Reads Files for search on a thread of its own, one at a time. The database is held
//! only to look and to write, never while a file is hashed or read. The reading itself
//! happens in a separate process ([`Worker`](crate::extract::worker::Worker)).

use crate::db::file_texts::{self, Job};
use crate::db::{files, DbState};
use crate::error::AppResult;
use crate::extract::worker::{FileReader, Worker};
use rusqlite::Connection;
use std::path::Path;
use std::sync::mpsc::{Receiver, RecvTimeoutError, Sender};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager, Runtime};

/// Tells the UI, and sync, that where a File is has changed.
pub const TEXT_CHANGED_EVENT: &str = "files:text-changed";

/// How long the reader waits before it looks again by itself: for another try after a
/// failure that may pass, and for Files added by something that does not wake it.
const LOOK_AGAIN: Duration = Duration::from_secs(60);

/// Wakes the reader thread.
pub struct TextReader(Sender<()>);

/// Looks for Files to read now rather than later. Does nothing before [`start`].
pub fn wake<R: Runtime>(app: &AppHandle<R>) {
    if let Some(reader) = app.try_state::<TextReader>() {
        // A reader that is gone has nothing to wake.
        let _ = reader.0.send(());
    }
}

/// Starts the reader. Called once, with the database already managed.
pub fn start<R: Runtime>(app: &AppHandle<R>, reader: impl FileReader + Send + 'static) {
    let (send, wake) = std::sync::mpsc::channel();
    app.manage(TextReader(send));
    let app = app.clone();
    std::thread::spawn(move || run(&app, &wake, reader));
}

/// Runs `work` with the database held, noting a failure instead of passing it on: the
/// next look starts again from what the database says.
fn locked<R: Runtime, T>(
    app: &AppHandle<R>,
    work: impl FnOnce(&Connection) -> AppResult<T>,
) -> Option<T> {
    let state = app.state::<DbState>();
    match state.conn().and_then(|conn| work(&conn)) {
        Ok(value) => Some(value),
        Err(e) => {
            tracing::warn!(error = %e, "could not keep track of reading files");
            None
        }
    }
}

fn changed<R: Runtime>(app: &AppHandle<R>) {
    let _ = app.emit(TEXT_CHANGED_EVENT, ());
}

fn run<R: Runtime>(app: &AppHandle<R>, wake: &Receiver<()>, mut reader: impl FileReader) {
    locked(app, file_texts::requeue_interrupted);
    keep_existing_text(app);
    loop {
        if read_pending(app, wake, &mut reader) {
            continue;
        }
        reader.rest();
        if wake.recv_timeout(LOOK_AGAIN) == Err(RecvTimeoutError::Disconnected) {
            return;
        }
        while wake.try_recv().is_ok() {}
    }
}

/// Search text made by earlier versions of Nookly becomes results, so other devices get
/// it even when this one cannot read the File again.
fn keep_existing_text<R: Runtime>(app: &AppHandle<R>) {
    let jobs = locked(app, file_texts::without_result).unwrap_or_default();
    let mut kept = false;
    for job in jobs {
        let Ok(source) = file_texts::hash_file(Path::new(&job.path)) else {
            continue;
        };
        kept |= locked(app, |conn| {
            file_texts::keep_existing_text(conn, &job, &source)
        })
        .is_some();
    }
    if kept {
        changed(app);
    }
}

/// Reads what is waiting. `true` when it stopped early because something new came in,
/// which goes first.
fn read_pending<R: Runtime>(
    app: &AppHandle<R>,
    wake: &Receiver<()>,
    reader: &mut impl FileReader,
) -> bool {
    let jobs = locked(app, file_texts::pending).unwrap_or_default();
    let mut settled = false;
    for job in jobs {
        settled |= read(app, &job, reader);
        if wake.try_recv().is_ok() {
            while wake.try_recv().is_ok() {}
            if settled {
                changed(app);
            }
            return true;
        }
    }
    if settled {
        changed(app);
    }
    false
}

/// Reads one File. `true` when it was settled without reading, which is told once for a
/// whole batch.
fn read<R: Runtime>(app: &AppHandle<R>, job: &Job, reader: &mut impl FileReader) -> bool {
    let Ok(source) = file_texts::hash_file(Path::new(&job.path)) else {
        return false;
    };
    let Some(reading) = locked(app, |conn| file_texts::begin(conn, job, &source)) else {
        return false;
    };
    let Some(reading) = reading else {
        return true;
    };
    changed(app);
    let outcome = reader.read(reading.path());
    locked(app, |conn| file_texts::finish(conn, &reading, &outcome));
    changed(app);
    false
}

/// Reads a locked File with the password it was just opened with, so search finds it.
/// The password goes to the reader and is kept nowhere.
pub fn read_with_password<R: Runtime>(
    app: &AppHandle<R>,
    entity_id: &str,
    password: &str,
    reader: &mut impl FileReader,
) {
    let Some(Some(job)) = locked(app, |conn| files::job_of(conn, entity_id)) else {
        return;
    };
    let Ok(source) = file_texts::hash_file(Path::new(&job.path)) else {
        return;
    };
    let begun = locked(app, |conn| file_texts::begin_unlock(conn, &job, &source));
    let Some(Some(reading)) = begun else {
        return;
    };
    changed(app);
    let outcome = reader.read_locked(reading.path(), password);
    locked(app, |conn| file_texts::finish(conn, &reading, &outcome));
    changed(app);
}

/// [`read_with_password`] on a thread and with a process of its own: the person is not
/// kept waiting, and neither are the other Files.
pub(crate) fn unlock_in_background<R: Runtime>(
    app: &AppHandle<R>,
    entity_id: String,
    password: String,
) {
    let app = app.clone();
    std::thread::spawn(move || {
        read_with_password(&app, &entity_id, &password, &mut Worker::new());
    });
}

/// Called when the viewer opened a locked PDF with its password.
#[tauri::command]
pub fn unlock_file_text<R: Runtime>(app: AppHandle<R>, entity_id: String, password: String) {
    unlock_in_background(&app, entity_id, password);
}

/// Asks for one File to be read again ("Try Again").
#[tauri::command]
pub async fn retry_file_text<R: Runtime>(
    app: AppHandle<R>,
    entity_id: String,
) -> AppResult<files::FileEntity> {
    let file = crate::commands::files::blocking_db(&app, move |conn| {
        files::request_reading(conn, &entity_id)?;
        files::get_file(conn, &entity_id)
    })
    .await?;
    changed(&app);
    Ok(file)
}

#[cfg(test)]
#[path = "reader_tests.rs"]
mod tests;
