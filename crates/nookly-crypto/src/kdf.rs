//! Framing, HKDF and HMAC helpers, the labels and the key schedule.
//!
//! Every derivation input is `frame(label, parts...)`: each part, the label included, is
//! written as `u16be(len) || bytes`, so no two different inputs share bytes. HKDF is
//! HKDF-SHA-256 with an empty salt (RFC 5869: a zero salt), the parent key as input key
//! material and the frame as info, 32 bytes out. A 16 byte id is the first 16 bytes of
//! HMAC-SHA-256(key, frame).

use hkdf::Hkdf;
use hmac::{Hmac, Mac};
use rand_core::CryptoRngCore;
use sha2::Sha256;
use zeroize::{Zeroize, ZeroizeOnDrop};

use crate::types::{first16, Id16, KeyDomain};

/// Every label. Changing one changes every derived key, so they are frozen with v1.
pub mod labels {
    pub const DOMAIN: &[u8] = b"nookly/domain/v1";
    pub const ITEM: &[u8] = b"nookly/item/v1";
    pub const SPACE_CELLS: &[u8] = b"nookly/space-cells/v1";
    pub const INDEX: &[u8] = b"nookly/index/v1";
    pub const INDEX_ITEM: &[u8] = b"nookly/index-item/v1";
    pub const SCOPE: &[u8] = b"nookly/scope/v1";
    pub const RID: &[u8] = b"nookly/rid/v1";
    pub const FID: &[u8] = b"nookly/fid/v1";
    pub const KCV: &[u8] = b"nookly/kcv/v1";
    pub const KCV_KD: &[u8] = b"nookly/kcv-kd/v1";
    pub const KCV_WRAP: &[u8] = b"nookly/kcv-wrap/v1";
    pub const AWARENESS: &[u8] = b"nookly/awareness/v1";
    pub const CHAIN: &[u8] = b"nookly/chain/v1";
    pub const KD_SHARES: &[u8] = b"nookly/kd-shares/v1";
    pub const ARK_BOX: &[u8] = b"nookly/ark-box/v1";
    pub const RECOVERY_WRAP: &[u8] = b"nookly/recovery/wrap";
    pub const RECOVERY_ROOT: &[u8] = b"nookly/recovery/root";
    pub const RECOVERY_ARK: &[u8] = b"nookly/recovery-ark/v1";
    pub const IDENTITY: &[u8] = b"nookly/identity/v1";
    pub const HPKE_INFO: &[u8] = b"nookly/hpke/v1";
    pub const HPKE_AAD: &[u8] = b"nookly/wrap/v1";
    pub const LOG_ENTRY: &[u8] = b"nookly/log-entry/v1";
    pub const SIGCHAIN_ENTRY: &[u8] = b"nookly/sigchain-entry/v1";
    pub const YJS: &[u8] = b"nookly/yjs/v1";
    pub const SNAPSHOT: &[u8] = b"nookly/snapshot/v1";
    pub const DEVICE_NAME: &[u8] = b"nookly/device-name/v1";
    pub const PAIRING: &[u8] = b"nookly/pairing/v1";
    pub const MAILBOX: &[u8] = b"nookly/mailbox/v1";
    pub const BLOB: &[u8] = b"nookly/blob/v1";
    /// Signature domains (not framed: they come first and have a fixed length).
    pub const SIG_CELL: &[u8] = b"nookly/cell/v1";
    pub const SIG_LOG: &[u8] = b"nookly/log/v1";
    pub const SIG_KEY_ACK: &[u8] = b"nookly/key-ack/v1";
    pub const SIG_WRAP: &[u8] = b"nookly/wrap-statement/v1";
    pub const SIG_SIGCHAIN: &[u8] = b"nookly/sigchain/v1";
    pub const SIG_SNAPSHOT_ACK: &[u8] = b"nookly/snapshot-ack/v1";
    pub const SIG_AWARENESS: &[u8] = b"nookly/awareness-msg/v1";
    pub const SIG_MAILBOX: &[u8] = b"nookly/mailbox-sender/v1";
    pub const SIG_YJS: &[u8] = b"nookly/yjs-update/v1";
    pub const SIG_SNAPSHOT: &[u8] = b"nookly/snapshot-cell/v1";
    pub const SIG_BLOB: &[u8] = b"nookly/blob-manifest/v1";
    pub const BLOB_CHUNK: &[u8] = b"nookly/blob-chunk/v1";
    pub const MAILBOX_AAD: &[u8] = b"nookly/mailbox-aad/v1";
    pub const MAILBOX_INFO: &[u8] = b"nookly/mailbox-info/v1";
}

