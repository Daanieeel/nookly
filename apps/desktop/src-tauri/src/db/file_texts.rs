//! The text read from Files, for search.
//!
//! A result (`file_texts`) says which contents of a File were read, by which kind of
//! device, and whether there were words. The words are a compressed file of their own
//! that file sync carries between devices. Where this device is with each File
//! (`file_reads`) stays here.
//!
//! Every device uses the same result: made from the File's current contents, text over
//! none, then macOS before iOS before the others, then the newer reader. The search
//! index is rebuilt from it, and is never emptied by a result without text.

use std::io::{Read, Write};
use std::path::{Path, PathBuf};

use rusqlite::{params, Connection, OptionalExtension};
use sha2::{Digest, Sha256};

use crate::error::{AppError, AppResult};
use crate::extract::{self, worker::FileReader, FailReason, Outcome};

/// Where result files live, next to the database.
pub const TEXT_FOLDER: &str = "file-text";

/// How often a File is tried again after a failure that may pass.
const MAX_ATTEMPTS: i64 = 3;

const STATUS_TEXT: &str = "text";
const STATUS_EMPTY: &str = "empty";

/// How good a platform's reading is; the higher wins.
fn rank(platform: &str) -> i64 {
    match platform {
        "macos" => 3,
        "ios" => 2,
        _ => 1,
    }
}

/// Whether a File's text is there, and if not, why.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub enum TextState {
    Waiting,
    Reading,
    Searchable,
    NoText,
    /// It has a password, and nothing has read it with one.
    Locked,
    Failed,
}

#[derive(Debug, Clone)]
struct TextResult {
    platform: String,
    source_blob: String,
    status: String,
    engine_version: i64,
    path: Option<String>,
}

#[derive(Debug, Clone)]
struct ReadRow {
    path: String,
    source_blob: Option<String>,
    state: String,
    reason: Option<String>,
    attempts: i64,
    engine_version: i64,
    forced: bool,
}

/// The folder of result files for the database behind `conn`.
pub fn text_dir(conn: &Connection) -> PathBuf {
    match conn.path().filter(|p| !p.is_empty()).map(Path::new) {
        Some(database) => database
            .parent()
            .map_or_else(|| PathBuf::from(TEXT_FOLDER), |dir| dir.join(TEXT_FOLDER)),
        // A database in memory only exists in tests.
        None => std::env::temp_dir().join("nookly-test-file-text"),
    }
}

/// The SHA-256 of a file's contents.
pub fn hash_file(path: &Path) -> std::io::Result<String> {
    let mut file = std::fs::File::open(path)?;
    let mut hasher = Sha256::new();
    let mut buffer = vec![0_u8; 1 << 16];
    loop {
        let read = file.read(&mut buffer)?;
        if read == 0 {
            break;
        }
        hasher.update(&buffer[..read]);
    }
    Ok(hex(&hasher.finalize()))
}

fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

fn io(error: std::io::Error) -> AppError {
    AppError::Io(error.to_string())
}

/// Writes `text` compressed into `dir`, named by the hash of what is written. The same
/// text always makes the same file.
fn write_text(dir: &Path, text: &str) -> AppResult<PathBuf> {
    let mut encoder = flate2::GzBuilder::new().write(Vec::new(), flate2::Compression::default());
    encoder.write_all(text.as_bytes()).map_err(io)?;
    let bytes = encoder.finish().map_err(io)?;
    let path = dir.join(format!("{}.txt.gz", hex(&Sha256::digest(&bytes))));
    if !path.is_file() {
        std::fs::create_dir_all(dir).map_err(io)?;
        let partial = dir.join(format!(".{}.partial", super::new_id()));
        std::fs::write(&partial, &bytes).map_err(io)?;
        std::fs::rename(&partial, &path).map_err(io)?;
    }
    Ok(path)
}

/// The text of a result file.
pub fn read_text(path: &Path) -> Option<String> {
    let file = std::fs::File::open(path).ok()?;
    let mut text = String::new();
    flate2::read::GzDecoder::new(file)
        .read_to_string(&mut text)
        .ok()?;
    Some(text)
}

