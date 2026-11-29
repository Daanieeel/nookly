use crate::db::entities::Entity;
use crate::db::file_texts::{self, Job, TextState};
use crate::db::references::{self, Probe, ReferenceFacts, ReferenceStatus};
use crate::db::schema::{CreateInput, EntitySchemaDef, FieldDef, FieldKind, JsonMap};
use crate::error::{AppError, AppResult};
use crate::extract::{kind_of, worker::FileReader};
use rusqlite::{params, Connection, OptionalExtension};
use serde::Serialize;
use std::path::Path;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileEntity {
    pub entity: Entity,
    pub local_path: Option<String>,
    pub provider: Option<String>,
    pub url: Option<String>,
    pub original_filename: Option<String>,
    /// Where a referenced file lives on disk, outside Nookly's storage. Set with
    /// no `local_path` until the file is copied in.
    pub source_path: Option<String>,
    /// Where an imported File came from, as an opaque key the importer chose (a Moodle
    /// file is `moodle:<its address>`). Lets that source tell what it already imported.
    pub origin: Option<String>,
    /// Read only. True for a File of an indexable type (pdf, png/jpg, docx,
    /// pptx, xlsx, code/plain text files — see `extractor_for`) that has no
    /// search content yet: never indexed (imported before this File type
    /// became indexable), or the last
    /// attempt found nothing. Powers the Files page's "Reindex" action and the
    /// `reindex` bulk action/CLI verb, both a backfill for the gap rather than
    /// something that fires on every write.
    pub needs_reindex: bool,
    /// Read only. Where the File's search text is: `waiting` to be read, `reading`,
    /// `searchable`, `noText` (read, and there are no words in it) or `failed`. `None`
    /// for a File with nothing to read (audio, video, an archive, a link).
    pub text_state: Option<TextState>,
    /// Read only. Why a `failed` File could not be read: `locked`, `damaged`, `timeout`,
    /// `crashed`, `unavailable` or `missing`.
    pub text_error: Option<String>,
    /// Read only. The SHA-256 of the file's contents once they are in the account's
    /// storage (sync); `None` until uploaded, and on a device that never signed in.
    pub blob: Option<String>,
    /// Attached Label ids, ordered by label name.
    pub label_ids: Vec<String>,
    /// The full extracted/OCR'd text last indexed for this File (the exact
    /// content `search_index` and Cmd+K search against) — `None` for a File
    /// of an indexable type with nothing indexed yet, and also `None` from
    /// `list_files`/`files_needing_reindex`, which never fetch it: only
    /// `get_file` does, so listing many Files never pulls their full text
    /// along for the ride. Use `nookly cli file get <id>` to read it.
    pub indexed_content: Option<String>,
    /// Present while the File only points at a file or link elsewhere (no stored copy):
    /// what is known about the target, and whether this device can reach it. Worked out
    /// live for a file on disk; a link is looked at with `check_reference`. `None` for a
    /// File stored in Nookly. `source_path` is this device's path for a pointer File.
    pub reference: Option<ReferenceFacts>,
    /// Whether this device finds the file right now, for every File that has bytes to look
    /// for: a stored copy is found or missing, a pointer to a file is its reference's state.
    /// `None` for a link that was never downloaded (it needs the network: `check_reference`).
    pub availability: Option<ReferenceStatus>,
    /// Read only. The live entities this File is attached to, by title: whatever has it
    /// as an `attached-file` (a Task, an Assignment, a Course, ...).
    pub attached_to: Vec<Entity>,
    /// Read only. The live Courses this File belongs to: attached to one directly, or
    /// attached to something linked to one (an Assignment, an Exam, a Session).
    pub courses: Vec<Entity>,
    #[serde(skip)]
    has_indexed_content: bool,
}

fn row_to_file(row: &rusqlite::Row) -> rusqlite::Result<FileEntity> {
    let local_path: Option<String> = row.get("local_path")?;
    let source_path: Option<String> = row.get("source_path")?;
    let has_indexed_content: bool = row.get("has_indexed_content")?;
    let needs_reindex = !has_indexed_content
        && local_path
            .as_deref()
            .or(source_path.as_deref())
            .is_some_and(is_indexable);
    Ok(FileEntity {
        entity: crate::db::entities::row_to_entity(row)?,
        local_path,
        provider: row.get("provider")?,
        url: row.get("url")?,
        original_filename: row.get("original_filename")?,
        source_path,
        origin: row.get("origin")?,
        needs_reindex,
        text_state: None,
        text_error: None,
        blob: row.get("blob")?,
        label_ids: Vec::new(),
        indexed_content: None,
        reference: None,
        availability: None,
        attached_to: Vec::new(),
        courses: Vec::new(),
        has_indexed_content,
    })
}

/// For a File that only points elsewhere, replaces the path the row remembers with what is
/// true on this device (that path, or none when the File is from another device), and
/// attaches what is known about the target. Rows written before references existed are
/// followed by their reference from the upgrade, so `files.source_path` is kept but no
/// longer the source of truth.
fn resolve_reference(conn: &Connection, file: &mut FileEntity) -> AppResult<()> {
    if let Some(stored) = file.local_path.as_deref() {
        let probe = if Path::new(stored).is_file() {
            Probe::Reached
        } else {
            Probe::Gone
        };
        file.availability = Some(references::status_from(probe, None));
        return Ok(());
    }
    let Some(facts) = references::facts_for(conn, &file.entity.id)? else {
        return Ok(());
    };
    if facts.provider == references::PROVIDER_FILE {
        file.source_path = facts.path_on_this_device.clone();
        file.needs_reindex =
            !file.has_indexed_content && file.source_path.as_deref().is_some_and(is_indexable);
    }
    file.availability = facts.status.clone();
    file.reference = Some(facts);
    Ok(())
}

/// The exact text `search_index` holds for this File — empty until something's
/// been indexed. Every entity gets a `search_index` row at creation (see
/// `index_entity_title`), so a missing row is defensive, not expected.
fn indexed_content_for(conn: &Connection, entity_id: &str) -> AppResult<String> {
    Ok(conn
        .query_row(
            "SELECT content FROM search_index WHERE entity_id = ?1",
            params![entity_id],
            |row| row.get(0),
        )
        .optional()?
        .unwrap_or_default())
}

/// Copies the source file into `<files_dir>/<uuid>-<original-filename>`, fully decoupled
/// from wherever the original lived on disk (§5.9) — portable and resilient to the
/// user later moving or deleting the source.
pub fn import_file(
    conn: &Connection,
    files_dir: &Path,
    space_id: String,
    source_path: &Path,
) -> AppResult<FileEntity> {
    let original_filename = source_path
        .file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or_else(|| "untitled".to_string());
    // Copied on disk rather than read into memory, so a huge file costs no RAM.
    let local_path = copy_stored(files_dir, &original_filename, source_path)?;
    register_stored(conn, space_id, &original_filename, local_path, None)
}

/// What the importer chose for a File while importing it, all applied or none.
#[derive(Debug, Default, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct ImportDetails {
    /// Where the File came from; see `FileEntity::origin`.
    pub origin: Option<String>,
    /// The File's name in Nookly. The file's own name when empty.
    pub title: Option<String>,
    /// Existing Labels of the Space to put on the File.
    pub label_ids: Vec<String>,
    /// Labels to create first (one the Space has already by that name is reused).
    pub new_labels: Vec<NewLabel>,
    /// Entities (a Course, say) to attach the File to.
    pub attach_to: Vec<String>,
}

#[derive(Debug, Default, Clone, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewLabel {
    pub name: String,
    pub color: String,
}

/// `import_file`, plus a name, Labels, attachments and an origin chosen before the File
/// exists. Either everything lands or nothing does: a failure leaves no File, no new Label
/// and no copy in storage behind.
pub fn import_file_with_details(
    conn: &Connection,
    files_dir: &Path,
    space_id: String,
    source_path: &Path,
    details: ImportDetails,
) -> AppResult<FileEntity> {
    let original_filename = source_path
        .file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or_else(|| "untitled".to_string());
    let local_path = copy_stored(files_dir, &original_filename, source_path)?;
    let result = crate::db::atomically(conn, || {
        let file = register_stored(
            conn,
            space_id.clone(),
            &original_filename,
            local_path.clone(),
            None,
        )?;
        let id = file.entity.id;
        if let Some(title) = details
            .title
            .as_deref()
            .map(str::trim)
            .filter(|t| !t.is_empty())
        {
            let patch = crate::db::entities::EntityPatch {
                title: Some(title.to_string()),
                ..Default::default()
            };
            crate::db::entities::update_entity(conn, &id, patch)?;
        }
        conn.execute(
            "UPDATE files SET origin = ?1 WHERE entity_id = ?2",
            params![details.origin, id],
        )?;
        let mut label_ids = details.label_ids.clone();
        for new in &details.new_labels {
            let name = new.name.trim();
            let existing = crate::db::labels::list_labels(conn, &space_id)?
                .into_iter()
                .find(|l| l.name.eq_ignore_ascii_case(name));
            let label_id = match existing {
                Some(label) => label.id,
                None => {
                    crate::db::labels::create_label(
                        conn,
                        space_id.clone(),
                        name.to_string(),
                        new.color.clone(),
                    )?
                    .id
                }
            };
            label_ids.push(label_id);
        }
        for label_id in &label_ids {
            crate::db::labels::attach_label(conn, &id, label_id)?;
        }
        for owner in &details.attach_to {
            crate::db::relationships::create_relationship(
                conn,
                owner.clone(),
                id.clone(),
                "attached-file".into(),
                None,
                None,
            )?;
        }
        get_file(conn, &id)
    });
    if result.is_err() {
        let _ = std::fs::remove_file(&local_path);
    }
    result
}

