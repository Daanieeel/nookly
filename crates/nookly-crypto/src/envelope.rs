//! Envelope v1: one encrypted, signed cell (one field of one row, a row's tombstone, a Yjs update
//! or a snapshot).
//!
//! Wire form: deterministic CBOR `[aad: bstr, nonce: bstr 24, ct: bstr, sig: bstr 64]`.
//! `aad` is the deterministic CBOR map of the header ([`CellHeader`]), `ct` is
//! XChaCha20-Poly1305 of the padded plaintext map under the cell key with `aad` as associated
//! data, and `sig` is Ed25519 over
//! `domain || u32be(len(aad)) || aad || nonce || SHA-256(ct)` by the device in the header; the
//! domain is `"nookly/cell/v1"` for rows and `"nookly/yjs-update/v1"` or
//! `"nookly/snapshot-cell/v1"` for ops 4 and 5. See `docs/development/envelope-v1.md`.

use rand_core::CryptoRngCore;
use sha2::{Digest, Sha256};

use crate::cbor::{self, head_len, Value};
use crate::fields::{self, Fields};
use crate::kdf::{fid, labels, rid, snapshot_rid, yjs_rid};
use crate::keyring::{Directory, KeyRing, Missing};
use crate::keys::{
    aead_open, aead_seal, signed_message, verify_signature, DeviceSigner, NONCE_LEN, TAG_LEN,
};
use crate::log::{LogRef, LogState};
use crate::types::{uuid_text, Class, Clock, Id16, KeyDomain, Op};
use crate::VERSION;

/// Largest ciphertext of one cell (1 MiB).
pub const MAX_CT_LEN: usize = 1 << 20;
/// Largest envelope: the ciphertext plus room for the header, nonce and signature.
pub const MAX_ENVELOPE_LEN: usize = MAX_CT_LEN + 1024;
/// Largest table or field name, as the sync protocol allows today.
pub const MAX_NAME_LEN: usize = 64;
/// Largest primary key part and number of parts.
pub const MAX_PK_PART_LEN: usize = 512;
pub const MAX_PK_PARTS: usize = 4;
/// Largest Yjs update inside a cell (FINDINGS limits: 512 KiB).
pub const MAX_YJS_UPDATE_LEN: usize = 512 * 1024;
/// Largest state a snapshot holds inline (E6). A bigger state is a blob stream the snapshot
/// points to.
pub const MAX_SNAPSHOT_INLINE_LEN: usize = 512 * 1024;
/// A cell whose clock is further ahead of the receiver's time than this is held, shared dataset.
pub const MAX_CLOCK_AHEAD_SHARED_MS: u64 = 60 * 60 * 1000;
/// The same for a personal dataset (FINDINGS T2).
pub const MAX_CLOCK_AHEAD_PERSONAL_MS: u64 = 24 * 60 * 60 * 1000;
/// Further ahead than this, only an owner adopting the cell releases it (FINDINGS T2).
pub const CLOCK_ADOPT_AHEAD_MS: u64 = 24 * 60 * 60 * 1000;
/// The first 16 bytes of a log entry hash (FINDINGS T13).
pub type LogHash = [u8; 16];
/// Plaintexts shorter than this are padded to a multiple of [`PAD_TO`].
pub const PAD_BELOW: usize = 4096;
pub const PAD_TO: usize = 32;

/// Keys of the header map.
pub mod aad_key {
    pub const V: u64 = 1;
    pub const SUITE: u64 = 2;
    pub const DATASET: u64 = 3;
    pub const SCOPE_ID: u64 = 4;
    pub const CLASS: u64 = 5;
    pub const OP: u64 = 6;
    pub const RID: u64 = 7;
    pub const FID: u64 = 8;
    pub const EPOCH: u64 = 9;
    pub const KD: u64 = 10;
    pub const CLOCK: u64 = 11;
    pub const BASE_CLOCK: u64 = 12;
    pub const LOG_SEQ: u64 = 13;
    pub const LOG_HASH: u64 = 14;
    pub const DEVICE_ID: u64 = 15;
    pub const PREV_CT_HASH: u64 = 16;
}

/// Keys of the plaintext map.
pub mod pt_key {
    pub const TABLE: u64 = 1;
    pub const PK: u64 = 2;
    pub const FIELD: u64 = 3;
    pub const VALUE: u64 = 4;
    pub const PAD: u64 = 5;
}

/// Where a cell that fails a check goes. Quarantine keeps a marker and never blocks the
/// cursor; parking keeps the cell and retries it when keys or devices arrive.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Disposition {
    Quarantine(QuarantineReason),
    Park(ParkReason),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum QuarantineReason {
    /// The key is known but the signature, tag, key check or rekey check fails.
    Decrypt,
    /// Malformed, too large, swapped `rid`/`fid`, foreign clock device: hostile when the
    /// client is current.
    Scope,
    /// The declared class or op is not allowed for (table, field) or the signer's role.
    Role,
    /// A version, suite, class, op or table this client does not know (a newer client).
    Unknown,
    /// The clock is too far ahead of the receiver's time (FINDINGS T2). Never merged into the
    /// local clock; retried as time passes.
    Clock,
    /// The cell names a log entry the pinned log does not have (FINDINGS T4).
    Fork,
    /// The signing device was revoked with a cut at or below the cell's clock (FINDINGS T11).
    Revoked,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ParkReason {
    /// The key of the epoch or domain, an index key, or the signing device is not known yet.
    Key,
}

impl QuarantineReason {
    pub fn name(self) -> &'static str {
        match self {
            QuarantineReason::Decrypt => "decrypt",
            QuarantineReason::Scope => "scope",
            QuarantineReason::Role => "role",
            QuarantineReason::Unknown => "unknown",
            QuarantineReason::Clock => "clock",
            QuarantineReason::Fork => "fork",
            QuarantineReason::Revoked => "revoked",
        }
    }
}