fn results(conn: &Connection, entity_id: &str) -> AppResult<Vec<TextResult>> {
    let mut statement = conn.prepare_cached(
        "SELECT platform, source_blob, status, engine_version, path FROM file_texts \
         WHERE entity_id = ?1",
    )?;
    let rows = statement.query_map(params![entity_id], |row| {
        Ok(TextResult {
            platform: row.get(0)?,
            source_blob: row.get(1)?,
            status: row.get(2)?,
            engine_version: row.get(3)?,
            path: row.get(4)?,
        })
    })?;
    Ok(rows.collect::<Result<_, _>>()?)
}

fn read_row(conn: &Connection, entity_id: &str) -> AppResult<Option<ReadRow>> {
    Ok(conn
        .query_row(
            "SELECT path, source_blob, state, reason, attempts, engine_version, forced \
             FROM file_reads WHERE entity_id = ?1",
            params![entity_id],
            |row| {
                Ok(ReadRow {
                    path: row.get(0)?,
                    source_blob: row.get(1)?,
                    state: row.get(2)?,
                    reason: row.get(3)?,
                    attempts: row.get(4)?,
                    engine_version: row.get(5)?,
                    forced: row.get(6)?,
                })
            },
        )
        .optional()?)
}

/// The hash of the contents the File has now: what this device read at the path the File
/// still has, else what the account holds.
fn current_source(
    conn: &Connection,
    entity_id: &str,
    path: Option<&str>,
) -> AppResult<Option<String>> {
    if let Some(row) = read_row(conn, entity_id)? {
        if path == Some(row.path.as_str()) && row.source_blob.is_some() {
            return Ok(row.source_blob);
        }
    }
    Ok(conn
        .query_row(
            "SELECT blob FROM files WHERE entity_id = ?1",
            params![entity_id],
            |row| row.get(0),
        )
        .optional()?
        .flatten())
}

/// Puts the best result's text into the search index. Does nothing when no result for
/// the current contents has text this device holds: search content is never removed.
pub fn refresh_search(conn: &Connection, entity_id: &str) -> AppResult<bool> {
    let path: Option<String> = conn
        .query_row(
            "SELECT COALESCE(local_path, source_path) FROM files WHERE entity_id = ?1",
            params![entity_id],
            |row| row.get(0),
        )
        .optional()?
        .flatten();
    let current = current_source(conn, entity_id, path.as_deref())?;
    let mut candidates: Vec<TextResult> = results(conn, entity_id)?
        .into_iter()
        .filter(|r| r.status == STATUS_TEXT && Some(&r.source_blob) == current.as_ref())
        .collect();
    candidates.sort_by_key(|r| std::cmp::Reverse((rank(&r.platform), r.engine_version)));
    let Some(text) = candidates
        .iter()
        .filter_map(|r| r.path.as_deref())
        .find_map(|p| read_text(Path::new(p)))
    else {
        return Ok(false);
    };
    super::search::index_entity_content(conn, entity_id, &text)?;
    Ok(true)
}

/// Points a result another device made at its downloaded text, and puts it into search
/// if it is the best one. `id` is the result's, not the File's.
pub fn attach_synced(conn: &Connection, id: &str, path: &str) -> AppResult<()> {
    conn.execute(
        "UPDATE file_texts SET path = ?1 WHERE id = ?2",
        params![path, id],
    )?;
    let entity_id: Option<String> = conn
        .query_row(
            "SELECT entity_id FROM file_texts WHERE id = ?1",
            params![id],
            |row| row.get(0),
        )
        .optional()?;
    if let Some(entity_id) = entity_id {
        refresh_search(conn, &entity_id)?;
    }
    Ok(())
}

