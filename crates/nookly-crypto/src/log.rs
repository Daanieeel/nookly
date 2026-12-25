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
use crate::timing::{check_time, TimeProblem};
use crate::types::{Id16, KeyDomain};
use crate::{Delivery, PENDING_MS, SUITE, VERSION};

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
    /// `evidence` is the SHA-256 of the account's `account_closed` sigchain entry: required for
    /// reason 2, absent otherwise (FINDINGS 6 of the pending review).
    Remove {
        reason: RemoveReason,
        evidence: Option<[u8; 32]>,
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
    /// An owner other than the signer of a pending entry has seen it: the wait of 24 hours
    /// starts at the `time` of the first ack (FINDINGS P1).
    Ack {
        target_seq: u64,
    },
    /// The member `subject` renewed its identity keys: `identity` is the new fingerprint,
    /// `sigchain_hash` the hash of the `identity_rotate` entry of its chain.
    Identity {
        identity: [u8; 32],
        sigchain_hash: [u8; 32],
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
            LogOp::Ack { .. } => 12,
            LogOp::Identity { .. } => 13,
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
                | LogOp::Identity { .. }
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
            LogOp::Remove { reason, evidence } => {
                let mut pairs = vec![fields::uint(1, *reason as u64)];
                if let Some(evidence) = evidence {
                    pairs.push(fields::bytes(2, evidence));
                }
                pairs
            }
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
            LogOp::Cancel { target_seq } | LogOp::Ack { target_seq } => {
                vec![fields::uint(1, *target_seq)]
            }
            LogOp::Identity {
                identity,
                sigchain_hash,
            } => vec![fields::bytes(1, identity), fields::bytes(2, sigchain_hash)],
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
                evidence: f.opt_fixed(2)?,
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
            (12, Some(f)) => LogOp::Ack {
                target_seq: f.uint(1)?,
            },
            (13, Some(f)) => LogOp::Identity {
                identity: f.fixed(1)?,
                sigchain_hash: f.fixed(2)?,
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
    /// The signer may not sign this op, or is not allowed to at all (FINDINGS E4).
    #[error("signer may not sign this entry")]
    Permission,
    /// Held: the entry's `time` is too far from the receiver's clock (FINDINGS E4, E11).
    #[error("entry time is too far from the receiver's clock")]
    Clock,
    /// The entry's `time` is lower than the previous entry's.
    #[error("entry time goes back")]
    Time,
    /// `rotate.members` is not exactly the member set of the log (FINDINGS E5).
    #[error("rotation members are not the member set")]
    Members,
    /// A removal for a deleted account or an identity renewal without proof the sigchain
    /// backs.
    #[error("evidence does not match the sigchain")]
    Evidence,
    /// The same account cancelled a pending entry against this subject less than 7 days ago.
    #[error("cooldown after a cancel")]
    Cooldown,
    /// An owner removal, an owner demotion or a Space delete that waits 24 hours needs the
    /// pending rules, which are not switched on yet (FINDINGS S2).
    #[error("pending entries are not supported yet")]
    PendingUnsupported,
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
        // Evidence for reason 2 only (FINDINGS 6 of the pending review).
        let evidence_ok = match &self.op {
            LogOp::Remove { reason, evidence } => {
                evidence.is_some() == (*reason == RemoveReason::AccountDeleted)
            }
            _ => true,
        };
        let genesis_ok = (self.seq == 0) == matches!(self.op, LogOp::Create { .. })
            && (self.seq != 0 || (self.prev_hash == GENESIS_PREV_HASH && self.epoch == 0));
        // Owners arrive only through `transfer` (FINDINGS E4).
        let role_ok = self.role != Some(Role::Owner);
        self.subject.is_some() == self.op.needs_subject()
            && self.role.is_some() == self.op.needs_role()
            && role_ok
            && self.signers.len() == self.op.signer_count()
            && rotation_ok
            && evidence_ok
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

/// Whether owner removal, owner demotion and Space delete may wait 24 hours (FINDINGS S2).
/// Off until the audit approved the result: the crate then refuses these entries with
/// [`LogError::PendingUnsupported`], so a server that accepts them cannot get them applied by
/// clients.
pub const PENDING_RULES: bool = false;
/// At most this many members in a Space, owners included (plan limit).
pub const MAX_MEMBERS: usize = 10;
/// At most this many owners (plan limit).
pub const MAX_OWNERS: usize = 5;
/// After a `cancel`, the account that signed the cancelled entry cannot start a pending entry
/// against the same subject for this long, in log time (FINDINGS P1).
pub const COOLDOWN_MS: u64 = 7 * 24 * 60 * 60 * 1000;

/// The rules versions this client knows, with the hash `rules` entries carry:
/// SHA-256 over `"nookly/rules/v1"` and the RFC 8785 canonical JSON of
/// `packages/shared/src/generated/rules.json` (FINDINGS E4). A test recomputes it from the
/// committed file.
pub const KNOWN_RULES: &[(u32, [u8; 32])] = &[(
    1,
    [
        0x63, 0x16, 0xcb, 0xd9, 0x07, 0x62, 0xab, 0x6f, 0xf3, 0x86, 0xbd, 0xdd, 0xd3, 0x06, 0x3f,
        0x5a, 0xbf, 0x7a, 0xa6, 0x5d, 0xe5, 0x76, 0xb3, 0x56, 0xa7, 0x13, 0x0e, 0xac, 0xa6, 0x59,
        0xa1, 0x5f,
    ],
)];

/// What the log needs to know from the members' sigchains (FINDINGS E4). Built from the
/// chains the receiver holds, see [`crate::sigchain::ChainSet`]. A plain closure from device
/// and time to account is a view that knows no closures and no renewals.
pub trait SigchainView {
    /// The account a signer device belongs to, or `None` when that device may not sign log
    /// entries at that time: unknown, revoked, not a `manage` device (`data` devices sign no
    /// log entries at all, FINDINGS 5 of the pending review).
    fn log_signer(&self, device: &Id16, at_ms: u64) -> Option<Id16>;

    /// The SHA-256 of the account's `account_closed` entry, the evidence of a `remove` with
    /// reason `account_deleted`.
    fn closed_hash(&self, _account: &Id16) -> Option<[u8; 32]> {
        None
    }

    /// Whether the account's chain has an `identity_rotate` entry with this hash whose new
    /// keys have this fingerprint.
    fn identity_rotation(&self, _account: &Id16, _hash: &[u8; 32], _identity: &[u8; 32]) -> bool {
        false
    }

    /// Whether entries `device` signed at `at_ms` are void, because the sigchain revoked it
    /// with a cut at or before that time (FINDINGS T11, 15).
    fn voided(&self, _device: &Id16, _at_ms: u64) -> bool {
        false
    }
}

impl<F: Fn(&Id16, u64) -> Option<Id16>> SigchainView for F {
    fn log_signer(&self, device: &Id16, at_ms: u64) -> Option<Id16> {
        self(device, at_ms)
    }
}

/// Whether the sigchain voided a device that signed `entry`: what [`LogState::rebuild`]
/// skips.
pub fn signed_by_voided(entry: &LogEntry, view: &dyn SigchainView) -> bool {
    entry.signers.iter().any(|d| view.voided(d, entry.time))
}

/// Whether this client knows the rules the log last set.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RulesStatus {
    /// No `rules` entry yet.
    Unset,
    Known,
    /// A version or hash this client does not know: park what depends on it as `unknown`,
    /// ask for an update. Never hostile.
    NewerClientNeeded,
}

/// A member as the log sees it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Member {
    pub role: Role,
    /// The identity fingerprint the owner approved (`create` and `add`), replaced by an
    /// `identity` entry of the member.
    pub identity: [u8; 32],
}

/// What a pending entry does once its 24 hours are over.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum PendingKind {
    RemoveOwner { subject: Id16 },
    DemoteOwner { subject: Id16, to: Role },
    SpaceDelete,
}