/// Why a cell did not open. [`OpenError::disposition`] says what to do with it.
///
/// `Debug` prints only the name of the variant (R3): a failure text goes to logs and must never
/// carry a header value, a table, field or primary key name.
#[derive(Clone, PartialEq, Eq, thiserror::Error)]
pub enum OpenError {
    #[error("envelope over the size limit")]
    TooLarge,
    #[error("malformed envelope: {0}")]
    Malformed(&'static str),
    #[error("unknown version or suite")]
    UnknownVersion,
    #[error("unknown class")]
    UnknownClass,
    #[error("unknown op")]
    UnknownOp,
    #[error("cell of another dataset")]
    WrongDataset,
    #[error("signing device not in the directory")]
    UnknownSigner,
    #[error("signing device cannot sign (legacy device)")]
    LegacySigner,
    #[error("clock device does not belong to the signer's account")]
    ForeignClock,
    #[error("signature does not verify")]
    BadSignature,
    #[error("no key for this epoch, domain or item")]
    MissingKey,
    #[error("ciphertext does not open")]
    Decrypt,
    #[error("plaintext is malformed")]
    BadPlaintext,
    #[error("padding is wrong")]
    BadPadding,
    #[error("plaintext does not match the op")]
    Shape,
    #[error("rid does not match the plaintext")]
    RidMismatch,
    #[error("fid does not match the plaintext")]
    FidMismatch,
    #[error("class or op not allowed here")]
    Role,
    #[error("table unknown to this client")]
    UnknownTable,
    #[error("rekey does not match the local cell")]
    RekeyMismatch,
    #[error("clock is ahead of this device's time")]
    ClockAhead { ahead_ms: u64 },
    #[error("signing device is revoked from this clock on")]
    Revoked,
    #[error("version or suite is above what the membership log allows")]
    AboveLogLimit,
    #[error("suite differs from the suite of its epoch in the log")]
    SuiteMismatch,
    #[error("log_seq and log_hash do not match the pinned log")]
    LogFork,
    #[error("class self needs scope_id and pk equal to the signer's account")]
    SelfMismatch,
    #[error("change by a member the log had already removed")]
    FromRemoved,
    /// A bug panicked while opening this cell. Reported per cell so one cell never takes the
    /// batch down; the cell is kept as `unknown` and retried after an update.
    #[error("internal error while opening the cell")]
    Internal,
}

impl std::fmt::Debug for OpenError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(self.name())
    }
}

impl OpenError {
    /// The name of the variant and nothing else: what batch output and logs may say (R3).
    pub fn name(&self) -> &'static str {
        match self {
            OpenError::TooLarge => "TooLarge",
            OpenError::Malformed(_) => "Malformed",
            OpenError::UnknownVersion => "UnknownVersion",
            OpenError::UnknownClass => "UnknownClass",
            OpenError::UnknownOp => "UnknownOp",
            OpenError::WrongDataset => "WrongDataset",
            OpenError::UnknownSigner => "UnknownSigner",
            OpenError::LegacySigner => "LegacySigner",
            OpenError::ForeignClock => "ForeignClock",
            OpenError::BadSignature => "BadSignature",
            OpenError::MissingKey => "MissingKey",
            OpenError::Decrypt => "Decrypt",
            OpenError::BadPlaintext => "BadPlaintext",
            OpenError::BadPadding => "BadPadding",
            OpenError::Shape => "Shape",
            OpenError::RidMismatch => "RidMismatch",
            OpenError::FidMismatch => "FidMismatch",
            OpenError::Role => "Role",
            OpenError::UnknownTable => "UnknownTable",
            OpenError::RekeyMismatch => "RekeyMismatch",
            OpenError::ClockAhead { .. } => "ClockAhead",
            OpenError::Revoked => "Revoked",
            OpenError::AboveLogLimit => "AboveLogLimit",
            OpenError::SuiteMismatch => "SuiteMismatch",
            OpenError::LogFork => "LogFork",
            OpenError::SelfMismatch => "SelfMismatch",
            OpenError::FromRemoved => "FromRemoved",
            OpenError::Internal => "Internal",
        }
    }

    /// `true` for a [`OpenError::ClockAhead`] that stays held until an owner adopts the cell
    /// (more than 24 hours ahead), `false` when time passing releases it.
    pub fn needs_adoption(&self) -> bool {
        matches!(self, OpenError::ClockAhead { ahead_ms } if *ahead_ms > CLOCK_ADOPT_AHEAD_MS)
    }

    pub fn disposition(&self) -> Disposition {
        use QuarantineReason::*;
        match self {
            OpenError::UnknownSigner | OpenError::MissingKey => Disposition::Park(ParkReason::Key),
            OpenError::BadSignature | OpenError::Decrypt | OpenError::RekeyMismatch => {
                Disposition::Quarantine(Decrypt)
            }
            OpenError::Role | OpenError::FromRemoved => Disposition::Quarantine(Role),
            OpenError::ClockAhead { .. } => Disposition::Quarantine(Clock),
            OpenError::Revoked => Disposition::Quarantine(Revoked),
            OpenError::LogFork => Disposition::Quarantine(Fork),
            OpenError::UnknownVersion
            | OpenError::UnknownClass
            | OpenError::UnknownOp
            | OpenError::UnknownTable
            | OpenError::Internal => Disposition::Quarantine(Unknown),
            OpenError::TooLarge
            | OpenError::Malformed(_)
            | OpenError::WrongDataset
            | OpenError::LegacySigner
            | OpenError::ForeignClock
            | OpenError::BadPlaintext
            | OpenError::BadPadding
            | OpenError::Shape
            | OpenError::RidMismatch
            | OpenError::FidMismatch
            | OpenError::AboveLogLimit
            | OpenError::SuiteMismatch
            | OpenError::SelfMismatch => Disposition::Quarantine(Scope),
        }
    }

    /// The reason as it appears in quarantine markers and test vectors: `decrypt`, `scope`,
    /// `role`, `unknown`, `clock`, `fork`, `revoked` or `key`.
    pub fn reason(&self) -> &'static str {
        match self.disposition() {
            Disposition::Quarantine(r) => r.name(),
            Disposition::Park(ParkReason::Key) => "key",
        }
    }
}

