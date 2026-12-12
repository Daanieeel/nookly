//! Device pairing helpers and sealed device names.
//!
//! Pairing (FINDINGS T8): the new device's key must be authenticated by a QR scan or a long
//! code that carries the commitment `H(device_pubkey)`; a relayed key plus a typed short number
//! is never enough (a 6 digit hash can be ground offline in under a second). The commitment
//! covers both public keys of the device. The typed short code through a PAKE (CPace) belongs
//! to the pairing protocol and is not part of this crate yet.

use rand_core::CryptoRngCore;
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;
use unicode_normalization::UnicodeNormalization;
use unicode_properties::{GeneralCategory, UnicodeGeneralCategory};

use crate::kdf::{device_name_key, frame, labels, SecretKey};
use crate::keys::{open_box, seal_box};
use crate::types::Id16;

/// `SHA-256(frame("nookly/pairing/v1", ed25519 public, x25519 public))`.
pub fn pairing_commitment(signing_public: &[u8; 32], wrap_public: &[u8; 32]) -> [u8; 32] {
    Sha256::digest(frame(&[labels::PAIRING, signing_public, wrap_public])).into()
}

/// The 128 bit code a QR or a long typed code carries: the first 16 bytes of the commitment.
pub fn pairing_code(signing_public: &[u8; 32], wrap_public: &[u8; 32]) -> [u8; 16] {
    let commitment = pairing_commitment(signing_public, wrap_public);
    let mut out = [0u8; 16];
    out.copy_from_slice(&commitment[..16]);
    out
}

/// Whether the keys a device presented are the ones the scanned code committed to.
pub fn verify_pairing_code(
    code: &[u8; 16],
    signing_public: &[u8; 32],
    wrap_public: &[u8; 32],
) -> bool {
    bool::from(pairing_code(signing_public, wrap_public).ct_eq(code))
}

/// Longest device name in bytes.
pub const MAX_DEVICE_NAME_LEN: usize = 64;

fn name_aad(device: &Id16) -> Vec<u8> {
    frame(&[labels::DEVICE_NAME, device])
}

/// The name as it is sealed and shown (E9): trimmed, NFC normalised UTF-8, 1 to
/// [`MAX_DEVICE_NAME_LEN`] bytes after that. `None` when it is empty, too long, or holds a
/// control or format character (this includes the bidi overrides U+202A to U+202E and the
/// isolates U+2066 to U+2069, the zero width characters and the line and paragraph separators).
/// Names appear in approval dialogs: one that reorders or hides text would be a spoofing tool.
pub fn clean_device_name(name: &str) -> Option<String> {
    let name: String = name.trim().nfc().collect();
    let bad = |c: char| {
        matches!(
            c.general_category(),
            GeneralCategory::Control
                | GeneralCategory::Format
                | GeneralCategory::LineSeparator
                | GeneralCategory::ParagraphSeparator
        )
    };
    if name.is_empty() || name.len() > MAX_DEVICE_NAME_LEN || name.chars().any(bad) {
        return None;
    }
    Some(name)
}

/// The sealed name of a device (FINDINGS T15) under `HKDF(ARK, "device-name")`, bound to the
/// device id. `None` when [`clean_device_name`] refuses the name. The cleaned name is sealed.
pub fn seal_device_name(
    ark: &SecretKey,
    device: &Id16,
    name: &str,
    rng: &mut impl CryptoRngCore,
) -> Option<Vec<u8>> {
    let name = clean_device_name(name)?;
    Some(seal_box(
        &device_name_key(ark),
        &name_aad(device),
        name.as_bytes(),
        rng,
    ))
}

