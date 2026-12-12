//! Formats outside the cell (FINDINGS T19), each with its own signature domain string and
//! `v`, `suite` and `dataset` in the header or the associated data: blob streams, the signed
//! blob manifest, snapshot acknowledgements, awareness frames and mailbox entries.
//!
//! Yjs updates and snapshots are cells (ops 4 and 5 of [`crate::envelope`]).

use rand_core::CryptoRngCore;
use sha2::{Digest, Sha256};
use subtle::ConstantTimeEq;

use crate::cbor::{self, Value};
use crate::fields::{self, Fields};
use crate::kdf::{awareness_key, frame, labels, SecretKey};
use crate::keys::WrapKeyPair;
use crate::keys::{
    aead_open, aead_seal, signed_message, verify_signature, DeviceSigner, NONCE_LEN, TAG_LEN,
};
use crate::types::Id16;
use crate::wrap::{hpke_open, hpke_seal, WrapError};
use crate::{SUITE, VERSION};

// ---- Blob streams -------------------------------------------------------------------------

/// Default and largest blob chunk (1 MiB).
pub const BLOB_CHUNK_SIZE: u32 = 1 << 20;

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum BlobError {
    #[error("chunk size is zero or over 1 MiB")]
    ChunkSize,
    #[error("a chunk before the last one must be exactly chunk_size bytes")]
    ChunkLength,
    #[error("the stream already ended")]
    Finished,
    #[error("chunk does not open: wrong key, wrong position, reordered or changed")]
    Open,
    #[error("the stream ended without its final chunk")]
    Truncated,
    #[error("too many chunks")]
    TooMany,
}

/// The stream header: 16 random bytes that, with the chunk index and the final flag, make the
/// 24 byte XChaCha20 nonce of every chunk. Stored next to the blob.
pub type StreamHeader = [u8; 16];

struct StreamParams<'a> {
    dataset: &'a Id16,
    blob_id: &'a Id16,
    chunk_size: u32,
    header: &'a StreamHeader,
}

impl StreamParams<'_> {
    fn nonce(&self, index: u32, last: bool) -> [u8; NONCE_LEN] {
        let mut nonce = [0u8; NONCE_LEN];
        nonce[..16].copy_from_slice(self.header);
        nonce[16..20].copy_from_slice(&index.to_be_bytes());
        nonce[20] = u8::from(last);
        nonce
    }

    /// `dataset | blob_id | chunk_size` as the stream's header data, then the chunk's own
    /// position and flag.
    fn aad(&self, index: u32, last: bool) -> Vec<u8> {
        frame(&[
            labels::BLOB_CHUNK,
            self.dataset,
            self.blob_id,
            &self.chunk_size.to_be_bytes(),
            self.header,
            &index.to_be_bytes(),
            &[u8::from(last)],
        ])
    }
}

fn check_chunk_size(chunk_size: u32) -> Result<(), BlobError> {
    if chunk_size == 0 || chunk_size > BLOB_CHUNK_SIZE {
        return Err(BlobError::ChunkSize);
    }
    Ok(())
}

/// Encrypts a blob chunk by chunk. Every chunk but the last is exactly `chunk_size` bytes, the
/// last is 1 to `chunk_size` bytes; it is empty only for an empty blob (E1: one plaintext has
/// one valid stream).
///
/// The blob key is random per blob and kept in the encrypted row that references the blob. A
/// new upload, a re-upload or a re-encryption always takes a new blob key (and a new stream
/// header), so a nonce never repeats under one key.
pub struct BlobSealer {
    key: SecretKey,
    dataset: Id16,
    blob_id: Id16,
    chunk_size: u32,
    header: StreamHeader,
    index: u32,
    finished: bool,
}

impl BlobSealer {
    pub fn new(
        key: SecretKey,
        dataset: Id16,
        blob_id: Id16,
        chunk_size: u32,
        rng: &mut impl CryptoRngCore,
    ) -> Result<BlobSealer, BlobError> {
        check_chunk_size(chunk_size)?;
        let mut header = [0u8; 16];
        rng.fill_bytes(&mut header);
        Ok(BlobSealer {
            key,
            dataset,
            blob_id,
            chunk_size,
            header,
            index: 0,
            finished: false,
        })
    }

    pub fn header(&self) -> StreamHeader {
        self.header
    }

    pub fn seal_chunk(&mut self, plaintext: &[u8], last: bool) -> Result<Vec<u8>, BlobError> {
        if self.finished {
            return Err(BlobError::Finished);
        }
        let len = plaintext.len();
        // Canonical stream (E1): only an empty blob has an empty last chunk.
        if len > self.chunk_size as usize
            || (!last && len != self.chunk_size as usize)
            || (last && len == 0 && self.index > 0)
        {
            return Err(BlobError::ChunkLength);
        }
        let params = StreamParams {
            dataset: &self.dataset,
            blob_id: &self.blob_id,
            chunk_size: self.chunk_size,
            header: &self.header,
        };
        let ct = aead_seal(
            &self.key,
            &params.nonce(self.index, last),
            &params.aad(self.index, last),
            plaintext,
        );
        if last {
            self.finished = true;
        } else {
            self.index = self.index.checked_add(1).ok_or(BlobError::TooMany)?;
        }
        Ok(ct)
    }
}