/// Everything in the AAD: readable by the server, bound by the tag and the signature.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CellHeader {
    pub dataset: Id16,
    /// `HMAC(K_index, entity id)[0:16]`; `None` for Space tables.
    pub scope_id: Option<Id16>,
    pub class: Class,
    pub op: Op,
    pub rid: Id16,
    /// `None` for a tombstone (and a rekey of one).
    pub fid: Option<Id16>,
    pub epoch: u32,
    pub kd: KeyDomain,
    pub clock: Clock,
    pub base_clock: Option<Clock>,
    pub log_seq: u64,
    /// The first 16 bytes of the hash of the membership log entry at `log_seq` (FINDINGS T13).
    pub log_hash: LogHash,
    pub device_id: Id16,
    /// SHA-256 of the ciphertext a rekey replaces. Only for [`Op::Rekey`].
    pub prev_ct_hash: Option<[u8; 32]>,
}

impl CellHeader {
    fn shape_ok(&self) -> bool {
        match self.op {
            Op::Upsert => self.fid.is_some() && self.prev_ct_hash.is_none(),
            Op::Tombstone => self.fid.is_none() && self.prev_ct_hash.is_none(),
            Op::Rekey => self.prev_ct_hash.is_some(),
            // A document op: no field, no previous value, one document, class content.
            Op::YjsUpdate | Op::Snapshot => {
                self.fid.is_none()
                    && self.prev_ct_hash.is_none()
                    && self.base_clock.is_none()
                    && self.scope_id.is_some()
                    && self.class == Class::Content
            }
        }
    }

    /// The signature domain of this cell's op.
    pub fn sig_domain(&self) -> &'static [u8] {
        sig_domain_of(self.op)
    }

    /// The deterministic CBOR of the header map.
    pub fn to_aad(&self) -> Vec<u8> {
        use aad_key::*;
        let mut pairs = vec![
            fields::uint(V, VERSION),
            fields::uint(SUITE, crate::SUITE),
            fields::bytes(DATASET, &self.dataset),
            fields::bytes(SCOPE_ID, self.scope_id.as_ref().map_or(&[][..], |s| s)),
            fields::uint(CLASS, self.class as u64),
            fields::uint(OP, self.op as u64),
            fields::bytes(RID, &self.rid),
            fields::bytes(FID, self.fid.as_ref().map_or(&[][..], |f| f)),
            fields::uint(EPOCH, u64::from(self.epoch)),
            fields::bytes(KD, &self.kd.to_bytes()),
            fields::bytes(CLOCK, &self.clock.to_bytes()),
            fields::uint(LOG_SEQ, self.log_seq),
            fields::bytes(LOG_HASH, &self.log_hash),
            fields::bytes(DEVICE_ID, &self.device_id),
        ];
        if let Some(base) = &self.base_clock {
            pairs.push(fields::bytes(BASE_CLOCK, &base.to_bytes()));
        }
        if let Some(prev) = &self.prev_ct_hash {
            pairs.push(fields::bytes(PREV_CT_HASH, prev));
        }
        cbor::encode(&Value::Map(pairs))
    }

    /// Reads a header, checking version and suite first so a newer format is `unknown`, not
    /// `scope`.
    pub fn from_aad(aad: &[u8]) -> Result<CellHeader, OpenError> {
        use aad_key::*;
        let malformed = OpenError::Malformed;
        let mut f = Fields::decode(aad).ok_or(malformed("header is not a map"))?;
        let v = f.uint(V).ok_or(malformed("v"))?;
        let suite = f.uint(SUITE).ok_or(malformed("suite"))?;
        if v != VERSION || suite != crate::SUITE {
            return Err(OpenError::UnknownVersion);
        }
        let class = Class::from_u64(f.uint(CLASS).ok_or(malformed("class"))?)
            .ok_or(OpenError::UnknownClass)?;
        let op = Op::from_u64(f.uint(OP).ok_or(malformed("op"))?).ok_or(OpenError::UnknownOp)?;
        let header = CellHeader {
            dataset: f.fixed(DATASET).ok_or(malformed("dataset"))?,
            scope_id: empty_or_16(f.bytes(SCOPE_ID)).ok_or(malformed("scope_id"))?,
            class,
            op,
            rid: f.fixed(RID).ok_or(malformed("rid"))?,
            fid: empty_or_16(f.bytes(FID)).ok_or(malformed("fid"))?,
            epoch: f
                .uint(EPOCH)
                .and_then(|e| u32::try_from(e).ok())
                .ok_or(malformed("epoch"))?,
            kd: f
                .bytes(KD)
                .and_then(|kd| KeyDomain::from_bytes(&kd))
                .ok_or(malformed("kd"))?,
            clock: f
                .bytes(CLOCK)
                .and_then(|c| Clock::from_bytes(&c))
                .ok_or(malformed("clock"))?,
            base_clock: match f.take(BASE_CLOCK) {
                None => None,
                Some(Value::Bytes(c)) => {
                    Some(Clock::from_bytes(&c).ok_or(malformed("base_clock"))?)
                }
                Some(_) => return Err(malformed("base_clock")),
            },
            log_seq: f.uint(LOG_SEQ).ok_or(malformed("log_seq"))?,
            log_hash: f.fixed(LOG_HASH).ok_or(malformed("log_hash"))?,
            device_id: f.fixed(DEVICE_ID).ok_or(malformed("device_id"))?,
            prev_ct_hash: f.opt_fixed(PREV_CT_HASH).ok_or(malformed("prev_ct_hash"))?,
        };
        f.finish().ok_or(malformed("unknown header field"))?;
        if !header.shape_ok() {
            return Err(malformed("fields do not fit the op"));
        }
        Ok(header)
    }
}

fn empty_or_16(bytes: Option<Vec<u8>>) -> Option<Option<Id16>> {
    let bytes = bytes?;
    if bytes.is_empty() {
        return Some(None);
    }
    bytes.as_slice().try_into().ok().map(Some)
}

fn sig_domain_of(op: Op) -> &'static [u8] {
    match op {
        Op::YjsUpdate => labels::SIG_YJS,
        Op::Snapshot => labels::SIG_SNAPSHOT,
        _ => labels::SIG_CELL,
    }
}

