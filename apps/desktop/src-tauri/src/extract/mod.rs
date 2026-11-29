//! The searchable text of a file: PDFs, Office documents, pictures and plain text, all
//! read on this device. [`read_file`] does the work and must run only in the worker
//! process ([`worker`]), so a file that breaks a reader never takes the app with it.

mod document;
pub mod kind;
mod locked;
#[cfg(not(target_os = "macos"))]
mod paddle;
mod text;
#[cfg(target_os = "macos")]
mod vision;
pub mod worker;

use serde::{Deserialize, Serialize};
use std::path::Path;

pub use kind::{kind_of, Kind};
pub use locked::{is_compound, open_office, Opened};

/// Which kind of device read a file. Every platform keeps its own result, and the best
/// platform's is used.
pub const PLATFORM: &str = if cfg!(target_os = "macos") {
    "macos"
} else {
    "other"
};

/// Raised whenever reading gets better. A result of an older version is read again, and so
/// is a file an older version could not read.
pub const ENGINE_VERSION: i64 = 1;

/// The most characters of one file kept for search.
const MAX_CHARS: usize = 10_000_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum FailReason {
    /// Protected with a password.
    Locked,
    /// Broken, or not what its name says.
    Damaged,
    /// It took longer than a file is given.
    Timeout,
    /// The reading process ended.
    Crashed,
    /// The reading process could not be started.
    Unavailable,
    /// The file is not where it should be.
    Missing,
}

impl FailReason {
    /// Whether another try could end differently.
    pub fn may_pass(self) -> bool {
        matches!(
            self,
            Self::Timeout | Self::Crashed | Self::Unavailable | Self::Missing
        )
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Locked => "locked",
            Self::Damaged => "damaged",
            Self::Timeout => "timeout",
            Self::Crashed => "crashed",
            Self::Unavailable => "unavailable",
            Self::Missing => "missing",
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum Outcome {
    Text {
        text: String,
    },
    /// Read, and there are no words in it.
    Empty,
    /// Not a kind of file this device reads.
    Unsupported,
    Failed {
        reason: FailReason,
    },
}

impl Outcome {
    pub fn from_text(mut text: String) -> Self {
        if text.trim().is_empty() {
            return Self::Empty;
        }
        if let Some((cut, _)) = text.char_indices().nth(MAX_CHARS) {
            text.truncate(cut);
        }
        Self::Text { text }
    }

    /// What was read from a page or a picture, where symbols alone (a page whose
    /// letters cannot be made out) are no words.
    pub fn from_recognized(text: String) -> Self {
        if words(&text) == 0 {
            return Self::Empty;
        }
        Self::from_text(text)
    }

    pub fn failed(reason: FailReason) -> Self {
        Self::Failed { reason }
    }
}

/// How many letters and numbers a text holds.
fn words(text: &str) -> usize {
    text.chars().filter(|c| c.is_alphanumeric()).count()
}

/// Reads one file without a password, in this process.
#[cfg(test)]
pub fn read_file(path: &Path) -> Outcome {
    read_file_with(path, None)
}

/// Reads one file, opening it with `password` if it is protected. The password is used
/// here and kept nowhere.
pub fn read_file_with(path: &Path, password: Option<&str>) -> Outcome {
    if !path.is_file() {
        return Outcome::failed(FailReason::Missing);
    }
    match kind_of(path) {
        None => Outcome::Unsupported,
        Some(Kind::Text) => match text::read(path) {
            Ok(Some(text)) => Outcome::from_text(text),
            Ok(None) => Outcome::Unsupported,
            Err(_) => Outcome::failed(FailReason::Missing),
        },
        Some(Kind::Pdf) => document::read_pdf(path, password),
        Some(Kind::Office) => document::read_office(path, password),
        Some(Kind::Image) => read_image(path),
    }
}

#[cfg(target_os = "macos")]
fn read_image(path: &Path) -> Outcome {
    let Ok(bytes) = std::fs::read(path) else {
        return Outcome::failed(FailReason::Missing);
    };
    match vision::read_image_file(&bytes) {
        Ok(text) => Outcome::from_recognized(text),
        Err(_) => Outcome::failed(FailReason::Damaged),
    }
}

#[cfg(not(target_os = "macos"))]
fn read_image(path: &Path) -> Outcome {
    let Ok(bytes) = std::fs::read(path) else {
        return Outcome::failed(FailReason::Missing);
    };
    paddle::read_image_file(&bytes)
}

#[cfg(test)]
mod tests;
