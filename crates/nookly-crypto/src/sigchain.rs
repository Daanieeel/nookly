//! The account sigchain: a signed hash chain of one account's identity, devices and recovery
//! root. Clients pin its head; members gossip heads. Entries use the same signed form as
//! membership log entries: deterministic CBOR `[body, [sig, ...]]`, each signature over
//! `"nookly/sigchain/v1" || u32be(len(body)) || body`, with `account`, `v` and `suite` in the
//! body. The entry hash is `SHA-256("nookly/sigchain-entry/v1" || body)`.
//!
//! [`ChainState`] applies entries: who may sign what, revokes with a cut (FINDINGS T11), root
//! rotation (T17), `account_closed` (T7), the monotonic `e2ee_on` (T9). It produces the
//! [`Directory`] cells are checked against.

use std::collections::{BTreeMap, BTreeSet};

use sha2::{Digest, Sha256};

use crate::cbor::{self, Value};
use crate::fields::{self, Fields};
use crate::kdf::labels;
use crate::keyring::Directory;
use crate::keys::{
    identity_fingerprint, sign_multi, signed_message, split_multi, verify_signature, DeviceSigner,
};
use crate::log::SigchainView;
use crate::timing::{check_time, TimeProblem};
use crate::types::{Clock, Id16};
use crate::Delivery;
use crate::{SUITE, VERSION};

/// Largest signed sigchain entry (plan limit for log entries).
pub const MAX_ENTRY_LEN: usize = 4096;
/// Largest sealed device name (the name box is `nonce || ciphertext || tag`).
pub const MAX_NAME_BOX_LEN: usize = 128;
pub const GENESIS_PREV_HASH: [u8; 32] = [0; 32];

/// Who signed. A device is one of the account's devices; `Identity` is the account identity
/// signing key (only for its own rotation); `Root` is the recovery root.
#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum ChainSigner {
    Root,
    Identity,
    Device(Id16),
}

impl ChainSigner {
    fn to_bytes(self) -> Vec<u8> {
        match self {
            ChainSigner::Root => vec![0],
            ChainSigner::Identity => vec![1],
            ChainSigner::Device(id) => id.to_vec(),
        }
    }

    fn from_bytes(bytes: &[u8]) -> Option<ChainSigner> {
        match bytes {
            [0] => Some(ChainSigner::Root),
            [1] => Some(ChainSigner::Identity),
            _ => bytes.try_into().ok().map(ChainSigner::Device),
        }
    }
}

/// `manage` devices sign sigchain entries and hold the ARK; `data` devices only sign cells.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum DeviceScope {
    Manage = 1,
    Data = 2,
}

/// A coarse platform class (FINDINGS T15): the server and members may see it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum Platform {
    Ios = 1,
    Android = 2,
    Mac = 3,
    Windows = 4,
    Linux = 5,
    Cli = 6,
}

/// A device certificate. Everything but `name_box` is plaintext; the name is sealed under
/// [`crate::kdf::device_name_key`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct DeviceCert {
    pub device: Id16,
    pub signing_key: [u8; 32],
    pub wrap_key: [u8; 32],
    pub platform: Platform,
    pub scope: DeviceScope,
    /// Milliseconds; 0 for none.
    pub not_after: u64,
    pub created: u64,
    pub name_box: Vec<u8>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ChainOp {
    /// Entry 0, signed by the root it introduces. Whether it is a "start over" is not in the
    /// entry: it is the client's own fact that it pinned another genesis for this account id
    /// (FINDINGS R1, [`ChainState::is_start_over`]).
    Genesis {
        root_public: [u8; 32],
        identity_wrap: [u8; 32],
        identity_sign: [u8; 32],
    },
    DeviceAdd(DeviceCert),
    /// A pre E2EE device id of the account that may appear in clocks (FINDINGS 21). No keys.
    LegacyDevice {
        device: Id16,
    },
    /// Ends the device's rights. With `trusted_until` (root only, FINDINGS T11) the cut is a
    /// cell clock, and everything the device signed from then on is void.
    DeviceRevoke {
        device: Id16,
        trusted_until: Option<Clock>,
    },
    /// New identity keys, signed by the old identity and the root (FINDINGS 15).
    IdentityRotate {
        identity_wrap: [u8; 32],
        identity_sign: [u8; 32],
        generation: u32,
    },
    /// A new recovery root, signed by the old root and a `manage` device (FINDINGS T17).
    RootRotate {
        new_root_public: [u8; 32],
    },
    /// Vouches for a wrap: `SHA-256` of a signed [`crate::wrap::WrapStatement`] (FINDINGS 4).
    Wrap {
        statement_hash: [u8; 32],
    },
    /// The account closes (deletion or "start over", FINDINGS T7): owner devices may remove it
    /// from Spaces without asking.
    AccountClosed,
    /// Encryption is on, for good (FINDINGS T9).
    E2eeOn,
}

impl ChainOp {
    fn code(&self) -> u64 {
        match self {
            ChainOp::Genesis { .. } => 1,
            ChainOp::DeviceAdd(_) => 2,
            ChainOp::LegacyDevice { .. } => 3,
            ChainOp::DeviceRevoke { .. } => 4,
            ChainOp::IdentityRotate { .. } => 5,
            ChainOp::RootRotate { .. } => 6,
            ChainOp::Wrap { .. } => 7,
            ChainOp::AccountClosed => 8,
            ChainOp::E2eeOn => 9,
        }
    }

    fn body(&self) -> Option<Value> {
        let pairs = match self {
            ChainOp::Genesis {
                root_public,
                identity_wrap,
                identity_sign,
            } => vec![
                fields::bytes(1, root_public),
                fields::bytes(2, identity_wrap),
                fields::bytes(3, identity_sign),
            ],
            ChainOp::DeviceAdd(c) => vec![
                fields::bytes(1, &c.device),
                fields::bytes(2, &c.signing_key),
                fields::bytes(3, &c.wrap_key),
                fields::uint(4, c.platform as u64),
                fields::uint(5, c.scope as u64),
                fields::uint(6, c.not_after),
                fields::uint(7, c.created),
                fields::bytes(8, &c.name_box),
            ],
            ChainOp::LegacyDevice { device } => vec![fields::bytes(1, device)],
            ChainOp::DeviceRevoke {
                device,
                trusted_until,
            } => {
                let mut pairs = vec![fields::bytes(1, device)];
                if let Some(cut) = trusted_until {
                    pairs.push(fields::bytes(2, &cut.to_bytes()));
                }
                pairs
            }
            ChainOp::IdentityRotate {
                identity_wrap,
                identity_sign,
                generation,
            } => vec![
                fields::bytes(1, identity_wrap),
                fields::bytes(2, identity_sign),
                fields::uint(3, u64::from(*generation)),
            ],
            ChainOp::RootRotate { new_root_public } => vec![fields::bytes(1, new_root_public)],
            ChainOp::Wrap { statement_hash } => vec![fields::bytes(1, statement_hash)],
            ChainOp::AccountClosed | ChainOp::E2eeOn => return None,
        };
        Some(Value::Map(pairs))
    }