/// Writes `bytes` into storage as a new File. `source_url` is where a downloaded
/// file came from, kept for "Open Link" and provider tags.
pub fn store_file(
    conn: &Connection,
    files_dir: &Path,
    space_id: String,
    filename: &str,
    bytes: &[u8],
    source_url: Option<&str>,
) -> AppResult<FileEntity> {
    let local_path = write_stored(files_dir, filename, bytes)?;
    register_stored(conn, space_id, filename, local_path, source_url)
}

/// Stores bytes the UI received without a path (a paste). `encoded_name` is the
/// percent encoded filename the webview sent; anything unusable becomes "pasted-file".
pub fn store_pasted_file(
    conn: &Connection,
    files_dir: &Path,
    space_id: String,
    encoded_name: &str,
    bytes: &[u8],
) -> AppResult<FileEntity> {
    let filename = sanitize(&percent_decode(encoded_name)).unwrap_or_else(|| "pasted-file".into());
    store_file(conn, files_dir, space_id, &filename, bytes, None)
}

/// Records a File whose bytes are already in storage at `local_path`.
fn register_stored(
    conn: &Connection,
    space_id: String,
    filename: &str,
    local_path: String,
    source_url: Option<&str>,
) -> AppResult<FileEntity> {
    let provider = source_url.and_then(detect_provider).map(str::to_string);
    let entity =
        crate::db::entities::create_entity(conn, space_id, "file".into(), filename.into(), None)?;
    conn.execute(
        "INSERT INTO files (entity_id, local_path, provider, url, original_filename) VALUES (?1, ?2, ?3, ?4, ?5)",
        params![entity.id, local_path, provider, source_url, filename],
    )?;
    index_file_content(conn, &entity.id, &local_path);
    get_file(conn, &entity.id)
}

/// Whether `path` is a File with something to read: never true for audio, video and
/// the like, which are never "missing an index".
fn is_indexable(path: &str) -> bool {
    kind_of(Path::new(path)).is_some()
}

/// A File's contents are new here: what was known about reading it is dropped. The app's
/// reader then picks it up on its own thread ([`read_in_background`]); the CLI, which
/// has nothing else to keep waiting, reads on the spot. A file that cannot be read
/// leaves the File as it is.
fn index_file_content(conn: &Connection, entity_id: &str, path: &str) {
    let job = Job {
        entity_id: entity_id.to_string(),
        path: path.to_string(),
    };
    let read = file_texts::forget(conn, entity_id).and_then(|()| {
        if !reads_in_background(conn)? {
            file_texts::read_now(conn, &job, &mut *inline_reader())?;
        }
        Ok(())
    });
    if let Err(e) = read {
        tracing::warn!(error = %e, "could not read a file for search");
    }
}

/// Marks this connection as the app's: nothing is read while it is held, so one big PDF
/// can't freeze every other command.
pub fn read_in_background(conn: &Connection) -> AppResult<()> {
    conn.execute_batch("CREATE TEMP TABLE IF NOT EXISTS background_reading (on_ INTEGER)")?;
    Ok(())
}

fn reads_in_background(conn: &Connection) -> AppResult<bool> {
    Ok(conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM temp.sqlite_master WHERE name = 'background_reading')",
        [],
        |row| row.get(0),
    )?)
}

#[cfg(not(test))]
fn inline_reader() -> Box<dyn FileReader> {
    Box::new(crate::extract::worker::Worker::new())
}

/// Tests read in their own process: there is no Nookly binary to start.
#[cfg(test)]
fn inline_reader() -> Box<dyn FileReader> {
    struct InProcess;
    impl FileReader for InProcess {
        fn read(&mut self, path: &Path) -> crate::extract::Outcome {
            crate::extract::read_file(path)
        }
    }
    Box::new(InProcess)
}

fn copy_stored(files_dir: &Path, filename: &str, source: &Path) -> AppResult<String> {
    std::fs::create_dir_all(files_dir).map_err(|e| AppError::Io(e.to_string()))?;
    let dest_path = files_dir.join(format!("{}-{}", super::new_id(), filename));
    std::fs::copy(source, &dest_path)
        .map_err(|e| AppError::Io(format!("couldn't copy {}: {e}", source.display())))?;
    Ok(dest_path.to_string_lossy().to_string())
}

fn write_stored(files_dir: &Path, filename: &str, bytes: &[u8]) -> AppResult<String> {
    std::fs::create_dir_all(files_dir).map_err(|e| AppError::Io(e.to_string()))?;
    let dest_path = files_dir.join(format!("{}-{}", super::new_id(), filename));
    std::fs::write(&dest_path, bytes).map_err(|e| AppError::Io(e.to_string()))?;
    Ok(dest_path.to_string_lossy().to_string())
}

/// Gives a link-only File (from before links were downloaded) its own copy.
pub fn attach_download(
    conn: &Connection,
    files_dir: &Path,
    entity_id: &str,
    filename: &str,
    bytes: &[u8],
) -> AppResult<FileEntity> {
    let local_path = write_stored(files_dir, filename, bytes)?;
    attach_stored(conn, entity_id, filename, &local_path)
}

/// Points a File at contents another device synced (`commands::blobs`), already
/// checked against their hash and stored at `local_path`, and indexes them.
pub fn attach_synced(conn: &Connection, entity_id: &str, local_path: &str) -> AppResult<()> {
    let replaced: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM files WHERE entity_id = ?1 \
         AND local_path IS NOT NULL AND local_path <> ?2)",
        params![entity_id, local_path],
        |row| row.get(0),
    )?;
    conn.execute(
        "UPDATE files SET local_path = ?1 WHERE entity_id = ?2",
        params![local_path, entity_id],
    )?;
    if replaced {
        // The words of the old contents go; a result for the new ones may be here.
        crate::db::search::index_entity_content(conn, entity_id, "")?;
    }
    index_file_content(conn, entity_id, local_path);
    file_texts::refresh_search(conn, entity_id)?;
    Ok(())
}

fn attach_stored(
    conn: &Connection,
    entity_id: &str,
    filename: &str,
    local_path: &str,
) -> AppResult<FileEntity> {
    conn.execute(
        "UPDATE files SET local_path = ?1, original_filename = ?2 WHERE entity_id = ?3",
        params![local_path, filename, entity_id],
    )?;
    index_file_content(conn, entity_id, local_path);
    get_file(conn, entity_id)
}

/// Adds a file where it lives on disk, without copying it: it stays in sync with
/// edits made elsewhere, and breaks if the original is moved or deleted.
/// `copy_into_storage` makes it independent.
pub fn reference_file(conn: &Connection, space_id: String, path: &Path) -> AppResult<FileEntity> {
    if !path.is_file() {
        return Err(AppError::InvalidInput(format!(
            "no file at {}",
            path.display()
        )));
    }
    let filename = path
        .file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or_else(|| "untitled".to_string());
    let entity =
        crate::db::entities::create_entity(conn, space_id, "file".into(), filename.clone(), None)?;
    conn.execute(
        "INSERT INTO files (entity_id, local_path, provider, url, original_filename, source_path)
         VALUES (?1, NULL, NULL, NULL, ?2, ?3)",
        params![entity.id, filename, path.to_string_lossy()],
    )?;
    references::add_file_reference(
        conn,
        &entity.id,
        &filename,
        &path.to_string_lossy(),
        &crate::db::device::current(),
    )?;
    index_file_content(conn, &entity.id, &path.to_string_lossy());
    get_file(conn, &entity.id)
}

/// Keeps a link as a File without downloading it: the File shows whether the link answers,
/// and Copy into Nookly downloads it whenever the person wants the bytes. `title` is its name
/// (the link's file name when blank).
pub fn add_link(
    conn: &Connection,
    space_id: String,
    link: &str,
    title: Option<&str>,
) -> AppResult<FileEntity> {
    let link = link.trim();
    let parsed = url::Url::parse(link)
        .ok()
        .filter(|u| matches!(u.scheme(), "http" | "https"))
        .ok_or_else(|| {
            AppError::InvalidInput(format!(
                "'{link}' is not a web address (it must start with http:// or https://)"
            ))
        })?;
    let name = parsed
        .path_segments()
        .and_then(|mut segments| segments.next_back().map(str::to_string))
        .filter(|segment| !segment.is_empty())
        .or_else(|| parsed.host_str().map(str::to_string))
        .unwrap_or_else(|| link.to_string());
    let title = title
        .map(str::trim)
        .filter(|t| !t.is_empty())
        .unwrap_or(&name)
        .to_string();
    crate::db::atomically(conn, || {
        let entity =
            crate::db::entities::create_entity(conn, space_id, "file".into(), title.clone(), None)?;
        conn.execute(
            "INSERT INTO files (entity_id, local_path, provider, url, original_filename)
             VALUES (?1, NULL, ?2, ?3, ?4)",
            params![entity.id, detect_provider(link), link, name],
        )?;
        references::add_link_reference(conn, &entity.id, &title, link)?;
        get_file(conn, &entity.id)
    })
}

/// Tells Nookly where a referenced file is on this device: the same document picked
/// again after it moved, or on a device it was not added on. Only this device's path
/// changes; the File, its labels and relationships stay.
pub fn locate_file(conn: &Connection, entity_id: &str, path: &Path) -> AppResult<FileEntity> {
    let file = get_file(conn, entity_id)?;
    if file.local_path.is_some() {
        return Err(AppError::InvalidInput(
            "this file is stored in Nookly, there is nothing to locate".into(),
        ));
    }
    references::locate_on_device(conn, entity_id, &crate::db::device::current(), path)?;
    index_file_content(conn, entity_id, &path.to_string_lossy());
    get_file(conn, entity_id)
}

