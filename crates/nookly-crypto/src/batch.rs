//! Opening many cells in one call. The phone calls [`open_cells_framed`] through a C ABI in
//! batches of up to [`MAX_BATCH_CELLS`] (spike 1), so the bridge is crossed once per batch; the
//! FFI wrapper only copies bytes in and out.
//!
//! Nothing here panics on any input (the spike's lesson: a bad length crashed the app with a Rust
//! panic across FFI). Every length is checked against what is left, a broken frame is a
//! [`BatchError`] for the whole batch, a cell that fails is a status 1 record, and even a bug that
//! panics inside one cell is caught and reported as that cell's error (`unknown`, kept and
//! retried after an update) instead of unwinding into the caller.
//!
//! Input: `count` times `u32be(len) || envelope`. Output, one record per input in order:
//! `status u8 || u32be(len) || payload`, status 0 with the CBOR of the opened cell
//! ([`OpenedCell::to_cbor`]), status 1 with the CBOR map `{1: reason, 2: error name, 3: attributed 0 or 1}` (reason is `decrypt`, `scope`, `role`,
//! `unknown`, `clock`, `fork`, `revoked` or `key`; the name is the variant only, R3).

use std::cell::Cell;
use std::panic::{catch_unwind, AssertUnwindSafe};

use crate::cbor::{self, Value};
use crate::envelope::{
    open_cell_attributed, CellBody, OpenContext, OpenError, OpenResult, OpenedCell, SnapshotState,
};
use crate::fields;

pub const MAX_BATCH_CELLS: usize = 500;
/// Largest framed input (the push limit).
pub const MAX_BATCH_BYTES: usize = 8 << 20;

#[derive(Debug, Clone, Copy, PartialEq, Eq, thiserror::Error)]
pub enum BatchError {
    #[error("batch has more than 500 cells or 8 MiB")]
    TooLarge,
    #[error("framing is broken")]
    Framing,
}

/// Opens every envelope; one result per envelope, in order. One bad cell never stops the rest.
pub fn open_cells(envelopes: &[&[u8]], ctx: &OpenContext<'_>) -> Vec<OpenResult> {
    envelopes.iter().map(|env| open_guarded(env, ctx)).collect()
}

thread_local! {
    static OPENING_CELL: Cell<bool> = const { Cell::new(false) };
}

/// Marks this thread as inside [`open_guarded`]. Cleared on drop, also by a panic.
struct Opening(bool);

impl Opening {
    fn start() -> Self {
        Self(OPENING_CELL.replace(true))
    }
}

impl Drop for Opening {
    fn drop(&mut self) {
        OPENING_CELL.set(self.0);
    }
}

/// Whether a panic on this thread right now is one [`open_guarded`] catches. For a host whose
/// panic hook ends the process: it must let these through, or one bad cell closes the app on
/// every start (E2).
pub fn panic_is_caught() -> bool {
    OPENING_CELL.try_with(Cell::get).unwrap_or(false)
}

/// One cell with a panic caught: a bug becomes that cell's `Internal` error, unattributed.
pub fn open_guarded(envelope: &[u8], ctx: &OpenContext<'_>) -> OpenResult {
    let _opening = Opening::start();
    catch_unwind(AssertUnwindSafe(|| open_cell_attributed(envelope, ctx))).unwrap_or(OpenResult {
        result: Err(OpenError::Internal),
        attributed: false,
    })
}

/// Frames envelopes as [`open_cells_framed`] reads them.
pub fn frame_envelopes(envelopes: &[&[u8]]) -> Vec<u8> {
    let mut out = Vec::new();
    for env in envelopes {
        out.extend_from_slice(&u32::try_from(env.len()).unwrap_or(u32::MAX).to_be_bytes());
        out.extend_from_slice(env);
    }
    out
}

fn split(input: &[u8]) -> Result<Vec<&[u8]>, BatchError> {
    if input.len() > MAX_BATCH_BYTES {
        return Err(BatchError::TooLarge);
    }
    let mut out = Vec::new();
    let mut rest = input;
    while !rest.is_empty() {
        let (len, tail) = rest.split_at_checked(4).ok_or(BatchError::Framing)?;
        let len = u32::from_be_bytes(len.try_into().map_err(|_| BatchError::Framing)?) as usize;
        let (env, tail) = tail.split_at_checked(len).ok_or(BatchError::Framing)?;
        out.push(env);
        if out.len() > MAX_BATCH_CELLS {
            return Err(BatchError::TooLarge);
        }
        rest = tail;
    }
    Ok(out)
}