/// The decrypted content of a row cell. A tombstone has no field and no value.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct CellContent {
    pub table: String,
    pub pk: Vec<String>,
    pub field: Option<String>,
    /// The sync engine's encoding of the value (its JSON text today), opaque here.
    pub value: Option<Vec<u8>>,
}

/// One Yjs update of a document (op 4). `update_id` is random; `rid = yjs_rid(K_idx_item, id)`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct YjsBody {
    pub update_id: Id16,
    pub update: Vec<u8>,
}

/// A snapshot of a document (op 5). It counts only after a second device applied it and signed
/// a snapshot-ack with its own `content_hash` (FINDINGS T19, see [`crate::formats::SnapshotAck`]).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SnapshotBody {
    pub snapshot_id: Id16,
    pub state_vector: Vec<u8>,
    /// SHA-256 over the materialized rows of the document.
    pub content_hash: [u8; 32],
    /// The Yjs state the snapshot stands for: inline or a blob stream (E6).
    pub state: SnapshotState,
}

/// Where the state of a snapshot is. Key 4 of the plaintext holds exactly one of the two.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SnapshotState {
    /// The state itself, at most [`MAX_SNAPSHOT_INLINE_LEN`] bytes: a byte string.
    Inline(Vec<u8>),
    /// A bigger state, stored as a chunked, resumable blob stream (see [`crate::formats`]): a
    /// map `{5 blob_id, 6 blob_key, 7 size}`.
    Blob(BlobPointer),
}

/// Points to the blob stream that holds a snapshot's state. The key is secret and random per
/// blob: a re-upload of the state takes a new blob and a new key.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BlobPointer {
    pub blob_id: Id16,
    pub blob_key: crate::kdf::SecretKey,
    /// Plaintext size of the blob in bytes.
    pub size: u64,
}

impl SnapshotState {
    fn to_value(&self) -> Value {
        match self {
            SnapshotState::Inline(state) => Value::Bytes(state.clone()),
            SnapshotState::Blob(p) => Value::Map(vec![
                fields::bytes(5, &p.blob_id),
                fields::bytes(6, p.blob_key.as_bytes()),
                fields::uint(7, p.size),
            ]),
        }
    }

    fn from_value(value: Value) -> Result<SnapshotState, OpenError> {
        match value {
            Value::Bytes(state) if state.len() > MAX_SNAPSHOT_INLINE_LEN => {
                Err(OpenError::TooLarge)
            }
            Value::Bytes(state) => Ok(SnapshotState::Inline(state)),
            map @ Value::Map(_) => {
                let bad = || OpenError::BadPlaintext;
                let mut f = Fields::from_value(map).ok_or_else(bad)?;
                let pointer = BlobPointer {
                    blob_id: f.fixed(5).ok_or_else(bad)?,
                    blob_key: crate::kdf::SecretKey::from_bytes(f.fixed(6).ok_or_else(bad)?),
                    size: f.uint(7).ok_or_else(bad)?,
                };
                f.finish().ok_or_else(bad)?;
                Ok(SnapshotState::Blob(pointer))
            }
            _ => Err(OpenError::BadPlaintext),
        }
    }

    fn valid(&self) -> bool {
        match self {
            SnapshotState::Inline(state) => state.len() <= MAX_SNAPSHOT_INLINE_LEN,
            SnapshotState::Blob(_) => true,
        }
    }
}

/// What a cell carries, by op: rows for ops 1 to 3, a document update or snapshot for 4 and 5.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CellBody {
    Row(CellContent),
    Yjs(YjsBody),
    Snapshot(SnapshotBody),
}

impl From<CellContent> for CellBody {
    fn from(content: CellContent) -> CellBody {
        CellBody::Row(content)
    }
}

impl CellBody {
    pub fn row(&self) -> Option<&CellContent> {
        match self {
            CellBody::Row(c) => Some(c),
            _ => None,
        }
    }

    fn fits(&self, op: Op) -> bool {
        matches!(
            (self, op),
            (CellBody::Row(_), Op::Upsert | Op::Tombstone | Op::Rekey)
                | (CellBody::Yjs(_), Op::YjsUpdate)
                | (CellBody::Snapshot(_), Op::Snapshot)
        )
    }

    fn valid(&self) -> bool {
        match self {
            CellBody::Row(c) => c.valid(),
            CellBody::Yjs(y) => y.update.len() <= MAX_YJS_UPDATE_LEN,
            CellBody::Snapshot(s) => s.state.valid(),
        }
    }

    /// The padded plaintext map.
    pub fn to_plaintext(&self) -> Vec<u8> {
        match self {
            CellBody::Row(c) => c.to_plaintext(),
            CellBody::Yjs(y) => encode_padded(vec![
                fields::bytes(1, &y.update_id),
                fields::bytes(2, &y.update),
            ]),
            CellBody::Snapshot(s) => encode_padded(vec![
                fields::bytes(1, &s.snapshot_id),
                fields::bytes(2, &s.state_vector),
                fields::bytes(3, &s.content_hash),
                (Value::Uint(4), s.state.to_value()),
            ]),
        }
    }

    fn from_plaintext(op: Op, pt: &[u8]) -> Result<CellBody, OpenError> {
        let bad = OpenError::BadPlaintext;
        match op {
            Op::Upsert | Op::Tombstone | Op::Rekey => {
                CellContent::from_plaintext(pt).map(CellBody::Row)
            }
            Op::YjsUpdate => {
                let mut f = Fields::decode(pt).ok_or(bad.clone())?;
                let body = YjsBody {
                    update_id: f.fixed(1).ok_or(bad.clone())?,
                    update: f.bytes(2).ok_or(bad.clone())?,
                };
                check_pad(&mut f, pt.len())?;
                if body.update.len() > MAX_YJS_UPDATE_LEN {
                    return Err(OpenError::TooLarge);
                }
                Ok(CellBody::Yjs(body))
            }
            Op::Snapshot => {
                let mut f = Fields::decode(pt).ok_or(bad.clone())?;
                let body = SnapshotBody {
                    snapshot_id: f.fixed(1).ok_or(bad.clone())?,
                    state_vector: f.bytes(2).ok_or(bad.clone())?,
                    content_hash: f.fixed(3).ok_or(bad.clone())?,
                    state: SnapshotState::from_value(f.take(4).ok_or(bad)?)?,
                };
                check_pad(&mut f, pt.len())?;
                Ok(CellBody::Snapshot(body))
            }
        }
    }