/// Decrypts a blob chunk by chunk, in order. Reordering, dropping, repeating or cutting off
/// chunks fails: [`BlobOpener::finish`] fails unless the final chunk arrived. An empty final
/// chunk after other chunks is refused ([`BlobError::ChunkLength`], E1).
pub struct BlobOpener {
    key: SecretKey,
    dataset: Id16,
    blob_id: Id16,
    chunk_size: u32,
    header: StreamHeader,
    index: u32,
    finished: bool,
}

impl BlobOpener {
    pub fn new(
        key: SecretKey,
        dataset: Id16,
        blob_id: Id16,
        chunk_size: u32,
        header: StreamHeader,
    ) -> Result<BlobOpener, BlobError> {
        check_chunk_size(chunk_size)?;
        Ok(BlobOpener {
            key,
            dataset,
            blob_id,
            chunk_size,
            header,
            index: 0,
            finished: false,
        })
    }

    /// The plaintext and whether this was the final chunk.
    pub fn open_chunk(&mut self, ct: &[u8]) -> Result<(Vec<u8>, bool), BlobError> {
        if self.finished {
            return Err(BlobError::Finished);
        }
        if ct.len() < TAG_LEN || ct.len() > self.chunk_size as usize + TAG_LEN {
            return Err(BlobError::Open);
        }
        let params = StreamParams {
            dataset: &self.dataset,
            blob_id: &self.blob_id,
            chunk_size: self.chunk_size,
            header: &self.header,
        };
        for last in [false, true] {
            if let Some(pt) = aead_open(
                &self.key,
                &params.nonce(self.index, last),
                &params.aad(self.index, last),
                ct,
            ) {
                if (!last && pt.len() != self.chunk_size as usize)
                    || (last && pt.is_empty() && self.index > 0)
                {
                    return Err(BlobError::ChunkLength);
                }
                if last {
                    self.finished = true;
                } else {
                    self.index = self.index.checked_add(1).ok_or(BlobError::TooMany)?;
                }
                return Ok((pt, last));
            }
        }
        Err(BlobError::Open)
    }

    /// Fails with [`BlobError::Truncated`] unless the final chunk was opened.
    pub fn finish(self) -> Result<(), BlobError> {
        if self.finished {
            Ok(())
        } else {
            Err(BlobError::Truncated)
        }
    }
}

/// Encrypts a whole blob in memory into chunk ciphertexts, for small blobs and tests.
pub fn seal_blob(
    key: &SecretKey,
    dataset: &Id16,
    blob_id: &Id16,
    chunk_size: u32,
    data: &[u8],
    rng: &mut impl CryptoRngCore,
) -> Result<(StreamHeader, Vec<Vec<u8>>), BlobError> {
    let mut sealer = BlobSealer::new(key.clone(), *dataset, *blob_id, chunk_size, rng)?;
    let size = chunk_size as usize;
    let mut chunks = Vec::new();
    let mut rest = data;
    while rest.len() > size {
        let (head, tail) = rest.split_at(size);
        chunks.push(sealer.seal_chunk(head, false)?);
        rest = tail;
    }
    chunks.push(sealer.seal_chunk(rest, true)?);
    Ok((sealer.header(), chunks))
}

/// Opens every chunk of a blob and checks the stream ended.
pub fn open_blob(
    key: &SecretKey,
    dataset: &Id16,
    blob_id: &Id16,
    chunk_size: u32,
    header: StreamHeader,
    chunks: &[Vec<u8>],
) -> Result<Vec<u8>, BlobError> {
    let mut opener = BlobOpener::new(key.clone(), *dataset, *blob_id, chunk_size, header)?;
    let mut out = Vec::new();
    for chunk in chunks {
        out.extend(opener.open_chunk(chunk)?.0);
    }
    opener.finish()?;
    Ok(out)
}

/// What a device signs about an uploaded blob: the server and members can check that the
/// chunks they hold are the ones a device of the dataset uploaded.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct BlobManifest {
    pub dataset: Id16,
    pub blob_id: Id16,
    pub chunk_size: u32,
    /// Plaintext size.
    pub total_size: u64,
    pub header: StreamHeader,
    /// SHA-256 over every chunk ciphertext, in order.
    pub stream_hash: [u8; 32],
    pub device_id: Id16,
}

impl BlobManifest {
    /// `SHA-256` over the chunk ciphertexts.
    pub fn stream_hash_of(chunks: &[Vec<u8>]) -> [u8; 32] {
        let mut hash = Sha256::new();
        for chunk in chunks {
            hash.update(chunk);
        }
        hash.finalize().into()
    }

    fn body(&self) -> Vec<u8> {
        cbor::encode(&Value::Map(vec![
            fields::uint(1, VERSION),
            fields::uint(2, SUITE),
            fields::bytes(3, &self.dataset),
            fields::bytes(4, &self.blob_id),
            fields::uint(5, u64::from(self.chunk_size)),
            fields::uint(6, self.total_size),
            fields::bytes(7, &self.header),
            fields::bytes(8, &self.stream_hash),
            fields::bytes(9, &self.device_id),
        ]))
    }

    /// `[body, sig]` signed with `"nookly/blob-manifest/v1"`.
    pub fn sign(&self, signer: &DeviceSigner) -> Vec<u8> {
        sign_pair(labels::SIG_BLOB, self.body(), signer)
    }

