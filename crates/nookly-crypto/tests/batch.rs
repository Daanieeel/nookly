//! Batch open: round trip, per cell errors, and "never panics" on broken input (the spike's
//! lesson: a bad length in the batch crashed the app with a Rust panic across FFI).

mod common;

use common::Fixture;
use nookly_crypto::batch::{
    frame_envelopes, open_cells_framed, BatchError, MAX_BATCH_BYTES, MAX_BATCH_CELLS,
};
use nookly_crypto::cbor::{self, Value};
use rand_core::RngCore;

fn records(out: &[u8]) -> Vec<(u8, Value)> {
    let mut rest = out;
    let mut records = Vec::new();
    while !rest.is_empty() {
        let (status, tail) = rest.split_first().expect("status byte");
        let (len, tail) = tail.split_at(4);
        let len = u32::from_be_bytes(len.try_into().unwrap()) as usize;
        let (payload, tail) = tail.split_at(len);
        records.push((*status, cbor::decode(payload).expect("payload is CBOR")));
        rest = tail;
    }
    records
}

fn field(map: &Value, key: u64) -> Option<&Value> {
    let Value::Map(pairs) = map else {
        panic!("a map")
    };
    pairs
        .iter()
        .find(|(k, _)| *k == Value::Uint(key))
        .map(|(_, v)| v)
}

