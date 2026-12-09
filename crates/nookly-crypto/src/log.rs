//! Membership log entries and key acks: canonical encoding and signatures.
//!
//! A signed entry is deterministic CBOR `[body: bstr, sigs: [bstr 64, ...]]`, one signature
//! per device in the body's `signers`, each Ed25519 over
//! `"nookly/log/v1" || u32be(len(body)) || body`. `dataset`, `v` and `suite` sit inside the
//! body, so an entry never replays into another Space. The entry hash is
//! `SHA-256("nookly/log-entry/v1" || body)`; the next entry carries it as `prev_hash`, and a
//! cell carries the first 16 bytes of the hash at its `log_seq` as `log_hash` (FINDINGS T13).

use std::collections::{BTreeMap, HashMap};

use sha2::{Digest, Sha256};

use crate::cbor::{self, Value};
use crate::fields::{self, Fields};
use crate::kdf::labels;
use crate::keys::{signed_message, verify_signature, DeviceSigner};
use crate::types::{Id16, KeyDomain};
use crate::{SUITE, VERSION};

/// Largest signed log entry or ack (plan limit).
pub const MAX_LOG_ENTRY_LEN: usize = 4096;
/// `prev_hash` of the first entry (seq 0).
pub const GENESIS_PREV_HASH: [u8; 32] = [0; 32];

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
#[repr(u8)]
pub enum Role {
    Owner = 1,
    Editor = 2,
    Commenter = 3,
    Viewer = 4,
}

impl Role {
    fn from_u64(n: u64) -> Option<Role> {
        [Role::Owner, Role::Editor, Role::Commenter, Role::Viewer]
            .into_iter()
            .find(|r| *r as u64 == n)
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub enum RemoveReason {
    Removed = 1,
    /// FINDINGS 24: an owner device removes a deleted account without asking.
    AccountDeleted = 2,
}

/// One guest grant of a rotation, with its domain key check value.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub struct Grant {
    pub guest: Id16,
    pub kd: KeyDomain,
    pub kcv_kd: Id16,
}

/// What the log fixes for an epoch (FINDINGS T18 and T22): the cell suite, the highest envelope
/// `v` and the highest `rules_version` allowed from here on. Owner signed, so the log, never
/// the sync server, is the version authority.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct EpochLimits {
    pub cell_suite: u64,
    pub max_v: u64,
    pub rules_version: u32,
}

/// A rotate entry's content (from `e` to `e+1`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Rotation {
    pub limits: EpochLimits,
    pub from: u32,
    pub to: u32,
    /// `kcv(SRK_to)`.
    pub kcv: Id16,
    /// Identity fingerprints of every member after the rotation, sorted.
    pub members: Vec<[u8; 32]>,
    /// Sorted by guest, then domain.
    pub grants: Vec<Grant>,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LogOp {
    /// Entry 0: the dataset exists, `subject` is its first owner (fingerprint `identity`), epoch 0
    /// runs with `limits`.
    Create {
        identity: [u8; 32],
        limits: EpochLimits,
    },
    /// `subject` joins with `role`; `identity` is the fingerprint the owner approved.
    Add {
        identity: [u8; 32],
    },
    Remove {
        reason: RemoveReason,
    },
    /// `subject` gets `role`.
    Role,
    /// Ownership moves to `subject`; signed by both sides.
    Transfer,
    Rotate(Rotation),
    /// `subject` (the signer's account) leaves.
    Leave,
    SpaceDelete,
    SpaceRestore,
    /// The role matrix version from here on.
    Rules {
        version: u32,
        hash: [u8; 32],
    },
    /// Cancels a pending entry (FINDINGS 13: owner demotion and removal wait 24 hours).
    Cancel {
        target_seq: u64,
    },
}

impl LogOp {
    fn code(&self) -> u64 {
        match self {
            LogOp::Create { .. } => 11,
            LogOp::Add { .. } => 1,
            LogOp::Remove { .. } => 2,
            LogOp::Role => 3,
            LogOp::Transfer => 4,
            LogOp::Rotate(_) => 5,
            LogOp::Leave => 6,
            LogOp::SpaceDelete => 7,
            LogOp::SpaceRestore => 8,
            LogOp::Rules { .. } => 9,
            LogOp::Cancel { .. } => 10,
        }
    }