/// Stores what a reader of `platform` found in the contents `source`: the text, or none.
/// A result of a newer reader stays, and a result without text never replaces one with
/// text for the same contents.
pub fn save_result(
    conn: &Connection,
    entity_id: &str,
    platform: &str,
    source: &str,
    engine_version: i64,
    text: Option<&str>,
) -> AppResult<()> {
    let existing = results(conn, entity_id)?
        .into_iter()
        .find(|r| r.platform == platform);
    if let Some(old) = &existing {
        let same = old.source_blob == source;
        if same && old.engine_version > engine_version {
            return Ok(());
        }
        if same && text.is_none() && old.status == STATUS_TEXT {
            return Ok(());
        }
    }
    let path = text
        .map(|text| write_text(&text_dir(conn), text))
        .transpose()?
        .map(|p| p.to_string_lossy().into_owned());
    let status = if text.is_some() {
        STATUS_TEXT
    } else {
        STATUS_EMPTY
    };
    // The same file keeps the hash it was sent under; new text is sent again.
    conn.execute(
        "INSERT INTO file_texts \
           (id, entity_id, platform, source_blob, status, engine_version, blob, path, updated_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, NULL, ?7, ?8) \
         ON CONFLICT (id) DO UPDATE SET source_blob = excluded.source_blob, \
           status = excluded.status, engine_version = excluded.engine_version, \
           blob = CASE WHEN file_texts.path IS excluded.path THEN file_texts.blob END, \
           path = excluded.path, updated_at = excluded.updated_at",
        params![
            format!("{entity_id}:{platform}"),
            entity_id,
            platform,
            source,
            status,
            engine_version,
            path,
            super::now(),
        ],
    )?;
    Ok(())
}

/// Whether `source` needs no reading on a device of `platform`: the Mac wants a result
/// of its own, the others take any. A result of an older reader of one's own is read
/// again.
fn is_satisfied(found: &[TextResult], platform: &str, source: &str) -> bool {
    found.iter().filter(|r| r.source_blob == source).any(|r| {
        if r.platform == platform {
            r.engine_version >= extract::ENGINE_VERSION
        } else {
            platform != "macos"
        }
    })
}

/// One File to read.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Job {
    pub entity_id: String,
    pub path: String,
}

fn needs_work(row: Option<&ReadRow>, path: &str) -> bool {
    let Some(row) = row else { return true };
    if row.path != path || row.forced {
        return true;
    }
    match row.state.as_str() {
        "done" | "failed" => row.engine_version < extract::ENGINE_VERSION,
        // Being read by someone: the command line, as the app reads one at a time.
        "reading" => false,
        _ => true,
    }
}

/// Every File this device has the bytes of and still has to look at: the ones asked
/// for first, then the newest.
pub fn pending(conn: &Connection) -> AppResult<Vec<Job>> {
    let mut jobs = Vec::new();
    for (entity_id, path) in super::files::readable_files(conn)? {
        let row = read_row(conn, &entity_id)?;
        if needs_work(row.as_ref(), &path) {
            let (forced, attempts) = row.map_or((false, 0), |r| (r.forced, r.attempts));
            jobs.push((forced, attempts, Job { entity_id, path }));
        }
    }
    // Stable: `readable_files` lists the newest first.
    jobs.sort_by_key(|(forced, attempts, _)| (!forced, *attempts));
    Ok(jobs.into_iter().map(|(_, _, job)| job).collect())
}

fn set_read(
    conn: &Connection,
    job: &Job,
    source: Option<&str>,
    state: &str,
    reason: Option<&str>,
    attempts: i64,
    forced: bool,
) -> AppResult<()> {
    conn.execute(
        "INSERT INTO file_reads \
           (entity_id, path, source_blob, state, reason, attempts, engine_version, forced, updated_at) \
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) \
         ON CONFLICT (entity_id) DO UPDATE SET path = excluded.path, \
           source_blob = excluded.source_blob, state = excluded.state, \
           reason = excluded.reason, attempts = excluded.attempts, \
           engine_version = excluded.engine_version, forced = excluded.forced, \
           updated_at = excluded.updated_at",
        params![
            job.entity_id,
            job.path,
            source,
            state,
            reason,
            attempts,
            extract::ENGINE_VERSION,
            forced,
            super::now(),
        ],
    )?;
    Ok(())
}

/// A File about to be read, as [`begin`] found it.
#[derive(Debug)]
pub struct Reading {
    job: Job,
    source: String,
    attempts: i64,
}

impl Reading {
    pub fn path(&self) -> &Path {
        Path::new(&self.job.path)
    }
}

/// Drops what this device knows about reading a File, as its contents changed.
pub fn forget(conn: &Connection, entity_id: &str) -> AppResult<()> {
    conn.execute(
        "DELETE FROM file_reads WHERE entity_id = ?1",
        params![entity_id],
    )?;
    Ok(())
}