#[test]
fn a_batch_gives_one_record_per_cell_in_order() {
    let fx = Fixture::new();
    let good = fx.seal(&fx.upsert(), "upsert");
    let mut bad = good.clone();
    let last = bad.len() - 1;
    bad[last] ^= 1; // the signature
    let tombstone = fx.seal(&fx.tombstone(), "tombstone");
    let input = frame_envelopes(&[&good, &bad, &tombstone, b"garbage"]);
    let out = open_cells_framed(&input, &fx.context(&fx.keys)).unwrap();
    let records = records(&out);
    let statuses: Vec<u8> = records.iter().map(|(s, _)| *s).collect();
    assert_eq!(statuses, [0, 1, 0, 1]);
    assert_eq!(
        field(&records[0].1, 15),
        Some(&Value::Text("blocks".into()))
    );
    assert_eq!(
        field(&records[0].1, 18),
        Some(&Value::Bytes(br#""Buy milk and bread""#.to_vec()))
    );
    assert_eq!(
        field(&records[1].1, 1),
        Some(&Value::Text("decrypt".into()))
    );
    assert_eq!(field(&records[2].1, 18), None, "a tombstone has no value");
    assert_eq!(field(&records[3].1, 1), Some(&Value::Text("scope".into())));
}

#[test]
fn broken_framing_is_an_error_for_the_batch_not_a_panic() {
    let fx = Fixture::new();
    let ctx = fx.context(&fx.keys);
    let good = fx.seal(&fx.upsert(), "upsert");
    let framed = frame_envelopes(&[&good, &good]);
    assert!(open_cells_framed(&[], &ctx).unwrap().is_empty());
    // Every truncation of a valid two cell batch.
    for cut in 0..framed.len() {
        let result = open_cells_framed(&framed[..cut], &ctx);
        if cut == 0 || cut == 4 + good.len() {
            assert!(result.is_ok(), "{cut}");
        } else {
            assert_eq!(result, Err(BatchError::Framing), "{cut}");
        }
    }
    // A length that claims more than is there, in each size class.
    for len in [1u32, 0xff, 0x1_0000, 0x7fff_ffff, 0x8000_0000, u32::MAX] {
        let mut input = len.to_be_bytes().to_vec();
        input.extend_from_slice(&good);
        assert_eq!(
            open_cells_framed(&input, &ctx),
            Err(BatchError::Framing),
            "{len}"
        );
    }
    // Too many cells, too many bytes.
    let many = frame_envelopes(&vec![&good[..]; MAX_BATCH_CELLS + 1]);
    assert_eq!(open_cells_framed(&many, &ctx), Err(BatchError::TooLarge));
    assert_eq!(
        open_cells_framed(&vec![0; MAX_BATCH_BYTES + 1], &ctx),
        Err(BatchError::TooLarge)
    );
    // An empty envelope and a flood of empty ones are per cell errors.
    let empties = frame_envelopes(&vec![&[][..]; MAX_BATCH_CELLS]);
    let out = open_cells_framed(&empties, &ctx).unwrap();
    assert!(records(&out).iter().all(|(status, _)| *status == 1));
}

#[test]
fn random_and_mutated_input_never_panics() {
    let fx = Fixture::new();
    let ctx = fx.context(&fx.keys);
    let envelopes = [
        fx.seal(&fx.upsert(), "upsert"),
        fx.seal(&fx.tombstone(), "tombstone"),
        fx.seal(&fx.space_row(), "space-row"),
    ];
    let valid = frame_envelopes(&[&envelopes[0], &envelopes[1], &envelopes[2]]);
    let mut rng = common::rng("fuzz");
    let mut inputs: Vec<Vec<u8>> = Vec::new();
    // Pure noise of every small length.
    for len in 0..300 {
        let mut noise = vec![0u8; len];
        rng.fill_bytes(&mut noise);
        inputs.push(noise);
    }
    // A valid batch with one byte changed, every position, a few values.
    for at in 0..valid.len() {
        for value in [0x00, 0xff, 0x80] {
            let mut mutated = valid.clone();
            mutated[at] = value;
            inputs.push(mutated);
        }
    }
    // Envelopes alone with a byte flipped at random places, many times.
    for _ in 0..3000 {
        let mut env = envelopes[(rng.next_u32() % 3) as usize].clone();
        for _ in 0..1 + rng.next_u32() % 3 {
            let at = (rng.next_u32() as usize) % env.len();
            env[at] ^= 1 << (rng.next_u32() % 8);
        }
        inputs.push(frame_envelopes(&[&env]));
    }
    // Valid framing around every prefix of an envelope.
    for cut in 0..envelopes[0].len() {
        inputs.push(frame_envelopes(&[&envelopes[0][..cut]]));
    }
    let mut opened = 0;
    for input in &inputs {
        if let Ok(out) = open_cells_framed(input, &ctx) {
            opened += records(&out).len();
        }
    }
    assert!(
        opened > 1000,
        "the fuzz inputs reached the cell checks: {opened}"
    );
}

/// A role check that panics for one table: a stand in for a bug inside one cell's opening.
struct PanicsOnBlocks;

impl nookly_crypto::RoleCheck for PanicsOnBlocks {
    fn check(
        &self,
        _: &nookly_crypto::CellHeader,
        content: &nookly_crypto::CellContent,
        _: &nookly_crypto::Id16,
    ) -> Result<(), nookly_crypto::RoleViolation> {
        assert!(
            nookly_crypto::batch::panic_is_caught(),
            "a host's panic hook must know this panic is caught"
        );
        assert_ne!(content.table, "blocks", "a bug in the role check");
        Ok(())
    }
}

#[test]
fn a_panicking_cell_becomes_an_error_for_that_cell_only() {
    // E2: one cell that panics must not take the batch (or the app) down. The catch needs
    // unwinding: the desktop release profile no longer aborts on panic.
    let fx = Fixture::new();
    let blocks = fx.seal(&fx.upsert(), "upsert");
    let label = fx.seal(&fx.space_row(), "space-row");
    let ctx = nookly_crypto::OpenContext {
        roles: &PanicsOnBlocks,
        ..fx.context(&fx.keys)
    };
    let input = frame_envelopes(&[&label, &blocks, &label]);
    assert!(!nookly_crypto::batch::panic_is_caught());
    let out = open_cells_framed(&input, &ctx).unwrap();
    assert!(
        !nookly_crypto::batch::panic_is_caught(),
        "cleared after a cell that panicked"
    );
    let records = records(&out);
    let statuses: Vec<u8> = records.iter().map(|(s, _)| *s).collect();
    assert_eq!(statuses, [0, 1, 0]);
    let reason = |i: usize, key| field(&records[i].1, key).cloned();
    assert_eq!(reason(1, 1), Some(Value::Text("unknown".into())));
    assert_eq!(reason(1, 2), Some(Value::Text("Internal".into())));
    // Unknown whether the signature held: never blamed on an author.
    assert_eq!(reason(1, 3), Some(Value::Uint(0)));
}

#[test]
fn the_desktop_release_profile_unwinds_so_the_catch_works() {
    let manifest = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("../../apps/desktop/src-tauri/Cargo.toml");
    let text = std::fs::read_to_string(manifest).expect("the desktop manifest");
    assert!(
        !text
            .lines()
            .any(|l| l.replace(' ', "") == "panic=\"abort\""),
        "panic = \"abort\" would make one poison cell kill the app on every start"
    );
}
