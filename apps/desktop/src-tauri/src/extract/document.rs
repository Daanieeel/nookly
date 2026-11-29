//! PDF and Office documents, through Xberg. It hands scanned pages to the system's
//! recognizer (Apple Vision on a Mac, PaddleOCR elsewhere); the pictures inside Office
//! documents are handed to it here.
//!
//! Only the extraction worker process calls into this: the PDF reader is young, and a
//! release build ends the whole process on a panic.

use super::locked::{self, Opened};
use super::{FailReason, Outcome};
use std::path::Path;
use std::sync::OnceLock;
use xberg::{ExtractInput, ExtractionConfig, ImageExtractionConfig, PdfConfig, SecurityLimits};

/// A PDF whose reading with recognition gives less than this is also read without, and
/// the text with more letters wins: recognition can come back empty from a page of single letters.
const SHORT_PDF: usize = 200;

/// Embedded pictures smaller than this are icons and decorations.
const SMALLEST_PICTURE: usize = 4 * 1024;

/// The most pictures of one Office document that are read.
const MAX_PICTURES: usize = 100;

#[cfg(not(target_os = "macos"))]
use super::paddle as pictures;
#[cfg(target_os = "macos")]
use super::vision as pictures;

/// The name the recognizer is registered under.
const BACKEND: &str = "nookly-pictures";

mod backend {
    use super::BACKEND;
    use xberg::plugins::{OcrBackend, OcrBackendType, Plugin};

    pub struct Pictures;

    impl Plugin for Pictures {
        fn name(&self) -> &str {
            BACKEND
        }

        fn version(&self) -> String {
            super::super::ENGINE_VERSION.to_string()
        }
    }

    #[async_trait::async_trait]
    impl OcrBackend for Pictures {
        async fn process_image(
            &self,
            image_bytes: &[u8],
            _config: &xberg::OcrConfig,
        ) -> xberg::Result<xberg::ExtractedDocument> {
            let text =
                super::pictures::read_picture(image_bytes).map_err(xberg::XbergError::Other)?;
            let mut document = xberg::ExtractedDocument::default();
            document.content = text;
            document.mime_type = "text/plain".into();
            Ok(document)
        }

        fn supports_language(&self, _lang: &str) -> bool {
            true
        }

        fn backend_type(&self) -> OcrBackendType {
            OcrBackendType::Custom
        }
    }
}

/// Registers the recognizer once per process. `false` when that is not possible.
fn recognizer() -> bool {
    static READY: OnceLock<bool> = OnceLock::new();
    *READY.get_or_init(|| {
        xberg::plugins::register_ocr_backend(std::sync::Arc::new(backend::Pictures)).is_ok()
    })
}

fn config(recognize: bool, pictures: bool, password: Option<&str>) -> ExtractionConfig {
    let ocr = recognize.then(|| xberg::OcrConfig {
        backend: BACKEND.into(),
        language: vec!["eng".into()],
        ..Default::default()
    });
    ExtractionConfig {
        // Nothing of a person's documents is cached anywhere but where Nookly puts it.
        use_cache: false,
        ocr,
        pdf_options: password.map(|password| PdfConfig {
            passwords: Some(vec![password.to_string()]),
            ..Default::default()
        }),
        disable_ocr: !recognize,
        images: Some(ImageExtractionConfig {
            extract_images: pictures,
            run_ocr_on_images: false,
            inject_placeholders: false,
            ..Default::default()
        }),
        security_limits: Some(SecurityLimits {
            // Scanned pages at full resolution need far more than the default, and
            // a real document with an embedded PDF can look like a zip bomb.
            max_content_size: 2 << 30,
            max_compression_ratio: 1000,
            ..Default::default()
        }),
        concurrency: Some(xberg::core::config::ConcurrencyConfig {
            max_threads: Some(2),
            ..Default::default()
        }),
        ..Default::default()
    }
}

fn from_path(path: &Path) -> ExtractInput {
    ExtractInput::from_uri(path.to_string_lossy().into_owned())
}

fn run(input: ExtractInput, config: &ExtractionConfig) -> Result<xberg::ExtractedDocument, String> {
    let runtime = tokio::runtime::Builder::new_multi_thread()
        .worker_threads(2)
        .enable_all()
        .build()
        .map_err(|e| e.to_string())?;
    let result = runtime
        .block_on(xberg::extract(input, config))
        .map_err(|e| e.to_string())?;
    let error = result.errors.first().map(|e| format!("{e:?}"));
    result
        .results
        .into_iter()
        .next()
        .ok_or_else(|| error.unwrap_or_else(|| "nothing could be read".into()))
}