    pub fn verify(signed: &[u8], device_public: &[u8; 32]) -> Option<BlobManifest> {
        let mut f = open_pair(labels::SIG_BLOB, signed, device_public)?;
        if f.uint(1)? != VERSION || f.uint(2)? != SUITE {
            return None;
        }
        let manifest = BlobManifest {
            dataset: f.fixed(3)?,
            blob_id: f.fixed(4)?,
            chunk_size: u32::try_from(f.uint(5)?).ok()?,
            total_size: f.uint(6)?,
            header: f.fixed(7)?,
            stream_hash: f.fixed(8)?,
            device_id: f.fixed(9)?,
        };
        f.finish()?;
        check_chunk_size(manifest.chunk_size).ok()?;
        Some(manifest)
    }
}

fn sign_pair(domain: &[u8], body: Vec<u8>, signer: &DeviceSigner) -> Vec<u8> {
    let sig = signer.sign(&signed_message(domain, &body, &[]));
    cbor::encode(&Value::Array(vec![
        Value::Bytes(body),
        Value::Bytes(sig.to_vec()),
    ]))
}

/// Checks the signature of a `[body, sig]` pair and returns the body's fields.
fn open_pair(domain: &[u8], signed: &[u8], public: &[u8; 32]) -> Option<Fields> {
    let (body, sig) = fields::signed_pair(signed)?;
    if !verify_signature(public, &signed_message(domain, &body, &[]), &sig) {
        return None;
    }
    Fields::decode(&body)
}

// ---- Snapshot acknowledgement -------------------------------------------------------------

/// A second device applied a snapshot and computed the same `content_hash` itself (FINDINGS
/// T19). Only then does the snapshot count.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct SnapshotAck {
    pub dataset: Id16,
    pub snapshot_id: Id16,
    pub content_hash: [u8; 32],
    pub device_id: Id16,
}

impl SnapshotAck {
    fn body(&self) -> Vec<u8> {
        cbor::encode(&Value::Map(vec![
            fields::uint(1, VERSION),
            fields::uint(2, SUITE),
            fields::bytes(3, &self.dataset),
            fields::bytes(4, &self.snapshot_id),
            fields::bytes(5, &self.content_hash),
            fields::bytes(6, &self.device_id),
        ]))
    }

    /// `[body, sig]` signed with `"nookly/snapshot-ack/v1"`.
    pub fn sign(&self, signer: &DeviceSigner) -> Vec<u8> {
        sign_pair(labels::SIG_SNAPSHOT_ACK, self.body(), signer)
    }

    pub fn verify(signed: &[u8], device_public: &[u8; 32]) -> Option<SnapshotAck> {
        let mut f = open_pair(labels::SIG_SNAPSHOT_ACK, signed, device_public)?;
        if f.uint(1)? != VERSION || f.uint(2)? != SUITE {
            return None;
        }
        let ack = SnapshotAck {
            dataset: f.fixed(3)?,
            snapshot_id: f.fixed(4)?,
            content_hash: f.fixed(5)?,
            device_id: f.fixed(6)?,
        };
        f.finish()?;
        Some(ack)
    }

    /// Whether this ack confirms `content_hash` of the snapshot it names, from another device
    /// than the one that wrote the snapshot.
    pub fn confirms(&self, snapshot_id: &Id16, content_hash: &[u8; 32], writer: &Id16) -> bool {
        self.snapshot_id == *snapshot_id
            && bool::from(self.content_hash.ct_eq(content_hash))
            && self.device_id != *writer
    }
}

// ---- Awareness ----------------------------------------------------------------------------

/// Largest awareness frame (FINDINGS limits).
pub const MAX_AWARENESS_LEN: usize = 2048;

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum AwarenessError {
    #[error("frame over 2 KiB")]
    TooLarge,
    #[error("frame is not well formed")]
    Malformed,
    #[error("unknown version or suite")]
    UnknownVersion,
    #[error("another dataset, document or epoch than expected")]
    Binding,
    #[error("signature does not verify")]
    Signature,
    #[error("counter did not grow: a replay or reorder")]
    Replay,
    #[error("does not decrypt")]
    Open,
}

/// The readable part of an awareness frame: enough to find the device key and the item key.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AwarenessHeader {
    pub dataset: Id16,
    pub scope_id: Id16,
    pub device_id: Id16,
    pub epoch: u32,
    pub counter: u64,
}

fn awareness_aad(h: &AwarenessHeader) -> Vec<u8> {
    frame(&[
        labels::AWARENESS,
        &h.dataset,
        &h.scope_id,
        &h.device_id,
        &h.epoch.to_be_bytes(),
        &h.counter.to_be_bytes(),
    ])
}