impl PendingKind {
    fn subject(&self) -> Option<&Id16> {
        match self {
            PendingKind::RemoveOwner { subject } | PendingKind::DemoteOwner { subject, .. } => {
                Some(subject)
            }
            PendingKind::SpaceDelete => None,
        }
    }
}

/// An owner removal, owner demotion or Space delete that waits (FINDINGS 13, E4, P1).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Pending {
    pub seq: u64,
    pub kind: PendingKind,
    /// The account that signed it.
    pub signer: Id16,
    /// The signer's `time` of the entry. It decides nothing: the wait starts with the ack.
    pub time: u64,
    /// The `time` of the first `ack` by another owner.
    pub ack_time: Option<u64>,
}

impl Pending {
    /// When it takes effect: the first ack's `time` plus 24 hours (log time, never the
    /// receiver's clock). `None` while no other owner acked: the entry then waits for good.
    pub fn effective_ms(&self) -> Option<u64> {
        self.ack_time.map(|t| t.saturating_add(PENDING_MS))
    }
}

/// A removal: the `seq` of the entry that made it final and the time from which the removed
/// account's cells are void. An immediate removal is effective at its entry's `time`, a
/// pending one at `ack.time + 24 h` (cells it signed before stay valid).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Removal {
    pub seq: u64,
    pub effective_ms: u64,
}