/// Copies a referenced file into storage; the entity stays the same and remembers
/// where the original was.
pub fn copy_into_storage(
    conn: &Connection,
    files_dir: &Path,
    entity_id: &str,
) -> AppResult<FileEntity> {
    let file = get_file(conn, entity_id)?;
    if file.local_path.is_some() {
        return Ok(file);
    }
    let source = file.source_path.ok_or_else(|| {
        let elsewhere = file
            .reference
            .as_ref()
            .is_some_and(|r| r.provider == references::PROVIDER_FILE);
        AppError::InvalidInput(if elsewhere {
            "this file isn't on this device yet, locate it first".into()
        } else {
            "this file isn't a reference to a file on disk".to_string()
        })
    })?;
    let filename = file.original_filename.unwrap_or_else(|| "untitled".into());
    let local_path = copy_stored(files_dir, &filename, Path::new(&source))?;
    attach_stored(conn, entity_id, &filename, &local_path)
}

/// Swaps a File's stored copy for a newer one, keeping the entity (id, key,
/// labels, relationships). A title that was still the old file name follows the
/// new one. Returns the file and the path of the replaced copy, which the caller
/// removes once the change is committed: there is no version history.
pub fn replace_file(
    conn: &Connection,
    files_dir: &Path,
    entity_id: &str,
    source_path: &Path,
) -> AppResult<(FileEntity, Option<String>)> {
    let current = get_file(conn, entity_id)?;
    let filename = source_path
        .file_name()
        .map(|f| f.to_string_lossy().to_string())
        .unwrap_or_else(|| "untitled".to_string());
    let local_path = copy_stored(files_dir, &filename, source_path)?;
    conn.execute(
        "UPDATE files SET local_path = ?1, original_filename = ?2 WHERE entity_id = ?3",
        params![local_path, filename, entity_id],
    )?;
    conn.execute(
        "UPDATE files SET blob = NULL WHERE entity_id = ?1",
        params![entity_id],
    )?;
    crate::db::search::index_entity_content(conn, entity_id, "")?;
    index_file_content(conn, entity_id, &local_path);
    let title_was_name =
        current.original_filename.as_deref() == Some(current.entity.title.as_str());
    crate::db::entities::update_entity(
        conn,
        entity_id,
        crate::db::entities::EntityPatch {
            title: title_was_name.then(|| filename.clone()),
            ..Default::default()
        },
    )?;
    Ok((get_file(conn, entity_id)?, current.local_path))
}

/// What a link turned out to be once fetched.
pub enum Download {
    File {
        filename: String,
        bytes: Vec<u8>,
    },
    /// An HTML page (or a sign in wall in front of the file): a Bookmark, not a File.
    Webpage,
}

/// Larger downloads are almost certainly not what someone pasting a link meant.
const MAX_DOWNLOAD_BYTES: u64 = 500 * 1024 * 1024;

/// Fetches a link as a file. Cloud share links are rewritten to their direct
/// download form first; public Google Docs, Sheets and Slides come as PDF.
/// Blocking: call off the async runtime.
pub fn download(url: &str) -> AppResult<Download> {
    let direct = direct_download_url(url);
    let client = reqwest::blocking::Client::builder()
        .timeout(std::time::Duration::from_secs(120))
        .user_agent("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Nookly")
        .build()
        .map_err(|e| AppError::Io(e.to_string()))?;
    let response = client
        .get(&direct)
        .send()
        .and_then(|r| r.error_for_status())
        .map_err(|e| AppError::Io(format!("couldn't download the file: {e}")))?;
    let content_type = response
        .headers()
        .get(reqwest::header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .map(|v| {
            v.split(';')
                .next()
                .unwrap_or("")
                .trim()
                .to_ascii_lowercase()
        })
        .unwrap_or_default();
    if content_type == "text/html" || content_type == "application/xhtml+xml" {
        return Ok(Download::Webpage);
    }
    if response
        .content_length()
        .is_some_and(|len| len > MAX_DOWNLOAD_BYTES)
    {
        return Err(AppError::InvalidInput(
            "the file is larger than 500 MB".into(),
        ));
    }
    let disposition = response
        .headers()
        .get(reqwest::header::CONTENT_DISPOSITION)
        .and_then(|v| v.to_str().ok())
        .map(str::to_string);
    let final_url = response.url().to_string();
    let bytes = response
        .bytes()
        .map_err(|e| AppError::Io(format!("couldn't download the file: {e}")))?
        .to_vec();
    let filename = with_extension(
        disposition
            .as_deref()
            .and_then(filename_from_disposition)
            .or_else(|| filename_from_url(&final_url))
            .or_else(|| filename_from_url(url))
            .unwrap_or_else(|| "download".into()),
        &content_type,
    );
    Ok(Download::File { filename, bytes })
}

/// Share links point at a viewer page; these are the file behind it.
fn direct_download_url(url: &str) -> String {
    static DRIVE_FILE: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| {
        crate::error::literal_regex(r"drive\.google\.com/(?:file/d/|open\?id=)([\w-]+)")
    });
    static DOCS: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| {
        crate::error::literal_regex(
            r"docs\.google\.com/(document|spreadsheets|presentation)/d/([\w-]+)",
        )
    });
    if let Some(c) = DRIVE_FILE.captures(url) {
        return format!("https://drive.google.com/uc?export=download&id={}", &c[1]);
    }
    if let Some(c) = DOCS.captures(url) {
        let kind = &c[1];
        let id = &c[2];
        return match kind {
            "presentation" => format!("https://docs.google.com/presentation/d/{id}/export/pdf"),
            _ => format!("https://docs.google.com/{kind}/d/{id}/export?format=pdf"),
        };
    }
    if url.contains("dropbox.com") {
        if let Ok(mut parsed) = url::Url::parse(url) {
            let pairs: Vec<(String, String)> = parsed
                .query_pairs()
                .filter(|(k, _)| k != "dl" && k != "raw")
                .map(|(k, v)| (k.into_owned(), v.into_owned()))
                .collect();
            parsed
                .query_pairs_mut()
                .clear()
                .extend_pairs(pairs)
                .append_pair("dl", "1");
            return parsed.to_string();
        }
    }
    url.to_string()
}

fn filename_from_disposition(header: &str) -> Option<String> {
    static EXTENDED: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| {
        crate::error::literal_regex(r#"(?i)filename\*\s*=\s*[^']*'[^']*'([^;]+)"#)
    });
    static PLAIN: std::sync::LazyLock<regex::Regex> = std::sync::LazyLock::new(|| {
        crate::error::literal_regex(r#"(?i)filename\s*=\s*"?([^";]+)"?"#)
    });
    let name = if let Some(c) = EXTENDED.captures(header) {
        percent_decode(c[1].trim())
    } else {
        PLAIN.captures(header)?[1].trim().to_string()
    };
    sanitize(&name)
}

fn filename_from_url(url: &str) -> Option<String> {
    let parsed = url::Url::parse(url).ok()?;
    let last = parsed.path_segments()?.rfind(|s| !s.is_empty())?;
    sanitize(&percent_decode(last))
}

pub(crate) fn percent_decode(s: &str) -> String {
    url::form_urlencoded::parse(format!("x={s}").as_bytes())
        .next()
        .map(|(_, v)| v.into_owned())
        .unwrap_or_else(|| s.to_string())
}

/// Just a file name: no folders, nothing hidden, nothing empty.
pub(crate) fn sanitize(name: &str) -> Option<String> {
    let name = name
        .rsplit(['/', '\\'])
        .next()?
        .trim()
        .trim_start_matches('.');
    (!name.is_empty()).then(|| name.to_string())
}

/// Adds the extension the content type implies when the name has none, so the
/// file viewer knows what it's looking at.
fn with_extension(name: String, content_type: &str) -> String {
    if Path::new(&name).extension().is_some() {
        return name;
    }
    let ext = match content_type {
        "application/pdf" => "pdf",
        "image/png" => "png",
        "image/jpeg" => "jpg",
        "image/gif" => "gif",
        "image/webp" => "webp",
        "image/svg+xml" => "svg",
        "video/mp4" => "mp4",
        "video/quicktime" => "mov",
        "audio/mpeg" => "mp3",
        "audio/wav" | "audio/x-wav" => "wav",
        "text/plain" => "txt",
        "text/csv" => "csv",
        "text/markdown" => "md",
        "application/json" => "json",
        "application/zip" => "zip",
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document" => "docx",
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" => "xlsx",
        "application/vnd.openxmlformats-officedocument.presentationml.presentation" => "pptx",
        _ => return name,
    };
    format!("{name}.{ext}")
}

/// A File that is really a webpage becomes a Bookmark of its source URL. A
/// downloaded copy stays on disk: nothing is ever hard deleted, and `--dry-run`
/// only rolls back the database.
fn convert_file_to_bookmark(conn: &Connection, id: &str) -> AppResult<()> {
    let file = get_file(conn, id)?;
    let url = file.url.ok_or_else(|| {
        AppError::InvalidInput("only a File that came from a link can become a Bookmark".into())
    })?;
    crate::db::schema::retype_entity(conn, id, "bookmark")?;
    conn.execute("DELETE FROM files WHERE entity_id = ?1", params![id])?;
    conn.execute(
        "INSERT INTO bookmarks (entity_id, url) VALUES (?1, ?2)",
        params![id, url],
    )?;
    Ok(())
}

inventory::submit! {
    crate::db::schema::ConversionDef {
        from: "file",
        to: "bookmark",
        description: "A File that came from a link and is really a webpage. Keeps id, relationships, labels and pin; gets a BMK key.",
        run: convert_file_to_bookmark,
    }
}

/// Recognizes Google Drive / Dropbox / iCloud specifically, falling back to a
/// generic URL for anything else (§5.9).
pub fn detect_provider(url: &str) -> Option<&'static str> {
    if url.contains("drive.google.com") || url.contains("docs.google.com") {
        Some("google_drive")
    } else if url.contains("dropbox.com") {
        Some("dropbox")
    } else if url.contains("icloud.com") {
        Some("icloud")
    } else {
        None
    }
}

