//! Files protected with a password. A password is used on the spot and kept nowhere.
//! Like the readers, this runs only in the extraction worker process: a broken file must
//! not take the app with it.

use lopdf::{Document, LoadOptions};
use office_crypto::DecryptError;

/// How an old style compound file starts, which every locked Office file is.
const COMPOUND: [u8; 4] = [0xD0, 0xCF, 0x11, 0xE0];

/// How a file under one of the newer formats starts.
const ZIP: [u8; 4] = *b"PK\x03\x04";

/// What a password did to a file.
#[derive(Debug, PartialEq, Eq)]
pub enum Opened {
    /// The file as it is without its password.
    Contents(Vec<u8>),
    WrongPassword,
    /// There is no password to give.
    NotLocked,
    /// Nookly can't open this with a password, an old Excel workbook say.
    Unsupported,
}

/// Whether `bytes` start a compound file: only then can there be a password to give.
pub fn is_compound(bytes: &[u8]) -> bool {
    bytes.starts_with(&COMPOUND)
}

/// Opens a Word, Excel or PowerPoint file with `password`.
pub fn open_office(bytes: Vec<u8>, password: &str) -> Opened {
    if !is_compound(&bytes) {
        return Opened::NotLocked;
    }
    match office_crypto::decrypt_from_bytes(bytes, password) {
        // The newer formats take any password, and give noise for a wrong one.
        Ok(contents) if contents.starts_with(&ZIP) || is_compound(&contents) => {
            Opened::Contents(contents)
        }
        Ok(_) => Opened::WrongPassword,
        Err(DecryptError::NotEncrypted | DecryptError::InvalidHeader) => Opened::NotLocked,
        Err(DecryptError::Unimplemented(_)) => Opened::Unsupported,
        Err(_) => Opened::WrongPassword,
    }
}

/// A PDF as it is without its password. Xberg is handed this: it opens a PDF a second
/// time to read scanned pages, and forgets the password there.
pub fn open_pdf(bytes: &[u8], password: &str) -> Opened {
    match Document::load_mem_with_options(bytes, LoadOptions::with_password(password)) {
        Ok(mut document) if document.was_encrypted() => {
            let mut contents = Vec::new();
            match document.save_to(&mut contents) {
                Ok(()) => Opened::Contents(contents),
                Err(_) => Opened::Unsupported,
            }
        }
        Ok(_) => Opened::NotLocked,
        Err(lopdf::Error::InvalidPassword | lopdf::Error::Decryption(_)) => Opened::WrongPassword,
        Err(_) => Opened::Unsupported,
    }
}
