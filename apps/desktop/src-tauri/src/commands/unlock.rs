//! Office Files protected with a password, as the viewer opens them. The password is used
//! on the spot and kept nowhere, and nothing unlocked is kept on disk. (A locked PDF is
//! opened by the viewer itself.)

use crate::commands::{office, reader};
use crate::db::{files, DbState};
use crate::error::{AppError, AppResult};
use crate::extract::worker::Worker;
use crate::extract::{FailReason, Opened};
use std::path::{Path, PathBuf};
use tauri::{AppHandle, Manager, Runtime};

/// What the viewer shows under the password field.
const WRONG_PASSWORD: &str = "Wrong password";

/// The formats the app draws itself (`file-kind.ts`). The rest go through LibreOffice.
const DRAWN: [&str; 5] = ["docx", "docm", "dotx", "xlsx", "xlsm"];

fn path_of<R: Runtime>(app: &AppHandle<R>, entity_id: &str) -> AppResult<PathBuf> {
    let state = app.state::<DbState>();
    let conn = state.conn()?;
    files::job_of(&conn, entity_id)?
        .map(|job| PathBuf::from(job.path))
        .ok_or_else(|| AppError::InvalidInput("this file is not on this device".into()))
}

/// What to show of a File after `opened`: its contents when the app draws them, or the
/// PDF `convert` makes of them.
fn for_viewer(
    opened: Result<Opened, FailReason>,
    extension: &str,
    convert: impl FnOnce(&[u8]) -> AppResult<Vec<u8>>,
) -> AppResult<Vec<u8>> {
    let refused = |message: &str| Err(AppError::InvalidInput(message.into()));
    match opened {
        Ok(Opened::Contents(contents)) if DRAWN.contains(&extension) => Ok(contents),
        Ok(Opened::Contents(contents)) => convert(&contents),
        Ok(Opened::WrongPassword) => refused(WRONG_PASSWORD),
        Ok(Opened::NotLocked) => refused("This file has no password"),
        Ok(Opened::Unsupported) => {
            refused("Nookly can't open this kind of locked file. Open it in its own app.")
        }
        Err(_) => Err(AppError::Io("couldn't open the file".into())),
    }
}

/// Whether an Office File asks for a password.
#[tauri::command]
pub async fn file_has_password<R: Runtime>(
    app: AppHandle<R>,
    entity_id: String,
) -> AppResult<bool> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = path_of(&app, &entity_id)?;
        Ok(has_password(&path, &mut Worker::new()))
    })
    .await
    .map_err(|e| AppError::Io(e.to_string()))?
}

fn has_password(path: &Path, worker: &mut Worker) -> bool {
    let mut magic = [0_u8; 4];
    // Only a compound file can have one, so most Files start no process.
    let compound = std::fs::File::open(path)
        .and_then(|mut f| std::io::Read::read_exact(&mut f, &mut magic))
        .is_ok()
        && crate::extract::is_compound(&magic);
    compound && matches!(worker.open(path, ""), Ok(Opened::WrongPassword))
}

/// A locked Office File opened with its password. It also becomes searchable.
#[tauri::command]
pub async fn open_locked_file<R: Runtime>(
    app: AppHandle<R>,
    entity_id: String,
    password: String,
) -> AppResult<tauri::ipc::Response> {
    tauri::async_runtime::spawn_blocking(move || {
        let path = path_of(&app, &entity_id)?;
        let extension = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or_default()
            .to_ascii_lowercase();
        let opened = Worker::new().open(&path, &password);
        if matches!(opened, Ok(Opened::Contents(_))) {
            reader::unlock_in_background(&app, entity_id, password);
        }
        for_viewer(opened, &extension, |contents| {
            office::convert_unlocked_in_temp(contents, &extension)
        })
        .map(tauri::ipc::Response::new)
    })
    .await
    .map_err(|e| AppError::Io(e.to_string()))?
}

#[cfg(test)]
mod tests {
    use super::*;

    fn contents() -> Result<Opened, FailReason> {
        Ok(Opened::Contents(b"document".to_vec()))
    }

    #[test]
    fn documents_the_app_draws_are_handed_over_as_they_are() {
        let shown = for_viewer(contents(), "docx", |_| panic!("no conversion")).unwrap();
        assert_eq!(shown, b"document");
    }

    #[test]
    fn other_documents_are_shown_as_a_pdf() {
        let shown = for_viewer(contents(), "pptx", |_| Ok(b"%PDF".to_vec())).unwrap();
        assert_eq!(shown, b"%PDF");
    }

    #[test]
    fn a_wrong_password_says_so() {
        let refused = for_viewer(Ok(Opened::WrongPassword), "docx", |_| Ok(Vec::new()));
        assert!(refused.unwrap_err().to_string().contains(WRONG_PASSWORD));
    }
}