/// `f.*` columns plus whether the entity already has non-empty search content
/// (a Note/Bookmark-style `LEFT JOIN`, since a File with none yet has no
/// guarantee of a matching row's content being set — `search_index` itself is
/// always populated at creation via `index_entity_title`, just with `content = ''`).
const FILE_SELECT: &str =
    "SELECT e.*, f.local_path, f.provider, f.url, f.original_filename, f.source_path, f.origin, f.blob, \
     COALESCE(si.content, '') != '' AS has_indexed_content \
     FROM entities e \
     JOIN files f ON f.entity_id = e.id \
     LEFT JOIN search_index si ON si.entity_id = e.id";

/// Fills `attached_to` and `courses` for the Files `scope` picks (`e.space_id = ?1` or
/// `e.id = ?1`, with `value` as the parameter). Trashed owners and Courses are left out.
fn fill_links(
    conn: &Connection,
    files: &mut [FileEntity],
    scope: &str,
    value: &str,
) -> AppResult<()> {
    let index: std::collections::HashMap<String, usize> = files
        .iter()
        .enumerate()
        .map(|(i, f)| (f.entity.id.clone(), i))
        .collect();
    let mut stmt = conn.prepare(&format!(
        "SELECT DISTINCT e.id AS owner_id, o.* FROM entities e
         JOIN relationships r ON r.to_entity_id = e.id AND r.relationship_type = 'attached-file'
         JOIN entities o ON o.id = r.from_entity_id
         WHERE {scope} AND e.type = 'file' AND e.deleted_at IS NULL AND o.deleted_at IS NULL
         ORDER BY o.title COLLATE NOCASE ASC"
    ))?;
    let rows = stmt.query_map(params![value], |row| {
        Ok((
            row.get::<_, String>("owner_id")?,
            crate::db::entities::row_to_entity(row)?,
        ))
    })?;
    for row in rows {
        let (file_id, owner) = row?;
        if let Some(&i) = index.get(&file_id) {
            files[i].attached_to.push(owner);
        }
    }
    let mut stmt = conn.prepare(&format!(
        "SELECT DISTINCT e.id AS owner_id, c.* FROM entities e
         JOIN relationships a ON a.to_entity_id = e.id AND a.relationship_type = 'attached-file'
         JOIN entities o ON o.id = a.from_entity_id AND o.deleted_at IS NULL
         LEFT JOIN relationships rc ON o.type != 'course'
           AND (rc.from_entity_id = o.id OR rc.to_entity_id = o.id)
         JOIN entities c ON c.type = 'course' AND c.deleted_at IS NULL AND c.id = CASE
           WHEN o.type = 'course' THEN o.id
           WHEN rc.from_entity_id = o.id THEN rc.to_entity_id
           ELSE rc.from_entity_id END
         WHERE {scope} AND e.type = 'file' AND e.deleted_at IS NULL
         ORDER BY c.title COLLATE NOCASE ASC"
    ))?;
    let rows = stmt.query_map(params![value], |row| {
        Ok((
            row.get::<_, String>("owner_id")?,
            crate::db::entities::row_to_entity(row)?,
        ))
    })?;
    for row in rows {
        let (file_id, course) = row?;
        if let Some(&i) = index.get(&file_id) {
            files[i].courses.push(course);
        }
    }
    Ok(())
}

pub fn list_files(conn: &Connection, space_id: &str) -> AppResult<Vec<FileEntity>> {
    let mut stmt = conn.prepare(&format!(
        "{FILE_SELECT} WHERE e.space_id = ?1 AND e.deleted_at IS NULL ORDER BY e.created_at ASC"
    ))?;
    let rows = stmt.query_map(params![space_id], row_to_file)?;
    let mut files = rows.collect::<Result<Vec<_>, _>>()?;
    for file in &mut files {
        resolve_reference(conn, file)?;
    }

    let index: std::collections::HashMap<String, usize> = files
        .iter()
        .enumerate()
        .map(|(i, f): (usize, &FileEntity)| (f.entity.id.clone(), i))
        .collect();
    let mut stmt = conn.prepare(
        "SELECT el.entity_id, el.label_id FROM entity_labels el
         JOIN entities e ON e.id = el.entity_id
         JOIN labels l ON l.id = el.label_id
         WHERE e.space_id = ?1 AND e.type = 'file' AND e.deleted_at IS NULL
         ORDER BY l.name ASC",
    )?;
    let mut rows = stmt.query(params![space_id])?;
    while let Some(row) = rows.next()? {
        let entity_id: String = row.get(0)?;
        if let Some(&i) = index.get(&entity_id) {
            files[i].label_ids.push(row.get(1)?);
        }
    }
    fill_links(conn, &mut files, "e.space_id = ?1", space_id)?;
    fill_text_states(conn, &mut files)?;
    Ok(files)
}

pub fn get_file(conn: &Connection, entity_id: &str) -> AppResult<FileEntity> {
    let mut file = conn
        .query_row(
            &format!("{FILE_SELECT} WHERE e.id = ?1"),
            params![entity_id],
            row_to_file,
        )
        .map_err(|_| AppError::NotFound(format!("file {entity_id}")))?;
    resolve_reference(conn, &mut file)?;
    file.label_ids = crate::db::labels::label_ids_for(conn, entity_id)?;
    file.indexed_content = Some(indexed_content_for(conn, entity_id)?);
    fill_links(
        conn,
        std::slice::from_mut(&mut file),
        "e.id = ?1",
        entity_id,
    )?;
    fill_text_states(conn, std::slice::from_mut(&mut file))?;
    Ok(file)
}

/// Where the bytes of a File are on this device, if it has any.
fn bytes_path(file: &FileEntity) -> Option<&str> {
    file.local_path.as_deref().or(file.source_path.as_deref())
}

fn fill_text_states(conn: &Connection, files: &mut [FileEntity]) -> AppResult<()> {
    for file in files {
        let path = file.local_path.as_deref().or(file.source_path.as_deref());
        let indexable = path.is_some_and(is_indexable);
        let (state, error) = file_texts::state(
            conn,
            &file.entity.id,
            path,
            file.has_indexed_content,
            indexable,
        )?;
        file.text_state = state;
        file.text_error = error;
    }
    Ok(())
}

/// The search text of a File, empty when it has none.
pub(crate) fn content(conn: &Connection, entity_id: &str) -> AppResult<String> {
    indexed_content_for(conn, entity_id)
}

/// Every File whose bytes this device has, newest first, with where they are.
pub(crate) fn readable_files(conn: &Connection) -> AppResult<Vec<(String, String)>> {
    let mut statement = conn.prepare(&format!(
        "{FILE_SELECT} WHERE e.deleted_at IS NULL ORDER BY e.created_at DESC"
    ))?;
    let rows = statement.query_map([], row_to_file)?;
    let mut found = Vec::new();
    for file in rows {
        let mut file = file?;
        resolve_reference(conn, &mut file)?;
        if let Some(path) = bytes_path(&file).filter(|p| Path::new(p).is_file()) {
            found.push((file.entity.id.clone(), path.to_string()));
        }
    }
    Ok(found)
}

/// Asks for one File to be read again, whether or not it has search text. A File with
/// no bytes on this device (a link, a reference whose source moved) is left alone.
pub fn request_reading(conn: &Connection, entity_id: &str) -> AppResult<Option<Job>> {
    let job = job_of(conn, entity_id)?;
    if let Some(job) = &job {
        file_texts::request(conn, job)?;
    }
    Ok(job)
}

/// What reading this File takes, when its bytes are on this device.
pub fn job_of(conn: &Connection, entity_id: &str) -> AppResult<Option<Job>> {
    let file = get_file(conn, entity_id)?;
    Ok(bytes_path(&file)
        .filter(|p| Path::new(p).is_file())
        .map(|path| Job {
            entity_id: entity_id.to_string(),
            path: path.to_string(),
        }))
}

