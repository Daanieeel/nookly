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

/// The sealed name of a device (FINDINGS T15) under `HKDF(ARK, "device-name")`, bound to the
/// device id. `None` when the name is empty or longer than [`MAX_DEVICE_NAME_LEN`].
pub fn seal_device_name(
    ark: &SecretKey,
    device: &Id16,
    name: &str,
    rng: &mut impl CryptoRngCore,
) -> Option<Vec<u8>> {
    if name.is_empty() || name.len() > MAX_DEVICE_NAME_LEN {
        return None;
    }
    Some(seal_box(
        &device_name_key(ark),
        &name_aad(device),
        name.as_bytes(),
        rng,
    ))
}

pub fn open_device_name(ark: &SecretKey, device: &Id16, boxed: &[u8]) -> Option<String> {
    let name = open_box(&device_name_key(ark), &name_aad(device), boxed)?;
    String::from_utf8(name).ok()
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