/// A cancel keeps the account that signed the cancelled entry from starting another one
/// against the same subject for [`COOLDOWN_MS`].
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Cooldown {
    signer: Id16,
    subject: Option<Id16>,
    until: u64,
}

/// Everything the entries add up to, apart from the pinned hashes. Cloned per entry, so a
/// refused entry changes nothing.
#[derive(Debug, Clone)]
struct Core {
    epoch: u32,
    limits: BTreeMap<u32, EpochLimits>,
    members: BTreeMap<Id16, Member>,
    removed: HashMap<Id16, Removal>,
    pending: Vec<Pending>,
    cooldowns: Vec<Cooldown>,
    deleted: bool,
    /// A member left or was removed and no `rotate` came since, or a rebuild skipped an entry
    /// that changed who holds keys: the keys are not yet changed.
    stale_keys: bool,
    last_time: Option<u64>,
    rules: Option<(u32, [u8; 32])>,
}

/// What a receiver keeps of one dataset's membership log: the hash of every entry it verified
/// (pinned, never replaced), the epoch limits, the members, the pending entries and the
/// removals. The log is the version authority (FINDINGS T22) and decides who may sign what
/// (FINDINGS E4): [`LogState::apply`] is the one implementation, TypeScript and the phone
/// only call it.
#[derive(Debug, Clone)]
pub struct LogState {
    dataset: Id16,
    hashes: BTreeMap<u64, [u8; 32]>,
    core: Core,
    fork: Option<u64>,
    pending_rules: bool,
}

/// Why [`LogState::rebuild`] skipped an entry.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum SkipReason {
    /// Signed by a device the sigchain voided.
    Void,
    /// Fails in the rebuilt state because an entry it depended on is void.
    Dependent,
}

/// An entry [`LogState::rebuild`] skipped: its hash and `seq` stay pinned, its effect is gone.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Skipped {
    pub seq: u64,
    pub reason: SkipReason,
}

/// The result of [`LogState::rebuild`].
#[derive(Debug, Clone)]
pub struct Rebuilt {
    pub state: LogState,
    /// Every skipped entry, for the owners and the UI.
    pub skipped: Vec<Skipped>,
}

impl Core {
    fn new() -> Core {
        Core {
            epoch: 0,
            limits: BTreeMap::new(),
            members: BTreeMap::new(),
            removed: HashMap::new(),
            pending: Vec::new(),
            cooldowns: Vec::new(),
            deleted: false,
            stale_keys: false,
            last_time: None,
            rules: None,
        }
    }

    fn is_owner(&self, account: &Id16) -> bool {
        self.members
            .get(account)
            .is_some_and(|m| m.role == Role::Owner)
    }

    /// Owners that are the subject of a pending removal or demotion: they may only `cancel`,
    /// `leave` and `ack`.
    fn frozen(&self, account: &Id16) -> bool {
        self.pending
            .iter()
            .any(|p| p.kind.subject() == Some(account))
    }