    fn needs_subject(&self) -> bool {
        matches!(
            self,
            LogOp::Create { .. }
                | LogOp::Add { .. }
                | LogOp::Remove { .. }
                | LogOp::Role
                | LogOp::Transfer
                | LogOp::Leave
        )
    }

    fn needs_role(&self) -> bool {
        matches!(self, LogOp::Add { .. } | LogOp::Role)
    }

    fn signer_count(&self) -> usize {
        if matches!(self, LogOp::Transfer) {
            2
        } else {
            1
        }
    }

    fn body(&self) -> Option<Value> {
        let map = match self {
            LogOp::Create { identity, limits } => {
                vec![
                    fields::bytes(1, identity),
                    fields::uint(2, limits.cell_suite),
                    fields::uint(3, limits.max_v),
                    fields::uint(4, u64::from(limits.rules_version)),
                ]
            }
            LogOp::Add { identity } => vec![fields::bytes(1, identity)],
            LogOp::Remove { reason } => vec![fields::uint(1, *reason as u64)],
            LogOp::Rotate(r) => vec![
                fields::uint(1, u64::from(r.from)),
                fields::uint(2, u64::from(r.to)),
                fields::bytes(3, &r.kcv),
                fields::uint(6, r.limits.cell_suite),
                fields::uint(7, r.limits.max_v),
                fields::uint(8, u64::from(r.limits.rules_version)),
                (
                    Value::Uint(4),
                    Value::Array(r.members.iter().map(|m| Value::Bytes(m.to_vec())).collect()),
                ),
                (
                    Value::Uint(5),
                    Value::Array(
                        r.grants
                            .iter()
                            .map(|g| {
                                Value::Array(vec![
                                    Value::Bytes(g.guest.to_vec()),
                                    Value::Bytes(g.kd.to_bytes()),
                                    Value::Bytes(g.kcv_kd.to_vec()),
                                ])
                            })
                            .collect(),
                    ),
                ),
            ],
            LogOp::Rules { version, hash } => {
                vec![fields::uint(1, u64::from(*version)), fields::bytes(2, hash)]
            }
            LogOp::Cancel { target_seq } => vec![fields::uint(1, *target_seq)],
            LogOp::Role
            | LogOp::Transfer
            | LogOp::Leave
            | LogOp::SpaceDelete
            | LogOp::SpaceRestore => return None,
        };
        Some(Value::Map(map))
    }

    fn from_parts(code: u64, body: Option<Value>) -> Option<LogOp> {
        let mut f = match body {
            Some(value) => Some(Fields::from_value(value)?),
            None => None,
        };
        let op = match (code, f.as_mut()) {
            (11, Some(f)) => LogOp::Create {
                identity: f.fixed(1)?,
                limits: EpochLimits {
                    cell_suite: f.uint(2)?,
                    max_v: f.uint(3)?,
                    rules_version: u32::try_from(f.uint(4)?).ok()?,
                },
            },
            (1, Some(f)) => LogOp::Add {
                identity: f.fixed(1)?,
            },
            (2, Some(f)) => LogOp::Remove {
                reason: match f.uint(1)? {
                    1 => RemoveReason::Removed,
                    2 => RemoveReason::AccountDeleted,
                    _ => return None,
                },
            },
            (3, None) => LogOp::Role,
            (4, None) => LogOp::Transfer,
            (5, Some(f)) => LogOp::Rotate(Rotation {
                limits: EpochLimits {
                    cell_suite: f.uint(6)?,
                    max_v: f.uint(7)?,
                    rules_version: u32::try_from(f.uint(8)?).ok()?,
                },
                from: u32::try_from(f.uint(1)?).ok()?,
                to: u32::try_from(f.uint(2)?).ok()?,
                kcv: f.fixed(3)?,
                members: match f.take(4)? {
                    Value::Array(items) => items
                        .into_iter()
                        .map(|v| match v {
                            Value::Bytes(b) => b.as_slice().try_into().ok(),
                            _ => None,
                        })
                        .collect::<Option<Vec<[u8; 32]>>>()?,
                    _ => return None,
                },
                grants: match f.take(5)? {
                    Value::Array(items) => items
                        .into_iter()
                        .map(grant_from)
                        .collect::<Option<Vec<Grant>>>()?,
                    _ => return None,
                },
            }),
            (6, None) => LogOp::Leave,
            (7, None) => LogOp::SpaceDelete,
            (8, None) => LogOp::SpaceRestore,
            (9, Some(f)) => LogOp::Rules {
                version: u32::try_from(f.uint(1)?).ok()?,
                hash: f.fixed(2)?,
            },
            (10, Some(f)) => LogOp::Cancel {
                target_seq: f.uint(1)?,
            },
            _ => return None,
        };
        if let Some(f) = f {
            f.finish()?;
        }
        Some(op)
    }
}