/// Looks at a job before reading. `None` when there is nothing to read: the file holds
/// no text, or a result for these contents is already there. Otherwise the attempt is
/// noted first, so a File that ends the app is not tried for ever.
///
/// `source` is the hash of the file, which the caller works out without the database.
pub fn begin(conn: &Connection, job: &Job, source: &str) -> AppResult<Option<Reading>> {
    let row = read_row(conn, &job.entity_id)?;
    let same = row
        .as_ref()
        .filter(|r| r.path == job.path && r.source_blob.as_deref() == Some(source));
    let forced = row.as_ref().is_some_and(|r| r.forced);
    // Attempts count only for the same contents read by the same reader.
    let attempts = same
        .filter(|r| r.engine_version >= extract::ENGINE_VERSION && !forced)
        .map_or(0, |r| r.attempts);
    if extract::kind_of(Path::new(&job.path)).is_none() {
        set_read(
            conn,
            job,
            Some(source),
            "done",
            Some("unsupported"),
            0,
            false,
        )?;
        return Ok(None);
    }
    if !forced && is_satisfied(&results(conn, &job.entity_id)?, extract::PLATFORM, source) {
        set_read(conn, job, Some(source), "done", None, 0, false)?;
        refresh_search(conn, &job.entity_id)?;
        return Ok(None);
    }
    if attempts >= MAX_ATTEMPTS {
        let reason = same
            .and_then(|r| r.reason.clone())
            .unwrap_or_else(|| FailReason::Crashed.as_str().into());
        set_read(
            conn,
            job,
            Some(source),
            "failed",
            Some(&reason),
            attempts,
            false,
        )?;
        return Ok(None);
    }
    set_read(
        conn,
        job,
        Some(source),
        "reading",
        None,
        attempts + 1,
        forced,
    )?;
    Ok(Some(Reading {
        job: job.clone(),
        source: source.to_string(),
        attempts: attempts + 1,
    }))
}

/// Like [`begin`], for a File about to be read with its password. Only that can read it,
/// so no earlier failure stands in the way. `None` when these contents have their result,
/// or are being read.
pub fn begin_unlock(conn: &Connection, job: &Job, source: &str) -> AppResult<Option<Reading>> {
    let reading = read_row(conn, &job.entity_id)?.is_some_and(|r| {
        r.state == "reading" && r.path == job.path && r.source_blob.as_deref() == Some(source)
    });
    if reading || is_satisfied(&results(conn, &job.entity_id)?, extract::PLATFORM, source) {
        return Ok(None);
    }
    set_read(conn, job, Some(source), "reading", None, 1, false)?;
    Ok(Some(Reading {
        job: job.clone(),
        source: source.to_string(),
        attempts: 1,
    }))
}

/// Stores what reading found. A File deleted or replaced meanwhile is left alone.
pub fn finish(conn: &Connection, reading: &Reading, outcome: &Outcome) -> AppResult<()> {
    let Reading {
        job,
        source,
        attempts,
    } = reading;
    let still: bool = conn.query_row(
        "SELECT EXISTS (SELECT 1 FROM file_reads WHERE entity_id = ?1 AND path = ?2)",
        params![job.entity_id, job.path],
        |row| row.get(0),
    )?;
    if !still {
        return Ok(());
    }
    super::atomically(conn, || {
        let done =
            |reason: Option<&str>| set_read(conn, job, Some(source), "done", reason, 0, false);
        match outcome {
            Outcome::Text { text } => {
                save_result(
                    conn,
                    &job.entity_id,
                    extract::PLATFORM,
                    source,
                    extract::ENGINE_VERSION,
                    Some(text),
                )?;
                done(None)?;
                refresh_search(conn, &job.entity_id)?;
                Ok(())
            }
            Outcome::Empty => {
                save_result(
                    conn,
                    &job.entity_id,
                    extract::PLATFORM,
                    source,
                    extract::ENGINE_VERSION,
                    None,
                )?;
                done(None)
            }
            Outcome::Unsupported => done(Some("unsupported")),
            Outcome::Failed { reason } => {
                let state = if reason.may_pass() && *attempts < MAX_ATTEMPTS {
                    "queued"
                } else {
                    "failed"
                };
                set_read(
                    conn,
                    job,
                    Some(source),
                    state,
                    Some(reason.as_str()),
                    *attempts,
                    false,
                )?;
                // Which contents the File holds is known now, so text another device
                // found in them can be searched.
                refresh_search(conn, &job.entity_id)?;
                Ok(())
            }
        }
    })
}