    fn owners(&self) -> impl Iterator<Item = &Id16> {
        self.members
            .iter()
            .filter(|(_, m)| m.role == Role::Owner)
            .map(|(a, _)| a)
    }

    /// Owners that stay owners when every pending entry has taken effect, apart from
    /// `without`.
    fn lasting_owners(&self, without: Option<&Id16>) -> usize {
        self.owners()
            .filter(|a| Some(*a) != without && !self.frozen(a))
            .count()
    }

    fn require_owner(&self, account: &Id16) -> Result<(), LogError> {
        if self.is_owner(account) && !self.frozen(account) {
            Ok(())
        } else {
            Err(LogError::Permission)
        }
    }

    fn require_live_space(&self) -> Result<(), LogError> {
        if self.deleted {
            Err(LogError::State)
        } else {
            Ok(())
        }
    }

    /// Lets every acked pending entry whose 24 hours are over by `upto` take effect, in log
    /// order. A pending entry whose signer is no longer an owner then is dropped. Entries
    /// nobody acked never take effect.
    fn settle(&mut self, seq: u64, upto: u64) {
        let (due, waiting): (Vec<Pending>, Vec<Pending>) = std::mem::take(&mut self.pending)
            .into_iter()
            .partition(|p| p.effective_ms().is_some_and(|e| e <= upto));
        self.pending = waiting;
        for p in due {
            if !self.is_owner(&p.signer) {
                continue;
            }
            match p.kind {
                PendingKind::RemoveOwner { subject } => {
                    if self.members.remove(&subject).is_some() {
                        self.stale_keys = true;
                        self.removed.insert(
                            subject,
                            Removal {
                                seq,
                                effective_ms: p.effective_ms().unwrap_or(upto),
                            },
                        );
                    }
                }
                PendingKind::DemoteOwner { subject, to } => {
                    if let Some(member) = self.members.get_mut(&subject) {
                        member.role = to;
                    }
                }
                PendingKind::SpaceDelete => self.deleted = true,
            }
        }
    }

    fn remove_member(&mut self, subject: &Id16, seq: u64, time: u64) {
        self.members.remove(subject);
        self.stale_keys = true;
        self.pending.retain(|p| p.kind.subject() != Some(subject));
        self.removed.insert(
            *subject,
            Removal {
                seq,
                effective_ms: time,
            },
        );
    }

    fn set_role(&mut self, subject: &Id16, role: Role) -> Result<(), LogError> {
        self.members.get_mut(subject).ok_or(LogError::State)?.role = role;
        Ok(())
    }

    fn add_pending(
        &mut self,
        entry: &LogEntry,
        signer: Id16,
        kind: PendingKind,
        enabled: bool,
    ) -> Result<(), LogError> {
        if !enabled {
            return Err(LogError::PendingUnsupported);
        }
        let cooling = self.cooldowns.iter().any(|c| {
            c.signer == signer && c.subject.as_ref() == kind.subject() && entry.time < c.until
        });
        if cooling {
            return Err(LogError::Cooldown);
        }
        if self
            .pending
            .iter()
            .any(|p| p.kind.subject() == kind.subject())
        {
            return Err(LogError::State);
        }
        self.pending.push(Pending {
            seq: entry.seq,
            kind,
            signer,
            time: entry.time,
            ack_time: None,
        });
        Ok(())
    }

