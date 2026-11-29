//! Which files hold text, and how it is read. Decided by what a file is, not only by what
//! it is called: a picture named `.pdf` is read as a picture.

use std::io::Read;
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Kind {
    Pdf,
    Image,
    Office,
    /// Read as it is: code, notes, tables and anything else that already is text.
    Text,
}

/// Office documents, old and new, from Microsoft Office and LibreOffice.
const OFFICE_EXTENSIONS: &[&str] = &[
    "docx", "docm", "dotx", "doc", "pptx", "pptm", "ppsx", "ppt", "pps", "xlsx", "xlsm", "xlsb",
    "xls", "odt", "ods", "odp", "rtf",
];

const IMAGE_EXTENSIONS: &[&str] = &[
    "png", "jpg", "jpeg", "heic", "heif", "gif", "webp", "tif", "tiff", "bmp", "avif",
];

/// Extensions read verbatim as text. Mirrors `TEXT_EXTENSIONS` in
/// `packages/frontend/src/features/files/file-kind.ts`, which the file viewer uses.
const TEXT_EXTENSIONS: &[&str] = &[
    "txt", "md", "csv", "log", "js", "mjs", "cjs", "jsx", "ts", "tsx", "py", "rs", "go", "java",
    "c", "h", "cpp", "hpp", "cs", "php", "rb", "json", "html", "htm", "css", "sql", "toml", "yaml",
    "yml", "ini", "sh", "bash", "zsh", "svg",
];

fn extension(path: &Path) -> Option<String> {
    path.extension()
        .and_then(|e| e.to_str())
        .map(str::to_ascii_lowercase)
}

/// The start of a file, enough to tell what it is.
fn head(path: &Path) -> Option<Vec<u8>> {
    let file = std::fs::File::open(path).ok()?;
    let mut sample = Vec::new();
    file.take(8192).read_to_end(&mut sample).ok()?;
    Some(sample)
}

fn is_picture(head: &[u8]) -> bool {
    // HEIC and AVIF: an ISO media file whose brand names a still picture.
    let brand = head.get(4..12);
    let still = matches!(
        brand,
        Some(
            b"ftypheic"
                | b"ftypheix"
                | b"ftypheif"
                | b"ftypmif1"
                | b"ftypmsf1"
                | b"ftyphevc"
                | b"ftypavif"
        )
    );
    still
        || head.starts_with(b"\x89PNG\r\n\x1a\n")
        || head.starts_with(&[0xFF, 0xD8, 0xFF])
        || head.starts_with(b"GIF87a")
        || head.starts_with(b"GIF89a")
        || head.starts_with(b"II*\0")
        || head.starts_with(b"MM\0*")
        || (head.starts_with(b"RIFF") && head.get(8..12) == Some(b"WEBP"))
}

fn is_pdf(head: &[u8]) -> bool {
    // The header may sit a little way in, as readers allow.
    head[..head.len().min(1024)]
        .windows(5)
        .any(|window| window == b"%PDF-")
}

/// A file with no NUL byte in its first few KB reads as text (the heuristic `git` and
/// `file` use), and so does one that starts with a UTF-16 byte order mark.
fn reads_as_text(head: &[u8]) -> bool {
    head.starts_with(&[0xFF, 0xFE])
        || head.starts_with(&[0xFE, 0xFF])
        || (!head.is_empty() && !head.contains(&0))
}

/// How the file at `path` is read, or `None` when there is nothing in it to read (audio,
/// video, archives, programs). A file that is missing is judged by its name alone.
pub fn kind_of(path: &Path) -> Option<Kind> {
    let ext = extension(path);
    let ext = ext.as_deref();
    let head = head(path);
    if let Some(e) = ext {
        if OFFICE_EXTENSIONS.contains(&e) {
            return Some(Kind::Office);
        }
        if TEXT_EXTENSIONS.contains(&e) {
            return Some(Kind::Text);
        }
    }
    if let Some(head) = &head {
        if is_picture(head) {
            return Some(Kind::Image);
        }
        if head.starts_with(b"%PDF-") {
            return Some(Kind::Pdf);
        }
    }
    match ext {
        Some("pdf") => Some(Kind::Pdf),
        Some(e) if IMAGE_EXTENSIONS.contains(&e) => Some(Kind::Image),
        // No extension (`README`, `Dockerfile`) or an unknown one: look at the content.
        _ => head.and_then(|head| {
            if is_pdf(&head) {
                Some(Kind::Pdf)
            } else {
                reads_as_text(&head).then_some(Kind::Text)
            }
        }),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn file(name: &str, bytes: &[u8]) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("nookly-kind-{}", crate::db::new_id()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join(name);
        std::fs::write(&path, bytes).unwrap();
        path
    }

    #[test]
    fn documents_are_told_apart_by_name_and_content() {
        for (name, bytes, expected) in [
            ("a.pdf", &b"%PDF-1.7"[..], Some(Kind::Pdf)),
            ("a.docx", b"PK\x03\x04", Some(Kind::Office)),
            ("a.DOC", &[0xD0, 0xCF, 0x11, 0xE0, 0], Some(Kind::Office)),
            ("a.rtf", b"{\\rtf1", Some(Kind::Office)),
            ("a.png", b"\x89PNG\r\n\x1a\n", Some(Kind::Image)),
            ("a.heic", b"\0\0\0\x18ftypheic\0", Some(Kind::Image)),
            ("a.gif", b"GIF89a", Some(Kind::Image)),
            ("a.webp", b"RIFF\0\0\0\0WEBPVP8 ", Some(Kind::Image)),
            ("a.tiff", b"II*\0", Some(Kind::Image)),
            ("a.svg", b"<svg>", Some(Kind::Text)),
            ("a.md", b"# hi", Some(Kind::Text)),
            ("README", b"plain words", Some(Kind::Text)),
            ("notes.custom", b"plain words", Some(Kind::Text)),
            ("export", &[0xFF, 0xFE, b'h', 0, b'i', 0], Some(Kind::Text)),
        ] {
            assert_eq!(kind_of(&file(name, bytes)), expected, "{name}");
        }
    }

    #[test]
    fn content_wins_over_a_wrong_name() {
        assert_eq!(
            kind_of(&file("scan.pdf", b"\x89PNG\r\n\x1a\n")),
            Some(Kind::Image)
        );
        assert_eq!(kind_of(&file("report", b"%PDF-1.4\n")), Some(Kind::Pdf));
        assert_eq!(
            kind_of(&file("mail.dat", b"junk\n%PDF-1.4\n")),
            Some(Kind::Pdf)
        );
    }

    #[test]
    fn binary_files_have_nothing_to_read() {
        for name in ["song.mp3", "clip.mp4", "backup.zip", "pointer.cur", "blob"] {
            assert_eq!(kind_of(&file(name, &[0, 0, 2, 0, 1, 0])), None, "{name}");
        }
        assert_eq!(kind_of(&file("empty", b"")), None);
    }

    #[test]
    fn a_missing_file_is_judged_by_its_name() {
        assert_eq!(kind_of(Path::new("/nowhere/a.pdf")), Some(Kind::Pdf));
        assert_eq!(kind_of(Path::new("/nowhere/a.heic")), Some(Kind::Image));
        assert_eq!(kind_of(Path::new("/nowhere/a.mp3")), None);
    }
}
