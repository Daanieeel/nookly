//! Signing keys, identity, symmetric boxes, the backward chain and ARK boxes.

use chacha20poly1305::aead::{Aead, KeyInit, Payload};
use chacha20poly1305::{XChaCha20Poly1305, XNonce};
use ed25519_dalek::{Signature, Signer, SigningKey, VerifyingKey};
use rand_core::CryptoRngCore;
use sha2::{Digest, Sha256};

use crate::kdf::{frame, labels, SecretKey};
use crate::types::Id16;

pub const NONCE_LEN: usize = 24;
pub const TAG_LEN: usize = 16;

/// XChaCha20-Poly1305 seal.
pub(crate) fn aead_seal(
    key: &SecretKey,
    nonce: &[u8; NONCE_LEN],
    aad: &[u8],
    pt: &[u8],
) -> Vec<u8> {
    XChaCha20Poly1305::new(key.as_bytes().into())
        .encrypt(XNonce::from_slice(nonce), Payload { msg: pt, aad })
        .expect("XChaCha20-Poly1305 seals any length the limits allow")
}

/// XChaCha20-Poly1305 open; `None` on a wrong tag.
pub(crate) fn aead_open(
    key: &SecretKey,
    nonce: &[u8; NONCE_LEN],
    aad: &[u8],
    ct: &[u8],
) -> Option<Vec<u8>> {
    XChaCha20Poly1305::new(key.as_bytes().into())
        .decrypt(XNonce::from_slice(nonce), Payload { msg: ct, aad })
        .ok()
}

/// `nonce || XChaCha20-Poly1305(key, nonce, aad, pt)` with a random nonce.
pub fn seal_box(key: &SecretKey, aad: &[u8], pt: &[u8], rng: &mut impl CryptoRngCore) -> Vec<u8> {
    let mut nonce = [0u8; NONCE_LEN];
    rng.fill_bytes(&mut nonce);
    let mut out = nonce.to_vec();
    out.extend(aead_seal(key, &nonce, aad, pt));
    out
}

/// Opens a [`seal_box`]; `None` when it is short or the tag is wrong.
pub fn open_box(key: &SecretKey, aad: &[u8], boxed: &[u8]) -> Option<Vec<u8>> {
    if boxed.len() < NONCE_LEN + TAG_LEN {
        return None;
    }
    let (nonce, ct) = boxed.split_at(NONCE_LEN);
    aead_open(key, nonce.try_into().ok()?, aad, ct)
}

fn secret_from(bytes: Vec<u8>) -> Option<SecretKey> {
    let bytes: [u8; 32] = bytes.as_slice().try_into().ok()?;
    Some(SecretKey::from_bytes(bytes))
}

/// The backward chain row `AEAD(SRK_{e+1}, SRK_e)`, bound to the dataset and `e`.
pub fn seal_chain_row(
    srk_next: &SecretKey,
    srk_prev: &SecretKey,
    dataset: &Id16,
    prev_epoch: u32,
    rng: &mut impl CryptoRngCore,
) -> Vec<u8> {
    let aad = frame(&[labels::CHAIN, dataset, &prev_epoch.to_be_bytes()]);
    seal_box(srk_next, &aad, srk_prev.as_bytes(), rng)
}

/// `SRK_e` from a chain row and `SRK_{e+1}`.
pub fn open_chain_row(
    srk_next: &SecretKey,
    row: &[u8],
    dataset: &Id16,
    prev_epoch: u32,
) -> Option<SecretKey> {
    let aad = frame(&[labels::CHAIN, dataset, &prev_epoch.to_be_bytes()]);
    secret_from(open_box(srk_next, &aad, row)?)
}

/// What the account root key encrypts in an ARK box.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum ArkBox {
    /// The identity secrets ([`Identity::to_bytes`]).
    Identity = 1,
    /// The personal dataset's key.
    PersonalKey = 2,
}

fn ark_aad(purpose: ArkBox, account: &Id16, generation: u32) -> Vec<u8> {
    frame(&[
        labels::ARK_BOX,
        &[purpose as u8],
        account,
        &generation.to_be_bytes(),
    ])
}

