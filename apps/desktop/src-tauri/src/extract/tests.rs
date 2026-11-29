//! Reading real files (`fixtures/ocr`), made for these tests.

use super::*;
use std::path::PathBuf;

fn fixture(name: &str) -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("fixtures/ocr")
        .join(name)
}

/// The text of a fixture, lowercased.
fn text(name: &str) -> String {
    match read_file(&fixture(name)) {
        Outcome::Text { text } => text.to_lowercase(),
        other => panic!("{name}: {other:?}"),
    }
}

#[test]
fn a_pdf_with_a_text_layer_is_read() {
    assert!(text("text.pdf").contains("periwinkle"));
}

#[test]
fn a_page_of_single_letters_keeps_its_text_layer() {
    assert!(text("letters.pdf").contains('ç'));
}

#[test]
fn symbols_alone_are_no_words() {
    assert_eq!(
        Outcome::from_recognized("? ? ?\n• —".into()),
        Outcome::Empty
    );
    assert!(matches!(
        Outcome::from_recognized("? 7".into()),
        Outcome::Text { .. }
    ));
}

#[test]
fn a_locked_pdf_says_it_is_locked() {
    assert_eq!(
        read_file(&fixture("locked.pdf")),
        Outcome::failed(FailReason::Locked)
    );
}

#[test]
fn a_cut_off_pdf_is_damaged_not_empty() {
    assert_eq!(
        read_file(&fixture("cut-off.pdf")),
        Outcome::failed(FailReason::Damaged)
    );
}

#[test]
fn a_missing_file_may_pass_later() {
    let outcome = read_file(&fixture("nothing-here.pdf"));
    assert_eq!(outcome, Outcome::failed(FailReason::Missing));
    assert!(FailReason::Missing.may_pass());
    assert!(!FailReason::Damaged.may_pass());
}

#[test]
fn empty_text_is_no_text() {
    assert_eq!(Outcome::from_text(" \n\t".into()), Outcome::Empty);
}

/// Files protected with a password. `locked.doc` is Apache Tika's
/// `testWORD_protected_passtika.doc` (Apache License 2.0); the others are made here.
mod passwords {
    use super::*;

    const OFFICE: [(&str, &str, &str); 3] = [
        ("locked.docx", "secret", "tourmaline"),
        ("locked.xlsx", "secret", "peridot"),
        ("locked.doc", "tika", "encrypted word"),
    ];

    fn with(name: &str, password: &str) -> Outcome {
        read_file_with(&fixture(name), Some(password))
    }

    fn assert_text(name: &str, outcome: Outcome, expected: &str) {
        match outcome {
            Outcome::Text { text } => {
                assert!(text.to_lowercase().contains(expected), "{name}: {text}")
            }
            other => panic!("{name}: {other:?}"),
        }
    }

    #[test]
    fn a_locked_pdf_is_read_with_its_password() {
        assert_text("locked.pdf", with("locked.pdf", "secret"), "periwinkle");
    }

    #[test]
    fn a_locked_scan_is_read_with_its_password() {
        assert_text(
            "locked-scan.pdf",
            with("locked-scan.pdf", "secret"),
            "wolframite",
        );
    }

    #[test]
    fn locked_office_files_are_read_with_their_password() {
        for (name, password, expected) in OFFICE {
            assert_text(name, with(name, password), expected);
        }
    }

    #[test]
    fn locked_office_files_say_they_are_locked() {
        for (name, ..) in OFFICE {
            assert_eq!(
                read_file(&fixture(name)),
                Outcome::failed(FailReason::Locked),
                "{name}"
            );
        }
    }

    #[test]
    fn a_wrong_password_leaves_a_file_locked() {
        for name in ["locked.pdf", "locked.docx", "locked.xlsx", "locked.doc"] {
            assert_eq!(
                with(name, "wrong"),
                Outcome::failed(FailReason::Locked),
                "{name}"
            );
        }
    }

    #[test]
    fn a_password_for_a_file_without_one_changes_nothing() {
        assert_text("text.pdf", with("text.pdf", "secret"), "periwinkle");
        assert_text("picture.docx", with("picture.docx", "secret"), "larimar");
    }

    #[test]
    fn a_locked_office_file_opens_with_its_password_only() {
        for (name, password, _) in OFFICE {
            let bytes = std::fs::read(fixture(name)).unwrap();
            let Opened::Contents(contents) = open_office(bytes.clone(), password) else {
                panic!("{name} did not open");
            };
            assert_ne!(contents, bytes, "{name}");
            assert_eq!(open_office(bytes, "wrong"), Opened::WrongPassword, "{name}");
        }
    }

    #[test]
    fn a_file_without_a_password_has_nothing_to_open() {
        for name in ["picture.docx", "text.pdf", "words.png"] {
            let bytes = std::fs::read(fixture(name)).unwrap();
            assert_eq!(open_office(bytes, ""), Opened::NotLocked, "{name}");
        }
    }
}

/// Reading pictures: Apple Vision on a Mac, PaddleOCR on Windows and Linux.
mod recognition {
    use super::*;

    #[test]
    fn pictures_are_read() {
        assert!(text("words.png").contains("heliotrope"));
    }

    #[cfg(target_os = "macos")]
    #[test]
    fn iphone_pictures_are_read() {
        assert!(text("words.heic").contains("heliotrope"));
    }

    /// Nothing on Windows and Linux opens HEIC, so such a File waits for a Mac or an
    /// iPhone.
    #[cfg(not(target_os = "macos"))]
    #[test]
    fn iphone_pictures_are_left_to_other_devices() {
        assert_eq!(read_file(&fixture("words.heic")), Outcome::Unsupported);
    }

    #[test]
    fn a_broken_picture_is_damaged_not_left_to_other_devices() {
        let path = std::env::temp_dir().join(format!("nookly-{}.jpg", uuid::Uuid::new_v4()));
        std::fs::write(&path, [0xFF, 0xD8, 0xFF, 0, 1, 2, 3]).unwrap();
        let outcome = read_file(&path);
        std::fs::remove_file(&path).unwrap();
        assert_eq!(outcome, Outcome::failed(FailReason::Damaged));
    }

    #[test]
    fn a_picture_that_is_none_is_damaged() {
        let path = std::env::temp_dir().join(format!("nookly-{}.png", uuid::Uuid::new_v4()));
        std::fs::write(&path, [0_u8; 64]).unwrap();
        let outcome = read_file(&path);
        std::fs::remove_file(&path).unwrap();
        assert_eq!(outcome, Outcome::failed(FailReason::Damaged));
    }

    #[test]
    fn every_page_of_a_fax_is_read() {
        let text = text("fax.tiff");
        assert!(text.contains("amber") && text.contains("cobalt"), "{text}");
    }

    #[test]
    fn a_scanned_pdf_is_read() {
        assert!(text("scan.pdf").contains("wolframite"));
    }

    #[test]
    fn pictures_inside_office_documents_are_read() {
        let text = text("picture.docx");
        assert!(text.contains("larimar"), "{text}");
        assert!(text.contains("chalcedony"), "{text}");
    }
}