/// `u16be(len) || part` for every part. Panics on a part over 65,535 bytes, which no
/// caller passes (names are at most 512 bytes).
pub fn frame(parts: &[&[u8]]) -> Vec<u8> {
    let mut out = Vec::with_capacity(parts.iter().map(|p| p.len() + 2).sum());
    for part in parts {
        let len = u16::try_from(part.len()).expect("frame part over 65535 bytes");
        out.extend_from_slice(&len.to_be_bytes());
        out.extend_from_slice(part);
    }
    out
}

/// A 32 byte secret key. Wiped on drop, never printed.
#[derive(Clone, Zeroize, ZeroizeOnDrop, PartialEq, Eq)]
pub struct SecretKey([u8; 32]);

impl SecretKey {
    pub fn from_bytes(bytes: [u8; 32]) -> SecretKey {
        SecretKey(bytes)
    }

    pub fn generate(rng: &mut impl CryptoRngCore) -> SecretKey {
        let mut bytes = [0u8; 32];
        rng.fill_bytes(&mut bytes);
        SecretKey(bytes)
    }

    pub fn as_bytes(&self) -> &[u8; 32] {
        &self.0
    }
}

impl std::fmt::Debug for SecretKey {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("SecretKey(..)")
    }
}

/// HKDF-SHA-256(salt empty, ikm, info) to 32 bytes.
pub fn hkdf32(ikm: &[u8], info: &[u8]) -> SecretKey {
    let mut out = [0u8; 32];
    Hkdf::<Sha256>::new(None, ikm)
        .expand(info, &mut out)
        .expect("32 bytes is a valid HKDF-SHA-256 length");
    SecretKey(out)
}

/// The first 16 bytes of HMAC-SHA-256(key, msg).
pub fn hmac16(key: &[u8], msg: &[u8]) -> Id16 {
    let mut mac = Hmac::<Sha256>::new_from_slice(key).expect("HMAC takes any key length");
    mac.update(msg);
    first16(&mac.finalize().into_bytes())
}

// ---- Space keys ---------------------------------------------------------------------------

/// `DK_e(kd)`: the key of one domain in one epoch, from the Space root key of that epoch.
pub fn domain_key(srk: &SecretKey, dataset: &Id16, epoch: u32, kd: &KeyDomain) -> SecretKey {
    hkdf32(
        srk.as_bytes(),
        &frame(&[
            labels::DOMAIN,
            dataset,
            &epoch.to_be_bytes(),
            &kd.to_bytes(),
        ]),
    )
}

/// `IK_e(item)`: the cell key of one item, from its domain key and its `scope_id`.
pub fn item_key(dk: &SecretKey, scope_id: &Id16) -> SecretKey {
    hkdf32(dk.as_bytes(), &frame(&[labels::ITEM, scope_id]))
}

/// The cell key of Space tables (cells without a `scope_id`).
pub fn space_cells_key(dk: &SecretKey) -> SecretKey {
    hkdf32(dk.as_bytes(), &frame(&[labels::SPACE_CELLS]))
}

/// `K_index`: stable across epochs, from the first Space root key. Members only.
pub fn index_key(srk0: &SecretKey, dataset: &Id16) -> SecretKey {
    hkdf32(srk0.as_bytes(), &frame(&[labels::INDEX, dataset]))
}

/// `K_idx_item`: the index key of one item, handed to guests in `item_index_keys`.
pub fn item_index_key(k_index: &SecretKey, scope_id: &Id16) -> SecretKey {
    hkdf32(k_index.as_bytes(), &frame(&[labels::INDEX_ITEM, scope_id]))
}

/// `scope_id` of an entity (FINDINGS 11), so the server never sees entity ids.
pub fn scope_id(k_index: &SecretKey, entity_id: &Id16) -> Id16 {
    hmac16(k_index.as_bytes(), &frame(&[labels::SCOPE, entity_id]))
}