/// Seals presence or cursor data: AEAD under `HKDF(item_key, "awareness", epoch)` with
/// `dataset | scope | device_id | counter` as associated data, then signed with
/// `"nookly/awareness-msg/v1"`. `counter` grows per connection.
pub fn seal_awareness(
    item_key: &SecretKey,
    header: &AwarenessHeader,
    payload: &[u8],
    signer: &DeviceSigner,
    rng: &mut impl CryptoRngCore,
) -> Result<Vec<u8>, AwarenessError> {
    let key = awareness_key(item_key, header.epoch);
    let mut nonce = [0u8; NONCE_LEN];
    rng.fill_bytes(&mut nonce);
    let ct = aead_seal(&key, &nonce, &awareness_aad(header), payload);
    let body = cbor::encode(&Value::Map(vec![
        fields::uint(1, VERSION),
        fields::uint(2, SUITE),
        fields::bytes(3, &header.dataset),
        fields::bytes(4, &header.scope_id),
        fields::bytes(5, &header.device_id),
        fields::uint(6, u64::from(header.epoch)),
        fields::uint(7, header.counter),
        fields::bytes(8, &nonce),
        fields::bytes(9, &ct),
    ]));
    let out = sign_pair(labels::SIG_AWARENESS, body, signer);
    if out.len() > MAX_AWARENESS_LEN {
        return Err(AwarenessError::TooLarge);
    }
    Ok(out)
}

/// A frame split into header and sealed parts, nothing verified yet.
#[derive(Debug, Clone)]
pub struct ParsedAwareness {
    pub header: AwarenessHeader,
    body: Vec<u8>,
    sig: [u8; 64],
    nonce: [u8; NONCE_LEN],
    ct: Vec<u8>,
}

pub fn parse_awareness(frame_bytes: &[u8]) -> Result<ParsedAwareness, AwarenessError> {
    if frame_bytes.len() > MAX_AWARENESS_LEN {
        return Err(AwarenessError::TooLarge);
    }
    let (body, sig) = fields::signed_pair(frame_bytes).ok_or(AwarenessError::Malformed)?;
    let mut f = Fields::decode(&body).ok_or(AwarenessError::Malformed)?;
    if f.uint(1) != Some(VERSION) || f.uint(2) != Some(SUITE) {
        return Err(AwarenessError::UnknownVersion);
    }
    let parse = |f: &mut Fields| -> Option<(AwarenessHeader, [u8; NONCE_LEN], Vec<u8>)> {
        let header = AwarenessHeader {
            dataset: f.fixed(3)?,
            scope_id: f.fixed(4)?,
            device_id: f.fixed(5)?,
            epoch: u32::try_from(f.uint(6)?).ok()?,
            counter: f.uint(7)?,
        };
        Some((header, f.fixed(8)?, f.bytes(9)?))
    };
    let (header, nonce, ct) = parse(&mut f).ok_or(AwarenessError::Malformed)?;
    f.finish().ok_or(AwarenessError::Malformed)?;
    Ok(ParsedAwareness {
        header,
        body,
        sig,
        nonce,
        ct,
    })
}

impl ParsedAwareness {
    /// Verifies the signature with the sending device's key, enforces that `last_counter` grows
    /// (and stores the new one), and decrypts. The frame must be for the expected dataset and
    /// document.
    pub fn open(
        &self,
        item_key: &SecretKey,
        expected_dataset: &Id16,
        expected_scope: &Id16,
        device_public: &[u8; 32],
        last_counter: &mut Option<u64>,
    ) -> Result<Vec<u8>, AwarenessError> {
        let h = &self.header;
        if h.dataset != *expected_dataset || h.scope_id != *expected_scope {
            return Err(AwarenessError::Binding);
        }
        if !verify_signature(
            device_public,
            &signed_message(labels::SIG_AWARENESS, &self.body, &[]),
            &self.sig,
        ) {
            return Err(AwarenessError::Signature);
        }
        if last_counter.is_some_and(|last| h.counter <= last) {
            return Err(AwarenessError::Replay);
        }
        let key = awareness_key(item_key, h.epoch);
        let pt = aead_open(&key, &self.nonce, &awareness_aad(h), &self.ct)
            .ok_or(AwarenessError::Open)?;
        *last_counter = Some(h.counter);
        Ok(pt)
    }
}

// ---- Mailbox ------------------------------------------------------------------------------

/// Largest mailbox entry (FINDINGS limits).
pub const MAX_MAILBOX_LEN: usize = 4096;
/// An entry up to this size is pushed inline, a larger one only by id (FINDINGS 17).
pub const MAILBOX_INLINE_MAX: usize = 2048;

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum MailboxError {
    #[error("entry over 4 KiB")]
    TooLarge,
    #[error("entry is not well formed")]
    Malformed,
    #[error("does not open with this key and binding")]
    Open,
    #[error("sender is unknown")]
    UnknownSender,
    #[error("sender's signature does not verify")]
    Signature,
}

/// What the receiver gets out of an entry, after the sender's signature checked out.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MailboxMessage {
    pub sender_device: Id16,
    pub kind: u8,
    pub payload: Vec<u8>,
}

fn mailbox_info() -> Vec<u8> {
    frame(&[labels::MAILBOX_INFO])
}

fn mailbox_aad(dataset: &Id16, entry_id: &Id16, recipient_public: &[u8; 32]) -> Vec<u8> {
    frame(&[labels::MAILBOX_AAD, dataset, entry_id, recipient_public])
}

/// What the sender signs (FINDINGS T16): the recipient key, dataset, entry id, type and a hash
/// of the payload, so an entry never replays to another recipient, dataset or id.
fn mailbox_statement(
    recipient_public: &[u8; 32],
    dataset: &Id16,
    entry_id: &Id16,
    kind: u8,
    payload: &[u8],
) -> Vec<u8> {
    let digest: [u8; 32] = Sha256::digest(payload).into();
    frame(&[recipient_public, dataset, entry_id, &[kind], &digest])
}

