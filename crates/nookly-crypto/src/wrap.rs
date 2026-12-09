//! Key wraps: HPKE base mode (RFC 9180, DHKEM(X25519, HKDF-SHA256), HKDF-SHA256,
//! ChaCha20-Poly1305) of a 32 byte secret to one recipient, and signed wrap statements that
//! authenticate wraps HPKE base mode cannot (FINDINGS 4 and 6).

use hpke::aead::ChaCha20Poly1305;
use hpke::kdf::HkdfSha256;
use hpke::kem::X25519HkdfSha256;
use hpke::{Deserializable, Kem as _, OpModeR, OpModeS, Serializable};
use rand_core::CryptoRngCore;
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

use crate::cbor::{self, Value};
use crate::fields::{self, Fields};
use crate::kdf::{frame, hmac16, labels, SecretKey};
use crate::keys::{signed_message, verify_signature, DeviceSigner, WrapKeyPair};
use crate::types::{Id16, KeyDomain};
use crate::{SUITE, VERSION};

type Kem = X25519HkdfSha256;

/// Length of a wrap: encapsulated key, 32 byte secret, tag.
pub const WRAP_LEN: usize = 32 + 32 + 16;
/// Largest wrap any receiver accepts (plan limit).
pub const MAX_WRAP_LEN: usize = 256;

pub(crate) fn public_from_secret(secret: &[u8; 32]) -> [u8; 32] {
    let sk =
        <Kem as hpke::Kem>::PrivateKey::from_bytes(secret).expect("any 32 bytes are an X25519 key");
    let mut out = [0u8; 32];
    out.copy_from_slice(&Kem::sk_to_pk(&sk).to_bytes());
    out
}

/// What a wrap carries. Part of the HPKE info, so a wrap for one purpose never opens as another.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum WrapPurpose {
    /// `SRK_e` to a member identity. Checked by `kcv` in the rotate entry.
    SpaceKey = 1,
    /// `DK_e(kd)` to a guest identity. Checked by `kcv_kd` in the rotate entry.
    DomainKey = 2,
    /// The ARK to a device. Needs a signed [`WrapStatement`].
    Ark = 3,
    /// The personal dataset key or a Space's `SRK_e` to a `data` device. Needs a statement.
    DeviceDataKey = 4,
    /// The account's notification private key to a device. Needs a statement.
    NotificationKey = 5,
}

impl WrapPurpose {
    pub fn from_u64(n: u64) -> Option<WrapPurpose> {
        [
            Self::SpaceKey,
            Self::DomainKey,
            Self::Ark,
            Self::DeviceDataKey,
            Self::NotificationKey,
        ]
        .into_iter()
        .find(|p| *p as u64 == n)
    }
}

/// What a wrap is bound to, in the HPKE AAD.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct WrapContext {
    pub purpose: WrapPurpose,
    /// The dataset (Space and domain keys, data device keys) or the account (ARK, notification).
    pub scope: Id16,
    /// The epoch of a Space or domain key, or the generation of an account key.
    pub epoch: u32,
    /// Only for [`WrapPurpose::DomainKey`].
    pub kd: Option<KeyDomain>,
    /// The account of an identity wrap, or the device of a device wrap.
    pub recipient: Id16,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum WrapError {
    #[error("a domain key wrap needs a kd, and only it has one")]
    BadContext,
    #[error("wrap has the wrong length")]
    Length,
    #[error("wrap does not open with this key and context")]
    Open,
    #[error("statement is not well formed")]
    Statement,
    #[error("statement signature is wrong")]
    Signature,
    #[error("statement names another recipient, wrap or purpose")]
    Mismatch,
    #[error("key check value differs")]
    Kcv,
}

impl WrapContext {
    fn check(&self) -> Result<(), WrapError> {
        let needs_kd = self.purpose == WrapPurpose::DomainKey;
        if needs_kd == self.kd.is_some() {
            Ok(())
        } else {
            Err(WrapError::BadContext)
        }
    }

    fn info(&self) -> Vec<u8> {
        frame(&[labels::HPKE_INFO, &[self.purpose as u8]])
    }

    fn aad(&self, recipient_public: &[u8; 32]) -> Vec<u8> {
        let kd = self.kd.map(|kd| kd.to_bytes()).unwrap_or_default();
        frame(&[
            labels::HPKE_AAD,
            &[self.purpose as u8],
            &self.scope,
            &self.epoch.to_be_bytes(),
            &kd,
            &self.recipient,
            recipient_public,
        ])
    }
}