    /// The effect of one entry. `signers` are the accounts of the signer devices, in order.
    fn apply_op(
        &mut self,
        entry: &LogEntry,
        signers: &[Id16],
        view: &dyn SigchainView,
        pending_enabled: bool,
    ) -> Result<(), LogError> {
        let signer = signers[0];
        let expected_epoch = match &entry.op {
            LogOp::Create { .. } => 0,
            LogOp::Rotate(r) => r.to,
            _ => self.epoch,
        };
        if entry.epoch != expected_epoch {
            return Err(LogError::State);
        }
        if !matches!(entry.op, LogOp::Create { .. }) && self.members.is_empty() {
            return Err(LogError::State);
        }
        match &entry.op {
            LogOp::Create { identity, limits } => {
                let subject = entry.subject.ok_or(LogError::Malformed)?;
                if signer != subject {
                    return Err(LogError::Permission);
                }
                self.limits.insert(0, *limits);
                self.members.insert(
                    subject,
                    Member {
                        role: Role::Owner,
                        identity: *identity,
                    },
                );
            }
            LogOp::Add { identity } => {
                self.require_owner(&signer)?;
                self.require_live_space()?;
                let subject = entry.subject.ok_or(LogError::Malformed)?;
                if self.members.contains_key(&subject) || self.members.len() >= MAX_MEMBERS {
                    return Err(LogError::State);
                }
                self.members.insert(
                    subject,
                    Member {
                        role: entry.role.ok_or(LogError::Malformed)?,
                        identity: *identity,
                    },
                );
                self.removed.remove(&subject);
            }
            LogOp::Remove { reason, evidence } => {
                self.require_owner(&signer)?;
                let subject = entry.subject.ok_or(LogError::Malformed)?;
                if subject == signer || !self.members.contains_key(&subject) {
                    return Err(LogError::State);
                }
                let closed = *reason == RemoveReason::AccountDeleted;
                if closed && (evidence.is_none() || view.closed_hash(&subject) != *evidence) {
                    return Err(LogError::Evidence);
                }
                if !self.is_owner(&subject) {
                    self.remove_member(&subject, entry.seq, entry.time);
                } else if closed {
                    // The account closed itself: as good as a `leave`, at once, with proof.
                    if self.lasting_owners(Some(&subject)) == 0 {
                        return Err(LogError::State);
                    }
                    self.remove_member(&subject, entry.seq, entry.time);
                } else {
                    let kind = PendingKind::RemoveOwner { subject };
                    self.add_pending(entry, signer, kind, pending_enabled)?;
                }
            }
            LogOp::Leave => {
                let subject = entry.subject.ok_or(LogError::Malformed)?;
                if signer != subject {
                    return Err(LogError::Permission);
                }
                if !self.members.contains_key(&subject) {
                    return Err(LogError::State);
                }
                if self.is_owner(&subject) && self.lasting_owners(Some(&subject)) == 0 {
                    return Err(LogError::State);
                }
                self.remove_member(&subject, entry.seq, entry.time);
            }
            LogOp::Role => {
                self.require_owner(&signer)?;
                self.require_live_space()?;
                let subject = entry.subject.ok_or(LogError::Malformed)?;
                let role = entry.role.ok_or(LogError::Malformed)?;
                let member = *self.members.get(&subject).ok_or(LogError::State)?;
                if member.role == role {
                    return Err(LogError::State);
                }
                if member.role != Role::Owner {
                    self.set_role(&subject, role)?;
                } else if subject == signer {
                    if self.lasting_owners(Some(&subject)) == 0 {
                        return Err(LogError::State);
                    }
                    self.set_role(&subject, role)?;
                } else {
                    let kind = PendingKind::DemoteOwner { subject, to: role };
                    self.add_pending(entry, signer, kind, pending_enabled)?;
                }
            }
            LogOp::Transfer => {
                self.require_owner(&signer)?;
                self.require_live_space()?;
                let subject = entry.subject.ok_or(LogError::Malformed)?;
                if signers[1] != subject {
                    return Err(LogError::Permission);
                }
                let editor = self
                    .members
                    .get(&subject)
                    .is_some_and(|m| m.role == Role::Editor);
                if subject == signer || !editor || self.owners().count() >= MAX_OWNERS {
                    return Err(LogError::State);
                }
                self.set_role(&subject, Role::Owner)?;
            }
            LogOp::Rotate(r) => {
                self.require_owner(&signer)?;
                self.require_live_space()?;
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
                let mut identities: Vec<[u8; 32]> =
                    self.members.values().map(|m| m.identity).collect();
                identities.sort();
                if identities != r.members {
                    return Err(LogError::Members);
                }
                self.limits.insert(r.to, *l);
                self.epoch = r.to;
                self.stale_keys = false;
            }
            LogOp::SpaceDelete => {
                self.require_owner(&signer)?;
                self.require_live_space()?;
                // Only another owner can cancel, so only then does it wait. A sole owner's
                // delete is at once: the server grace and the archives protect it, and
                // `space_restore` undoes it.
                if self.owners().any(|o| *o != signer) {
                    let kind = PendingKind::SpaceDelete;
                    self.add_pending(entry, signer, kind, pending_enabled)?;
                } else {
                    self.deleted = true;
                }
            }
            LogOp::SpaceRestore => {
                self.require_owner(&signer)?;
                if !self.deleted {
                    return Err(LogError::State);
                }
                self.deleted = false;
            }
            LogOp::Rules { version, hash } => {
                self.require_owner(&signer)?;
                self.require_live_space()?;
                if self.rules.is_some_and(|(v, _)| *version < v) {
                    return Err(LogError::Downgrade);
                }
                let cap = self.limits.get(&self.epoch).map_or(0, |l| l.rules_version);
                if *version > cap {
                    return Err(LogError::State);
                }
                self.rules = Some((*version, *hash));
            }
            LogOp::Cancel { target_seq } => {
                // Any owner, the signer and the target included, even a frozen one: a
                // retraction harms nobody, and the target's cancel is the coup protection.
                // Valid until the entry is settled in log order, whatever the time says.
                if !self.is_owner(&signer) {
                    return Err(LogError::Permission);
                }
                let at = self
                    .pending
                    .iter()
                    .position(|p| p.seq == *target_seq)
                    .ok_or(LogError::State)?;
                let cancelled = self.pending.remove(at);
                self.cooldowns.push(Cooldown {
                    signer: cancelled.signer,
                    subject: cancelled.kind.subject().copied(),
                    until: entry.time.saturating_add(COOLDOWN_MS),
                });
            }
            LogOp::Ack { target_seq } => {
                // Another owner has seen the entry. A frozen owner may ack too.
                if !self.is_owner(&signer) {
                    return Err(LogError::Permission);
                }
                let pending = self
                    .pending
                    .iter_mut()
                    .find(|p| p.seq == *target_seq)
                    .ok_or(LogError::State)?;
                if pending.signer == signer {
                    return Err(LogError::Permission);
                }
                if pending.ack_time.is_some() {
                    return Err(LogError::State);
                }
                pending.ack_time = Some(entry.time);
            }
            LogOp::Identity {
                identity,
                sigchain_hash,
            } => {
                let subject = entry.subject.ok_or(LogError::Malformed)?;
                if signer != subject || self.frozen(&signer) {
                    return Err(LogError::Permission);
                }
                let member = self.members.get_mut(&subject).ok_or(LogError::State)?;
                if member.identity == *identity {
                    return Err(LogError::State);
                }
                if !view.identity_rotation(&subject, sigchain_hash, identity) {
                    return Err(LogError::Evidence);
                }
                member.identity = *identity;
            }
        }
        Ok(())
    }
}