fn grant_from(value: Value) -> Option<Grant> {
    let Value::Array(items) = value else {
        return None;
    };
    let [Value::Bytes(guest), Value::Bytes(kd), Value::Bytes(kcv_kd)] =
        <[Value; 3]>::try_from(items).ok()?
    else {
        return None;
    };
    Some(Grant {
        guest: guest.as_slice().try_into().ok()?,
        kd: KeyDomain::from_bytes(&kd)?,
        kcv_kd: kcv_kd.as_slice().try_into().ok()?,
    })
}

fn sorted_unique<T: Ord>(items: &[T]) -> bool {
    items.windows(2).all(|w| w[0] < w[1])
}

/// One membership log entry.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LogEntry {
    pub dataset: Id16,
    pub seq: u64,
    /// Hash of entry `seq - 1`, or [`GENESIS_PREV_HASH`] for seq 0.
    pub prev_hash: [u8; 32],
    pub op: LogOp,
    pub subject: Option<Id16>,
    /// The epoch after this entry.
    pub epoch: u32,
    pub role: Option<Role>,
    /// The signing devices, in signature order.
    pub signers: Vec<Id16>,
    /// The signer's own time in milliseconds, for display and the 1 hour check against the
    /// time an owner device first saw the entry (FINDINGS T5). Never used by the server.
    pub time: u64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum LogError {
    #[error("entry over the size limit")]
    TooLarge,
    #[error("entry is not well formed")]
    Malformed,
    #[error("unknown version or suite")]
    UnknownVersion,
    #[error("signature {0} does not verify")]
    Signature(usize),
    #[error("entry does not follow the previous one")]
    Chain,
    /// Two different signed entries at one `seq`, or a cell naming a hash the pinned log does
    /// not have at that `seq` (FINDINGS T4). Freeze membership operations, keep both entries.
    #[error("log forked at seq {0}")]
    Fork(u64),
    /// A rotate to an older cell suite or a lower `max_v` (FINDINGS T18).
    #[error("suite or version limit goes down")]
    Downgrade,
    #[error("entry is not allowed in this state")]
    State,
}

mod lk {
    pub const V: u64 = 1;
    pub const SUITE: u64 = 2;
    pub const DATASET: u64 = 3;
    pub const SEQ: u64 = 4;
    pub const PREV_HASH: u64 = 5;
    pub const OP: u64 = 6;
    pub const SUBJECT: u64 = 7;
    pub const EPOCH: u64 = 8;
    pub const ROLE: u64 = 9;
    pub const SIGNERS: u64 = 10;
    pub const BODY: u64 = 11;
    pub const TIME: u64 = 12;
}

impl LogEntry {
    /// Whether the fields fit the op: subject, role, signer count, rotation shape.
    pub fn is_well_formed(&self) -> bool {
        let rotation_ok = match &self.op {
            LogOp::Rotate(r) => {
                r.to.checked_sub(1) == Some(r.from)
                    && self.epoch == r.to
                    && !r.members.is_empty()
                    && sorted_unique(&r.members)
                    && sorted_unique(&r.grants)
            }
            _ => true,
        };
        let genesis_ok = (self.seq == 0) == matches!(self.op, LogOp::Create { .. })
            && (self.seq != 0 || (self.prev_hash == GENESIS_PREV_HASH && self.epoch == 0));
        self.subject.is_some() == self.op.needs_subject()
            && self.role.is_some() == self.op.needs_role()
            && self.signers.len() == self.op.signer_count()
            && rotation_ok
            && genesis_ok
    }