/// HPKE base mode seal of any plaintext: `enc (32) || ciphertext`.
pub(crate) fn hpke_seal(
    recipient_public: &[u8; 32],
    info: &[u8],
    aad: &[u8],
    pt: &[u8],
    rng: &mut impl CryptoRngCore,
) -> Result<Vec<u8>, WrapError> {
    let pk =
        <Kem as hpke::Kem>::PublicKey::from_bytes(recipient_public).map_err(|_| WrapError::Open)?;
    let (enc, ct) = hpke::single_shot_seal::<ChaCha20Poly1305, HkdfSha256, Kem, _>(
        &OpModeS::Base,
        &pk,
        info,
        pt,
        aad,
        rng,
    )
    .map_err(|_| WrapError::Open)?;
    let mut out = enc.to_bytes().to_vec();
    out.extend(ct);
    Ok(out)
}

/// Opens an [`hpke_seal`]. Never panics on short or garbage input.
pub(crate) fn hpke_open(
    recipient: &WrapKeyPair,
    info: &[u8],
    aad: &[u8],
    sealed: &[u8],
) -> Result<Vec<u8>, WrapError> {
    let (enc, ct) = sealed.split_at_checked(32).ok_or(WrapError::Length)?;
    let enc = <Kem as hpke::Kem>::EncappedKey::from_bytes(enc).map_err(|_| WrapError::Open)?;
    let sk = <Kem as hpke::Kem>::PrivateKey::from_bytes(recipient.secret().as_bytes())
        .map_err(|_| WrapError::Open)?;
    hpke::single_shot_open::<ChaCha20Poly1305, HkdfSha256, Kem>(
        &OpModeR::Base,
        &sk,
        &enc,
        info,
        ct,
        aad,
    )
    .map_err(|_| WrapError::Open)
}

/// Wraps `secret` to `recipient_public`: `enc (32) || ciphertext (48)`.
pub fn wrap_secret(
    recipient_public: &[u8; 32],
    ctx: &WrapContext,
    secret: &SecretKey,
    rng: &mut impl CryptoRngCore,
) -> Result<Vec<u8>, WrapError> {
    ctx.check()?;
    hpke_seal(
        recipient_public,
        &ctx.info(),
        &ctx.aad(recipient_public),
        secret.as_bytes(),
        rng,
    )
}

/// Opens a [`wrap_secret`] with the recipient's key pair.
pub fn unwrap_secret(
    recipient: &WrapKeyPair,
    ctx: &WrapContext,
    wrap: &[u8],
) -> Result<SecretKey, WrapError> {
    ctx.check()?;
    if wrap.len() != WRAP_LEN {
        return Err(WrapError::Length);
    }
    let pt = hpke_open(recipient, &ctx.info(), &ctx.aad(&recipient.public()), wrap)?;
    let bytes: [u8; 32] = pt.as_slice().try_into().map_err(|_| WrapError::Open)?;
    Ok(SecretKey::from_bytes(bytes))
}

/// Key check value of a secret delivered by a signed wrap. For the ARK this is `kcv_ark`
/// (FINDINGS 4); the purpose byte keeps it apart from the notification and data device keys.
pub fn kcv_wrapped(
    purpose: WrapPurpose,
    secret: &SecretKey,
    scope: &Id16,
    generation: u32,
) -> Id16 {
    hmac16(
        secret.as_bytes(),
        &frame(&[
            labels::KCV_WRAP,
            &[purpose as u8],
            scope,
            &generation.to_be_bytes(),
        ]),
    )
}

/// `kcv_ark` of FINDINGS 4.
pub fn kcv_ark(ark: &SecretKey, account: &Id16, generation: u32) -> Id16 {
    kcv_wrapped(WrapPurpose::Ark, ark, account, generation)
}

/// The signed statement that makes a device wrap trustworthy: a `manage` device or the
/// recovery root says "this wrap, to this device, holds the key with this check value".
/// The sigchain (P3) carries it; who may sign is checked there.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WrapStatement {
    pub purpose: WrapPurpose,
    pub scope: Id16,
    pub generation: u32,
    pub recipient: Id16,
    pub recipient_public: [u8; 32],
    pub wrap_hash: [u8; 32],
    pub kcv: Id16,
    /// The signing device, or the account id when the recovery root signs.
    pub signer: Id16,
}

mod st {
    pub const V: u64 = 1;
    pub const SUITE: u64 = 2;
    pub const PURPOSE: u64 = 3;
    pub const SCOPE: u64 = 4;
    pub const GENERATION: u64 = 5;
    pub const RECIPIENT: u64 = 6;
    pub const RECIPIENT_PUBLIC: u64 = 7;
    pub const WRAP_HASH: u64 = 8;
    pub const KCV: u64 = 9;
    pub const SIGNER: u64 = 10;
}