impl LogState {
    pub fn new(dataset: Id16) -> LogState {
        LogState {
            dataset,
            hashes: BTreeMap::new(),
            core: Core::new(),
            fork: None,
            pending_rules: PENDING_RULES,
        }
    }

    /// Switches the pending rules on or off for this state. Only tests and the audited
    /// switch ([`PENDING_RULES`]) should do this.
    pub fn with_pending_rules(mut self, on: bool) -> LogState {
        self.pending_rules = on;
        self
    }

    pub fn pending_rules(&self) -> bool {
        self.pending_rules
    }

    /// `(seq, hash)` of the newest entry.
    pub fn head(&self) -> Option<(u64, [u8; 32])> {
        self.hashes.iter().next_back().map(|(s, h)| (*s, *h))
    }

    pub fn epoch(&self) -> u32 {
        self.core.epoch
    }

    /// The first `seq` at which a second branch showed up. While set, membership operations
    /// (invite, approve, wrap, rotate, role change) stay frozen; cells keep syncing.
    pub fn fork(&self) -> Option<u64> {
        self.fork
    }

    /// The limits of an epoch, or `None` for one the log has not reached.
    pub fn limits_at(&self, epoch: u32) -> Option<&EpochLimits> {
        self.core.limits.get(&epoch)
    }