    /// The canonical body bytes that are signed and hashed.
    pub fn body(&self) -> Vec<u8> {
        let mut pairs = vec![
            fields::uint(lk::V, VERSION),
            fields::uint(lk::SUITE, SUITE),
            fields::bytes(lk::DATASET, &self.dataset),
            fields::uint(lk::SEQ, self.seq),
            fields::bytes(lk::PREV_HASH, &self.prev_hash),
            fields::uint(lk::OP, self.op.code()),
            fields::bytes(lk::SUBJECT, self.subject.as_ref().map_or(&[][..], |s| s)),
            fields::uint(lk::EPOCH, u64::from(self.epoch)),
            fields::uint(lk::TIME, self.time),
            (
                Value::Uint(lk::SIGNERS),
                Value::Array(
                    self.signers
                        .iter()
                        .map(|s| Value::Bytes(s.to_vec()))
                        .collect(),
                ),
            ),
        ];
        if let Some(role) = self.role {
            pairs.push(fields::uint(lk::ROLE, role as u64));
        }
        if let Some(body) = self.op.body() {
            pairs.push((Value::Uint(lk::BODY), body));
        }
        cbor::encode(&Value::Map(pairs))
    }

    fn from_body(body: &[u8]) -> Result<LogEntry, LogError> {
        let mut f = Fields::decode(body).ok_or(LogError::Malformed)?;
        if f.uint(lk::V) != Some(VERSION) || f.uint(lk::SUITE) != Some(SUITE) {
            return Err(LogError::UnknownVersion);
        }
        let parse = |f: &mut Fields| -> Option<LogEntry> {
            let code = f.uint(lk::OP)?;
            let subject = f.bytes(lk::SUBJECT)?;
            let signers = match f.take(lk::SIGNERS)? {
                Value::Array(items) => items
                    .into_iter()
                    .map(|v| match v {
                        Value::Bytes(b) => b.as_slice().try_into().ok(),
                        _ => None,
                    })
                    .collect::<Option<Vec<Id16>>>()?,
                _ => return None,
            };
            Some(LogEntry {
                dataset: f.fixed(lk::DATASET)?,
                seq: f.uint(lk::SEQ)?,
                prev_hash: f.fixed(lk::PREV_HASH)?,
                subject: if subject.is_empty() {
                    None
                } else {
                    Some(subject.as_slice().try_into().ok()?)
                },
                epoch: u32::try_from(f.uint(lk::EPOCH)?).ok()?,
                role: if f.has(lk::ROLE) {
                    Some(Role::from_u64(f.uint(lk::ROLE)?)?)
                } else {
                    None
                },
                op: LogOp::from_parts(code, f.take(lk::BODY))?,
                signers,
                time: f.uint(lk::TIME)?,
            })
        };
        let entry = parse(&mut f).ok_or(LogError::Malformed)?;
        f.finish().ok_or(LogError::Malformed)?;
        if !entry.is_well_formed() {
            return Err(LogError::Malformed);
        }
        Ok(entry)
    }

    /// `SHA-256("nookly/log-entry/v1" || body)`.
    pub fn hash(&self) -> [u8; 32] {
        let mut h = Sha256::new();
        h.update(labels::LOG_ENTRY);
        h.update(self.body());
        h.finalize().into()
    }

    /// The 16 bytes a cell carries as `log_hash`.
    pub fn log_hash(&self) -> [u8; 16] {
        let mut out = [0u8; 16];
        out.copy_from_slice(&self.hash()[..16]);
        out
    }

    /// Signs with one key per entry in `signers`, in order.
    pub fn sign(&self, keys: &[&DeviceSigner]) -> Result<Vec<u8>, LogError> {
        if !self.is_well_formed() || keys.len() != self.signers.len() {
            return Err(LogError::Malformed);
        }
        let body = self.body();
        let msg = signed_message(labels::SIG_LOG, &body, &[]);
        let sigs = keys
            .iter()
            .map(|k| Value::Bytes(k.sign(&msg).to_vec()))
            .collect();
        let out = cbor::encode(&Value::Array(vec![Value::Bytes(body), Value::Array(sigs)]));
        if out.len() > MAX_LOG_ENTRY_LEN {
            return Err(LogError::TooLarge);
        }
        Ok(out)
    }