/// HPKE seals `payload` to the recipient's notification key; the sealed plaintext carries the
/// sender device and its signature.
///
/// `kind` is data and not frozen with v1 (E8): the Collab Planner assigns the numbers with the
/// events list, and a receiver that does not know a kind shows "New activity in Nookly". `0` is
/// invalid ([`MailboxError::Malformed`]).
#[allow(clippy::too_many_arguments)]
pub fn seal_mailbox(
    recipient_public: &[u8; 32],
    dataset: &Id16,
    entry_id: &Id16,
    kind: u8,
    payload: &[u8],
    sender_device: &Id16,
    sender: &DeviceSigner,
    rng: &mut impl CryptoRngCore,
) -> Result<Vec<u8>, MailboxError> {
    if kind == 0 {
        return Err(MailboxError::Malformed);
    }
    seal_mailbox_unchecked(
        recipient_public,
        dataset,
        entry_id,
        kind,
        payload,
        sender_device,
        sender,
        rng,
    )
}

#[allow(clippy::too_many_arguments)]
fn seal_mailbox_unchecked(
    recipient_public: &[u8; 32],
    dataset: &Id16,
    entry_id: &Id16,
    kind: u8,
    payload: &[u8],
    sender_device: &Id16,
    sender: &DeviceSigner,
    rng: &mut impl CryptoRngCore,
) -> Result<Vec<u8>, MailboxError> {
    let statement = mailbox_statement(recipient_public, dataset, entry_id, kind, payload);
    let sig = sender.sign(&signed_message(labels::SIG_MAILBOX, &statement, &[]));
    let inner = cbor::encode(&Value::Map(vec![
        fields::bytes(1, sender_device),
        fields::uint(2, u64::from(kind)),
        fields::bytes(3, payload),
        fields::bytes(4, &sig),
    ]));
    let sealed = hpke_seal(
        recipient_public,
        &mailbox_info(),
        &mailbox_aad(dataset, entry_id, recipient_public),
        &inner,
        rng,
    )
    .map_err(|_| MailboxError::Open)?;
    if sealed.len() > MAX_MAILBOX_LEN {
        return Err(MailboxError::TooLarge);
    }
    Ok(sealed)
}