    /// `rid` of this body under the index key of its scope.
    fn rid(&self, index: &crate::kdf::SecretKey) -> Id16 {
        match self {
            CellBody::Row(c) => rid(index, &c.table, &c.pk),
            CellBody::Yjs(y) => yjs_rid(index, &y.update_id),
            CellBody::Snapshot(s) => snapshot_rid(index, &s.snapshot_id),
        }
    }
}

/// Encodes `pairs` plus the zero pad of key 5, padded by [`pad_len`].
fn encode_padded(mut pairs: Vec<(Value, Value)>) -> Vec<u8> {
    let mut probe = pairs.clone();
    probe.push(fields::bytes(pt_key::PAD, &[]));
    let pad = pad_len(cbor::encode(&Value::Map(probe)).len());
    pairs.push(fields::bytes(pt_key::PAD, &vec![0; pad]));
    cbor::encode(&Value::Map(pairs))
}

/// Takes the pad out of `f`, checks it is all zero and the length the rule gives, and that
/// nothing else is left.
fn check_pad(f: &mut Fields, pt_len: usize) -> Result<(), OpenError> {
    let pad = f.bytes(pt_key::PAD).ok_or(OpenError::BadPlaintext)?;
    // Not `finish`: a leftover key is a malformed plaintext, not a padding problem.
    let empty = std::mem::replace(f, Fields::empty()).finish();
    empty.ok_or(OpenError::BadPlaintext)?;
    let unpadded = (pt_len + 1)
        .checked_sub(pad.len() + head_len(pad.len() as u64))
        .ok_or(OpenError::BadPlaintext)?;
    if pad.iter().any(|b| *b != 0) || pad.len() != pad_len(unpadded) {
        return Err(OpenError::BadPadding);
    }
    Ok(())
}

impl CellContent {
    fn valid(&self) -> bool {
        let name_ok = |n: &str| !n.is_empty() && n.len() <= MAX_NAME_LEN;
        name_ok(&self.table)
            && !self.pk.is_empty()
            && self.pk.len() <= MAX_PK_PARTS
            && self
                .pk
                .iter()
                .all(|p| !p.is_empty() && p.len() <= MAX_PK_PART_LEN)
            && self.field.as_deref().is_none_or(name_ok)
            && self.field.is_some() == self.value.is_some()
    }

    fn pairs(&self) -> Vec<(Value, Value)> {
        let mut pairs = vec![
            fields::text(pt_key::TABLE, &self.table),
            (
                Value::Uint(pt_key::PK),
                Value::Array(self.pk.iter().map(|p| Value::Text(p.clone())).collect()),
            ),
        ];
        if let (Some(field), Some(value)) = (&self.field, &self.value) {
            pairs.push(fields::text(pt_key::FIELD, field));
            pairs.push(fields::bytes(pt_key::VALUE, value));
        }
        pairs
    }

    /// The padded plaintext: shorter than [`PAD_BELOW`] unpadded, it grows to the next multiple
    /// of [`PAD_TO`] the pad can reach exactly.
    pub fn to_plaintext(&self) -> Vec<u8> {
        encode_padded(self.pairs())
    }

    fn from_plaintext(pt: &[u8]) -> Result<CellContent, OpenError> {
        let bad = OpenError::BadPlaintext;
        let mut f = Fields::decode(pt).ok_or(bad.clone())?;
        let table = f.text(pt_key::TABLE).ok_or(bad.clone())?;
        let Some(Value::Array(parts)) = f.take(pt_key::PK) else {
            return Err(bad);
        };
        let pk = parts
            .into_iter()
            .map(|p| match p {
                Value::Text(t) => Ok(t),
                _ => Err(OpenError::BadPlaintext),
            })
            .collect::<Result<Vec<_>, _>>()?;
        let field = if f.has(pt_key::FIELD) {
            Some(f.text(pt_key::FIELD).ok_or(OpenError::BadPlaintext)?)
        } else {
            None
        };
        let value = if f.has(pt_key::VALUE) {
            Some(f.bytes(pt_key::VALUE).ok_or(OpenError::BadPlaintext)?)
        } else {
            None
        };
        let content = CellContent {
            table,
            pk,
            field,
            value,
        };
        if !content.valid() {
            return Err(OpenError::BadPlaintext);
        }
        check_pad(&mut f, pt.len())?;
        Ok(content)
    }
}

/// Length of the zero pad for a plaintext that is `unpadded` bytes with an empty pad.
pub fn pad_len(unpadded: usize) -> usize {
    if unpadded >= PAD_BELOW {
        return 0;
    }
    // The empty pad is one head byte; a pad of p bytes takes head_len(p) + p.
    let mut target = unpadded.div_ceil(PAD_TO) * PAD_TO;
    loop {
        for head in 1..=3 {
            if let Some(p) = (target + 1).checked_sub(unpadded + head) {
                if head_len(p as u64) == head {
                    return p;
                }
            }
        }
        target += PAD_TO;
    }
}