    /// Reads a signed entry and checks every signature. `signer_keys` gives the public key of
    /// each device the entry names in `signers`; whether those devices may sign this op is the
    /// log state machine's check.
    pub fn verify(
        signed: &[u8],
        signer_keys: impl Fn(&Id16) -> Option<[u8; 32]>,
    ) -> Result<LogEntry, LogError> {
        if signed.len() > MAX_LOG_ENTRY_LEN {
            return Err(LogError::TooLarge);
        }
        let Ok(Value::Array(items)) = cbor::decode(signed) else {
            return Err(LogError::Malformed);
        };
        let Ok([Value::Bytes(body), Value::Array(sigs)]) = <[Value; 2]>::try_from(items) else {
            return Err(LogError::Malformed);
        };
        let entry = LogEntry::from_body(&body)?;
        if sigs.len() != entry.signers.len() {
            return Err(LogError::Malformed);
        }
        let msg = signed_message(labels::SIG_LOG, &body, &[]);
        for (i, (sig, signer)) in sigs.iter().zip(&entry.signers).enumerate() {
            let Value::Bytes(sig) = sig else {
                return Err(LogError::Malformed);
            };
            let sig: [u8; 64] = sig.as_slice().try_into().map_err(|_| LogError::Malformed)?;
            let key = signer_keys(signer).ok_or(LogError::Signature(i))?;
            if !verify_signature(&key, &msg, &sig) {
                return Err(LogError::Signature(i));
            }
        }
        Ok(entry)
    }

    /// Whether this entry directly follows `previous` (same dataset, next seq, its hash).
    pub fn follows(&self, previous: Option<&LogEntry>) -> Result<(), LogError> {
        let ok = match previous {
            None => self.seq == 0 && self.prev_hash == GENESIS_PREV_HASH,
            Some(p) => {
                p.dataset == self.dataset
                    && p.seq.checked_add(1) == Some(self.seq)
                    && p.hash() == self.prev_hash
            }
        };
        if ok {
            Ok(())
        } else {
            Err(LogError::Chain)
        }
    }
}

/// How a cell's `(log_seq, log_hash)` compares with the pinned log (FINDINGS T4).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LogRef {
    /// The hash matches the entry at that `seq`.
    Known,
    /// The log has not reached that `seq` here yet: park the cell, pull the log.
    Ahead,
    /// The hash is not the pinned entry's: a fork or a forged reference.
    Fork,
}

/// What a receiver keeps of one dataset's membership log: the hash of every entry it verified
/// (pinned, never replaced), the epoch limits and the removals. The log is the version
/// authority (FINDINGS T22). Feed it entries in order after checking their signatures and
/// whether the signers may sign them.
#[derive(Debug, Clone)]
pub struct LogState {
    dataset: Id16,
    hashes: BTreeMap<u64, [u8; 32]>,
    epoch: u32,
    limits: BTreeMap<u32, EpochLimits>,
    removed: HashMap<Id16, u64>,
    fork: Option<u64>,
}

impl LogState {
    pub fn new(dataset: Id16) -> LogState {
        LogState {
            dataset,
            hashes: BTreeMap::new(),
            epoch: 0,
            limits: BTreeMap::new(),
            removed: HashMap::new(),
            fork: None,
        }
    }

    /// `(seq, hash)` of the newest entry.
    pub fn head(&self) -> Option<(u64, [u8; 32])> {
        self.hashes.iter().next_back().map(|(s, h)| (*s, *h))
    }

    pub fn epoch(&self) -> u32 {
        self.epoch
    }

    /// The first `seq` at which a second branch showed up. While set, membership operations
    /// (invite, approve, wrap, rotate, role change) stay frozen; cells keep syncing.
    pub fn fork(&self) -> Option<u64> {
        self.fork
    }

    /// The limits of an epoch, or `None` for one the log has not reached.
    pub fn limits_at(&self, epoch: u32) -> Option<&EpochLimits> {
        self.limits.get(&epoch)
    }

    /// The newest limits: the highest `v` and `rules_version` allowed in the dataset.
    pub fn newest_limits(&self) -> Option<&EpochLimits> {
        self.limits.values().next_back()
    }

    /// The `seq` at which `account` was removed or left, if it is not a member now.
    pub fn removed_at(&self, account: &Id16) -> Option<u64> {
        self.removed.get(account).copied()
    }

    pub fn check_ref(&self, log_seq: u64, log_hash: &[u8; 16]) -> LogRef {
        match self.hashes.get(&log_seq) {
            Some(hash) if &hash[..16] == log_hash => LogRef::Known,
            Some(_) => LogRef::Fork,
            None => LogRef::Ahead,
        }
    }