/// What `password` did to the Office file at `path`. Only a compound file is read into
/// memory to find out.
fn unlock(path: &Path, password: &str) -> Opened {
    let mut magic = [0_u8; 4];
    let compound = std::fs::File::open(path)
        .and_then(|mut f| std::io::Read::read_exact(&mut f, &mut magic))
        .is_ok()
        && locked::is_compound(&magic);
    match compound.then(|| std::fs::read(path)) {
        Some(Ok(bytes)) => locked::open_office(bytes, password),
        _ => Opened::NotLocked,
    }
}

/// Why reading failed, from what Xberg said and what the file looks like.
fn reason(path: &Path, error: &str) -> FailReason {
    let error = error.to_ascii_lowercase();
    if error.contains("encrypted") || error.contains("password") {
        return FailReason::Locked;
    }
    // A password protected Office document is not a zip any more but an old style
    // compound file under its new name.
    let modern = path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| ["docx", "xlsx", "pptx"].contains(&e.to_ascii_lowercase().as_str()));
    let mut magic = [0_u8; 4];
    let compound = std::fs::File::open(path)
        .and_then(|mut f| std::io::Read::read_exact(&mut f, &mut magic))
        .is_ok()
        && locked::is_compound(&magic);
    if modern && compound {
        return FailReason::Locked;
    }
    FailReason::Damaged
}

/// Whether a PDF has the marker every complete one ends with.
fn is_cut_off(path: &Path) -> bool {
    use std::io::{Read, Seek, SeekFrom};
    let Ok(mut file) = std::fs::File::open(path) else {
        return false;
    };
    let length = file.metadata().map(|m| m.len()).unwrap_or_default();
    let mut tail = Vec::new();
    if file
        .seek(SeekFrom::Start(length.saturating_sub(4096)))
        .and_then(|_| file.read_to_end(&mut tail))
        .is_err()
    {
        return false;
    }
    !tail.windows(5).any(|window| window == b"%%EOF")
}

pub fn read_pdf(path: &Path, password: Option<&str>) -> Outcome {
    let recognize = recognizer();
    let opened = password.and_then(|password| {
        let bytes = std::fs::read(path).ok()?;
        match locked::open_pdf(&bytes, password) {
            Opened::Contents(contents) => Some(contents),
            _ => None,
        }
    });
    let read = |recognize: bool| {
        let input = match &opened {
            Some(contents) => ExtractInput::from_bytes(contents.clone(), "application/pdf", None),
            None => from_path(path),
        };
        run(input, &config(recognize, false, password)).map(|d| d.content)
    };
    let first = read(recognize);
    let short = !matches!(&first, Ok(text) if text.trim().len() >= SHORT_PDF);
    let second = (recognize && short).then(|| read(false).ok()).flatten();
    let text = match (first, second) {
        (Ok(first), Some(second)) if super::words(&second) > super::words(&first) => second,
        (Ok(first), _) => first,
        (Err(_), Some(second)) if super::words(&second) > 0 => second,
        (Err(error), _) => return Outcome::failed(reason(path, &error)),
    };
    if text.trim().is_empty() && is_cut_off(path) {
        return Outcome::failed(FailReason::Damaged);
    }
    Outcome::from_recognized(text)
}

/// The words in a document's pictures that its own text does not already hold.
fn picture_text(document: &xberg::ExtractedDocument) -> Vec<String> {
    let mut seen = std::collections::HashSet::new();
    document
        .images
        .iter()
        .flatten()
        .filter(|image| image.data.len() >= SMALLEST_PICTURE)
        .filter(|image| seen.insert(image.data.clone()))
        .take(MAX_PICTURES)
        .filter_map(|image| pictures::read_picture(&image.data).ok())
        .filter(|text| !text.trim().is_empty())
        .collect()
}

pub fn read_office(path: &Path, password: Option<&str>) -> Outcome {
    // An empty password tells whether a file asks for one at all.
    let input = match unlock(path, password.unwrap_or_default()) {
        Opened::Contents(contents) => {
            let name = path.to_string_lossy().into_owned();
            match xberg::detect_mime_type(name.clone(), false) {
                Ok(kind) => ExtractInput::from_bytes(contents, kind, Some(name)),
                Err(e) => return Outcome::failed(reason(path, &e.to_string())),
            }
        }
        Opened::WrongPassword => return Outcome::failed(FailReason::Locked),
        Opened::NotLocked | Opened::Unsupported => from_path(path),
    };
    recognizer();
    match run(input, &config(false, true, None)) {
        Ok(document) => {
            let mut parts = picture_text(&document);
            parts.insert(0, document.content);
            Outcome::from_recognized(parts.join("\n\n"))
        }
        Err(error) => Outcome::failed(reason(path, &error)),
    }
}