impl WrapStatement {
    fn body(&self) -> Vec<u8> {
        cbor::encode(&Value::Map(vec![
            fields::uint(st::V, VERSION),
            fields::uint(st::SUITE, SUITE),
            fields::uint(st::PURPOSE, self.purpose as u64),
            fields::bytes(st::SCOPE, &self.scope),
            fields::uint(st::GENERATION, u64::from(self.generation)),
            fields::bytes(st::RECIPIENT, &self.recipient),
            fields::bytes(st::RECIPIENT_PUBLIC, &self.recipient_public),
            fields::bytes(st::WRAP_HASH, &self.wrap_hash),
            fields::bytes(st::KCV, &self.kcv),
            fields::bytes(st::SIGNER, &self.signer),
        ]))
    }

    /// `[body, sig]` as deterministic CBOR, signed with `"nookly/wrap-statement/v1"`.
    pub fn sign(&self, signer: &DeviceSigner) -> Vec<u8> {
        let body = self.body();
        let sig = signer.sign(&signed_message(labels::SIG_WRAP, &body, &[]));
        cbor::encode(&Value::Array(vec![
            Value::Bytes(body),
            Value::Bytes(sig.to_vec()),
        ]))
    }

    /// Checks the signature with `signer_public` and decodes the statement.
    pub fn verify(signed: &[u8], signer_public: &[u8; 32]) -> Result<WrapStatement, WrapError> {
        let (body, sig) = fields::signed_pair(signed).ok_or(WrapError::Statement)?;
        if !verify_signature(
            signer_public,
            &signed_message(labels::SIG_WRAP, &body, &[]),
            &sig,
        ) {
            return Err(WrapError::Signature);
        }
        let parse = || -> Option<WrapStatement> {
            let mut f = Fields::decode(&body)?;
            if f.uint(st::V)? != VERSION || f.uint(st::SUITE)? != SUITE {
                return None;
            }
            let statement = WrapStatement {
                purpose: WrapPurpose::from_u64(f.uint(st::PURPOSE)?)?,
                scope: f.fixed(st::SCOPE)?,
                generation: u32::try_from(f.uint(st::GENERATION)?).ok()?,
                recipient: f.fixed(st::RECIPIENT)?,
                recipient_public: f.fixed(st::RECIPIENT_PUBLIC)?,
                wrap_hash: f.fixed(st::WRAP_HASH)?,
                kcv: f.fixed(st::KCV)?,
                signer: f.fixed(st::SIGNER)?,
            };
            f.finish()?;
            Some(statement)
        };
        parse().ok_or(WrapError::Statement)
    }
}

/// Wraps a secret to a device and signs the statement for it. `ctx` names the purpose, the
/// account or dataset (`scope`), the generation (`epoch`) and the receiving device
/// (`recipient`); it has no `kd`. Returns `(wrap, statement)`.
pub fn seal_authenticated_wrap(
    ctx: &WrapContext,
    recipient_public: &[u8; 32],
    secret: &SecretKey,
    signer_id: &Id16,
    signer: &DeviceSigner,
    rng: &mut impl CryptoRngCore,
) -> Result<(Vec<u8>, Vec<u8>), WrapError> {
    let wrap = wrap_secret(recipient_public, ctx, secret, rng)?;
    let statement = WrapStatement {
        purpose: ctx.purpose,
        scope: ctx.scope,
        generation: ctx.epoch,
        recipient: ctx.recipient,
        recipient_public: *recipient_public,
        wrap_hash: Sha256::digest(&wrap).into(),
        kcv: kcv_wrapped(ctx.purpose, secret, &ctx.scope, ctx.epoch),
        signer: *signer_id,
    };
    Ok((wrap, statement.sign(signer)))
}