    /// The newest limits: the highest `v` and `rules_version` allowed in the dataset.
    pub fn newest_limits(&self) -> Option<&EpochLimits> {
        self.core.limits.values().next_back()
    }

    /// The `seq` of the entry that made the removal or leave of `account` final, if it is
    /// not a member now. An owner removal that waits counts from the entry that let it take
    /// effect (see [`LogState::removal_at`] for "as of a time").
    pub fn removed_at(&self, account: &Id16) -> Option<u64> {
        self.core.removed.get(account).map(|r| r.seq)
    }

    /// The members as of the head entry (pending entries counted as not yet taken effect).
    pub fn members(&self) -> &BTreeMap<Id16, Member> {
        &self.core.members
    }

    /// Pending entries that have not taken effect yet, oldest first.
    pub fn pending(&self) -> &[Pending] {
        &self.core.pending
    }

    /// The state with every pending entry whose 24 hours are over by `at_ms` taken effect.
    fn settled(&self, at_ms: u64) -> Core {
        let mut core = self.core.clone();
        let seq = self.head().map_or(0, |(seq, _)| seq);
        core.settle(seq, at_ms);
        core
    }

    /// The role of `account` as of `at_ms`: pending entries count once their 24 hours are over.
    pub fn role_at(&self, account: &Id16, at_ms: u64) -> Option<Role> {
        self.settled(at_ms).members.get(account).map(|m| m.role)
    }

    /// The removal of `account` as of `at_ms`, with the time its cells are void from.
    pub fn removal_at(&self, account: &Id16, at_ms: u64) -> Option<Removal> {
        self.settled(at_ms).removed.get(account).copied()
    }

    /// Whether the Space is deleted as of `at_ms`.
    pub fn deleted_at(&self, at_ms: u64) -> bool {
        self.settled(at_ms).deleted
    }

    /// "Keys not yet changed": a member left or was removed, or a rebuild dropped an entry
    /// that changed who holds keys, and no `rotate` came since. The first owner device that
    /// sees it writes the `rotate` that completes the removal.
    pub fn keys_stale(&self) -> bool {
        self.core.stale_keys
    }

    /// Whether this client knows the rules the log last set.
    pub fn rules_status(&self) -> RulesStatus {
        match self.core.rules {
            None => RulesStatus::Unset,
            Some((version, hash)) if KNOWN_RULES.contains(&(version, hash)) => RulesStatus::Known,
            Some(_) => RulesStatus::NewerClientNeeded,
        }
    }

    pub fn check_ref(&self, log_seq: u64, log_hash: &[u8; 16]) -> LogRef {
        match self.hashes.get(&log_seq) {
            Some(hash) if &hash[..16] == log_hash => LogRef::Known,
            Some(_) => LogRef::Fork,
            None => LogRef::Ahead,
        }
    }

    /// Takes the next entry, whose signatures the caller checked. An entry already known is
    /// fine, a different one at a known `seq` (or a successor of another head) is a
    /// [`LogError::Fork`]. A refused entry changes nothing.
    ///
    /// `accounts` tells which account a signer device belongs to (and whether it may sign
    /// log entries at that time). `delivery` carries the receiver's own clock (FINDINGS E4):
    /// it can only make a receiver hold an entry, what an accepted entry does depends on the
    /// log alone.
    pub fn apply(
        &mut self,
        entry: &LogEntry,
        view: &dyn SigchainView,
        delivery: Delivery,
    ) -> Result<(), LogError> {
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
        if !entry.is_well_formed() {
            return Err(LogError::Malformed);
        }
        // No live lower bound for pending entries (FINDINGS P1): only an `ack` must be fresh.
        let live_lower = matches!(entry.op, LogOp::Ack { .. });
        check_time(entry.time, self.core.last_time, delivery, live_lower).map_err(|problem| {
            match problem {
                TimeProblem::Hold => LogError::Clock,
                TimeProblem::Backwards => LogError::Time,
            }
        })?;
        let signers = entry
            .signers
            .iter()
            .map(|device| {
                view.log_signer(device, entry.time)
                    .ok_or(LogError::Permission)
            })
            .collect::<Result<Vec<Id16>, LogError>>()?;
        let mut core = self.core.clone();
        // A cancel does not settle first: it is valid until a later entry settled the pending
        // one in log order, whatever its own time says.
        if !matches!(entry.op, LogOp::Cancel { .. }) {
            core.settle(entry.seq, entry.time);
        }
        core.apply_op(entry, &signers, view, self.pending_rules)?;
        core.last_time = Some(entry.time);
        self.core = core;
        self.hashes.insert(entry.seq, hash);
        Ok(())
    }