/// Opens an entry with the notification key pair and checks the sender's signature with the
/// key `sender_key` returns for the sender device (the pinned directory, FINDINGS T16).
pub fn open_mailbox(
    recipient: &WrapKeyPair,
    dataset: &Id16,
    entry_id: &Id16,
    sealed: &[u8],
    sender_key: impl Fn(&Id16) -> Option<[u8; 32]>,
) -> Result<MailboxMessage, MailboxError> {
    if sealed.len() > MAX_MAILBOX_LEN {
        return Err(MailboxError::TooLarge);
    }
    let recipient_public = recipient.public();
    let inner = hpke_open(
        recipient,
        &mailbox_info(),
        &mailbox_aad(dataset, entry_id, &recipient_public),
        sealed,
    )
    .map_err(|e: WrapError| {
        if e == WrapError::Length {
            MailboxError::Malformed
        } else {
            MailboxError::Open
        }
    })?;
    let mut f = Fields::decode(&inner).ok_or(MailboxError::Malformed)?;
    let parse = |f: &mut Fields| -> Option<(Id16, u8, Vec<u8>, [u8; 64])> {
        Some((
            f.fixed(1)?,
            u8::try_from(f.uint(2)?).ok()?,
            f.bytes(3)?,
            f.fixed(4)?,
        ))
    };
    let (sender_device, kind, payload, sig) = parse(&mut f).ok_or(MailboxError::Malformed)?;
    f.finish().ok_or(MailboxError::Malformed)?;
    if kind == 0 {
        return Err(MailboxError::Malformed);
    }
    let key = sender_key(&sender_device).ok_or(MailboxError::UnknownSender)?;
    let statement = mailbox_statement(&recipient_public, dataset, entry_id, kind, &payload);
    if !verify_signature(
        &key,
        &signed_message(labels::SIG_MAILBOX, &statement, &[]),
        &sig,
    ) {
        return Err(MailboxError::Signature);
    }
    Ok(MailboxMessage {
        sender_device,
        kind,
        payload,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand_core::OsRng;

    fn key() -> SecretKey {
        SecretKey::from_bytes([5; 32])
    }

    #[test]
    fn a_blob_round_trips_in_chunks() {
        let data: Vec<u8> = (0..1000u32).map(|i| i as u8).collect();
        for size in [1, 7, 100, 1000, 1001, 4096] {
            let (header, chunks) =
                seal_blob(&key(), &[1; 16], &[2; 16], size, &data, &mut OsRng).unwrap();
            assert_eq!(chunks.len(), data.len().div_ceil(size as usize).max(1));
            assert_eq!(
                open_blob(&key(), &[1; 16], &[2; 16], size, header, &chunks).unwrap(),
                data,
                "{size}"
            );
        }
        let (header, chunks) = seal_blob(&key(), &[1; 16], &[2; 16], 64, &[], &mut OsRng).unwrap();
        assert_eq!(chunks.len(), 1);
        assert_eq!(
            open_blob(&key(), &[1; 16], &[2; 16], 64, header, &chunks).unwrap(),
            Vec::<u8>::new()
        );
    }

    #[test]
    fn a_blob_stream_catches_reorder_truncation_and_foreign_streams() {
        let data = vec![9u8; 300];
        let (header, chunks) =
            seal_blob(&key(), &[1; 16], &[2; 16], 100, &data, &mut OsRng).unwrap();
        assert_eq!(chunks.len(), 3);
        let open = |chunks: &[Vec<u8>]| open_blob(&key(), &[1; 16], &[2; 16], 100, header, chunks);
        assert_eq!(
            open(&[chunks[1].clone(), chunks[0].clone(), chunks[2].clone()]),
            Err(BlobError::Open)
        );
        assert_eq!(open(&chunks[..2]), Err(BlobError::Truncated));
        assert_eq!(
            open(&[chunks[0].clone(), chunks[2].clone()]),
            Err(BlobError::Open)
        );
        assert_eq!(
            open(&[chunks[0].clone(), chunks[0].clone(), chunks[2].clone()]),
            Err(BlobError::Open)
        );
        // A data chunk of a longer blob cannot end this one: the final flag is bound.
        let mut with_extra = chunks.clone();
        with_extra.push(chunks[2].clone());
        assert_eq!(open(&with_extra), Err(BlobError::Finished));
        // Other dataset, blob id, chunk size, header or key.
        assert!(open_blob(&key(), &[9; 16], &[2; 16], 100, header, &chunks).is_err());
        assert!(open_blob(&key(), &[1; 16], &[9; 16], 100, header, &chunks).is_err());
        assert!(open_blob(&key(), &[1; 16], &[2; 16], 99, header, &chunks).is_err());
        assert!(open_blob(&key(), &[1; 16], &[2; 16], 100, [0; 16], &chunks).is_err());
        assert!(open_blob(
            &SecretKey::from_bytes([6; 32]),
            &[1; 16],
            &[2; 16],
            100,
            header,
            &chunks
        )
        .is_err());
        // One flipped bit, and a cut ciphertext.
        let mut flipped = chunks.clone();
        flipped[1][3] ^= 1;
        assert_eq!(open(&flipped), Err(BlobError::Open));
        let mut cut = chunks.clone();
        cut[2].pop();
        assert_eq!(open(&cut), Err(BlobError::Open));
        assert_eq!(open(&[vec![0; 5]]), Err(BlobError::Open));
    }

    #[test]
    fn the_sealer_enforces_the_chunk_rules() {
        let mut sealer = BlobSealer::new(key(), [1; 16], [2; 16], 4, &mut OsRng).unwrap();
        assert_eq!(
            sealer.seal_chunk(b"abc", false),
            Err(BlobError::ChunkLength)
        );
        assert_eq!(
            sealer.seal_chunk(b"abcde", true),
            Err(BlobError::ChunkLength)
        );
        sealer.seal_chunk(b"abcd", false).unwrap();
        // E1: an empty last chunk after other chunks would give one plaintext two valid streams.
        assert_eq!(sealer.seal_chunk(b"", true), Err(BlobError::ChunkLength));
        sealer.seal_chunk(b"ab", true).unwrap();
        assert_eq!(sealer.seal_chunk(b"x", true), Err(BlobError::Finished));
        // A full last chunk is the canonical end of a blob that is a multiple of the chunk size.
        let mut sealer = BlobSealer::new(key(), [1; 16], [2; 16], 4, &mut OsRng).unwrap();
        sealer.seal_chunk(b"abcd", false).unwrap();
        sealer.seal_chunk(b"abcd", true).unwrap();
        // An empty blob is one empty last chunk, nothing else.
        let mut sealer = BlobSealer::new(key(), [1; 16], [2; 16], 4, &mut OsRng).unwrap();
        sealer.seal_chunk(b"", true).unwrap();
        assert!(BlobSealer::new(key(), [1; 16], [2; 16], 0, &mut OsRng).is_err());
        assert!(BlobSealer::new(key(), [1; 16], [2; 16], BLOB_CHUNK_SIZE + 1, &mut OsRng).is_err());
    }

    /// Seals a chunk with no stream rules, as a hostile or buggy writer would.
    fn raw_chunk(
        header: &StreamHeader,
        chunk_size: u32,
        index: u32,
        last: bool,
        pt: &[u8],
    ) -> Vec<u8> {
        let params = StreamParams {
            dataset: &[1; 16],
            blob_id: &[2; 16],
            chunk_size,
            header,
        };
        aead_seal(
            &key(),
            &params.nonce(index, last),
            &params.aad(index, last),
            pt,
        )
    }

    #[test]
    fn the_opener_refuses_an_empty_last_chunk_after_other_chunks() {
        // E1: "abcd" as one full chunk then an empty last chunk is a second valid looking stream
        // for the plaintext "abcd" (the canonical one is a single full last chunk).
        let header = [7u8; 16];
        let chunks = [
            raw_chunk(&header, 4, 0, false, b"abcd"),
            raw_chunk(&header, 4, 1, true, b""),
        ];
        let mut opener = BlobOpener::new(key(), [1; 16], [2; 16], 4, header).unwrap();
        assert_eq!(
            opener.open_chunk(&chunks[0]).unwrap(),
            (b"abcd".to_vec(), false)
        );
        assert_eq!(opener.open_chunk(&chunks[1]), Err(BlobError::ChunkLength));
        assert_eq!(opener.finish(), Err(BlobError::Truncated));
        assert_eq!(
            open_blob(&key(), &[1; 16], &[2; 16], 4, header, &chunks),
            Err(BlobError::ChunkLength)
        );
        // The canonical streams of the same sizes open.
        let one = [raw_chunk(&header, 4, 0, true, b"abcd")];
        assert_eq!(
            open_blob(&key(), &[1; 16], &[2; 16], 4, header, &one).unwrap(),
            b"abcd"
        );
        let empty = [raw_chunk(&header, 4, 0, true, b"")];
        assert_eq!(
            open_blob(&key(), &[1; 16], &[2; 16], 4, header, &empty).unwrap(),
            Vec::<u8>::new()
        );
        // A blob that is an exact multiple of the chunk size ends with a full chunk.
        let (header, chunks) =
            seal_blob(&key(), &[1; 16], &[2; 16], 4, b"abcdefgh", &mut OsRng).unwrap();
        assert_eq!(chunks.len(), 2);
        assert_eq!(
            open_blob(&key(), &[1; 16], &[2; 16], 4, header, &chunks).unwrap(),
            b"abcdefgh"
        );
    }

    #[test]
    fn a_blob_manifest_is_signed_by_a_device() {
        let signer = DeviceSigner::generate(&mut OsRng);
        let (header, chunks) =
            seal_blob(&key(), &[1; 16], &[2; 16], 100, &[3; 250], &mut OsRng).unwrap();
        let manifest = BlobManifest {
            dataset: [1; 16],
            blob_id: [2; 16],
            chunk_size: 100,
            total_size: 250,
            header,
            stream_hash: BlobManifest::stream_hash_of(&chunks),
            device_id: [4; 16],
        };
        let signed = manifest.sign(&signer);
        assert_eq!(
            BlobManifest::verify(&signed, &signer.public()),
            Some(manifest)
        );
        let other = DeviceSigner::generate(&mut OsRng);
        assert_eq!(BlobManifest::verify(&signed, &other.public()), None);
        // The same bytes under another format's domain do not verify as a snapshot ack.
        assert_eq!(SnapshotAck::verify(&signed, &signer.public()), None);
    }

    #[test]
    fn a_snapshot_ack_counts_only_from_a_second_device_with_the_same_hash() {
        let signer = DeviceSigner::generate(&mut OsRng);
        let ack = SnapshotAck {
            dataset: [1; 16],
            snapshot_id: [2; 16],
            content_hash: [3; 32],
            device_id: [4; 16],
        };
        let signed = ack.sign(&signer);
        assert_eq!(
            SnapshotAck::verify(&signed, &signer.public()),
            Some(ack.clone())
        );
        assert!(ack.confirms(&[2; 16], &[3; 32], &[5; 16]));
        assert!(
            !ack.confirms(&[2; 16], &[9; 32], &[5; 16]),
            "other content hash"
        );
        assert!(
            !ack.confirms(&[2; 16], &[3; 32], &[4; 16]),
            "the writer cannot confirm itself"
        );
        assert!(
            !ack.confirms(&[9; 16], &[3; 32], &[5; 16]),
            "other snapshot"
        );
    }

    fn awareness_header(counter: u64) -> AwarenessHeader {
        AwarenessHeader {
            dataset: [1; 16],
            scope_id: [2; 16],
            device_id: [3; 16],
            epoch: 4,
            counter,
        }
    }

    #[test]
    fn awareness_frames_need_a_growing_counter_and_the_right_binding() {
        let signer = DeviceSigner::generate(&mut OsRng);
        let item = key();
        let f1 = seal_awareness(
            &item,
            &awareness_header(1),
            b"cursor at 12",
            &signer,
            &mut OsRng,
        )
        .unwrap();
        let f2 = seal_awareness(
            &item,
            &awareness_header(2),
            b"cursor at 14",
            &signer,
            &mut OsRng,
        )
        .unwrap();
        let mut last = None;
        let open = |frame: &[u8], last: &mut Option<u64>| {
            parse_awareness(frame)
                .unwrap()
                .open(&item, &[1; 16], &[2; 16], &signer.public(), last)
        };
        assert_eq!(open(&f1, &mut last).unwrap(), b"cursor at 12");
        assert_eq!(open(&f1, &mut last), Err(AwarenessError::Replay));
        assert_eq!(open(&f2, &mut last).unwrap(), b"cursor at 14");
        assert_eq!(open(&f1, &mut last), Err(AwarenessError::Replay));
        // Another document, dataset, device key or item key.
        let parsed = parse_awareness(&f2).unwrap();
        assert_eq!(
            parsed.open(&item, &[1; 16], &[9; 16], &signer.public(), &mut None),
            Err(AwarenessError::Binding)
        );
        assert_eq!(
            parsed.open(&item, &[9; 16], &[2; 16], &signer.public(), &mut None),
            Err(AwarenessError::Binding)
        );
        let other = DeviceSigner::generate(&mut OsRng);
        assert_eq!(
            parsed.open(&item, &[1; 16], &[2; 16], &other.public(), &mut None),
            Err(AwarenessError::Signature)
        );
        let wrong_key = SecretKey::from_bytes([8; 32]);
        assert_eq!(
            parsed.open(&wrong_key, &[1; 16], &[2; 16], &signer.public(), &mut None),
            Err(AwarenessError::Open)
        );
        // Over 2 KiB.
        let big = seal_awareness(&item, &awareness_header(3), &[0; 2048], &signer, &mut OsRng);
        assert_eq!(big, Err(AwarenessError::TooLarge));
        assert!(matches!(
            parse_awareness(&f2[..f2.len() - 3]),
            Err(AwarenessError::Malformed)
        ));
    }

    #[test]
    fn a_mailbox_kind_is_data_zero_is_invalid() {
        // E8: kinds are not frozen. Any non zero value seals and opens; the UI shows "New
        // activity in Nookly" for one it does not know. Zero is invalid.
        let recipient = WrapKeyPair::generate(&mut OsRng);
        let sender = DeviceSigner::generate(&mut OsRng);
        let known = |_: &Id16| Some(sender.public());
        for kind in [1u8, 77, 200, 255] {
            let sealed = seal_mailbox(
                &recipient.public(),
                &[1; 16],
                &[2; 16],
                kind,
                b"x",
                &[7; 16],
                &sender,
                &mut OsRng,
            )
            .unwrap();
            let message = open_mailbox(&recipient, &[1; 16], &[2; 16], &sealed, known).unwrap();
            assert_eq!(message.kind, kind);
        }
        let zero = seal_mailbox(
            &recipient.public(),
            &[1; 16],
            &[2; 16],
            0,
            b"x",
            &[7; 16],
            &sender,
            &mut OsRng,
        );
        assert_eq!(zero, Err(MailboxError::Malformed));
        // A validly signed entry of kind 0 from another writer is refused when opening.
        let sealed = seal_mailbox_unchecked(
            &recipient.public(),
            &[1; 16],
            &[2; 16],
            0,
            b"x",
            &[7; 16],
            &sender,
            &mut OsRng,
        )
        .unwrap();
        assert_eq!(
            open_mailbox(&recipient, &[1; 16], &[2; 16], &sealed, known),
            Err(MailboxError::Malformed)
        );
    }

    #[test]
    fn a_mailbox_entry_is_for_one_recipient_dataset_and_id() {
        let recipient = WrapKeyPair::generate(&mut OsRng);
        let sender = DeviceSigner::generate(&mut OsRng);
        let sender_id = [7; 16];
        let sealed = seal_mailbox(
            &recipient.public(),
            &[1; 16],
            &[2; 16],
            3,
            b"{\"item\":1}",
            &sender_id,
            &sender,
            &mut OsRng,
        )
        .unwrap();
        let known = |id: &Id16| (id == &sender_id).then(|| sender.public());
        let message = open_mailbox(&recipient, &[1; 16], &[2; 16], &sealed, known).unwrap();
        assert_eq!(
            message,
            MailboxMessage {
                sender_device: sender_id,
                kind: 3,
                payload: b"{\"item\":1}".to_vec()
            }
        );
        // Another dataset or entry id: the HPKE binding fails. Another recipient fails to open.
        assert_eq!(
            open_mailbox(&recipient, &[9; 16], &[2; 16], &sealed, known),
            Err(MailboxError::Open)
        );
        assert_eq!(
            open_mailbox(&recipient, &[1; 16], &[9; 16], &sealed, known),
            Err(MailboxError::Open)
        );
        let stranger = WrapKeyPair::generate(&mut OsRng);
        assert_eq!(
            open_mailbox(&stranger, &[1; 16], &[2; 16], &sealed, known),
            Err(MailboxError::Open)
        );
        // The sender must be pinned and must have signed: the server cannot make an entry up,
        // even though anyone can seal to the public key.
        assert_eq!(
            open_mailbox(&recipient, &[1; 16], &[2; 16], &sealed, |_| None),
            Err(MailboxError::UnknownSender)
        );
        let impostor = DeviceSigner::generate(&mut OsRng);
        let forged = seal_mailbox(
            &recipient.public(),
            &[1; 16],
            &[2; 16],
            3,
            b"x",
            &sender_id,
            &impostor,
            &mut OsRng,
        )
        .unwrap();
        assert_eq!(
            open_mailbox(&recipient, &[1; 16], &[2; 16], &forged, known),
            Err(MailboxError::Signature)
        );
        // Garbage and over 4 KiB.
        assert!(open_mailbox(&recipient, &[1; 16], &[2; 16], &[1, 2, 3], known).is_err());
        assert_eq!(
            open_mailbox(
                &recipient,
                &[1; 16],
                &[2; 16],
                &vec![0; MAX_MAILBOX_LEN + 1],
                known
            ),
            Err(MailboxError::TooLarge)
        );
        let huge = seal_mailbox(
            &recipient.public(),
            &[1; 16],
            &[2; 16],
            3,
            &[0; 5000],
            &sender_id,
            &sender,
            &mut OsRng,
        );
        assert_eq!(huge, Err(MailboxError::TooLarge));
    }
}