/// What a device fills in to seal a cell. `rid` and `fid` are computed from the content.
#[derive(Debug, Clone)]
pub struct CellDraft {
    pub scope_id: Option<Id16>,
    pub class: Class,
    pub op: Op,
    pub epoch: u32,
    pub kd: KeyDomain,
    pub clock: Clock,
    pub base_clock: Option<Clock>,
    pub log_seq: u64,
    pub log_hash: LogHash,
    pub device_id: Id16,
    pub prev_ct_hash: Option<[u8; 32]>,
    pub content: CellBody,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum SealError {
    #[error("content is not valid (names, pk, field and value)")]
    Content,
    #[error("op, field and prev_ct_hash do not fit together")]
    Shape,
    #[error("no key for this epoch, domain or item")]
    MissingKey,
    #[error("ciphertext over the size limit")]
    TooLarge,
}

impl From<Missing> for SealError {
    fn from(_: Missing) -> SealError {
        SealError::MissingKey
    }
}

/// Encrypts and signs a cell.
pub fn seal_cell(
    keys: &KeyRing,
    draft: &CellDraft,
    signer: &DeviceSigner,
    rng: &mut impl CryptoRngCore,
) -> Result<Vec<u8>, SealError> {
    let body = &draft.content;
    if !body.valid() {
        return Err(SealError::Content);
    }
    if !body.fits(draft.op) {
        return Err(SealError::Shape);
    }
    let index = keys.index_key_for(draft.scope_id.as_ref())?;
    let fid = body.row().and_then(|c| c.field.as_deref()).map(|field| {
        let table = body.row().map(|c| c.table.as_str()).unwrap_or_default();
        fid(&index, table, field)
    });
    let header = CellHeader {
        dataset: *keys.dataset(),
        scope_id: draft.scope_id,
        class: draft.class,
        op: draft.op,
        rid: body.rid(&index),
        fid,
        epoch: draft.epoch,
        kd: draft.kd,
        clock: draft.clock,
        base_clock: draft.base_clock,
        log_seq: draft.log_seq,
        log_hash: draft.log_hash,
        device_id: draft.device_id,
        prev_ct_hash: draft.prev_ct_hash,
    };
    if !header.shape_ok() {
        return Err(SealError::Shape);
    }
    let key = keys.cell_key(draft.epoch, &draft.kd, draft.scope_id.as_ref())?;
    let plaintext = body.to_plaintext();
    if plaintext.len() + TAG_LEN > MAX_CT_LEN {
        return Err(SealError::TooLarge);
    }
    let mut nonce = [0u8; NONCE_LEN];
    rng.fill_bytes(&mut nonce);
    Ok(seal_parts(
        &header.to_aad(),
        &key,
        &plaintext,
        nonce,
        signer,
    ))
}

/// Reads the op out of a header without checking anything else, to pick the signature domain.
fn domain_for_aad(aad: &[u8]) -> &'static [u8] {
    Fields::decode(aad)
        .and_then(|mut f| f.uint(aad_key::OP))
        .and_then(Op::from_u64)
        .map_or(labels::SIG_CELL, sig_domain_of)
}

/// Builds an envelope from raw parts with no checks at all: any header bytes, any key, any
/// plaintext. For tests and negative vectors (a hostile member's cell is validly signed);
/// never for real cells, which go through [`seal_cell`].
pub fn seal_parts(
    aad: &[u8],
    key: &crate::kdf::SecretKey,
    plaintext: &[u8],
    nonce: [u8; NONCE_LEN],
    signer: &DeviceSigner,
) -> Vec<u8> {
    let ct = aead_seal(key, &nonce, aad, plaintext);
    let ct_hash: [u8; 32] = Sha256::digest(&ct).into();
    let sig = signer.sign(&signed_message(
        domain_for_aad(aad),
        aad,
        &[&nonce, &ct_hash],
    ));
    cbor::encode(&Value::Array(vec![
        Value::Bytes(aad.to_vec()),
        Value::Bytes(nonce.to_vec()),
        Value::Bytes(ct),
        Value::Bytes(sig.to_vec()),
    ]))
}

/// An envelope split into its parts, nothing interpreted yet.
struct RawEnvelope {
    aad: Vec<u8>,
    nonce: [u8; NONCE_LEN],
    ct: Vec<u8>,
    sig: [u8; 64],
}

fn split_envelope(bytes: &[u8]) -> Result<RawEnvelope, OpenError> {
    if bytes.len() > MAX_ENVELOPE_LEN {
        return Err(OpenError::TooLarge);
    }
    let malformed = OpenError::Malformed;
    let Ok(Value::Array(items)) = cbor::decode(bytes) else {
        return Err(malformed("not a CBOR array"));
    };
    let Ok([Value::Bytes(aad), Value::Bytes(nonce), Value::Bytes(ct), Value::Bytes(sig)]) =
        <[Value; 4]>::try_from(items)
    else {
        return Err(malformed("not four byte strings"));
    };
    let nonce = nonce
        .as_slice()
        .try_into()
        .map_err(|_| malformed("nonce"))?;
    let sig = sig.as_slice().try_into().map_err(|_| malformed("sig"))?;
    if ct.len() > MAX_CT_LEN {
        return Err(OpenError::TooLarge);
    }
    if ct.len() < TAG_LEN {
        return Err(malformed("ciphertext shorter than the tag"));
    }
    Ok(RawEnvelope {
        aad,
        nonce,
        ct,
        sig,
    })
}

/// An envelope split into its parts with the header read, before any key is used. What the
/// server can check.
#[derive(Debug, Clone)]
pub struct ParsedEnvelope {
    pub header: CellHeader,
    pub aad: Vec<u8>,
    pub nonce: [u8; NONCE_LEN],
    pub ct: Vec<u8>,
    pub sig: [u8; 64],
}

impl ParsedEnvelope {
    pub fn ct_hash(&self) -> [u8; 32] {
        Sha256::digest(&self.ct).into()
    }

    /// Checks the signature against the device's public key.
    pub fn verify(&self, device_public: &[u8; 32]) -> bool {
        let msg = signed_message(
            self.header.sig_domain(),
            &self.aad,
            &[&self.nonce, &self.ct_hash()],
        );
        verify_signature(device_public, &msg, &self.sig)
    }
}

/// Splits and checks the structure of an envelope.
pub fn parse_envelope(bytes: &[u8]) -> Result<ParsedEnvelope, OpenError> {
    let raw = split_envelope(bytes)?;
    let header = CellHeader::from_aad(&raw.aad)?;
    Ok(ParsedEnvelope {
        header,
        aad: raw.aad,
        nonce: raw.nonce,
        ct: raw.ct,
        sig: raw.sig,
    })
}

/// What decides whether a declared class and op fit a row: the role matrix generated from the
/// schema registry. The crypto layer only calls it.
pub trait RoleCheck {
    fn check(
        &self,
        header: &CellHeader,
        content: &CellContent,
        signer_account: &Id16,
    ) -> Result<(), RoleViolation>;