/// Reads one File from start to end on this connection: how the CLI works, which has
/// nothing else to keep waiting. Returns whether the File has search text afterwards.
pub fn read_now(conn: &Connection, job: &Job, reader: &mut dyn FileReader) -> AppResult<bool> {
    let Ok(source) = hash_file(Path::new(&job.path)) else {
        return Ok(false);
    };
    if let Some(reading) = begin(conn, job, &source)? {
        let outcome = reader.read(reading.path());
        finish(conn, &reading, &outcome)?;
    }
    Ok(!super::files::content(conn, &job.entity_id)?.is_empty())
}

/// Reads interrupted by the app ending go back in line. The attempt stays counted.
pub fn requeue_interrupted(conn: &Connection) -> AppResult<()> {
    conn.execute(
        "UPDATE file_reads SET state = 'queued', reason = ?1 WHERE state = 'reading'",
        params![FailReason::Crashed.as_str()],
    )?;
    Ok(())
}

/// Asks for a File to be read, whatever is known about it ("Try Again", "Reindex").
pub fn request(conn: &Connection, job: &Job) -> AppResult<()> {
    set_read(conn, job, None, "queued", None, 0, true)
}

/// Where a File is, for the icon and the CLI. `path` is where this device finds its
/// bytes. `None` when there is nothing to read.
pub fn state(
    conn: &Connection,
    entity_id: &str,
    path: Option<&str>,
    has_content: bool,
    indexable: bool,
) -> AppResult<(Option<TextState>, Option<String>)> {
    if has_content {
        return Ok((Some(TextState::Searchable), None));
    }
    let row = read_row(conn, entity_id)?.filter(|r| path == Some(r.path.as_str()));
    let current = current_source(conn, entity_id, path)?;
    let found = results(conn, entity_id)?;
    let any = |status: &str| {
        found
            .iter()
            .any(|r| r.status == status && Some(&r.source_blob) == current.as_ref())
    };
    let (found_nothing, has_text) = (any(STATUS_EMPTY), any(STATUS_TEXT));
    if let Some(row) = row {
        match row.state.as_str() {
            "reading" => return Ok((Some(TextState::Reading), None)),
            "queued" => return Ok((Some(TextState::Waiting), None)),
            "failed" if row.reason.as_deref() == Some(FailReason::Locked.as_str()) => {
                return Ok((Some(TextState::Locked), row.reason))
            }
            "failed" => return Ok((Some(TextState::Failed), row.reason)),
            _ if row.reason.as_deref() == Some("unsupported") => return Ok((None, None)),
            // A result with text that has not arrived yet is on its way.
            _ if has_text => return Ok((Some(TextState::Waiting), None)),
            _ => return Ok((Some(TextState::NoText), None)),
        }
    }
    if found_nothing && !has_text {
        return Ok((Some(TextState::NoText), None));
    }
    Ok((indexable.then_some(TextState::Waiting), None))
}

/// The Files with search text but no result: what [`keep_existing_text`] looks at.
pub fn without_result(conn: &Connection) -> AppResult<Vec<Job>> {
    let mut jobs = Vec::new();
    for (entity_id, path) in super::files::readable_files(conn)? {
        if results(conn, &entity_id)?.is_empty()
            && !super::files::content(conn, &entity_id)?.trim().is_empty()
        {
            jobs.push(Job { entity_id, path });
        }
    }
    Ok(jobs)
}

/// Writes the text search already holds from earlier versions of Nookly as results, so
/// other devices get it. Only for Files without any result; nothing is removed. The
/// Mac still reads these Files again, as the old reader missed pages.
pub fn keep_existing_text(conn: &Connection, job: &Job, source: &str) -> AppResult<()> {
    if !results(conn, &job.entity_id)?.is_empty() {
        return Ok(());
    }
    let text = super::files::content(conn, &job.entity_id)?;
    if text.trim().is_empty() {
        return Ok(());
    }
    save_result(
        conn,
        &job.entity_id,
        extract::PLATFORM,
        source,
        0,
        Some(&text),
    )
}

#[cfg(test)]
#[path = "file_texts_tests.rs"]
mod tests;