    fn from_parts(code: u64, body: Option<Value>) -> Option<ChainOp> {
        let mut f = match body {
            Some(v) => Some(Fields::from_value(v)?),
            None => None,
        };
        let op = match (code, f.as_mut()) {
            (1, Some(f)) => ChainOp::Genesis {
                root_public: f.fixed(1)?,
                identity_wrap: f.fixed(2)?,
                identity_sign: f.fixed(3)?,
            },
            (2, Some(f)) => ChainOp::DeviceAdd(DeviceCert {
                device: f.fixed(1)?,
                signing_key: f.fixed(2)?,
                wrap_key: f.fixed(3)?,
                platform: match f.uint(4)? {
                    1 => Platform::Ios,
                    2 => Platform::Android,
                    3 => Platform::Mac,
                    4 => Platform::Windows,
                    5 => Platform::Linux,
                    6 => Platform::Cli,
                    _ => return None,
                },
                scope: match f.uint(5)? {
                    1 => DeviceScope::Manage,
                    2 => DeviceScope::Data,
                    _ => return None,
                },
                not_after: f.uint(6)?,
                created: f.uint(7)?,
                name_box: f.bytes(8)?,
            }),
            (3, Some(f)) => ChainOp::LegacyDevice {
                device: f.fixed(1)?,
            },
            (4, Some(f)) => ChainOp::DeviceRevoke {
                device: f.fixed(1)?,
                trusted_until: if f.has(2) {
                    Some(Clock::from_bytes(&f.bytes(2)?)?)
                } else {
                    None
                },
            },
            (5, Some(f)) => ChainOp::IdentityRotate {
                identity_wrap: f.fixed(1)?,
                identity_sign: f.fixed(2)?,
                generation: u32::try_from(f.uint(3)?).ok()?,
            },
            (6, Some(f)) => ChainOp::RootRotate {
                new_root_public: f.fixed(1)?,
            },
            (7, Some(f)) => ChainOp::Wrap {
                statement_hash: f.fixed(1)?,
            },
            (8, None) => ChainOp::AccountClosed,
            (9, None) => ChainOp::E2eeOn,
            _ => return None,
        };
        if let Some(f) = f {
            f.finish()?;
        }
        Some(op)
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SigchainEntry {
    pub account: Id16,
    pub seq: u64,
    pub prev_hash: [u8; 32],
    /// The signer's time in milliseconds (FINDINGS T5: display and the revoke cut, never trust
    /// in the server's time).
    pub time: u64,
    pub op: ChainOp,
    pub signers: Vec<ChainSigner>,
}

/// An entry, its signed body bytes and its signatures.
type Decoded = (SigchainEntry, Vec<u8>, Vec<[u8; 64]>);

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum ChainError {
    #[error("entry over the size limit")]
    TooLarge,
    #[error("entry is not well formed")]
    Malformed,
    #[error("unknown version or suite")]
    UnknownVersion,
    #[error("signature {0} does not verify")]
    Signature(usize),
    #[error("entry does not follow the head")]
    Chain,
    #[error("two different entries at seq {0}")]
    Fork(u64),
    #[error("signer may not sign this entry")]
    Permission,
    #[error("entry does not fit the state")]
    State,
    #[error("the account is closed")]
    Closed,
    /// Held: the entry's `time` is too far from the receiver's clock (FINDINGS E4, E11).
    #[error("entry time is too far from the receiver's clock")]
    Clock,
    /// The entry's `time` is lower than the previous entry's.
    #[error("entry time goes back")]
    Time,
}

mod ck {
    pub const V: u64 = 1;
    pub const SUITE: u64 = 2;
    pub const ACCOUNT: u64 = 3;
    pub const SEQ: u64 = 4;
    pub const PREV_HASH: u64 = 5;
    pub const TIME: u64 = 6;
    pub const OP: u64 = 7;
    pub const SIGNERS: u64 = 8;
    pub const BODY: u64 = 9;
}

impl SigchainEntry {
    /// Whether the signers fit the op (who exactly may sign is [`ChainState`]'s check).
    pub fn is_well_formed(&self) -> bool {
        let one_device_or_root =
            |s: &[ChainSigner]| matches!(s, [ChainSigner::Root | ChainSigner::Device(_)]);
        let signers = self.signers.as_slice();
        let signers_ok = match &self.op {
            ChainOp::Genesis { .. } => signers == [ChainSigner::Root],
            ChainOp::DeviceRevoke {
                trusted_until: Some(_),
                ..
            } => signers == [ChainSigner::Root],
            ChainOp::IdentityRotate { .. } => signers == [ChainSigner::Identity, ChainSigner::Root],
            ChainOp::RootRotate { .. } => {
                matches!(signers, [ChainSigner::Root, ChainSigner::Device(_)])
            }
            _ => one_device_or_root(signers),
        };
        let name_ok = match &self.op {
            ChainOp::DeviceAdd(c) => c.name_box.len() <= MAX_NAME_BOX_LEN,
            _ => true,
        };
        signers_ok
            && name_ok
            && ((self.seq == 0) == matches!(self.op, ChainOp::Genesis { .. }))
            && (self.seq != 0 || self.prev_hash == GENESIS_PREV_HASH)
    }

    pub fn body(&self) -> Vec<u8> {
        let mut pairs = vec![
            fields::uint(ck::V, VERSION),
            fields::uint(ck::SUITE, SUITE),
            fields::bytes(ck::ACCOUNT, &self.account),
            fields::uint(ck::SEQ, self.seq),
            fields::bytes(ck::PREV_HASH, &self.prev_hash),
            fields::uint(ck::TIME, self.time),
            fields::uint(ck::OP, self.op.code()),
            (
                Value::Uint(ck::SIGNERS),
                Value::Array(
                    self.signers
                        .iter()
                        .map(|s| Value::Bytes(s.to_bytes()))
                        .collect(),
                ),
            ),
        ];
        if let Some(body) = self.op.body() {
            pairs.push((Value::Uint(ck::BODY), body));
        }
        cbor::encode(&Value::Map(pairs))
    }

    fn from_body(body: &[u8]) -> Result<SigchainEntry, ChainError> {
        let mut f = Fields::decode(body).ok_or(ChainError::Malformed)?;
        if f.uint(ck::V) != Some(VERSION) || f.uint(ck::SUITE) != Some(SUITE) {
            return Err(ChainError::UnknownVersion);
        }
        let parse = |f: &mut Fields| -> Option<SigchainEntry> {
            let code = f.uint(ck::OP)?;
            let signers = match f.take(ck::SIGNERS)? {
                Value::Array(items) => items
                    .into_iter()
                    .map(|v| match v {
                        Value::Bytes(b) => ChainSigner::from_bytes(&b),
                        _ => None,
                    })
                    .collect::<Option<Vec<_>>>()?,
                _ => return None,
            };
            Some(SigchainEntry {
                account: f.fixed(ck::ACCOUNT)?,
                seq: f.uint(ck::SEQ)?,
                prev_hash: f.fixed(ck::PREV_HASH)?,
                time: f.uint(ck::TIME)?,
                op: ChainOp::from_parts(code, f.take(ck::BODY))?,
                signers,
            })
        };
        let entry = parse(&mut f).ok_or(ChainError::Malformed)?;
        f.finish().ok_or(ChainError::Malformed)?;
        if !entry.is_well_formed() {
            return Err(ChainError::Malformed);
        }
        Ok(entry)
    }

    pub fn hash(&self) -> [u8; 32] {
        let mut h = Sha256::new();
        h.update(labels::SIGCHAIN_ENTRY);
        h.update(self.body());
        h.finalize().into()
    }

    /// Signs with one key per entry in `signers`, in order.
    pub fn sign(&self, keys: &[&DeviceSigner]) -> Result<Vec<u8>, ChainError> {
        if !self.is_well_formed() || keys.len() != self.signers.len() {
            return Err(ChainError::Malformed);
        }
        let out = sign_multi(labels::SIG_SIGCHAIN, self.body(), keys);
        if out.len() > MAX_ENTRY_LEN {
            return Err(ChainError::TooLarge);
        }
        Ok(out)
    }

    /// Reads a signed entry and checks every signature against `keys`.
    pub fn verify(
        signed: &[u8],
        keys: impl Fn(&SigchainEntry, &ChainSigner) -> Option<[u8; 32]>,
    ) -> Result<SigchainEntry, ChainError> {
        let (entry, body, sigs) = Self::decode(signed)?;
        let msg = signed_message(labels::SIG_SIGCHAIN, &body, &[]);
        for (i, (sig, signer)) in sigs.iter().zip(&entry.signers).enumerate() {
            let key = keys(&entry, signer).ok_or(ChainError::Signature(i))?;
            if !verify_signature(&key, &msg, sig) {
                return Err(ChainError::Signature(i));
            }
        }
        Ok(entry)
    }

    fn decode(signed: &[u8]) -> Result<Decoded, ChainError> {
        if signed.len() > MAX_ENTRY_LEN {
            return Err(ChainError::TooLarge);
        }
        let (body, sigs) = split_multi(signed).ok_or(ChainError::Malformed)?;
        let entry = SigchainEntry::from_body(&body)?;
        if sigs.len() != entry.signers.len() {
            return Err(ChainError::Malformed);
        }
        Ok((entry, body, sigs))
    }
}

#[derive(Debug, Clone)]
struct DeviceInfo {
    cert: Option<DeviceCert>,
    revoked_from: Option<Clock>,
}

/// One account's sigchain as a receiver holds it. Applying an entry checks the chain, the
/// signatures against the keys the chain itself established, and who may sign.
#[derive(Debug, Clone)]
pub struct ChainState {
    account: Id16,
    entries: Vec<SigchainEntry>,
    void: BTreeSet<u64>,
    // Derived by folding the entries that are not void.
    root: [u8; 32],
    identity_wrap: [u8; 32],
    identity_sign: [u8; 32],
    identity_generation: u32,
    devices: BTreeMap<Id16, DeviceInfo>,
    wraps: Vec<[u8; 32]>,
    closed: bool,
    e2ee_on: bool,
}

impl ChainState {
    /// Starts a chain from its first signed entry (the genesis, signed by its own root).
    pub fn from_genesis(signed: &[u8]) -> Result<ChainState, ChainError> {
        let (entry, body, sigs) = SigchainEntry::decode(signed)?;
        let ChainOp::Genesis { root_public, .. } = &entry.op else {
            return Err(ChainError::State);
        };
        let msg = signed_message(labels::SIG_SIGCHAIN, &body, &[]);
        if !verify_signature(root_public, &msg, &sigs[0]) {
            return Err(ChainError::Signature(0));
        }
        let mut state = ChainState {
            account: entry.account,
            entries: Vec::new(),
            void: BTreeSet::new(),
            root: [0; 32],
            identity_wrap: [0; 32],
            identity_sign: [0; 32],
            identity_generation: 0,
            devices: BTreeMap::new(),
            wraps: Vec::new(),
            closed: false,
            e2ee_on: false,
        };
        state.fold(&entry)?;
        state.entries.push(entry);
        Ok(state)
    }

    pub fn account(&self) -> &Id16 {
        &self.account
    }

    pub fn head(&self) -> Option<(u64, [u8; 32])> {
        self.entries.last().map(|e| (e.seq, e.hash()))
    }

    pub fn root_public(&self) -> &[u8; 32] {
        &self.root
    }

    pub fn identity_keys(&self) -> ([u8; 32], [u8; 32], u32) {
        (
            self.identity_wrap,
            self.identity_sign,
            self.identity_generation,
        )
    }

    /// The hash of the genesis entry: what a client pins for the account id.
    pub fn genesis_hash(&self) -> [u8; 32] {
        self.entries[0].hash()
    }

    /// Whether this chain is a "start over" for a client (FINDINGS R1): the client had pinned
    /// another genesis for this account id and now sees this one (a fork at seq 0). With no
    /// pin it is first contact and nothing is a start over. Clients then show "verify in
    /// person" and turn off auto approval. The pin lives in the client; no flag in the entry
    /// can say it, because the chain's author could set it either way.
    pub fn is_start_over(&self, pinned_genesis: Option<&[u8; 32]>) -> bool {
        pinned_genesis.is_some_and(|pinned| *pinned != self.genesis_hash())
    }

    /// The hash of the `account_closed` entry, the evidence a membership log removal for a
    /// deleted account carries (FINDINGS 6 of the pending review).
    pub fn closed_hash(&self) -> Option<[u8; 32]> {
        self.entries
            .iter()
            .find(|e| matches!(e.op, ChainOp::AccountClosed) && !self.void.contains(&e.seq))
            .map(SigchainEntry::hash)
    }

    /// Whether the chain has an `identity_rotate` entry with this hash whose new keys have
    /// this fingerprint: what an `identity` entry of the membership log claims.
    pub fn identity_rotation(&self, hash: &[u8; 32], identity: &[u8; 32]) -> bool {
        self.entries.iter().any(|e| match &e.op {
            ChainOp::IdentityRotate {
                identity_wrap,
                identity_sign,
                ..
            } => {
                !self.void.contains(&e.seq)
                    && e.hash() == *hash
                    && identity_fingerprint(identity_wrap, identity_sign) == *identity
            }
            _ => false,
        })
    }

    /// Whether entries `device` signed at `at_ms` are void: the chain revoked it with a cut
    /// at or before that time.
    pub fn is_voided(&self, device: &Id16, at_ms: u64) -> bool {
        self.devices
            .get(device)
            .and_then(|d| d.revoked_from)
            .is_some_and(|cut| at_ms >= cut.millis)
    }

    /// The account a `device` signs log entries for at `at_ms`, or `None` when it may not
    /// (FINDINGS E4): only a `manage` device that is not revoked at that time and whose
    /// `not_after` is not over. Feed it to [`crate::log::LogState::apply`].
    pub fn log_signer(&self, device: &Id16, at_ms: u64) -> Option<Id16> {
        let info = self.devices.get(device)?;
        let cert = info.cert.as_ref()?;
        let cut = info.revoked_from.is_some_and(|cut| at_ms >= cut.millis);
        let expired = cert.not_after != 0 && at_ms > cert.not_after;
        (cert.scope == DeviceScope::Manage && !cut && !expired).then_some(self.account)
    }

    pub fn is_closed(&self) -> bool {
        self.closed
    }

    /// Encryption was switched on and stays on (FINDINGS T9).
    pub fn e2ee_on(&self) -> bool {
        self.e2ee_on
    }

    /// Hashes of the wrap statements the chain vouches for.
    pub fn wraps(&self) -> &[[u8; 32]] {
        &self.wraps
    }

    /// Entries a revoke with a cut made void.
    pub fn void_seqs(&self) -> &BTreeSet<u64> {
        &self.void
    }

    pub fn device(&self, device: &Id16) -> Option<&DeviceCert> {
        self.devices.get(device).and_then(|d| d.cert.as_ref())
    }

    /// Whether `device` is a current `manage` device.
    pub fn is_manage(&self, device: &Id16) -> bool {
        self.devices.get(device).is_some_and(|d| {
            d.revoked_from.is_none()
                && d.cert
                    .as_ref()
                    .is_some_and(|c| c.scope == DeviceScope::Manage)
        })
    }

    /// Takes the next signed entry.
    pub fn apply(
        &mut self,
        signed: &[u8],
        delivery: Delivery,
    ) -> Result<SigchainEntry, ChainError> {
        let (entry, body, sigs) = SigchainEntry::decode(signed)?;
        if entry.account != self.account {
            return Err(ChainError::Chain);
        }
        let (head_seq, head_hash) = self.head().ok_or(ChainError::Chain)?;
        if let Some(known) = self.entries.get(entry.seq as usize) {
            return if known.hash() == entry.hash() {
                Ok(entry)
            } else {
                Err(ChainError::Fork(entry.seq))
            };
        }
        if entry.seq != head_seq + 1 {
            return Err(ChainError::Chain);
        }
        if entry.prev_hash != head_hash {
            return Err(ChainError::Fork(entry.seq));
        }
        if self.closed {
            return Err(ChainError::Closed);
        }
        // The time rule (FINDINGS E4, E11): a revoke without `trusted_until` cuts at this
        // `time`, so it is held when it is far from the receiver's clock and never goes back.
        check_time(
            entry.time,
            self.entries.last().map(|e| e.time),
            delivery,
            true,
        )
        .map_err(|problem| match problem {
            TimeProblem::Hold => ChainError::Clock,
            TimeProblem::Backwards => ChainError::Time,
        })?;
        let msg = signed_message(labels::SIG_SIGCHAIN, &body, &[]);
        for (i, (sig, signer)) in sigs.iter().zip(&entry.signers).enumerate() {
            let key = self
                .signer_key(signer, &entry)
                .ok_or(ChainError::Permission)?;
            if !verify_signature(&key, &msg, sig) {
                return Err(ChainError::Signature(i));
            }
        }
        let before = self.clone();
        let result = self.fold(&entry).and_then(|()| {
            self.entries.push(entry.clone());
            match &entry.op {
                ChainOp::DeviceRevoke {
                    device,
                    trusted_until: Some(cut),
                } => self.void_after(device, cut),
                _ => Ok(()),
            }
        });
        if let Err(err) = result {
            *self = before;
            return Err(err);
        }
        Ok(entry)
    }

    /// The key a signer signs with right now, or `None` when it may not sign at all.
    fn signer_key(&self, signer: &ChainSigner, entry: &SigchainEntry) -> Option<[u8; 32]> {
        match signer {
            ChainSigner::Root => Some(self.root),
            ChainSigner::Identity => Some(self.identity_sign),
            ChainSigner::Device(id) => {
                let info = self.devices.get(id)?;
                let cert = info.cert.as_ref()?;
                // Only a current `manage` device signs sigchain entries (FINDINGS 6).
                let live = info.revoked_from.is_none() && cert.scope == DeviceScope::Manage;
                let in_time = cert.not_after == 0 || entry.time <= cert.not_after;
                (live && in_time).then_some(cert.signing_key)
            }
        }
    }

    /// Applies the effect of one entry to the derived state.
    fn fold(&mut self, entry: &SigchainEntry) -> Result<(), ChainError> {
        match &entry.op {
            ChainOp::Genesis {
                root_public,
                identity_wrap,
                identity_sign,
            } => {
                self.root = *root_public;
                self.identity_wrap = *identity_wrap;
                self.identity_sign = *identity_sign;
            }
            ChainOp::DeviceAdd(cert) => {
                if self.devices.contains_key(&cert.device) {
                    return Err(ChainError::State);
                }
                self.devices.insert(
                    cert.device,
                    DeviceInfo {
                        cert: Some(cert.clone()),
                        revoked_from: None,
                    },
                );
            }
            ChainOp::LegacyDevice { device } => {
                if self.devices.contains_key(device) {
                    return Err(ChainError::State);
                }
                self.devices.insert(
                    *device,
                    DeviceInfo {
                        cert: None,
                        revoked_from: None,
                    },
                );
            }
            ChainOp::DeviceRevoke {
                device,
                trusted_until,
            } => {
                let info = self.devices.get_mut(device).ok_or(ChainError::State)?;
                let cut = trusted_until.unwrap_or(Clock {
                    millis: entry.time,
                    counter: 0,
                    device: [0; 16],
                });
                info.revoked_from = Some(info.revoked_from.map_or(cut, |old| old.min(cut)));
            }
            ChainOp::IdentityRotate {
                identity_wrap,
                identity_sign,
                generation,
            } => {
                if *generation != self.identity_generation + 1 {
                    return Err(ChainError::State);
                }
                (
                    self.identity_wrap,
                    self.identity_sign,
                    self.identity_generation,
                ) = (*identity_wrap, *identity_sign, *generation);
            }
            ChainOp::RootRotate { new_root_public } => self.root = *new_root_public,
            ChainOp::Wrap { statement_hash } => self.wraps.push(*statement_hash),
            ChainOp::AccountClosed => self.closed = true,
            ChainOp::E2eeOn => self.e2ee_on = true,
        }
        Ok(())
    }

    /// FINDINGS T11: after a root signed revoke with a cut, every entry `device` signed from
    /// the cut on is void, and so is everything that depended on those entries (devices it
    /// added, and what those added or signed). The state is rebuilt from the entries left.
    fn void_after(&mut self, device: &Id16, cut: &Clock) -> Result<(), ChainError> {
        let last = self.entries.len() - 1;
        for e in &self.entries[..last] {
            if e.signers.contains(&ChainSigner::Device(*device)) && e.time >= cut.millis {
                self.void.insert(e.seq);
            }
        }
        loop {
            let skipped = self.rebuild()?;
            if skipped.is_empty() {
                return Ok(());
            }
            self.void.extend(skipped);
        }
    }

    /// Folds every entry that is not void into fresh state. Returns the entries that no longer
    /// fit (their signer was not allowed any more): they depended on void entries.
    fn rebuild(&mut self) -> Result<Vec<u64>, ChainError> {
        let entries = std::mem::take(&mut self.entries);
        let mut fresh = ChainState {
            entries: Vec::new(),
            void: self.void.clone(),
            devices: BTreeMap::new(),
            wraps: Vec::new(),
            identity_generation: 0,
            closed: false,
            e2ee_on: false,
            ..self.clone()
        };
        let mut skipped = Vec::new();
        for entry in &entries {
            if self.void.contains(&entry.seq) {
                continue;
            }
            let allowed = entry.seq == 0
                || entry.signers.iter().all(|s| match s {
                    ChainSigner::Device(_) => fresh.signer_key(s, entry).is_some(),
                    _ => true,
                });
            if !allowed {
                skipped.push(entry.seq);
                continue;
            }
            fresh.fold(entry).map_err(|_| ChainError::State)?;
        }
        fresh.entries = entries;
        *self = fresh;
        Ok(skipped)
    }

    /// The directory of devices cells are checked against: signing keys, the account, legacy
    /// devices without keys, and the cut from which a device's cells are void.
    pub fn add_to_directory(&self, directory: &mut Directory) {
        for (id, info) in &self.devices {
            match &info.cert {
                Some(cert) => directory.add_device(*id, self.account, cert.signing_key),
                None => directory.add_legacy_device(*id, self.account),
            }
            if let Some(cut) = info.revoked_from {
                directory.revoke_from(id, cut);
            }
        }
    }
}

impl SigchainView for ChainState {
    fn log_signer(&self, device: &Id16, at_ms: u64) -> Option<Id16> {
        ChainState::log_signer(self, device, at_ms)
    }

    fn closed_hash(&self, account: &Id16) -> Option<[u8; 32]> {
        (account == &self.account)
            .then(|| ChainState::closed_hash(self))
            .flatten()
    }

    fn identity_rotation(&self, account: &Id16, hash: &[u8; 32], identity: &[u8; 32]) -> bool {
        account == &self.account && ChainState::identity_rotation(self, hash, identity)
    }

    fn voided(&self, device: &Id16, at_ms: u64) -> bool {
        self.is_voided(device, at_ms)
    }
}

/// The sigchains of a Space's members, as one [`SigchainView`] for the membership log.
#[derive(Debug, Clone, Default)]
pub struct ChainSet {
    chains: BTreeMap<Id16, ChainState>,
}

impl ChainSet {
    pub fn new() -> ChainSet {
        ChainSet::default()
    }

    /// Adds or replaces the chain of its account.
    pub fn insert(&mut self, chain: ChainState) {
        self.chains.insert(*chain.account(), chain);
    }

    pub fn get(&self, account: &Id16) -> Option<&ChainState> {
        self.chains.get(account)
    }
}

impl SigchainView for ChainSet {
    fn log_signer(&self, device: &Id16, at_ms: u64) -> Option<Id16> {
        self.chains
            .values()
            .find_map(|c| ChainState::log_signer(c, device, at_ms))
    }

    fn closed_hash(&self, account: &Id16) -> Option<[u8; 32]> {
        self.chains.get(account)?.closed_hash()
    }

    fn identity_rotation(&self, account: &Id16, hash: &[u8; 32], identity: &[u8; 32]) -> bool {
        self.chains
            .get(account)
            .is_some_and(|c| c.identity_rotation(hash, identity))
    }

    fn voided(&self, device: &Id16, at_ms: u64) -> bool {
        self.chains.values().any(|c| c.is_voided(device, at_ms))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand_core::OsRng;

    struct Account {
        root: DeviceSigner,
        identity: DeviceSigner,
        manage: DeviceSigner,
        manage_id: Id16,
        id: Id16,
    }

    fn cert(id: Id16, key: &DeviceSigner, scope: DeviceScope) -> DeviceCert {
        DeviceCert {
            device: id,
            signing_key: key.public(),
            wrap_key: [id[0]; 32],
            platform: Platform::Mac,
            scope,
            not_after: 0,
            created: 1_000,
            name_box: vec![9; 40],
        }
    }

    fn entry(
        account: Id16,
        prev: Option<&SigchainEntry>,
        time: u64,
        op: ChainOp,
        signers: Vec<ChainSigner>,
    ) -> SigchainEntry {
        SigchainEntry {
            account,
            seq: prev.map_or(0, |p| p.seq + 1),
            prev_hash: prev.map_or(GENESIS_PREV_HASH, |p| p.hash()),
            time,
            op,
            signers,
        }
    }

    /// Genesis, then the `manage` device added by the root.
    fn start() -> (Account, ChainState, SigchainEntry) {
        let acc = Account {
            root: DeviceSigner::generate(&mut OsRng),
            identity: DeviceSigner::generate(&mut OsRng),
            manage: DeviceSigner::generate(&mut OsRng),
            manage_id: [1; 16],
            id: [7; 16],
        };
        let genesis = entry(
            acc.id,
            None,
            1_000,
            ChainOp::Genesis {
                root_public: acc.root.public(),
                identity_wrap: [3; 32],
                identity_sign: acc.identity.public(),
            },
            vec![ChainSigner::Root],
        );
        let mut state = ChainState::from_genesis(&genesis.sign(&[&acc.root]).unwrap()).unwrap();
        let add = entry(
            acc.id,
            Some(&genesis),
            2_000,
            ChainOp::DeviceAdd(cert(acc.manage_id, &acc.manage, DeviceScope::Manage)),
            vec![ChainSigner::Root],
        );
        state
            .apply(&add.sign(&[&acc.root]).unwrap(), HISTORY)
            .unwrap();
        (acc, state, add)
    }

    #[test]
    fn entries_round_trip_and_chain() {
        let (acc, state, add) = start();
        assert_eq!(state.head(), Some((1, add.hash())));
        assert!(state.is_manage(&acc.manage_id));
        let signed = add.sign(&[&acc.root]).unwrap();
        let back = SigchainEntry::verify(&signed, |_, _| Some(acc.root.public())).unwrap();
        assert_eq!(back, add);
        assert_eq!(
            SigchainEntry::verify(&signed, |_, _| Some(acc.manage.public())),
            Err(ChainError::Signature(0))
        );
        let mut tampered = signed.clone();
        let n = tampered.len();
        tampered[n / 2] ^= 1;
        assert!(SigchainEntry::verify(&tampered, |_, _| Some(acc.root.public())).is_err());
    }

    #[test]
    fn a_data_device_cannot_sign_entries() {
        let (acc, mut state, add) = start();
        let (data_key, data_id) = (DeviceSigner::generate(&mut OsRng), [2u8; 16]);
        let add_data = entry(
            acc.id,
            Some(&add),
            3_000,
            ChainOp::DeviceAdd(cert(data_id, &data_key, DeviceScope::Data)),
            vec![ChainSigner::Device(acc.manage_id)],
        );
        state
            .apply(&add_data.sign(&[&acc.manage]).unwrap(), HISTORY)
            .unwrap();
        assert!(!state.is_manage(&data_id));
        // It tries to make itself a manage device: nothing in the chain lets it sign.
        let escalate = entry(
            acc.id,
            Some(&add_data),
            4_000,
            ChainOp::DeviceAdd(cert([3; 16], &data_key, DeviceScope::Manage)),
            vec![ChainSigner::Device(data_id)],
        );
        assert_eq!(
            state.apply(&escalate.sign(&[&data_key]).unwrap(), HISTORY),
            Err(ChainError::Permission)
        );
        // And it cannot sign with the manage device's id and its own key either.
        let forged = entry(
            acc.id,
            Some(&add_data),
            4_000,
            ChainOp::E2eeOn,
            vec![ChainSigner::Device(acc.manage_id)],
        );
        assert_eq!(
            state.apply(&forged.sign(&[&data_key]).unwrap(), HISTORY),
            Err(ChainError::Signature(0))
        );
    }

    #[test]
    fn a_second_entry_at_a_pinned_seq_is_a_fork() {
        let (acc, mut state, add) = start();
        let other = entry(
            acc.id,
            state.entries.first(),
            2_000,
            ChainOp::E2eeOn,
            vec![ChainSigner::Root],
        );
        assert_eq!(
            state.apply(&other.sign(&[&acc.root]).unwrap(), HISTORY),
            Err(ChainError::Fork(1))
        );
        let next = entry(
            acc.id,
            Some(&add),
            3_000,
            ChainOp::E2eeOn,
            vec![ChainSigner::Root],
        );
        let wrong_prev = SigchainEntry {
            prev_hash: [5; 32],
            ..next.clone()
        };
        assert_eq!(
            state.apply(&wrong_prev.sign(&[&acc.root]).unwrap(), HISTORY),
            Err(ChainError::Fork(2))
        );
        let gap = SigchainEntry { seq: 9, ..next };
        assert_eq!(
            state.apply(&gap.sign(&[&acc.root]).unwrap(), HISTORY),
            Err(ChainError::Chain)
        );
    }

    #[test]
    fn e2ee_on_and_account_closed_are_one_way() {
        let (acc, mut state, add) = start();
        let on = entry(
            acc.id,
            Some(&add),
            3_000,
            ChainOp::E2eeOn,
            vec![ChainSigner::Device(acc.manage_id)],
        );
        state
            .apply(&on.sign(&[&acc.manage]).unwrap(), HISTORY)
            .unwrap();
        assert!(state.e2ee_on());
        let closed = entry(
            acc.id,
            Some(&on),
            4_000,
            ChainOp::AccountClosed,
            vec![ChainSigner::Root],
        );
        state
            .apply(&closed.sign(&[&acc.root]).unwrap(), HISTORY)
            .unwrap();
        assert!(state.is_closed() && state.e2ee_on());
        let later = entry(
            acc.id,
            Some(&closed),
            5_000,
            ChainOp::E2eeOn,
            vec![ChainSigner::Root],
        );
        assert_eq!(
            state.apply(&later.sign(&[&acc.root]).unwrap(), HISTORY),
            Err(ChainError::Closed)
        );
    }

    #[test]
    fn a_new_root_needs_the_old_root_and_a_manage_device() {
        let (acc, mut state, add) = start();
        let new_root = DeviceSigner::generate(&mut OsRng);
        let op = ChainOp::RootRotate {
            new_root_public: new_root.public(),
        };
        // A leaker with only the words cannot rotate: the entry must carry a manage device too.
        let alone = entry(
            acc.id,
            Some(&add),
            3_000,
            op.clone(),
            vec![ChainSigner::Root],
        );
        assert_eq!(alone.sign(&[&acc.root]), Err(ChainError::Malformed));
        let rotate = entry(
            acc.id,
            Some(&add),
            3_000,
            op,
            vec![ChainSigner::Root, ChainSigner::Device(acc.manage_id)],
        );
        let outsider = DeviceSigner::generate(&mut OsRng);
        assert_eq!(
            state
                .clone()
                .apply(&rotate.sign(&[&acc.root, &outsider]).unwrap(), HISTORY),
            Err(ChainError::Signature(1))
        );
        state
            .apply(&rotate.sign(&[&acc.root, &acc.manage]).unwrap(), HISTORY)
            .unwrap();
        assert_eq!(state.root_public(), &new_root.public());
        // The old root no longer signs.
        let next = entry(
            acc.id,
            Some(&rotate),
            4_000,
            ChainOp::E2eeOn,
            vec![ChainSigner::Root],
        );
        assert_eq!(
            state
                .clone()
                .apply(&next.sign(&[&acc.root]).unwrap(), HISTORY),
            Err(ChainError::Signature(0))
        );
        state
            .apply(&next.sign(&[&new_root]).unwrap(), HISTORY)
            .unwrap();
    }

    #[test]
    fn an_identity_rotation_needs_the_old_identity_and_the_root() {
        let (acc, mut state, add) = start();
        let new_identity = DeviceSigner::generate(&mut OsRng);
        let rotate = entry(
            acc.id,
            Some(&add),
            3_000,
            ChainOp::IdentityRotate {
                identity_wrap: [8; 32],
                identity_sign: new_identity.public(),
                generation: 1,
            },
            vec![ChainSigner::Identity, ChainSigner::Root],
        );
        assert_eq!(
            state
                .clone()
                .apply(&rotate.sign(&[&new_identity, &acc.root]).unwrap(), HISTORY),
            Err(ChainError::Signature(0))
        );
        state
            .apply(&rotate.sign(&[&acc.identity, &acc.root]).unwrap(), HISTORY)
            .unwrap();
        assert_eq!(state.identity_keys(), ([8; 32], new_identity.public(), 1));
    }

    #[test]
    fn a_revoke_with_a_cut_voids_what_the_thief_did_and_the_devices_it_added() {
        let (acc, mut state, add) = start();
        // A second manage device, added legitimately; the thief later uses it.
        let (key2, id2) = (DeviceSigner::generate(&mut OsRng), [2u8; 16]);
        let add2 = entry(
            acc.id,
            Some(&add),
            3_000,
            ChainOp::DeviceAdd(cert(id2, &key2, DeviceScope::Manage)),
            vec![ChainSigner::Device(acc.manage_id)],
        );
        state
            .apply(&add2.sign(&[&acc.manage]).unwrap(), HISTORY)
            .unwrap();
        // After the theft (time 5_000): the thief's device adds its own device and revokes the
        // legitimate first device.
        let (thief_key, thief_id) = (DeviceSigner::generate(&mut OsRng), [3u8; 16]);
        let add_thief = entry(
            acc.id,
            Some(&add2),
            5_000,
            ChainOp::DeviceAdd(cert(thief_id, &thief_key, DeviceScope::Manage)),
            vec![ChainSigner::Device(id2)],
        );
        state
            .apply(&add_thief.sign(&[&key2]).unwrap(), HISTORY)
            .unwrap();
        let revoke_first = entry(
            acc.id,
            Some(&add_thief),
            5_500,
            ChainOp::DeviceRevoke {
                device: acc.manage_id,
                trusted_until: None,
            },
            vec![ChainSigner::Device(thief_id)],
        );
        state
            .apply(&revoke_first.sign(&[&thief_key]).unwrap(), HISTORY)
            .unwrap();
        assert!(!state.is_manage(&acc.manage_id));

        // Only the root can revoke with a cut, and the cut is a clock.
        let cut = Clock {
            millis: 4_500,
            counter: 0,
            device: id2,
        };
        let op = ChainOp::DeviceRevoke {
            device: id2,
            trusted_until: Some(cut),
        };
        let by_device = entry(
            acc.id,
            Some(&revoke_first),
            6_000,
            op.clone(),
            vec![ChainSigner::Device(acc.manage_id)],
        );
        assert_eq!(by_device.sign(&[&acc.manage]), Err(ChainError::Malformed));
        let revoke = entry(
            acc.id,
            Some(&revoke_first),
            6_000,
            op,
            vec![ChainSigner::Root],
        );
        state
            .apply(&revoke.sign(&[&acc.root]).unwrap(), HISTORY)
            .unwrap();

        // The thief's add and its revoke of the first device are void, the first device is
        // back, the thief's device is gone, and the second device is cut at the clock.
        assert_eq!(
            state.void_seqs().iter().copied().collect::<Vec<_>>(),
            vec![3, 4]
        );
        assert!(state.is_manage(&acc.manage_id));
        assert!(state.device(&thief_id).is_none());
        let mut dir = Directory::new();
        state.add_to_directory(&mut dir);
        assert_eq!(dir.get(&id2).unwrap().revoked_from, Some(cut));
        assert_eq!(dir.get(&acc.manage_id).unwrap().revoked_from, None);
        assert!(dir.get(&thief_id).is_none());
    }

    #[test]
    fn a_plain_revoke_cuts_at_its_own_time_and_legacy_devices_cannot_sign() {
        let (acc, mut state, add) = start();
        let legacy = entry(
            acc.id,
            Some(&add),
            3_000,
            ChainOp::LegacyDevice { device: [9; 16] },
            vec![ChainSigner::Root],
        );
        state
            .apply(&legacy.sign(&[&acc.root]).unwrap(), HISTORY)
            .unwrap();
        let revoke = entry(
            acc.id,
            Some(&legacy),
            4_000,
            ChainOp::DeviceRevoke {
                device: acc.manage_id,
                trusted_until: None,
            },
            vec![ChainSigner::Root],
        );
        state
            .apply(&revoke.sign(&[&acc.root]).unwrap(), HISTORY)
            .unwrap();
        let mut dir = Directory::new();
        state.add_to_directory(&mut dir);
        let cut = dir.get(&acc.manage_id).unwrap().revoked_from.unwrap();
        assert_eq!(cut.millis, 4_000);
        let legacy_entry = dir.get(&[9; 16]).unwrap();
        assert_eq!(
            (legacy_entry.signing_key, legacy_entry.account),
            (None, acc.id)
        );
        // A revoked device signs nothing more.
        let more = entry(
            acc.id,
            Some(&revoke),
            5_000,
            ChainOp::E2eeOn,
            vec![ChainSigner::Device(acc.manage_id)],
        );
        assert_eq!(
            state.apply(&more.sign(&[&acc.manage]).unwrap(), HISTORY),
            Err(ChainError::Permission)
        );
    }

    const HISTORY: Delivery = Delivery::Catchup {
        now_ms: u64::MAX / 2,
    };

    fn genesis_for(root: &DeviceSigner) -> SigchainEntry {
        entry(
            [7; 16],
            None,
            1,
            ChainOp::Genesis {
                root_public: root.public(),
                identity_wrap: [1; 32],
                identity_sign: [2; 32],
            },
            vec![ChainSigner::Root],
        )
    }

    #[test]
    fn start_over_is_a_pinned_genesis_that_changed_not_a_flag() {
        let root = DeviceSigner::generate(&mut OsRng);
        let genesis = genesis_for(&root);
        let state = ChainState::from_genesis(&genesis.sign(&[&root]).unwrap()).unwrap();
        assert_eq!(state.genesis_hash(), genesis.hash());
        // No pin: first contact, nothing to compare.
        assert!(!state.is_start_over(None));
        // The pinned genesis is this one.
        assert!(!state.is_start_over(Some(&genesis.hash())));
        // The client pinned another genesis for this account id: a fork at seq 0.
        assert!(state.is_start_over(Some(&[9; 32])));
        // A genesis signed by another key than its own root is refused.
        let other = DeviceSigner::generate(&mut OsRng);
        assert!(ChainState::from_genesis(&genesis.sign(&[&other]).unwrap()).is_err());
    }

    #[test]
    fn a_genesis_with_the_old_flag_is_malformed() {
        // Key 4 of the genesis body (`signed_by_old_key`) is gone: an attacker cannot set it.
        let root = DeviceSigner::generate(&mut OsRng);
        let genesis = genesis_for(&root);
        let Value::Map(mut body) = cbor::decode(&genesis.body()).unwrap() else {
            panic!("body is a map")
        };
        let at = body
            .iter()
            .position(|(k, _)| *k == Value::Uint(ck::BODY))
            .unwrap();
        let Value::Map(inner) = &mut body[at].1 else {
            panic!("genesis body is a map")
        };
        inner.push(fields::uint(4, 1));
        let forged = cbor::encode(&Value::Map(body));
        let signed = sign_multi(labels::SIG_SIGCHAIN, forged, &[&root]);
        assert_eq!(
            ChainState::from_genesis(&signed).unwrap_err(),
            ChainError::Malformed
        );
    }

    #[test]
    fn a_seq_zero_with_another_hash_is_a_fork() {
        let (acc, mut state, _) = start();
        let other = genesis_for(&acc.root);
        assert_eq!(
            state.apply(&other.sign(&[&acc.root]).unwrap(), HISTORY),
            Err(ChainError::Fork(0))
        );
    }

    #[test]
    fn a_revoke_cuts_at_the_signers_time_under_the_time_rule() {
        let (acc, mut state, add) = start();
        let revoke = |time: u64| {
            entry(
                acc.id,
                Some(&add),
                time,
                ChainOp::DeviceRevoke {
                    device: acc.manage_id,
                    trusted_until: None,
                },
                vec![ChainSigner::Root],
            )
        };
        let signed = |time: u64| revoke(time).sign(&[&acc.root]).unwrap();
        let hour = crate::LIVE_WINDOW_MS;
        let now = 10 * hour;
        let live = Delivery::Live { now_ms: now };
        // Too far behind or ahead of the receiver's clock: held, nothing changes.
        assert_eq!(
            state.clone().apply(&signed(now - hour - 1), live),
            Err(ChainError::Clock)
        );
        assert_eq!(
            state.clone().apply(&signed(now + hour + 1), live),
            Err(ChainError::Clock)
        );
        // History trusts the past, but not the future.
        state
            .clone()
            .apply(&signed(now - 5 * hour), Delivery::Catchup { now_ms: now })
            .unwrap();
        assert_eq!(
            state
                .clone()
                .apply(&signed(now + hour + 1), Delivery::Catchup { now_ms: now }),
            Err(ChainError::Clock)
        );
        // Inside the window the cut is exactly the signer's time.
        state.apply(&signed(now - hour), live).unwrap();
        let mut directory = Directory::new();
        state.add_to_directory(&mut directory);
        let cut = directory.get(&acc.manage_id).unwrap().revoked_from.unwrap();
        assert_eq!(cut.millis, now - hour);
    }

    #[test]
    fn sigchain_time_never_goes_back() {
        let (acc, mut state, add) = start();
        let earlier = entry(
            acc.id,
            Some(&add),
            add.time - 1,
            ChainOp::E2eeOn,
            vec![ChainSigner::Root],
        );
        assert_eq!(
            state.apply(&earlier.sign(&[&acc.root]).unwrap(), HISTORY),
            Err(ChainError::Time)
        );
        let same = ChainState::apply(
            &mut state,
            &entry(
                acc.id,
                Some(&add),
                add.time,
                ChainOp::E2eeOn,
                vec![ChainSigner::Root],
            )
            .sign(&[&acc.root])
            .unwrap(),
            HISTORY,
        );
        assert!(same.is_ok());
    }

    #[test]
    fn only_manage_devices_with_time_left_sign_log_entries() {
        let (acc, mut state, add) = start();
        assert_eq!(state.log_signer(&acc.manage_id, 5_000), Some(acc.id));
        assert_eq!(state.log_signer(&[99; 16], 5_000), None);
        let data = DeviceSigner::generate(&mut OsRng);
        let add_data = entry(
            acc.id,
            Some(&add),
            3_000,
            ChainOp::DeviceAdd(cert([2; 16], &data, DeviceScope::Data)),
            vec![ChainSigner::Root],
        );
        state
            .apply(&add_data.sign(&[&acc.root]).unwrap(), HISTORY)
            .unwrap();
        assert_eq!(state.log_signer(&[2; 16], 5_000), None);
        let revoke = entry(
            acc.id,
            Some(&add_data),
            4_000,
            ChainOp::DeviceRevoke {
                device: acc.manage_id,
                trusted_until: None,
            },
            vec![ChainSigner::Root],
        );
        state
            .apply(&revoke.sign(&[&acc.root]).unwrap(), HISTORY)
            .unwrap();
        // Before the cut it signed, from the cut on it does not.
        assert_eq!(state.log_signer(&acc.manage_id, 3_999), Some(acc.id));
        assert_eq!(state.log_signer(&acc.manage_id, 4_000), None);
    }

    #[test]
    fn the_chain_backs_closures_identity_renewals_and_voids_for_the_log() {
        let (acc, mut state, add) = start();
        assert_eq!(state.closed_hash(), None);
        let new_identity = DeviceSigner::generate(&mut OsRng);
        let rotate = entry(
            acc.id,
            Some(&add),
            3_000,
            ChainOp::IdentityRotate {
                identity_wrap: [8; 32],
                identity_sign: new_identity.public(),
                generation: 1,
            },
            vec![ChainSigner::Identity, ChainSigner::Root],
        );
        state
            .apply(&rotate.sign(&[&acc.identity, &acc.root]).unwrap(), HISTORY)
            .unwrap();
        let fingerprint = identity_fingerprint(&[8; 32], &new_identity.public());
        assert!(state.identity_rotation(&rotate.hash(), &fingerprint));
        assert!(!state.identity_rotation(&rotate.hash(), &[1; 32]));
        assert!(!state.identity_rotation(&[1; 32], &fingerprint));
        let closed = entry(
            acc.id,
            Some(&rotate),
            4_000,
            ChainOp::AccountClosed,
            vec![ChainSigner::Root],
        );
        state
            .apply(&closed.sign(&[&acc.root]).unwrap(), HISTORY)
            .unwrap();
        assert_eq!(state.closed_hash(), Some(closed.hash()));
        // The same through the set the membership log is given.
        let mut set = ChainSet::new();
        set.insert(state);
        assert_eq!(
            SigchainView::closed_hash(&set, &acc.id),
            Some(closed.hash())
        );
        assert_eq!(SigchainView::closed_hash(&set, &[9; 16]), None);
        assert!(SigchainView::identity_rotation(
            &set,
            &acc.id,
            &rotate.hash(),
            &fingerprint
        ));
        assert_eq!(set.log_signer(&acc.manage_id, 5_000), Some(acc.id));
        assert_eq!(set.log_signer(&[99; 16], 5_000), None);
        assert!(!set.voided(&acc.manage_id, 5_000));
    }

    #[test]
    fn a_revoked_device_is_void_from_its_cut_for_the_log() {
        let (acc, mut state, add) = start();
        let revoke = entry(
            acc.id,
            Some(&add),
            4_000,
            ChainOp::DeviceRevoke {
                device: acc.manage_id,
                trusted_until: None,
            },
            vec![ChainSigner::Root],
        );
        state
            .apply(&revoke.sign(&[&acc.root]).unwrap(), HISTORY)
            .unwrap();
        assert!(!SigchainView::voided(&state, &acc.manage_id, 3_999));
        assert!(SigchainView::voided(&state, &acc.manage_id, 4_000));
    }
}