    /// For Yjs updates and snapshots (ops 4 and 5), which have no table.
    fn check_document(
        &self,
        _header: &CellHeader,
        _signer_account: &Id16,
    ) -> Result<(), RoleViolation> {
        Ok(())
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RoleViolation {
    /// Class, op or signer's role does not fit: quarantine `role`.
    Role,
    /// The table is unknown to this client: quarantine `unknown`.
    UnknownTable,
}

/// Accepts every class and op. For tests and callers that check roles themselves.
pub struct NoRoleCheck;

impl RoleCheck for NoRoleCheck {
    fn check(&self, _: &CellHeader, _: &CellContent, _: &Id16) -> Result<(), RoleViolation> {
        Ok(())
    }
}

/// Personal datasets allow more clock skew than shared ones (FINDINGS T2).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum DatasetKind {
    Personal,
    Shared,
}

/// How a cell reached the receiver, for the removed signer check (R2, T6). The caller knows it:
/// the crate never reads server order itself.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Arrival {
    /// Pushed or pulled as new after the receiver pinned the log. A cell of a signer the pinned
    /// log already removed is `FromRemoved`, whatever `log_seq` it claims.
    Live,
    /// Read from the dataset's history (a new device, a catch up). `after_removal` is whether
    /// the cell lies after the signer's `remove` entry in server order. The caller splits a
    /// batch at every pinned removal so one flag is right for all cells of the batch.
    History { after_removal: bool },
}

/// What a receiver needs to open cells of one dataset.
pub struct OpenContext<'a> {
    pub keys: &'a KeyRing,
    pub directory: &'a Directory,
    pub roles: &'a dyn RoleCheck,
    /// The receiver's own wall time, for the clock check. Never a server value (FINDINGS T5).
    pub now_millis: u64,
    pub dataset_kind: DatasetKind,
    /// The pinned membership log: version authority, suite per epoch, removals, fork check.
    /// Without it only the checks that need no log run; real callers always pass it.
    pub log: Option<&'a LogState>,
    /// How the cells reached the receiver (R2).
    pub arrival: Arrival,
}

/// The result of opening one cell with its attribution (E3).
///
/// `attributed` is true only after the signature verified and the dataset matched: then the
/// failure (or success) is the signer's own doing. A failure decided from header bytes nobody
/// has verified (`WrongDataset`, `UnknownSigner`, `LegacySigner`, a bad signature, a malformed
/// or oversized envelope) is not: a server can edit those, so it never counts against an
/// author and is never a reason to "report to owner". Counts per author use only attributed
/// results.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OpenResult {
    pub result: Result<OpenedCell, OpenError>,
    pub attributed: bool,
}

/// A cell that passed every check.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OpenedCell {
    pub header: CellHeader,
    pub content: CellBody,
    /// The signer's account from the directory (FINDINGS 22: not the server's stamp).
    pub signer_account: Id16,
    pub ct_hash: [u8; 32],
    /// Whether the log entry the cell names is known (`None` without a log in the context).
    /// [`LogRef::Ahead`] means pull the log; the cell itself is fine.
    pub log_ref: Option<LogRef>,
}

/// `v` and `suite` of a header whose version this client does not know.
fn peek_version(aad: &[u8]) -> Option<(u64, u64)> {
    let mut f = Fields::decode(aad)?;
    Some((f.uint(aad_key::V)?, f.uint(aad_key::SUITE)?))
}

fn read_header(aad: &[u8], log: Option<&LogState>) -> Result<CellHeader, OpenError> {
    match CellHeader::from_aad(aad) {
        Err(OpenError::UnknownVersion) => {
            // FINDINGS T22: above what the owner signed into the log is hostile, within it the
            // client is just too old.
            let limits = log.and_then(|l| l.newest_limits());
            match (limits, peek_version(aad)) {
                (Some(l), Some((v, suite))) if v > l.max_v || suite > l.cell_suite => {
                    Err(OpenError::AboveLogLimit)
                }
                _ => Err(OpenError::UnknownVersion),
            }
        }
        other => other,
    }
}

/// Verifies, decrypts and checks one cell.
pub fn open_cell(bytes: &[u8], ctx: &OpenContext<'_>) -> Result<OpenedCell, OpenError> {
    open_cell_attributed(bytes, ctx).result
}

/// [`open_cell`] with the attribution of the result (E3).
///
/// Order: size and structure, version, dataset, signer lookup (`UnknownSigner` parks as `key`,
/// there is nothing to verify with), the signature, and only then every reason that reads the
/// header as the signer's word (clock device, revocation, clock, log, keys, plaintext). A legacy
/// device has no signing key, so its cell cannot be verified: `LegacySigner` is decided before
/// the signature and is unattributed.
pub fn open_cell_attributed(bytes: &[u8], ctx: &OpenContext<'_>) -> OpenResult {
    let mut attributed = false;
    let result = open_checked(bytes, ctx, &mut attributed);
    OpenResult { result, attributed }
}

