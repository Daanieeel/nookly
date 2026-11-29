//! Files that already are text.

use std::io::Read;
use std::path::Path;

/// The most of one text file that is read. Anything longer is cut there.
const MAX_BYTES: u64 = 20 * 1024 * 1024;

/// The text of `bytes`: UTF-8 or UTF-16 as a byte order mark says, plain UTF-8, and
/// otherwise Windows-1252, which older programs wrote. `None` for binary content.
pub fn decode(bytes: &[u8]) -> Option<String> {
    if let Some((encoding, bom)) = encoding_rs::Encoding::for_bom(bytes) {
        return Some(
            encoding
                .decode_without_bom_handling(&bytes[bom..])
                .0
                .into_owned(),
        );
    }
    if bytes.contains(&0) {
        return None;
    }
    match std::str::from_utf8(bytes) {
        Ok(text) => Some(text.to_owned()),
        // A cut in the middle of the last character is still UTF-8.
        Err(e) if e.error_len().is_none() => std::str::from_utf8(&bytes[..e.valid_up_to()])
            .ok()
            .map(str::to_owned),
        Err(_) => Some(
            encoding_rs::WINDOWS_1252
                .decode_without_bom_handling(bytes)
                .0
                .into_owned(),
        ),
    }
}

pub fn read(path: &Path) -> std::io::Result<Option<String>> {
    let mut bytes = Vec::new();
    std::fs::File::open(path)?
        .take(MAX_BYTES)
        .read_to_end(&mut bytes)?;
    Ok(decode(&bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_encodings_files_come_in() {
        assert_eq!(decode("Grüße".as_bytes()).as_deref(), Some("Grüße"));
        assert_eq!(decode("\u{feff}Grüße".as_bytes()).as_deref(), Some("Grüße"));
        let utf16: Vec<u8> = [0xFF, 0xFE]
            .into_iter()
            .chain("Grüße".encode_utf16().flat_map(u16::to_le_bytes))
            .collect();
        assert_eq!(decode(&utf16).as_deref(), Some("Grüße"));
        assert_eq!(
            decode(&[b'G', b'r', 0xFC, 0xDF, b'e']).as_deref(),
            Some("Grüße")
        );
    }

    #[test]
    fn a_character_cut_off_at_the_end_is_dropped_alone() {
        let bytes = "Grüße".as_bytes();
        assert_eq!(decode(&bytes[..3]).as_deref(), Some("Gr"));
    }

    #[test]
    fn binary_content_is_not_text() {
        assert_eq!(decode(&[1, 0, 2, 0, 3]), None);
    }
}
