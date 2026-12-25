//! End to end encryption primitives of Nookly (release A): envelope v1 for cells, the key
//! schedule, HPKE wraps, the recovery key, membership log entries and key acks.
//!
//! One crate for every platform (spike 2): the desktop and the CLI link it directly, the phone
//! calls [`batch::open_cells_framed`] through an Expo module. The byte layout of everything here
//! is specified in `docs/development/envelope-v1.md`; the test vectors in
//! `packages/shared/src/generated/crypto-vectors.json` come from this crate.
//!
//! Functions that need randomness take an RNG, so test vectors can be generated from fixed
//! seeds. Production callers pass `rand_core::OsRng`.

#![forbid(unsafe_code)]

pub mod batch;
pub mod cbor;
pub mod envelope;
mod fields;
pub mod formats;
pub mod kdf;
pub mod keyring;
pub mod keys;
pub mod log;
pub mod pairing;
pub mod recovery;
pub mod sigchain;
mod timing;
pub mod types;
pub mod wrap;

pub use envelope::{
    check_rekey, open_cell, open_cell_attributed, parse_envelope, seal_cell, Arrival, CellBody,
    CellContent, CellDraft, CellHeader, DatasetKind, Disposition, NoRoleCheck, OpenContext,
    OpenError, OpenResult, OpenedCell, ParkReason, QuarantineReason, RoleCheck, RoleViolation,
};
pub use kdf::SecretKey;
pub use keyring::{Directory, KeyRing};
pub use keys::{DeviceSigner, Identity, WrapKeyPair};
pub use recovery::{RecoveryError, RecoveryKey};
pub use timing::{Delivery, LIVE_WINDOW_MS, PENDING_MS};
pub use types::{Class, Clock, Id16, KeyDomain, Op, RowFamily};

/// Envelope, log and statement format version.
pub const VERSION: u64 = 1;
/// Suite 1: XChaCha20-Poly1305, Ed25519, HKDF-SHA-256, HMAC-SHA-256, HPKE base mode with
/// DHKEM(X25519, HKDF-SHA256), HKDF-SHA256 and ChaCha20-Poly1305.
pub const SUITE: u64 = 1;

/// Lowercase hex.
pub fn hex(bytes: &[u8]) -> String {
    bytes.iter().map(|b| format!("{b:02x}")).collect()
}

/// Reads lowercase or uppercase hex. Panics on bad input: for tests and vectors only.
pub fn unhex(text: &str) -> Vec<u8> {
    assert!(text.len() % 2 == 0, "odd hex length");
    (0..text.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&text[i..i + 2], 16).expect("hex"))
        .collect()
}