fn open_checked(
    bytes: &[u8],
    ctx: &OpenContext<'_>,
    attributed: &mut bool,
) -> Result<OpenedCell, OpenError> {
    let raw = split_envelope(bytes)?;
    let h = read_header(&raw.aad, ctx.log)?;
    let env = ParsedEnvelope {
        header: h,
        aad: raw.aad,
        nonce: raw.nonce,
        ct: raw.ct,
        sig: raw.sig,
    };
    let h = &env.header;
    if &h.dataset != ctx.keys.dataset() {
        return Err(OpenError::WrongDataset);
    }
    let signer = ctx
        .directory
        .get(&h.device_id)
        .ok_or(OpenError::UnknownSigner)?;
    let public = signer.signing_key.ok_or(OpenError::LegacySigner)?;
    if !env.verify(&public) {
        return Err(OpenError::BadSignature);
    }
    // Everything below trusts the header: it is signed by a known device of this dataset.
    *attributed = true;
    // FINDINGS 21: the clock's device belongs to the signer's account.
    match ctx.directory.get(&h.clock.device) {
        Some(device) if device.account == signer.account => {}
        _ => return Err(OpenError::ForeignClock),
    }
    if signer.revoked_from.is_some_and(|cut| h.clock >= cut) {
        return Err(OpenError::Revoked);
    }
    check_clock(h, ctx)?;
    let log_ref = check_log(h, &signer.account, ctx.log, ctx.arrival)?;
    let key = ctx
        .keys
        .cell_key(h.epoch, &h.kd, h.scope_id.as_ref())
        .map_err(|_| OpenError::MissingKey)?;
    let pt = aead_open(&key, &env.nonce, &env.aad, &env.ct).ok_or(OpenError::Decrypt)?;
    let content = CellBody::from_plaintext(h.op, &pt)?;
    let index = ctx
        .keys
        .index_key_for(h.scope_id.as_ref())
        .map_err(|_| OpenError::MissingKey)?;
    if content.rid(&index) != h.rid {
        return Err(OpenError::RidMismatch);
    }
    if let CellBody::Row(row) = &content {
        if row.field.is_some() != h.fid.is_some() {
            return Err(OpenError::Shape);
        }
        if let (Some(field), Some(expected)) = (&row.field, &h.fid) {
            if fid(&index, &row.table, field) != *expected {
                return Err(OpenError::FidMismatch);
            }
        }
    }
    check_self(h, &content, &signer.account)?;
    let verdict = match &content {
        CellBody::Row(row) => ctx.roles.check(h, row, &signer.account),
        _ => ctx.roles.check_document(h, &signer.account),
    };
    verdict.map_err(|v| match v {
        RoleViolation::Role => OpenError::Role,
        RoleViolation::UnknownTable => OpenError::UnknownTable,
    })?;
    let ct_hash = env.ct_hash();
    Ok(OpenedCell {
        header: env.header,
        content,
        signer_account: signer.account,
        ct_hash,
        log_ref,
    })
}

/// FINDINGS T2: a clock far ahead of this device's time is held, never merged.
fn check_clock(h: &CellHeader, ctx: &OpenContext<'_>) -> Result<(), OpenError> {
    let limit = match ctx.dataset_kind {
        DatasetKind::Shared => MAX_CLOCK_AHEAD_SHARED_MS,
        DatasetKind::Personal => MAX_CLOCK_AHEAD_PERSONAL_MS,
    };
    let ahead_ms = h.clock.millis.saturating_sub(ctx.now_millis);
    if ahead_ms > limit {
        return Err(OpenError::ClockAhead { ahead_ms });
    }
    Ok(())
}

/// The checks against the pinned log: the log reference (T4), the suite of the epoch (T18),
/// and a signer the log already removed (T6, R2).
///
/// A removed signer's cell is refused when it arrives live after the receiver pinned the
/// removal, when it lies after the `remove` in server order, or when it claims a `log_seq` at or
/// after the removal. Without the arrival a removed member could backdate `log_seq`.
fn check_log(
    h: &CellHeader,
    account: &Id16,
    log: Option<&LogState>,
    arrival: Arrival,
) -> Result<Option<LogRef>, OpenError> {
    let Some(log) = log else { return Ok(None) };
    if let Some(limits) = log.limits_at(h.epoch) {
        if limits.cell_suite != crate::SUITE {
            return Err(OpenError::SuiteMismatch);
        }
    }
    if let Some(seq) = log.removed_at(account) {
        let after_removal = match arrival {
            Arrival::Live => true,
            Arrival::History { after_removal } => after_removal,
        };
        if after_removal || h.log_seq >= seq {
            return Err(OpenError::FromRemoved);
        }
    }
    let log_ref = log.check_ref(h.log_seq, &h.log_hash);
    if log_ref == LogRef::Fork {
        return Err(OpenError::LogFork);
    }
    Ok(Some(log_ref))
}

/// FINDINGS T1: a `self` cell is the author's own row. The plaintext `scope_id` is the author's
/// account and the decrypted first pk part is the account's id text.
fn check_self(h: &CellHeader, content: &CellBody, signer_account: &Id16) -> Result<(), OpenError> {
    if h.class != Class::SelfOwned {
        return Ok(());
    }
    let pk_ok = match content {
        CellBody::Row(row) => row
            .pk
            .first()
            .is_some_and(|p| *p == uuid_text(signer_account)),
        _ => false,
    };
    if h.scope_id.as_ref() == Some(signer_account) && pk_ok {
        Ok(())
    } else {
        Err(OpenError::SelfMismatch)
    }
}

/// The second half of a rekey check: the rekey replaces exactly the ciphertext this device
/// holds for that cell, with the same clock and the same value. Otherwise `decrypt`.
pub fn check_rekey(
    opened: &OpenedCell,
    local_ct_hash: &[u8; 32],
    local_clock: &Clock,
    local_value: Option<&[u8]>,
) -> Result<(), OpenError> {
    let h = &opened.header;
    let same = h.op == Op::Rekey
        && h.prev_ct_hash.as_ref() == Some(local_ct_hash)
        && h.clock == *local_clock
        && opened.content.row().and_then(|c| c.value.as_deref()) == local_value;
    if same {
        Ok(())
    } else {
        Err(OpenError::RekeyMismatch)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn padding_lands_on_a_multiple_of_32_below_4_kib() {
        for unpadded in 1..PAD_BELOW + 64 {
            let p = pad_len(unpadded);
            let total = unpadded - 1 + head_len(p as u64) + p;
            if unpadded >= PAD_BELOW {
                assert_eq!(p, 0);
            } else {
                assert_eq!(total % PAD_TO, 0, "unpadded {unpadded}");
                assert!(total >= unpadded && total < unpadded + 2 * PAD_TO);
            }
        }
    }

    #[test]
    fn plaintext_round_trips_with_padding() {
        let content = CellContent {
            table: "tasks".into(),
            pk: vec!["0b7c".into()],
            field: Some("title".into()),
            value: Some(b"\"Buy milk\"".to_vec()),
        };
        let pt = content.to_plaintext();
        assert_eq!(pt.len() % PAD_TO, 0);
        assert_eq!(CellContent::from_plaintext(&pt), Ok(content));
    }
}