    /// Pins an entry without its effect (FINDINGS P4 of the pending review): hash and `seq`
    /// stay, so the chain and every later `prev_hash` keep working. A `rotate` keeps its
    /// epoch, because cells may already be encrypted under it, with the limits of the epoch
    /// before; only its membership effect is gone.
    fn pin_skipped(&mut self, entry: &LogEntry) {
        if let LogOp::Rotate(r) = &entry.op {
            let previous = self.core.limits.get(&self.core.epoch).copied();
            if let Some(limits) = previous {
                self.core.limits.entry(r.to).or_insert(limits);
            }
            self.core.epoch = self.core.epoch.max(r.to);
        }
        if matches!(
            entry.op,
            LogOp::Add { .. } | LogOp::Rotate(_) | LogOp::Transfer | LogOp::Identity { .. }
        ) {
            self.core.stale_keys = true;
        }
        self.hashes.insert(entry.seq, entry.hash());
    }

    /// Builds the state again from every stored entry after the sigchain voided a device
    /// (FINDINGS 4 of the pending review). Entries `voids` names are skipped, entries that
    /// fail in the state without them are skipped as dependent (one pass in order is the
    /// fixpoint: an entry only depends on earlier ones). Skipped entries stay pinned. Call it
    /// on an empty state: it sets the dataset and the pending switch. `now_ms` is the
    /// receiver's clock; entries are taken as history.
    pub fn rebuild(
        mut self,
        entries: &[LogEntry],
        voids: &dyn Fn(&LogEntry) -> bool,
        view: &dyn SigchainView,
        now_ms: u64,
    ) -> Result<Rebuilt, LogError> {
        if !self.hashes.is_empty() {
            return Err(LogError::State);
        }
        let mut skipped = Vec::new();
        let mut previous: Option<[u8; 32]> = None;
        for (i, entry) in entries.iter().enumerate() {
            if entry.dataset != self.dataset
                || entry.seq != i as u64
                || entry.prev_hash != previous.unwrap_or(GENESIS_PREV_HASH)
            {
                return Err(LogError::Chain);
            }
            previous = Some(entry.hash());
            if voids(entry) {
                self.pin_skipped(entry);
                skipped.push(Skipped {
                    seq: entry.seq,
                    reason: SkipReason::Void,
                });
                continue;
            }
            match self.apply(entry, view, Delivery::Catchup { now_ms }) {
                Ok(()) => {}
                Err(
                    err @ (LogError::Chain
                    | LogError::Fork(_)
                    | LogError::Malformed
                    | LogError::UnknownVersion
                    | LogError::TooLarge
                    | LogError::Signature(_)),
                ) => return Err(err),
                Err(_) => {
                    self.pin_skipped(entry);
                    skipped.push(Skipped {
                        seq: entry.seq,
                        reason: SkipReason::Dependent,
                    });
                }
            }
        }
        Ok(Rebuilt {
            state: self,
            skipped,
        })
    }

    fn mark_fork(&mut self, seq: u64) -> LogError {
        self.fork.get_or_insert(seq);
        LogError::Fork(seq)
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
mod pending_tests;

#[cfg(test)]
mod rights_tests;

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
}