    /// Takes the next entry. An entry already known is fine, a different one at a known `seq`
    /// (or a successor of another head) is a [`LogError::Fork`].
    pub fn apply(&mut self, entry: &LogEntry) -> Result<(), LogError> {
        if entry.dataset != self.dataset {
            return Err(LogError::Chain);
        }
        let hash = entry.hash();
        if let Some(known) = self.hashes.get(&entry.seq) {
            if *known == hash {
                return Ok(());
            }
            return Err(self.mark_fork(entry.seq));
        }
        match self.head() {
            None if entry.seq == 0 => {}
            Some((seq, head_hash)) if entry.seq == seq + 1 => {
                if entry.prev_hash != head_hash {
                    return Err(self.mark_fork(entry.seq));
                }
            }
            _ => return Err(LogError::Chain),
        }
        self.apply_op(entry)?;
        self.hashes.insert(entry.seq, hash);
        Ok(())
    }

    fn mark_fork(&mut self, seq: u64) -> LogError {
        self.fork.get_or_insert(seq);
        LogError::Fork(seq)
    }

    fn apply_op(&mut self, entry: &LogEntry) -> Result<(), LogError> {
        let expected_epoch = match &entry.op {
            LogOp::Create { .. } => 0,
            LogOp::Rotate(r) => r.to,
            _ => self.epoch,
        };
        if entry.epoch != expected_epoch {
            return Err(LogError::State);
        }
        match &entry.op {
            LogOp::Create { limits, .. } => {
                self.limits.insert(0, *limits);
            }
            LogOp::Rotate(r) => {
                let prev = self.limits.get(&self.epoch).ok_or(LogError::State)?;
                if r.from != self.epoch {
                    return Err(LogError::State);
                }
                let l = &r.limits;
                if l.cell_suite < prev.cell_suite
                    || l.max_v < prev.max_v
                    || l.rules_version < prev.rules_version
                {
                    return Err(LogError::Downgrade);
                }
                self.limits.insert(r.to, *l);
                self.epoch = r.to;
            }
            LogOp::Remove { .. } | LogOp::Leave => {
                if let Some(subject) = entry.subject {
                    self.removed.insert(subject, entry.seq);
                }
            }
            LogOp::Add { .. } => {
                if let Some(subject) = entry.subject {
                    self.removed.remove(&subject);
                }
            }
            _ => {}
        }
        Ok(())
    }
}

/// A device confirms it holds `SRK_epoch` (it checked `kcv` against the rotate entry).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KeyAck {
    pub dataset: Id16,
    pub epoch: u32,
    pub device_id: Id16,
    pub kcv: Id16,
    pub log_seq: u64,
}

impl KeyAck {
    fn body(&self) -> Vec<u8> {
        cbor::encode(&Value::Map(vec![
            fields::uint(1, VERSION),
            fields::uint(2, SUITE),
            fields::bytes(3, &self.dataset),
            fields::uint(4, u64::from(self.epoch)),
            fields::bytes(5, &self.device_id),
            fields::bytes(6, &self.kcv),
            fields::uint(7, self.log_seq),
        ]))
    }

    /// `[body, sig]`, signed with `"nookly/key-ack/v1"`.
    pub fn sign(&self, signer: &DeviceSigner) -> Vec<u8> {
        let body = self.body();
        let sig = signer.sign(&signed_message(labels::SIG_KEY_ACK, &body, &[]));
        cbor::encode(&Value::Array(vec![
            Value::Bytes(body),
            Value::Bytes(sig.to_vec()),
        ]))
    }