/// Re-reads one File now, regardless of whether it already has search text — e.g. to
/// try again after an update.
pub fn reindex_file(conn: &Connection, entity_id: &str) -> AppResult<FileEntity> {
    if let Some(job) = request_reading(conn, entity_id)? {
        file_texts::read_now(conn, &job, &mut *inline_reader())?;
    }
    get_file(conn, entity_id)
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ReindexSummary {
    pub checked: u32,
    pub reindexed: u32,
}

/// Every File without search text that this device could read, in one Space or all.
pub fn files_needing_reindex(
    conn: &Connection,
    space_id: Option<&str>,
) -> AppResult<Vec<FileEntity>> {
    let mut stmt = conn.prepare(&format!(
        "{FILE_SELECT} WHERE e.deleted_at IS NULL AND (?1 IS NULL OR e.space_id = ?1) \
         ORDER BY e.created_at ASC"
    ))?;
    let rows = stmt.query_map(params![space_id], row_to_file)?;
    let mut files: Vec<FileEntity> = rows.collect::<Result<Vec<_>, _>>()?;
    for file in &mut files {
        resolve_reference(conn, file)?;
    }
    Ok(files.into_iter().filter(|f| f.needs_reindex).collect())
}

/// The batch "Reindex": asks for every File without search text to be read again, and
/// returns what to read.
pub fn request_missing(conn: &Connection, space_id: Option<&str>) -> AppResult<Vec<Job>> {
    let mut jobs = Vec::new();
    for file in files_needing_reindex(conn, space_id)? {
        jobs.extend(request_reading(conn, &file.entity.id)?);
    }
    Ok(jobs)
}

/// [`request_missing`], read on the spot (the CLI's `reindex`).
pub fn reindex_missing(conn: &Connection, space_id: Option<&str>) -> AppResult<ReindexSummary> {
    let jobs = request_missing(conn, space_id)?;
    let mut reader = inline_reader();
    let mut reindexed = 0;
    for job in &jobs {
        if file_texts::read_now(conn, job, &mut *reader)? {
            reindexed += 1;
        }
    }
    Ok(ReindexSummary {
        checked: jobs.len() as u32,
        reindexed,
    })
}

fn reindex_missing_bulk_action(
    conn: &Connection,
    space_id: Option<&str>,
) -> AppResult<serde_json::Value> {
    crate::error::to_json(reindex_missing(conn, space_id)?)
}

inventory::submit! {
    crate::db::schema::BulkActionDef {
        entity_type: "file",
        name: "reindex",
        description: "Reads every File without search text again (never read, no words found, \
                      or it could not be read). Safe to run repeatedly; a File that has \
                      search text is left untouched.",
        run: reindex_missing_bulk_action,
    }
}

/// Corrects when a File was added. This replaces `entity.created_at` itself
/// (rather than layering a second, divergent date on top), so every date the
/// user sees for the file — the detail view, the list and grid, sort and group
/// order — agrees that it was really added on `day` (`YYYY-MM-DD`).
pub fn set_added_at(conn: &Connection, entity_id: &str, day: &str) -> AppResult<FileEntity> {
    chrono::NaiveDate::parse_from_str(day, "%Y-%m-%d")
        .map_err(|e| AppError::InvalidInput(format!("invalid date '{day}': {e}")))?;
    let created_at = format!("{day}T00:00:00+00:00");
    let affected = conn.execute(
        "UPDATE entities SET created_at = ?1, updated_at = ?2 WHERE id = ?3 AND type = 'file'",
        params![created_at, super::now(), entity_id],
    )?;
    if affected == 0 {
        return Err(AppError::NotFound(format!("file {entity_id}")));
    }
    get_file(conn, entity_id)
}

// --- CLI schema registration (PLAN.md §1/§3) -------------------------------

const FILE_FIELDS: &[FieldDef] = &[
    FieldDef {
        name: "localPath",
        kind: FieldKind::Text,
        required_on_create: false,
        writable_on_update: true,
        description:
            "Path to a local file to copy in and attach. Exactly one of localPath/url is required on create. \
             On update it replaces the stored copy with a newer version (same entity, labels and relationships; \
             the previous copy stays on disk).",
    },
    FieldDef {
        name: "sourcePath",
        kind: FieldKind::Text,
        required_on_create: false,
        writable_on_update: false,
        description: "Path to a local file to reference where it is, without copying it. It follows \
                      edits to the original but breaks if that is moved; set copyIntoStorage=true to copy it in.",
    },
    FieldDef {
        name: "linkUrl",
        kind: FieldKind::Text,
        required_on_create: false,
        writable_on_update: false,
        description: "A web address to keep as a link without downloading it. The File shows \
                      whether the link answers (`check`), and `copyIntoStorage=true` downloads it \
                      later. Use `url` instead to download it now.",
    },
    FieldDef {
        name: "copyIntoStorage",
        kind: FieldKind::Boolean,
        required_on_create: false,
        writable_on_update: true,
        description: "Update only: true copies a referenced file (sourcePath) or downloads a kept link (linkUrl) into Nookly's own storage.",
    },
    FieldDef {
        name: "url",
        kind: FieldKind::Text,
        required_on_create: false,
        writable_on_update: false,
        description:
            "URL of a file to download and store, e.g. a PDF or a Google Drive, Dropbox or iCloud share \
                      link (the provider is detected). A URL that is a webpage is refused: make it a bookmark instead. \
                      Exactly one of localPath/url is required.",
    },
    FieldDef {
        name: "added",
        kind: FieldKind::Date,
        required_on_create: false,
        writable_on_update: true,
        description: "When the file was added. Defaults to the day it was imported or \
                      downloaded; editable to correct it, e.g. for files brought in from another tool. \
                      Replaces the file's created date outright, so the detail view, lists and sort/group \
                      order all agree on it.",
    },
    FieldDef {
        name: "reindexContent",
        kind: FieldKind::Boolean,
        required_on_create: false,
        writable_on_update: true,
        description: "Update only: true reads this File's text again, even if it \
                      already has search content. For every File missing an index at once, use the \
                      `reindex` bulk action instead: nookly cli file reindex [--space <space-id>].",
    },
];

fn cli_create_file(conn: &Connection, input: CreateInput) -> AppResult<serde_json::Value> {
    let local_path = crate::db::schema::field_str(&input.fields, "localPath");
    let url = crate::db::schema::field_str(&input.fields, "url");
    if let Some(link) = crate::db::schema::field_str(&input.fields, "linkUrl") {
        if local_path.is_some() || url.is_some() || input.fields.contains_key("sourcePath") {
            return Err(AppError::InvalidInput(
                "pass exactly one of --field localPath=..., sourcePath=..., url=... or linkUrl=..."
                    .into(),
            ));
        }
        let title = Some(input.title.as_str());
        return crate::error::to_json(add_link(conn, input.space_id, &link, title)?);
    }
    if let Some(path) = crate::db::schema::field_str(&input.fields, "sourcePath") {
        if local_path.is_some() || url.is_some() {
            return Err(AppError::InvalidInput(
                "pass exactly one of --field localPath=..., sourcePath=... or url=...".into(),
            ));
        }
        let file = reference_file(conn, input.space_id, Path::new(&path))?;
        return crate::error::to_json(file);
    }
    let file = match (local_path, url) {
        (Some(path), None) => {
            let files_dir = crate::db::standalone_app_data_dir()
                .map_err(|e| AppError::Db(e.to_string()))?
                .join("files");
            import_file(conn, &files_dir, input.space_id, Path::new(&path))?
        }
        (None, Some(url)) => match download(&url)? {
            Download::File { filename, bytes } => {
                let files_dir = crate::db::standalone_app_data_dir()
                    .map_err(|e| AppError::Db(e.to_string()))?
                    .join("files");
                store_file(
                    conn,
                    &files_dir,
                    input.space_id,
                    &filename,
                    &bytes,
                    Some(&url),
                )?
            }
            Download::Webpage => {
                return Err(AppError::InvalidInput(format!(
                    "{url} is a webpage, not a file; save it as a bookmark: \
                     nookly cli bookmark create --space <id> --field url={url}"
                )))
            }
        },
        (Some(_), Some(_)) => {
            return Err(AppError::InvalidInput(
                "pass exactly one of --field localPath=... or --field url=..., not both".into(),
            ))
        }
        (None, None) => {
            return Err(AppError::InvalidInput(
                "one of --field localPath=... or --field url=... is required".into(),
            ))
        }
    };
    crate::error::to_json(file)
}

fn cli_update_file(conn: &Connection, id: &str, fields: &JsonMap) -> AppResult<serde_json::Value> {
    if let Some(path) = crate::db::schema::field_str(fields, "localPath") {
        let files_dir = crate::db::standalone_app_data_dir()
            .map_err(|e| AppError::Db(e.to_string()))?
            .join("files");
        // The old copy stays: `--dry-run` rolls back only the database.
        replace_file(conn, &files_dir, id, Path::new(&path))?;
    }
    if crate::db::schema::field_bool(fields, "copyIntoStorage") == Some(true) {
        let files_dir = crate::db::standalone_app_data_dir()
            .map_err(|e| AppError::Db(e.to_string()))?
            .join("files");
        let file = get_file(conn, id)?;
        match (
            &file.url,
            file.local_path.is_none() && file.source_path.is_none(),
        ) {
            // A kept link has no bytes yet: fetching them is its copy.
            (Some(link), true) => match download(link)? {
                Download::File { filename, bytes } => {
                    attach_download(conn, &files_dir, id, &filename, &bytes)?;
                }
                Download::Webpage => {
                    return Err(AppError::InvalidInput(format!(
                        "{link} is a webpage, not a file; convert it to a bookmark instead"
                    )))
                }
            },
            _ => {
                copy_into_storage(conn, &files_dir, id)?;
            }
        }
    }
    if let Some(added) = crate::db::schema::field_str(fields, "added") {
        set_added_at(conn, id, &added)?;
    }
    if crate::db::schema::field_bool(fields, "reindexContent") == Some(true) {
        reindex_file(conn, id)?;
    }
    cli_get_file(conn, id)
}

fn cli_get_file(conn: &Connection, id: &str) -> AppResult<serde_json::Value> {
    crate::error::to_json(get_file(conn, id)?)
}

fn cli_list_files(
    conn: &Connection,
    space_id: Option<&str>,
    _include_deleted: bool,
) -> AppResult<Vec<serde_json::Value>> {
    let space_id = space_id
        .ok_or_else(|| AppError::InvalidInput("file list requires --space <space-id>".into()))?;
    list_files(conn, space_id)?
        .into_iter()
        .map(crate::error::to_json)
        .collect::<crate::error::AppResult<Vec<_>>>()
}

inventory::submit! {
    crate::db::schema::ComputedFieldDef {
        entity_type: "file",
        name: "origin",
        kind: FieldKind::Text,
        description: "Read only. Where an imported File came from, as a key the importing module \
                      chose (a file from Moodle is `moodle:<its address>`); `null` for any other File.",
    }
}

inventory::submit! {
    crate::db::schema::ComputedFieldDef {
        entity_type: "file",
        name: "attachedTo",
        kind: FieldKind::Object,
        description: "Read only. A JSON array of the live entities this File is attached to, by title \
                      (whatever has it as an `attached-file`). Empty for a File nothing holds.",
    }
}

inventory::submit! {
    crate::db::schema::ComputedFieldDef {
        entity_type: "file",
        name: "courses",
        kind: FieldKind::Object,
        description: "Read only. A JSON array of the live Courses this File belongs to: attached to \
                      one directly, or to something linked to one (an Assignment, an Exam, a Session). \
                      Empty for a File that is in no Course.",
    }
}

inventory::submit! {
    crate::db::schema::ComputedFieldDef {
        entity_type: "file",
        name: "needsReindex",
        kind: FieldKind::Boolean,
        description: "Read only. True for a File with something to read (a document, a picture, \
                      text) and no search content yet. See textState and the `reindex` bulk action.",
    }
}

inventory::submit! {
    crate::db::schema::ComputedFieldDef {
        entity_type: "file",
        name: "textState",
        kind: FieldKind::Text,
        description: "Read only. Where the File's search text is: waiting, reading, searchable, \
                      noText or failed. Null for a File with nothing to read.",
    }
}

inventory::submit! {
    crate::db::schema::ComputedFieldDef {
        entity_type: "file",
        name: "textError",
        kind: FieldKind::Text,
        description: "Read only. Why a failed File could not be read: locked, damaged, timeout, \
                      crashed, unavailable or missing.",
    }
}

inventory::submit! {
    crate::db::schema::ComputedFieldDef {
        entity_type: "file",
        name: "blob",
        kind: FieldKind::Text,
        description: "Read only. The SHA-256 of the File's contents in the signed in account's \
                      storage, set once they are uploaded; null until then and when sync is off. \
                      Another device downloads the contents by it.",
    }
}

inventory::submit! {
    crate::db::schema::ComputedFieldDef {
        entity_type: "file",
        name: "indexedContent",
        kind: FieldKind::LongText,
        description: "Read only. The full text last extracted/OCR'd for this File — the exact \
                      content `search` matches against. Only populated by `get` (a single File by \
                      id); `list` always returns `null` here to keep listing many Files cheap \
                      regardless of their extracted text size.",
    }
}

inventory::submit! {
    EntitySchemaDef {
        entity_type: "file",
        supports_blocks: false,
        description: "A file stored in Nookly: imported from disk or downloaded from a link.",
        fields: FILE_FIELDS,
        relationship_types: &["attached-file", "relates-to"],
        create: cli_create_file,
        update: cli_update_file,
        get: cli_get_file,
        list: cli_list_files,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;

    /// A minimal, valid .docx: the reader needs a real
    /// zip with `word/document.xml`.
    fn write_docx(path: &Path, body_text: &str) {
        let file = std::fs::File::create(path).unwrap();
        let mut zip = zip::ZipWriter::new(file);
        let options = zip::write::SimpleFileOptions::default()
            .compression_method(zip::CompressionMethod::Stored);
        zip.start_file("word/document.xml", options).unwrap();
        let paragraph = if body_text.is_empty() {
            String::new()
        } else {
            format!("<w:p><w:r><w:t>{body_text}</w:t></w:r></w:p>")
        };
        zip.write_all(
            format!(r#"<w:document xmlns:w="ns"><w:body>{paragraph}</w:body></w:document>"#)
                .as_bytes(),
        )
        .unwrap();
        zip.finish().unwrap();
    }

    #[test]
    fn pasted_file_is_stored_under_a_safe_name() {
        let conn = crate::db::test_conn();
        let space =
            crate::db::spaces::create_space(&conn, "Work".into(), None, "#000".into()).unwrap();
        let dir = std::env::temp_dir().join(format!("nookly-paste-{}", crate::db::new_id()));
        let file = store_pasted_file(&conn, &dir, space.id.clone(), "..%2F..%2Fa%20b.png", b"png")
            .unwrap();
        assert_eq!(file.original_filename.as_deref(), Some("a b.png"));
        let path = file.local_path.unwrap();
        assert!(Path::new(&path).starts_with(&dir));
        assert_eq!(std::fs::read(&path).unwrap(), b"png");
        let unnamed = store_pasted_file(&conn, &dir, space.id, "", b"x").unwrap();
        assert_eq!(unnamed.original_filename.as_deref(), Some("pasted-file"));
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn import_with_details_names_labels_and_attaches_in_one_go() {
        let conn = crate::db::test_conn();
        let space = crate::db::test_space(&conn, "Uni");
        let course =
            crate::db::courses::create_course(&conn, space.id.clone(), "Maths".into()).unwrap();
        let lectures = crate::db::labels::create_label(
            &conn,
            space.id.clone(),
            "Lectures".into(),
            "#111".into(),
        )
        .unwrap();
        let dir = std::env::temp_dir().join(format!("nookly-details-{}", crate::db::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let source = dir.join("slides.pdf");
        std::fs::write(&source, b"pdf").unwrap();

        let file = import_file_with_details(
            &conn,
            &dir.join("store"),
            space.id.clone(),
            &source,
            ImportDetails {
                origin: Some("moodle:https://m.edu/f/slides.pdf".into()),
                title: Some("  Week 1 slides  ".into()),
                label_ids: vec![lectures.id.clone()],
                // The existing one is matched by name, ignoring case, and not duplicated.
                new_labels: vec![
                    NewLabel {
                        name: "MA1".into(),
                        color: "#222".into(),
                    },
                    NewLabel {
                        name: "lectures".into(),
                        color: "#333".into(),
                    },
                ],
                attach_to: vec![course.id.clone()],
            },
        )
        .unwrap();

        assert_eq!(file.entity.title, "Week 1 slides");
        assert_eq!(file.original_filename.as_deref(), Some("slides.pdf"));
        assert_eq!(
            file.origin.as_deref(),
            Some("moodle:https://m.edu/f/slides.pdf")
        );
        let names: Vec<String> = crate::db::labels::list_labels_for_entity(&conn, &file.entity.id)
            .unwrap()
            .into_iter()
            .map(|l| l.name)
            .collect();
        assert_eq!(names, vec!["Lectures", "MA1"]);
        let attached = crate::db::relationships::list_relationships(
            &conn,
            &course.id,
            crate::db::relationships::Direction::From,
        )
        .unwrap();
        assert_eq!(attached.len(), 1);
        assert_eq!(attached[0].to_entity_id, file.entity.id);
        assert_eq!(attached[0].relationship_type, "attached-file");
        // The listing carries the origin too.
        let listed = list_files(&conn, &space.id).unwrap();
        assert_eq!(listed[0].origin, file.origin);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn listed_files_carry_what_they_are_attached_to_and_its_courses() {
        let conn = crate::db::test_conn();
        let space = crate::db::test_space(&conn, "Uni");
        let maths =
            crate::db::courses::create_course(&conn, space.id.clone(), "Maths".into()).unwrap();
        let note = crate::db::entities::create_entity(
            &conn,
            space.id.clone(),
            "note".into(),
            "Week 1".into(),
            None,
        )
        .unwrap();
        let rel = |from: &str, to: &str, kind: &str| {
            crate::db::relationships::create_relationship(
                &conn,
                from.into(),
                to.into(),
                kind.into(),
                None,
                None,
            )
            .unwrap();
        };
        let dir = std::env::temp_dir().join(format!("nookly-links-{}", crate::db::new_id()));
        let stored =
            |name: &str| store_pasted_file(&conn, &dir, space.id.clone(), name, b"x").unwrap();
        let direct = stored("direct.txt");
        let through_note = stored("through-note.txt");
        let loose = stored("loose.txt");
        rel(&maths.id, &direct.entity.id, "attached-file");
        rel(&note.id, &through_note.entity.id, "attached-file");
        rel(&maths.id, &note.id, "course-notes");

        let listed = list_files(&conn, &space.id).unwrap();
        let find = |id: &str| listed.iter().find(|f| f.entity.id == id).unwrap();
        let titles = |list: &[Entity]| list.iter().map(|e| e.title.clone()).collect::<Vec<_>>();
        assert_eq!(titles(&find(&direct.entity.id).attached_to), vec!["Maths"]);
        assert_eq!(titles(&find(&direct.entity.id).courses), vec!["Maths"]);
        assert_eq!(
            titles(&find(&through_note.entity.id).attached_to),
            vec!["Week 1"]
        );
        assert_eq!(
            titles(&find(&through_note.entity.id).courses),
            vec!["Maths"]
        );
        assert!(find(&loose.entity.id).attached_to.is_empty());
        assert!(find(&loose.entity.id).courses.is_empty());
        // A single File carries them too, as the CLI's `get` shows it.
        assert_eq!(
            titles(&get_file(&conn, &through_note.entity.id).unwrap().courses),
            vec!["Maths"]
        );

        // A trashed owner or course no longer counts.
        crate::db::entities::soft_delete_entity(&conn, &note.id).unwrap();
        let listed = list_files(&conn, &space.id).unwrap();
        let find = |id: &str| listed.iter().find(|f| f.entity.id == id).unwrap();
        assert!(find(&through_note.entity.id).attached_to.is_empty());
        assert!(find(&through_note.entity.id).courses.is_empty());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn a_failed_import_with_details_leaves_nothing_behind() {
        let conn = crate::db::test_conn();
        let space = crate::db::test_space(&conn, "Uni");
        let dir = std::env::temp_dir().join(format!("nookly-details-{}", crate::db::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let source = dir.join("slides.pdf");
        std::fs::write(&source, b"pdf").unwrap();
        let store = dir.join("store");

        let result = import_file_with_details(
            &conn,
            &store,
            space.id.clone(),
            &source,
            ImportDetails {
                new_labels: vec![NewLabel {
                    name: "MA1".into(),
                    color: "#222".into(),
                }],
                attach_to: vec!["no-such-entity".into()],
                ..Default::default()
            },
        );

        assert!(result.is_err());
        assert!(list_files(&conn, &space.id).unwrap().is_empty());
        assert!(crate::db::labels::list_labels(&conn, &space.id)
            .unwrap()
            .is_empty());
        assert_eq!(std::fs::read_dir(&store).unwrap().count(), 0);
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn the_app_adds_files_without_reading_them_and_the_command_line_reads_at_once() {
        let conn = crate::db::test_conn();
        let space =
            crate::db::spaces::create_space(&conn, "Work".into(), None, "#000".into()).unwrap();
        let dir = std::env::temp_dir().join(format!("nookly-files-test-{}", crate::db::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let source = dir.join("notes.txt");
        std::fs::write(&source, "needle in the text").unwrap();
        let store = dir.join("store");

        // The command line: no one else would read it.
        let inline = import_file(&conn, &store, space.id.clone(), &source).unwrap();
        assert_eq!(inline.text_state, Some(TextState::Searchable));

        read_in_background(&conn).unwrap();
        let file = import_file(&conn, &store, space.id, &source).unwrap();
        assert!(
            file.needs_reindex,
            "not searchable until the reader gets to it"
        );
        assert_eq!(file.text_state, Some(TextState::Waiting));
        // The copy is on disk and the source untouched.
        assert!(std::path::Path::new(file.local_path.as_ref().unwrap()).exists());
        assert!(source.exists());
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn needs_reindex_reflects_whether_content_was_found() {
        let conn = crate::db::test_conn();
        let space =
            crate::db::spaces::create_space(&conn, "Work".into(), None, "#000".into()).unwrap();
        let dir = std::env::temp_dir().join(format!("nookly-test-{}", crate::db::new_id()));
        std::fs::create_dir_all(&dir).unwrap();

        // A docx with extractable text is indexed on import: no reindex needed.
        let source = dir.join("notes.docx");
        write_docx(&source, "Hello world");
        let file = import_file(&conn, &dir, space.id.clone(), &source).unwrap();
        assert!(!file.needs_reindex);

        // A docx with nothing to extract looks like "never tried" and stays
        // a reindex candidate, same as a file imported before this File type
        // became indexable — intentional (see `is_indexable` doc comment).
        let blank_source = dir.join("blank.docx");
        write_docx(&blank_source, "");
        let blank = import_file(&conn, &dir, space.id.clone(), &blank_source).unwrap();
        assert!(blank.needs_reindex);

        // A type with no extractor at all is never a candidate.
        let video_source = dir.join("clip.mp4");
        std::fs::write(&video_source, b"whatever").unwrap();
        let video = import_file(&conn, &dir, space.id, &video_source).unwrap();
        assert!(!video.needs_reindex);
    }

    #[test]
    fn plain_text_files_are_indexed_by_extension_or_by_sniffing_content() {
        let conn = crate::db::test_conn();
        let space =
            crate::db::spaces::create_space(&conn, "Work".into(), None, "#000".into()).unwrap();
        let dir = std::env::temp_dir().join(format!("nookly-test-{}", crate::db::new_id()));
        std::fs::create_dir_all(&dir).unwrap();

        // A recognized text/code extension is indexed directly, no sniffing needed.
        let rs_source = dir.join("main.rs");
        std::fs::write(&rs_source, b"fn main() { println!(\"hi\"); }").unwrap();
        let rs_file = import_file(&conn, &dir, space.id.clone(), &rs_source).unwrap();
        assert!(!rs_file.needs_reindex);
        assert_eq!(
            get_file(&conn, &rs_file.entity.id)
                .unwrap()
                .indexed_content
                .as_deref(),
            Some("fn main() { println!(\"hi\"); }")
        );

        // No extension at all (README, Dockerfile, a dotfile) still gets
        // indexed once its content is sniffed as text.
        let readme_source = dir.join("README");
        std::fs::write(&readme_source, b"Project notes").unwrap();
        let readme = import_file(&conn, &dir, space.id.clone(), &readme_source).unwrap();
        assert!(!readme.needs_reindex);
        assert_eq!(
            get_file(&conn, &readme.entity.id)
                .unwrap()
                .indexed_content
                .as_deref(),
            Some("Project notes")
        );

        // An unrecognized extension is still sniffed and indexed if its
        // content looks like text.
        let custom_source = dir.join("data.myformat");
        std::fs::write(&custom_source, b"key: value").unwrap();
        let custom = import_file(&conn, &dir, space.id.clone(), &custom_source).unwrap();
        assert!(!custom.needs_reindex);

        // A NUL byte in the sample reads as binary, so it's never a
        // reindex candidate even with no extension at all.
        let binary_source = dir.join("blob");
        std::fs::write(&binary_source, [0u8, 1, 2, 3]).unwrap();
        let binary = import_file(&conn, &dir, space.id, &binary_source).unwrap();
        assert!(!binary.needs_reindex);
        assert_eq!(
            get_file(&conn, &binary.entity.id).unwrap().indexed_content,
            Some(String::new())
        );
    }

    #[test]
    fn reindex_missing_only_touches_files_without_content_and_reports_counts() {
        let conn = crate::db::test_conn();
        let space =
            crate::db::spaces::create_space(&conn, "Work".into(), None, "#000".into()).unwrap();
        let dir = std::env::temp_dir().join(format!("nookly-test-{}", crate::db::new_id()));
        std::fs::create_dir_all(&dir).unwrap();

        let indexed_source = dir.join("indexed.docx");
        write_docx(&indexed_source, "Already searchable");
        let indexed = import_file(&conn, &dir, space.id.clone(), &indexed_source).unwrap();

        let blank_source = dir.join("blank.docx");
        write_docx(&blank_source, "");
        let blank = import_file(&conn, &dir, space.id.clone(), &blank_source).unwrap();
        assert!(blank.needs_reindex);

        // Simulates a file imported before this File type became indexable:
        // the extractor now finds text, but nothing has re-run it yet.
        let stale_source = dir.join("stale.docx");
        write_docx(&stale_source, "Found on reindex");
        let stale = import_file(&conn, &dir, space.id.clone(), &stale_source).unwrap();
        crate::db::search::index_entity_content(&conn, &stale.entity.id, "").unwrap();
        assert!(files_needing_reindex(&conn, Some(&space.id))
            .unwrap()
            .iter()
            .any(|f| f.entity.id == stale.entity.id));

        let summary = reindex_missing(&conn, Some(&space.id)).unwrap();
        assert_eq!(summary.checked, 2);
        assert_eq!(summary.reindexed, 1);

        assert!(!get_file(&conn, &indexed.entity.id).unwrap().needs_reindex);
        assert!(!get_file(&conn, &stale.entity.id).unwrap().needs_reindex);
        assert!(get_file(&conn, &blank.entity.id).unwrap().needs_reindex);
    }

    #[test]
    fn reindex_asks_for_every_file_without_content_even_with_nothing_found_before() {
        let conn = crate::db::test_conn();
        let space =
            crate::db::spaces::create_space(&conn, "Work".into(), None, "#000".into()).unwrap();
        let dir = std::env::temp_dir().join(format!("nookly-test-{}", crate::db::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let indexed_source = dir.join("indexed.docx");
        write_docx(&indexed_source, "Already searchable");
        import_file(&conn, &dir, space.id.clone(), &indexed_source).unwrap();
        let blank_source = dir.join("blank.docx");
        write_docx(&blank_source, "");
        let blank = import_file(&conn, &dir, space.id.clone(), &blank_source).unwrap();
        assert_eq!(blank.text_state, Some(TextState::NoText));

        let jobs = request_missing(&conn, Some(&space.id)).unwrap();
        assert_eq!(jobs.len(), 1);
        assert_eq!(jobs[0].entity_id, blank.entity.id);
        assert_eq!(Some(jobs[0].path.as_str()), blank.local_path.as_deref());
        let waiting = get_file(&conn, &blank.entity.id).unwrap();
        assert_eq!(waiting.text_state, Some(TextState::Waiting));
    }

    #[test]
    fn a_replaced_file_does_not_keep_the_words_of_the_old_one() {
        let conn = crate::db::test_conn();
        let space = crate::db::test_space(&conn, "Work");
        let dir = std::env::temp_dir().join(format!("nookly-test-{}", crate::db::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let before = dir.join("a.txt");
        std::fs::write(&before, "old words").unwrap();
        let file = import_file(&conn, &dir.join("store"), space.id, &before).unwrap();
        let after = dir.join("b.bin");
        std::fs::write(&after, [0u8, 1, 2]).unwrap();

        let (replaced, _) =
            replace_file(&conn, &dir.join("store"), &file.entity.id, &after).unwrap();

        assert_eq!(content(&conn, &replaced.entity.id).unwrap(), "");
        let _ = std::fs::remove_dir_all(dir);
    }

    #[test]
    fn reindex_content_field_reindexes_via_cli_update() {
        let conn = crate::db::test_conn();
        let space =
            crate::db::spaces::create_space(&conn, "Work".into(), None, "#000".into()).unwrap();
        let dir = std::env::temp_dir().join(format!("nookly-test-{}", crate::db::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let source = dir.join("stale.docx");
        write_docx(&source, "Content here");
        let file = import_file(&conn, &dir, space.id, &source).unwrap();
        crate::db::search::index_entity_content(&conn, &file.entity.id, "").unwrap();
        assert!(get_file(&conn, &file.entity.id).unwrap().needs_reindex);

        let mut fields = JsonMap::new();
        fields.insert("reindexContent".into(), serde_json::json!(true));
        let updated = cli_update_file(&conn, &file.entity.id, &fields).unwrap();
        assert_eq!(updated["needsReindex"], false);
    }

    #[test]
    fn reindex_bulk_action_and_computed_field_are_registered_for_file() {
        assert!(crate::db::schema::bulk_actions("file")
            .iter()
            .any(|a| a.name == "reindex"));
        assert!(crate::db::schema::computed_fields("file")
            .iter()
            .any(|f| f.name == "needsReindex"));
    }

    #[test]
    fn share_links_become_direct_downloads() {
        assert_eq!(
            direct_download_url("https://drive.google.com/file/d/abc-1/view?usp=sharing"),
            "https://drive.google.com/uc?export=download&id=abc-1"
        );
        assert_eq!(
            direct_download_url("https://docs.google.com/document/d/xyz/edit"),
            "https://docs.google.com/document/d/xyz/export?format=pdf"
        );
        assert_eq!(
            direct_download_url("https://docs.google.com/presentation/d/xyz/edit#slide=1"),
            "https://docs.google.com/presentation/d/xyz/export/pdf"
        );
        assert_eq!(
            direct_download_url("https://www.dropbox.com/s/k/report.pdf?dl=0"),
            "https://www.dropbox.com/s/k/report.pdf?dl=1"
        );
        assert_eq!(
            direct_download_url("https://example.com/a.pdf"),
            "https://example.com/a.pdf"
        );
    }

    #[test]
    fn file_names_from_headers_and_urls() {
        assert_eq!(
            filename_from_disposition("attachment; filename=\"Q3 report.pdf\"").as_deref(),
            Some("Q3 report.pdf")
        );
        assert_eq!(
            filename_from_disposition("attachment; filename*=UTF-8''%C3%9Cbung%201.pdf").as_deref(),
            Some("Übung 1.pdf")
        );
        assert_eq!(
            filename_from_url("https://x.dev/files/Ma_VK25.pdf?x=1").as_deref(),
            Some("Ma_VK25.pdf")
        );
        // Folders and a leading dot are dropped, so a name can't escape storage.
        assert_eq!(
            filename_from_disposition("attachment; filename=\"../../.ssh\"").as_deref(),
            Some("ssh")
        );
        assert_eq!(
            with_extension("export".into(), "application/pdf"),
            "export.pdf"
        );
        assert_eq!(with_extension("a.png".into(), "application/pdf"), "a.png");
    }

    #[test]
    fn a_file_from_a_link_converts_to_a_bookmark_in_place() {
        let conn = crate::db::test_conn();
        let space =
            crate::db::spaces::create_space(&conn, "Work".into(), None, "#000".into()).unwrap();
        let dir = std::env::temp_dir().join(format!("nookly-test-{}", crate::db::new_id()));
        let file = store_file(
            &conn,
            &dir,
            space.id.clone(),
            "page.html",
            b"<html>",
            Some("https://example.com/page"),
        )
        .unwrap();
        let label =
            crate::db::labels::create_label(&conn, space.id.clone(), "Read".into(), "#f00".into())
                .unwrap();
        crate::db::labels::attach_label(&conn, &file.entity.id, &label.id).unwrap();

        crate::db::schema::convert(&conn, &file.entity.id, "bookmark").unwrap();
        let bookmark = crate::db::bookmarks::get_bookmark(&conn, &file.entity.id).unwrap();
        assert_eq!(bookmark.url, "https://example.com/page");
        assert!(bookmark.entity.key.starts_with("BMK-"));
        assert_eq!(bookmark.label_ids, vec![label.id]);
        assert!(get_file(&conn, &file.entity.id).is_err());

        let imported = store_file(&conn, &dir, space.id, "a.pdf", b"%PDF", None).unwrap();
        assert!(crate::db::schema::convert(&conn, &imported.entity.id, "bookmark").is_err());
        assert!(crate::db::schema::convert(&conn, &imported.entity.id, "task").is_err());
    }

    #[test]
    fn replacing_keeps_the_entity_and_follows_an_untouched_title() {
        let conn = crate::db::test_conn();
        let space =
            crate::db::spaces::create_space(&conn, "Work".into(), None, "#000".into()).unwrap();
        let dir = std::env::temp_dir().join(format!("nookly-test-{}", crate::db::new_id()));
        let file = store_file(&conn, &dir, space.id, "v1.pdf", b"one", None).unwrap();
        let source = dir.join("v2.pdf");
        std::fs::write(&source, b"two").unwrap();

        let (replaced, old) = replace_file(&conn, &dir, &file.entity.id, &source).unwrap();
        assert_eq!(replaced.entity.id, file.entity.id);
        assert_eq!(replaced.entity.key, file.entity.key);
        assert_eq!(replaced.entity.title, "v2.pdf");
        assert_eq!(replaced.original_filename.as_deref(), Some("v2.pdf"));
        assert_eq!(std::fs::read(replaced.local_path.unwrap()).unwrap(), b"two");
        assert_eq!(old, file.local_path);
    }

    #[test]
    fn a_referenced_file_copies_into_storage_later() {
        let conn = crate::db::test_conn();
        let space =
            crate::db::spaces::create_space(&conn, "Work".into(), None, "#000".into()).unwrap();
        let dir = std::env::temp_dir().join(format!("nookly-test-{}", crate::db::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let original = dir.join("notes.md");
        std::fs::write(&original, b"# hi").unwrap();

        let file = reference_file(&conn, space.id.clone(), &original).unwrap();
        assert!(file.local_path.is_none());
        assert_eq!(
            file.source_path.as_deref(),
            Some(original.to_str().unwrap())
        );
        assert!(reference_file(&conn, space.id, &dir.join("missing.md")).is_err());

        let copied = copy_into_storage(&conn, &dir.join("files"), &file.entity.id).unwrap();
        assert_eq!(copied.entity.id, file.entity.id);
        assert_eq!(std::fs::read(copied.local_path.unwrap()).unwrap(), b"# hi");
        assert_eq!(copied.source_path, file.source_path);
    }

    #[test]
    fn provider_detection() {
        assert_eq!(
            detect_provider("https://drive.google.com/file/d/x"),
            Some("google_drive")
        );
        assert_eq!(
            detect_provider("https://www.dropbox.com/s/x"),
            Some("dropbox")
        );
        assert_eq!(detect_provider("https://example.com/doc"), None);
    }

    #[test]
    fn list_and_get_carry_label_ids_sorted_by_name() {
        let conn = crate::db::test_conn();
        let space =
            crate::db::spaces::create_space(&conn, "Work".into(), None, "#000".into()).unwrap();
        let dir = std::env::temp_dir().join(format!("nookly-test-{}", crate::db::new_id()));
        let file = store_file(&conn, &dir, space.id.clone(), "a.pdf", b"%PDF", None).unwrap();
        let unlabeled = store_file(&conn, &dir, space.id.clone(), "b.pdf", b"%PDF", None).unwrap();

        let zeta =
            crate::db::labels::create_label(&conn, space.id.clone(), "Zeta".into(), "#f00".into())
                .unwrap();
        let alpha =
            crate::db::labels::create_label(&conn, space.id.clone(), "Alpha".into(), "#0f0".into())
                .unwrap();
        crate::db::labels::attach_label(&conn, &file.entity.id, &zeta.id).unwrap();
        crate::db::labels::attach_label(&conn, &file.entity.id, &alpha.id).unwrap();

        let listed = list_files(&conn, &space.id).unwrap();
        let labeled = listed
            .iter()
            .find(|f| f.entity.id == file.entity.id)
            .unwrap();
        assert_eq!(labeled.label_ids, vec![alpha.id.clone(), zeta.id.clone()]);
        let still_unlabeled = listed
            .iter()
            .find(|f| f.entity.id == unlabeled.entity.id)
            .unwrap();
        assert!(still_unlabeled.label_ids.is_empty());

        assert_eq!(
            get_file(&conn, &file.entity.id).unwrap().label_ids,
            vec![alpha.id, zeta.id]
        );
    }

    #[test]
    fn get_file_reads_indexed_content_but_list_files_does_not() {
        let conn = crate::db::test_conn();
        let space =
            crate::db::spaces::create_space(&conn, "Work".into(), None, "#000".into()).unwrap();
        let dir = std::env::temp_dir().join(format!("nookly-test-{}", crate::db::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let source = dir.join("notes.docx");
        write_docx(&source, "Hello world");
        let file = import_file(&conn, &dir, space.id.clone(), &source).unwrap();

        assert_eq!(
            get_file(&conn, &file.entity.id)
                .unwrap()
                .indexed_content
                .as_deref(),
            Some("Hello world")
        );

        let listed = list_files(&conn, &space.id).unwrap();
        let listed_file = listed
            .iter()
            .find(|f| f.entity.id == file.entity.id)
            .unwrap();
        assert_eq!(listed_file.indexed_content, None);
    }
}