/// A secret encrypted under the ARK of `generation`, bound to the account and purpose.
pub fn seal_with_ark(
    ark: &SecretKey,
    purpose: ArkBox,
    account: &Id16,
    generation: u32,
    pt: &[u8],
    rng: &mut impl CryptoRngCore,
) -> Vec<u8> {
    seal_box(ark, &ark_aad(purpose, account, generation), pt, rng)
}

pub fn open_with_ark(
    ark: &SecretKey,
    purpose: ArkBox,
    account: &Id16,
    generation: u32,
    boxed: &[u8],
) -> Option<Vec<u8>> {
    open_box(ark, &ark_aad(purpose, account, generation), boxed)
}

/// An Ed25519 key that signs cells, log entries, acks and wrap statements.
pub struct DeviceSigner(SigningKey);

impl DeviceSigner {
    pub fn from_seed(seed: &[u8; 32]) -> DeviceSigner {
        DeviceSigner(SigningKey::from_bytes(seed))
    }

    pub fn generate(rng: &mut impl CryptoRngCore) -> DeviceSigner {
        DeviceSigner::from_seed(SecretKey::generate(rng).as_bytes())
    }

    pub fn public(&self) -> [u8; 32] {
        self.0.verifying_key().to_bytes()
    }

    pub fn seed(&self) -> [u8; 32] {
        self.0.to_bytes()
    }

    pub(crate) fn sign(&self, msg: &[u8]) -> [u8; 64] {
        self.0.sign(msg).to_bytes()
    }
}

/// Strict Ed25519 verification (no small order keys, canonical `S`).
pub fn verify_signature(public: &[u8; 32], msg: &[u8], sig: &[u8; 64]) -> bool {
    VerifyingKey::from_bytes(public)
        .and_then(|vk| vk.verify_strict(msg, &Signature::from_bytes(sig)))
        .is_ok()
}

/// `domain || u32be(len(body)) || body || tail`: what every signature covers (FINDINGS 34).
pub(crate) fn signed_message(domain: &[u8], body: &[u8], tail: &[&[u8]]) -> Vec<u8> {
    let len = u32::try_from(body.len()).expect("signed bodies are far below 4 GiB");
    let mut msg = Vec::with_capacity(domain.len() + 4 + body.len() + 64);
    msg.extend_from_slice(domain);
    msg.extend_from_slice(&len.to_be_bytes());
    msg.extend_from_slice(body);
    for part in tail {
        msg.extend_from_slice(part);
    }
    msg
}

/// `[body, [sig, ...]]` with one signature per key over `domain || u32be(len(body)) || body`:
/// the signed form of log and sigchain entries.
pub(crate) fn sign_multi(domain: &[u8], body: Vec<u8>, keys: &[&DeviceSigner]) -> Vec<u8> {
    use crate::cbor::{encode, Value};
    let msg = signed_message(domain, &body, &[]);
    let sigs = keys
        .iter()
        .map(|k| Value::Bytes(k.sign(&msg).to_vec()))
        .collect();
    encode(&Value::Array(vec![Value::Bytes(body), Value::Array(sigs)]))
}

/// Splits a [`sign_multi`] form into the body and its signatures.
pub(crate) fn split_multi(signed: &[u8]) -> Option<(Vec<u8>, Vec<[u8; 64]>)> {
    use crate::cbor::{decode, Value};
    let Value::Array(items) = decode(signed).ok()? else {
        return None;
    };
    let [Value::Bytes(body), Value::Array(sigs)] = <[Value; 2]>::try_from(items).ok()? else {
        return None;
    };
    let sigs = sigs
        .into_iter()
        .map(|s| match s {
            Value::Bytes(b) => b.as_slice().try_into().ok(),
            _ => None,
        })
        .collect::<Option<Vec<[u8; 64]>>>()?;
    Some((body, sigs))
}

/// An X25519 key pair for HPKE (RFC 9180 DHKEM(X25519, HKDF-SHA256)).
pub struct WrapKeyPair {
    secret: SecretKey,
    public: [u8; 32],
}