/// Opens a device wrap only if a statement signed by `signer_public` vouches for it and the
/// opened secret matches the statement's check value. The caller checks in the sigchain that
/// `signer_public` may vouch (a `manage` device or the recovery root).
pub fn open_authenticated_wrap(
    statement: &[u8],
    signer_public: &[u8; 32],
    expected_purpose: WrapPurpose,
    recipient_id: &Id16,
    recipient: &WrapKeyPair,
    wrap: &[u8],
) -> Result<(WrapStatement, SecretKey), WrapError> {
    let st = WrapStatement::verify(statement, signer_public)?;
    let wrap_hash: [u8; 32] = Sha256::digest(wrap).into();
    if st.purpose != expected_purpose
        || st.recipient != *recipient_id
        || st.recipient_public != recipient.public()
        || st.wrap_hash != wrap_hash
    {
        return Err(WrapError::Mismatch);
    }
    let ctx = WrapContext {
        purpose: st.purpose,
        scope: st.scope,
        epoch: st.generation,
        kd: None,
        recipient: st.recipient,
    };
    let secret = unwrap_secret(recipient, &ctx, wrap)?;
    let kcv = kcv_wrapped(st.purpose, &secret, &st.scope, st.generation);
    if !bool::from(kcv.ct_eq(&st.kcv)) {
        return Err(WrapError::Kcv);
    }
    Ok((st, secret))
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand_core::OsRng;

    fn ctx(purpose: WrapPurpose, kd: Option<KeyDomain>) -> WrapContext {
        WrapContext {
            purpose,
            scope: [1; 16],
            epoch: 3,
            kd,
            recipient: [2; 16],
        }
    }

    #[test]
    fn wrap_opens_only_with_the_same_binding() {
        let pair = WrapKeyPair::generate(&mut OsRng);
        let secret = SecretKey::generate(&mut OsRng);
        let c = ctx(WrapPurpose::SpaceKey, None);
        let wrap = wrap_secret(&pair.public(), &c, &secret, &mut OsRng).unwrap();
        assert_eq!(wrap.len(), WRAP_LEN);
        assert_eq!(unwrap_secret(&pair, &c, &wrap).unwrap(), secret);
        for other in [
            WrapContext { epoch: 4, ..c },
            WrapContext {
                scope: [9; 16],
                ..c
            },
            WrapContext {
                recipient: [9; 16],
                ..c
            },
            WrapContext {
                purpose: WrapPurpose::Ark,
                ..c
            },
        ] {
            assert_eq!(unwrap_secret(&pair, &other, &wrap), Err(WrapError::Open));
        }
        let stranger = WrapKeyPair::generate(&mut OsRng);
        assert_eq!(unwrap_secret(&stranger, &c, &wrap), Err(WrapError::Open));
    }

    #[test]
    fn domain_wraps_need_a_kd() {
        let pair = WrapKeyPair::generate(&mut OsRng);
        let secret = SecretKey::generate(&mut OsRng);
        let bad = ctx(WrapPurpose::DomainKey, None);
        assert_eq!(
            wrap_secret(&pair.public(), &bad, &secret, &mut OsRng),
            Err(WrapError::BadContext)
        );
        let bad = ctx(WrapPurpose::SpaceKey, Some(KeyDomain::Space));
        assert_eq!(
            wrap_secret(&pair.public(), &bad, &secret, &mut OsRng),
            Err(WrapError::BadContext)
        );
        let good = ctx(WrapPurpose::DomainKey, Some(KeyDomain::Share([4; 16])));
        let wrap = wrap_secret(&pair.public(), &good, &secret, &mut OsRng).unwrap();
        let other = ctx(WrapPurpose::DomainKey, Some(KeyDomain::Share([5; 16])));
        assert_eq!(unwrap_secret(&pair, &other, &wrap), Err(WrapError::Open));
    }

    #[test]
    fn a_server_cannot_hand_a_device_its_own_ark() {
        let device = WrapKeyPair::generate(&mut OsRng);
        let manage = DeviceSigner::generate(&mut OsRng);
        let ark = SecretKey::generate(&mut OsRng);
        let (account, device_id, manage_id) = ([1; 16], [2; 16], [3; 16]);
        let (wrap, statement) = seal_authenticated_wrap(
            &WrapContext {
                purpose: WrapPurpose::Ark,
                scope: account,
                epoch: 1,
                kd: None,
                recipient: device_id,
            },
            &device.public(),
            &ark,
            &manage_id,
            &manage,
            &mut OsRng,
        )
        .unwrap();
        let (st, opened) = open_authenticated_wrap(
            &statement,
            &manage.public(),
            WrapPurpose::Ark,
            &device_id,
            &device,
            &wrap,
        )
        .unwrap();
        assert_eq!(opened, ark);
        assert_eq!(st.kcv, kcv_ark(&ark, &account, 1));

        // The server wraps its own key to the device: no statement covers that wrap.
        let fake = SecretKey::generate(&mut OsRng);
        let ctx = WrapContext {
            purpose: WrapPurpose::Ark,
            scope: account,
            epoch: 1,
            kd: None,
            recipient: device_id,
        };
        let fake_wrap = wrap_secret(&device.public(), &ctx, &fake, &mut OsRng).unwrap();
        let err = open_authenticated_wrap(
            &statement,
            &manage.public(),
            WrapPurpose::Ark,
            &device_id,
            &device,
            &fake_wrap,
        );
        assert_eq!(err.unwrap_err(), WrapError::Mismatch);

        // A statement signed by the server's own key fails on the signer check.
        let server = DeviceSigner::generate(&mut OsRng);
        let err = open_authenticated_wrap(
            &statement,
            &server.public(),
            WrapPurpose::Ark,
            &device_id,
            &device,
            &wrap,
        );
        assert_eq!(err.unwrap_err(), WrapError::Signature);
    }
}