    pub fn verify(signed: &[u8], device_public: &[u8; 32]) -> Result<KeyAck, LogError> {
        if signed.len() > MAX_LOG_ENTRY_LEN {
            return Err(LogError::TooLarge);
        }
        let (body, sig) = fields::signed_pair(signed).ok_or(LogError::Malformed)?;
        if !verify_signature(
            device_public,
            &signed_message(labels::SIG_KEY_ACK, &body, &[]),
            &sig,
        ) {
            return Err(LogError::Signature(0));
        }
        let mut f = Fields::decode(&body).ok_or(LogError::Malformed)?;
        if f.uint(1) != Some(VERSION) || f.uint(2) != Some(SUITE) {
            return Err(LogError::UnknownVersion);
        }
        let parse = |f: &mut Fields| -> Option<KeyAck> {
            Some(KeyAck {
                dataset: f.fixed(3)?,
                epoch: u32::try_from(f.uint(4)?).ok()?,
                device_id: f.fixed(5)?,
                kcv: f.fixed(6)?,
                log_seq: f.uint(7)?,
            })
        };
        let ack = parse(&mut f).ok_or(LogError::Malformed)?;
        f.finish().ok_or(LogError::Malformed)?;
        Ok(ack)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand_core::OsRng;

    const LIMITS: EpochLimits = EpochLimits {
        cell_suite: 1,
        max_v: 1,
        rules_version: 1,
    };

    fn create(owner: Id16, device: Id16) -> LogEntry {
        LogEntry {
            dataset: [1; 16],
            seq: 0,
            prev_hash: GENESIS_PREV_HASH,
            op: LogOp::Create {
                identity: [7; 32],
                limits: LIMITS,
            },
            subject: Some(owner),
            epoch: 0,
            role: None,
            signers: vec![device],
            time: 1_765_000_000_000,
        }
    }

    fn next(
        prev: &LogEntry,
        op: LogOp,
        subject: Option<Id16>,
        role: Option<Role>,
        epoch: u32,
    ) -> LogEntry {
        LogEntry {
            seq: prev.seq + 1,
            prev_hash: prev.hash(),
            op,
            subject,
            role,
            epoch,
            ..prev.clone()
        }
    }

    fn rotation(from: u32, limits: EpochLimits) -> LogOp {
        LogOp::Rotate(Rotation {
            limits,
            from,
            to: from + 1,
            kcv: [4; 16],
            members: vec![[7; 32]],
            grants: vec![Grant {
                guest: [5; 16],
                kd: KeyDomain::Share([6; 16]),
                kcv_kd: [8; 16],
            }],
        })
    }

    #[test]
    fn entries_chain_and_verify() {
        let key = DeviceSigner::generate(&mut OsRng);
        let device = [2; 16];
        let first = create([3; 16], device);
        let rotate = next(&first, rotation(0, LIMITS), None, None, 1);
        let lookup = |d: &Id16| (d == &device).then(|| key.public());
        for (entry, prev) in [(&first, None), (&rotate, Some(&first))] {
            let signed = entry.sign(&[&key]).unwrap();
            let back = LogEntry::verify(&signed, lookup).unwrap();
            assert_eq!(&back, entry);
            back.follows(prev).unwrap();
        }
        assert_eq!(rotate.follows(None), Err(LogError::Chain));
        let other_dataset = LogEntry {
            dataset: [9; 16],
            ..rotate.clone()
        };
        assert_eq!(other_dataset.follows(Some(&first)), Err(LogError::Chain));
        assert_eq!(first.log_hash(), first.hash()[..16]);
    }

    #[test]
    fn only_entry_zero_is_create() {
        let first = create([3; 16], [2; 16]);
        let late_create = LogEntry {
            seq: 1,
            prev_hash: first.hash(),
            ..first.clone()
        };
        assert!(!late_create.is_well_formed());
        let add_first = LogEntry {
            op: LogOp::Add { identity: [7; 32] },
            role: Some(Role::Owner),
            ..first
        };
        assert!(!add_first.is_well_formed());
    }

    #[test]
    fn transfer_needs_both_signatures() {
        let (a, b) = (
            DeviceSigner::generate(&mut OsRng),
            DeviceSigner::generate(&mut OsRng),
        );
        let base = create([4; 16], [2; 16]);
        let entry = LogEntry {
            seq: 4,
            prev_hash: [1; 32],
            op: LogOp::Transfer,
            role: None,
            signers: vec![[2; 16], [3; 16]],
            ..base
        };
        assert_eq!(entry.sign(&[&a]), Err(LogError::Malformed));
        let signed = entry.sign(&[&a, &b]).unwrap();
        let keys = |d: &Id16| match d[0] {
            2 => Some(a.public()),
            3 => Some(b.public()),
            _ => None,
        };
        assert_eq!(LogEntry::verify(&signed, keys).unwrap(), entry);
        let wrong = |d: &Id16| if d[0] == 3 { Some(a.public()) } else { keys(d) };
        assert_eq!(
            LogEntry::verify(&signed, wrong),
            Err(LogError::Signature(1))
        );
    }

    #[test]
    fn key_ack_round_trips_and_binds_the_dataset() {
        let key = DeviceSigner::generate(&mut OsRng);
        let ack = KeyAck {
            dataset: [1; 16],
            epoch: 2,
            device_id: [3; 16],
            kcv: [4; 16],
            log_seq: 5,
        };
        let signed = ack.sign(&key);
        assert_eq!(KeyAck::verify(&signed, &key.public()), Ok(ack));
        let mut tampered = signed.clone();
        let at = tampered.iter().position(|b| *b == 1).unwrap();
        tampered[at + 1] ^= 1;
        assert!(KeyAck::verify(&tampered, &key.public()).is_err());
    }

    #[test]
    fn state_pins_the_log_and_flags_forks() {
        let first = create([3; 16], [2; 16]);
        let second = next(
            &first,
            LogOp::Add { identity: [8; 32] },
            Some([9; 16]),
            Some(Role::Editor),
            0,
        );
        let mut state = LogState::new([1; 16]);
        state.apply(&first).unwrap();
        state.apply(&second).unwrap();
        state.apply(&second).unwrap(); // idempotent
        assert_eq!(state.head(), Some((1, second.hash())));
        assert_eq!(state.check_ref(1, &second.log_hash()), LogRef::Known);
        assert_eq!(state.check_ref(1, &[0; 16]), LogRef::Fork);
        assert_eq!(state.check_ref(2, &[0; 16]), LogRef::Ahead);

        // A second entry at a pinned seq is a fork; the pinned head stays.
        let other = next(
            &first,
            LogOp::Add { identity: [8; 32] },
            Some([10; 16]),
            Some(Role::Viewer),
            0,
        );
        assert_eq!(state.apply(&other), Err(LogError::Fork(1)));
        assert_eq!(state.fork(), Some(1));
        assert_eq!(state.head(), Some((1, second.hash())));
        // A successor of the other branch is a fork too, a gap is not.
        let third_on_other = next(&other, LogOp::Leave, Some([10; 16]), None, 0);
        assert_eq!(state.apply(&third_on_other), Err(LogError::Fork(2)));
        let gap = LogEntry {
            seq: 5,
            ..second.clone()
        };
        assert_eq!(state.apply(&gap), Err(LogError::Chain));
    }

    #[test]
    fn state_never_lets_suite_or_limits_go_down() {
        let first = create([3; 16], [2; 16]);
        let up = EpochLimits {
            cell_suite: 2,
            max_v: 2,
            rules_version: 3,
        };
        let r1 = next(&first, rotation(0, up), None, None, 1);
        let mut state = LogState::new([1; 16]);
        state.apply(&first).unwrap();
        state.apply(&r1).unwrap();
        assert_eq!(state.epoch(), 1);
        assert_eq!(state.limits_at(0), Some(&LIMITS));
        assert_eq!(state.limits_at(1), Some(&up));
        assert_eq!(state.newest_limits(), Some(&up));
        for down in [
            EpochLimits {
                cell_suite: 1,
                ..up
            },
            EpochLimits { max_v: 1, ..up },
            EpochLimits {
                rules_version: 2,
                ..up
            },
        ] {
            let r2 = next(&r1, rotation(1, down), None, None, 2);
            assert_eq!(state.clone().apply(&r2), Err(LogError::Downgrade));
        }
        // A rotation from another epoch than the current one.
        let wrong_from = next(&r1, rotation(0, up), None, None, 1);
        assert_eq!(state.clone().apply(&wrong_from), Err(LogError::State));
    }

    #[test]
    fn state_remembers_removals_until_a_new_add() {
        let first = create([3; 16], [2; 16]);
        let add = next(
            &first,
            LogOp::Add { identity: [8; 32] },
            Some([9; 16]),
            Some(Role::Editor),
            0,
        );
        let remove = next(
            &add,
            LogOp::Remove {
                reason: RemoveReason::Removed,
            },
            Some([9; 16]),
            None,
            0,
        );
        let again = next(
            &remove,
            LogOp::Add { identity: [8; 32] },
            Some([9; 16]),
            Some(Role::Viewer),
            0,
        );
        let mut state = LogState::new([1; 16]);
        for e in [&first, &add] {
            state.apply(e).unwrap();
        }
        assert_eq!(state.removed_at(&[9; 16]), None);
        state.apply(&remove).unwrap();
        assert_eq!(state.removed_at(&[9; 16]), Some(2));
        state.apply(&again).unwrap();
        assert_eq!(state.removed_at(&[9; 16]), None);
    }
}