impl WrapKeyPair {
    /// The pair whose private key is `secret` (clamped by X25519 as usual).
    pub fn from_secret(secret: [u8; 32]) -> WrapKeyPair {
        let public = crate::wrap::public_from_secret(&secret);
        WrapKeyPair {
            secret: SecretKey::from_bytes(secret),
            public,
        }
    }

    pub fn generate(rng: &mut impl CryptoRngCore) -> WrapKeyPair {
        WrapKeyPair::from_secret(*SecretKey::generate(rng).as_bytes())
    }

    pub fn public(&self) -> [u8; 32] {
        self.public
    }

    pub(crate) fn secret(&self) -> &SecretKey {
        &self.secret
    }
}

/// An account identity: an X25519 key for wraps and an Ed25519 key for signatures.
pub struct Identity {
    pub wrap: WrapKeyPair,
    pub signer: DeviceSigner,
}

impl Identity {
    pub fn generate(rng: &mut impl CryptoRngCore) -> Identity {
        Identity {
            wrap: WrapKeyPair::generate(rng),
            signer: DeviceSigner::generate(rng),
        }
    }

    /// `x25519 secret || ed25519 seed`, 64 bytes, for an ARK box.
    pub fn to_bytes(&self) -> zeroize::Zeroizing<Vec<u8>> {
        let mut out = self.wrap.secret().as_bytes().to_vec();
        out.extend_from_slice(&self.signer.seed());
        zeroize::Zeroizing::new(out)
    }

    pub fn from_bytes(bytes: &[u8]) -> Option<Identity> {
        if bytes.len() != 64 {
            return None;
        }
        Some(Identity {
            wrap: WrapKeyPair::from_secret(bytes[..32].try_into().ok()?),
            signer: DeviceSigner::from_seed(bytes[32..].try_into().ok()?),
        })
    }

    pub fn fingerprint(&self) -> [u8; 32] {
        identity_fingerprint(&self.wrap.public(), &self.signer.public())
    }
}

/// `SHA-256(frame("nookly/identity/v1", x25519 public, ed25519 public))`, shown to people
/// and listed in rotate entries.
pub fn identity_fingerprint(wrap_public: &[u8; 32], sign_public: &[u8; 32]) -> [u8; 32] {
    Sha256::digest(frame(&[labels::IDENTITY, wrap_public, sign_public])).into()
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand_core::OsRng;

    #[test]
    fn chain_row_opens_only_with_its_binding() {
        let next = SecretKey::generate(&mut OsRng);
        let prev = SecretKey::generate(&mut OsRng);
        let dataset = [3u8; 16];
        let row = seal_chain_row(&next, &prev, &dataset, 4, &mut OsRng);
        assert_eq!(open_chain_row(&next, &row, &dataset, 4), Some(prev));
        assert_eq!(open_chain_row(&next, &row, &dataset, 5), None);
        assert_eq!(open_chain_row(&next, &row, &[4u8; 16], 4), None);
        assert_eq!(
            open_chain_row(&next, &row[..row.len() - 1], &dataset, 4),
            None
        );
    }

    #[test]
    fn ark_box_is_bound_to_purpose_and_generation() {
        let ark = SecretKey::generate(&mut OsRng);
        let account = [5u8; 16];
        let boxed = seal_with_ark(&ark, ArkBox::Identity, &account, 1, b"secret", &mut OsRng);
        assert_eq!(
            open_with_ark(&ark, ArkBox::Identity, &account, 1, &boxed).as_deref(),
            Some(&b"secret"[..])
        );
        assert!(open_with_ark(&ark, ArkBox::PersonalKey, &account, 1, &boxed).is_none());
        assert!(open_with_ark(&ark, ArkBox::Identity, &account, 2, &boxed).is_none());
    }

    #[test]
    fn identity_round_trips() {
        let id = Identity::generate(&mut OsRng);
        let back = Identity::from_bytes(&id.to_bytes()).unwrap();
        assert_eq!(back.fingerprint(), id.fingerprint());
    }
}