fn pk_parts<'a>(
    label: &'a [u8],
    table: &'a str,
    count: &'a [u8; 2],
    pk: &'a [String],
) -> Vec<&'a [u8]> {
    let mut parts: Vec<&[u8]> = vec![label, table.as_bytes(), count];
    parts.extend(pk.iter().map(|p| p.as_bytes()));
    parts
}

/// `rid` of a row: `K_idx_item` for entity scoped tables, `K_index` for Space tables.
pub fn rid(index_key: &SecretKey, table: &str, pk: &[String]) -> Id16 {
    let count = u16::try_from(pk.len()).expect("few pk parts").to_be_bytes();
    hmac16(
        index_key.as_bytes(),
        &frame(&pk_parts(labels::RID, table, &count, pk)),
    )
}

/// `fid` of a field, under the same key as [`rid`].
pub fn fid(index_key: &SecretKey, table: &str, field: &str) -> Id16 {
    hmac16(
        index_key.as_bytes(),
        &frame(&[labels::FID, table.as_bytes(), field.as_bytes()]),
    )
}

/// `rid` of a Yjs update: `HMAC(K_idx_item, "yjs" | update_id)` (T19).
pub fn yjs_rid(index_key: &SecretKey, update_id: &Id16) -> Id16 {
    hmac16(index_key.as_bytes(), &frame(&[labels::YJS, update_id]))
}

/// `rid` of a snapshot.
pub fn snapshot_rid(index_key: &SecretKey, snapshot_id: &Id16) -> Id16 {
    hmac16(
        index_key.as_bytes(),
        &frame(&[labels::SNAPSHOT, snapshot_id]),
    )
}

/// Key check value of `SRK_epoch`, carried in the signed rotate entry.
pub fn kcv(srk: &SecretKey, dataset: &Id16, epoch: u32) -> Id16 {
    hmac16(
        srk.as_bytes(),
        &frame(&[labels::KCV, dataset, &epoch.to_be_bytes()]),
    )
}

/// Key check value of `DK_epoch(kd)`, one per guest grant in a rotate entry.
pub fn kcv_kd(dk: &SecretKey, dataset: &Id16, epoch: u32, kd: &KeyDomain) -> Id16 {
    hmac16(
        dk.as_bytes(),
        &frame(&[
            labels::KCV_KD,
            dataset,
            &epoch.to_be_bytes(),
            &kd.to_bytes(),
        ]),
    )
}

/// Key that seals device names (FINDINGS T15): `HKDF(ARK, "device-name")`. `manage` devices
/// hold the ARK and read every name; a `data` device never gets the ARK.
pub fn device_name_key(ark: &SecretKey) -> SecretKey {
    hkdf32(ark.as_bytes(), &frame(&[labels::DEVICE_NAME]))
}

/// Awareness key of an item in an epoch (presence, cursors). Never stored.
pub fn awareness_key(item_key: &SecretKey, epoch: u32) -> SecretKey {
    hkdf32(
        item_key.as_bytes(),
        &frame(&[labels::AWARENESS, &epoch.to_be_bytes()]),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn frame_prefixes_every_part() {
        assert_eq!(
            frame(&[b"ab", b"", b"c"]),
            [0, 2, b'a', b'b', 0, 0, 0, 1, b'c']
        );
        // Moving a byte between parts changes the frame.
        assert_ne!(frame(&[b"ab", b"c"]), frame(&[b"a", b"bc"]));
    }

    #[test]
    fn hkdf_matches_rfc_5869_case_3() {
        // RFC 5869 A.3: SHA-256, empty salt and info, 22 bytes of 0x0b, first 32 bytes of OKM.
        let okm = hkdf32(&[0x0b; 22], &[]);
        assert_eq!(
            crate::hex(okm.as_bytes()),
            "8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d"
        );
    }

    #[test]
    fn rid_depends_on_how_the_pk_is_split() {
        let k = SecretKey::from_bytes([1; 32]);
        let one = rid(&k, "t", &["a/b".into()]);
        let two = rid(&k, "t", &["a".into(), "b".into()]);
        assert_ne!(one, two);
        assert_ne!(rid(&k, "ta", &["b".into()]), rid(&k, "t", &["ab".into()]));
    }
}