/// The byte in, byte out form of [`open_cells`] for the C ABI.
pub fn open_cells_framed(input: &[u8], ctx: &OpenContext<'_>) -> Result<Vec<u8>, BatchError> {
    let envelopes = split(input)?;
    let mut out = Vec::new();
    for opened in open_cells(&envelopes, ctx) {
        let (status, payload) = match opened.result {
            Ok(cell) => (0u8, cell.to_cbor()),
            Err(err) => (
                1u8,
                cbor::encode(&Value::Map(vec![
                    fields::text(1, err.reason()),
                    fields::text(2, err.name()),
                    fields::uint(3, u64::from(opened.attributed)),
                ])),
            ),
        };
        out.push(status);
        out.extend_from_slice(
            &u32::try_from(payload.len())
                .unwrap_or(u32::MAX)
                .to_be_bytes(),
        );
        out.extend(payload);
    }
    Ok(out)
}

impl OpenedCell {
    /// CBOR map of what the sync engine applies: `1 rid, 2 fid, 3 scope_id, 4 class, 5 op,
    /// 6 epoch, 7 kd, 8 clock, 9 base_clock (absent if none), 10 log_seq, 11 device_id,
    /// 12 signer_account, 13 ct_hash, 14 log_hash`. Ids and clocks are byte strings, class and
    /// op numbers. A row adds `15 table, 16 pk, 17 field and 18 value` (absent for a
    /// tombstone), a Yjs update `19 update_id, 20 update`, a snapshot `21 snapshot_id,
    /// 22 state_vector, 23 content_hash` and either `24 state` (inline) or `25 blob_id,
    /// 26 blob_key, 27 blob_size` (E6).
    pub fn to_cbor(&self) -> Vec<u8> {
        let h = &self.header;
        let empty: &[u8] = &[];
        let mut pairs = vec![
            fields::bytes(1, &h.rid),
            fields::bytes(2, h.fid.as_ref().map_or(empty, |f| f)),
            fields::bytes(3, h.scope_id.as_ref().map_or(empty, |s| s)),
            fields::uint(4, h.class as u64),
            fields::uint(5, h.op as u64),
            fields::uint(6, u64::from(h.epoch)),
            fields::bytes(7, &h.kd.to_bytes()),
            fields::bytes(8, &h.clock.to_bytes()),
            fields::uint(10, h.log_seq),
            fields::bytes(11, &h.device_id),
            fields::bytes(12, &self.signer_account),
            fields::bytes(13, &self.ct_hash),
            fields::bytes(14, &h.log_hash),
        ];
        if let Some(base) = &h.base_clock {
            pairs.push(fields::bytes(9, &base.to_bytes()));
        }
        match &self.content {
            CellBody::Row(c) => {
                pairs.push(fields::text(15, &c.table));
                pairs.push((
                    Value::Uint(16),
                    Value::Array(c.pk.iter().map(|p| Value::Text(p.clone())).collect()),
                ));
                if let (Some(field), Some(value)) = (&c.field, &c.value) {
                    pairs.push(fields::text(17, field));
                    pairs.push(fields::bytes(18, value));
                }
            }
            CellBody::Yjs(y) => {
                pairs.push(fields::bytes(19, &y.update_id));
                pairs.push(fields::bytes(20, &y.update));
            }
            CellBody::Snapshot(s) => {
                pairs.push(fields::bytes(21, &s.snapshot_id));
                pairs.push(fields::bytes(22, &s.state_vector));
                pairs.push(fields::bytes(23, &s.content_hash));
                match &s.state {
                    SnapshotState::Inline(state) => pairs.push(fields::bytes(24, state)),
                    SnapshotState::Blob(p) => {
                        pairs.push(fields::bytes(25, &p.blob_id));
                        pairs.push(fields::bytes(26, p.blob_key.as_bytes()));
                        pairs.push(fields::uint(27, p.size));
                    }
                }
            }
        }
        cbor::encode(&Value::Map(pairs))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn framing_round_trips_and_refuses_broken_input() {
        let a: &[u8] = b"abc";
        let b: &[u8] = b"";
        let framed = frame_envelopes(&[a, b]);
        assert_eq!(split(&framed).unwrap(), vec![a, b]);
        assert_eq!(split(&framed[..framed.len() - 5]), Err(BatchError::Framing));
        assert_eq!(split(&[0, 0, 0]), Err(BatchError::Framing));
        let many = frame_envelopes(&vec![a; MAX_BATCH_CELLS + 1]);
        assert_eq!(split(&many), Err(BatchError::TooLarge));
    }
}