/// Opens a sealed name and validates it again (E9): a name another client sealed without the
/// checks is not shown (`None`); a name that is not normalised comes back normalised.
pub fn open_device_name(ark: &SecretKey, device: &Id16, boxed: &[u8]) -> Option<String> {
    let name = open_box(&device_name_key(ark), &name_aad(device), boxed)?;
    clean_device_name(&String::from_utf8(name).ok()?)
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand_core::OsRng;

    #[test]
    fn the_code_commits_to_both_keys() {
        let (sign, wrap) = ([1u8; 32], [2u8; 32]);
        let code = pairing_code(&sign, &wrap);
        assert!(verify_pairing_code(&code, &sign, &wrap));
        assert!(
            !verify_pairing_code(&code, &[9; 32], &wrap),
            "a swapped signing key"
        );
        assert!(
            !verify_pairing_code(&code, &sign, &[9; 32]),
            "a swapped wrap key"
        );
        assert_eq!(code, pairing_commitment(&sign, &wrap)[..16]);
    }

    #[test]
    fn a_device_name_is_normalised_and_free_of_control_and_format_characters() {
        // E9: the name appears in approval dialogs, so one that reorders or hides text is a
        // spoofing tool.
        assert_eq!(
            clean_device_name("  MacBook Pro \t").as_deref(),
            Some("MacBook Pro")
        );
        // NFC: "e" and a combining acute become one character.
        assert_eq!(
            clean_device_name("Cafe\u{301}").as_deref(),
            Some("Caf\u{e9}")
        );
        assert_eq!(
            clean_device_name("Daniel\u{2019}s iPhone")
                .as_deref()
                .map(str::len),
            Some(17)
        );
        for bad in [
            "",
            "   ",
            "\u{200B}",   // zero width space (format)
            "a\u{202E}b", // right to left override
            "a\u{202A}b",
            "a\u{202D}b",
            "a\u{2066}b", // isolates
            "a\u{2069}b",
            "a\u{200F}b", // right to left mark
            "a\u{FEFF}b",
            "a\u{00AD}b",  // soft hyphen
            "a\u{E0041}b", // tag character
            "a\nb",
            "a\rb",
            "a\u{0}b",
            "a\u{7f}b",
            "a\u{85}b",
            "a\u{2028}b",
            "a\u{2029}b",
        ] {
            assert_eq!(clean_device_name(bad), None, "{bad:?}");
        }
        // 64 bytes after normalising and trimming, not before.
        assert!(clean_device_name(&"x".repeat(64)).is_some());
        assert!(clean_device_name(&"x".repeat(65)).is_none());
        assert!(clean_device_name(&format!("  {}  ", "x".repeat(64))).is_some());
        // U+0344 is 2 bytes and becomes 4 in NFC.
        assert!(clean_device_name(&"\u{344}".repeat(17)).is_none());
        assert!(clean_device_name(&"\u{344}".repeat(16)).is_some());
    }

    #[test]
    fn sealing_and_showing_both_validate() {
        let ark = SecretKey::generate(&mut OsRng);
        let device = [1; 16];
        assert_eq!(
            seal_device_name(&ark, &device, "a\u{202E}b", &mut OsRng),
            None
        );
        assert_eq!(
            seal_device_name(&ark, &device, " \u{200B} ", &mut OsRng),
            None
        );
        let boxed = seal_device_name(&ark, &device, "Cafe\u{301} ", &mut OsRng).unwrap();
        assert_eq!(
            open_device_name(&ark, &device, &boxed).as_deref(),
            Some("Caf\u{e9}")
        );
        // A name written by another client that skipped the checks is not shown.
        let raw = |name: &str| {
            crate::keys::seal_box(
                &device_name_key(&ark),
                &name_aad(&device),
                name.as_bytes(),
                &mut OsRng,
            )
        };
        assert_eq!(open_device_name(&ark, &device, &raw("a\u{202E}b")), None);
        assert_eq!(open_device_name(&ark, &device, &raw("a\nb")), None);
        assert_eq!(open_device_name(&ark, &device, &raw("   ")), None);
        assert_eq!(
            open_device_name(&ark, &device, &raw("  Cafe\u{301}")).as_deref(),
            Some("Caf\u{e9}")
        );
    }

    #[test]
    fn a_name_opens_only_with_the_ark_and_for_its_device() {
        let ark = SecretKey::generate(&mut OsRng);
        let boxed = seal_device_name(&ark, &[1; 16], "MacBook Pro", &mut OsRng).unwrap();
        assert!(boxed.len() <= crate::sigchain::MAX_NAME_BOX_LEN);
        assert_eq!(
            open_device_name(&ark, &[1; 16], &boxed).as_deref(),
            Some("MacBook Pro")
        );
        assert_eq!(open_device_name(&ark, &[2; 16], &boxed), None);
        assert_eq!(
            open_device_name(&SecretKey::generate(&mut OsRng), &[1; 16], &boxed),
            None
        );
        assert_eq!(seal_device_name(&ark, &[1; 16], "", &mut OsRng), None);
        assert!(seal_device_name(&ark, &[1; 16], &"x".repeat(65), &mut OsRng).is_none());
        let longest = seal_device_name(&ark, &[1; 16], &"x".repeat(64), &mut OsRng).unwrap();
        assert!(longest.len() <= crate::sigchain::MAX_NAME_BOX_LEN);
    }
}
