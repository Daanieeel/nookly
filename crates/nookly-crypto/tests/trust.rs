//! What a failure may be blamed on (E3) and what a failure may say (R3).
//!
//! A reason decided from bytes nobody has signed (a header the server can edit) must never count
//! against an author. `open_cell_attributed` says so with `attributed`, true only after the
//! signature verified and the dataset matched. The text of a failure carries only the name of its
//! variant: no header value, table, field or primary key.

mod common;

use common::{Fixture, Receiver};
use nookly_crypto::batch::{frame_envelopes, open_cells_framed};
use nookly_crypto::cbor::{self, Value};
use nookly_crypto::envelope::{
    open_cell_attributed, parse_envelope, DatasetKind, MAX_ENVELOPE_LEN,
};
use nookly_crypto::{OpenContext, OpenError};

fn attributed(fx: &Fixture, env: &[u8]) -> (Result<(), OpenError>, bool) {
    let out = open_cell_attributed(env, &fx.context(&fx.keys));
    (out.result.map(|_| ()), out.attributed)
}

fn negative(fx: &Fixture, name: &str) -> Vec<u8> {
    fx.negative_cells()
        .into_iter()
        .find(|c| c.name == name)
        .unwrap_or_else(|| panic!("no negative cell {name}"))
        .envelope
}

fn with_bad_signature(env: &[u8]) -> Vec<u8> {
    let parsed = parse_envelope(env).unwrap();
    let mut sig = parsed.sig;
    sig[63] ^= 1;
    common::reassemble(&parsed.aad, &parsed.nonce, &parsed.ct, &sig)
}

#[test]
fn a_good_cell_is_attributed() {
    let fx = Fixture::new();
    let env = fx.seal(&fx.upsert(), "upsert");
    assert_eq!(attributed(&fx, &env), (Ok(()), true));
}

#[test]
fn reasons_after_the_signature_are_attributed() {
    let fx = Fixture::new();
    // A validly signed cell that is wrong in itself: the author did it.
    for (name, error) in [
        ("foreign-clock-device", OpenError::ForeignClock),
        ("wrong-kd", OpenError::Decrypt),
        ("swapped-rid", OpenError::RidMismatch),
        ("wrong-class", OpenError::Role),
        ("bad-padding-bytes", OpenError::BadPadding),
    ] {
        assert_eq!(
            attributed(&fx, &negative(&fx, name)),
            (Err(error), true),
            "{name}"
        );
    }
    // A revoked device and a clock too far ahead are also decided on a verified header.
    let env = fx.seal(&fx.upsert(), "upsert");
    let at = fx.upsert().clock.millis;
    let late = open_cell_attributed(
        &env,
        &OpenContext {
            now_millis: at - 3_600_001,
            dataset_kind: DatasetKind::Shared,
            ..fx.context(&fx.keys)
        },
    );
    assert!(matches!(late.result, Err(OpenError::ClockAhead { .. })));
    assert!(late.attributed);
}

#[test]
fn reasons_from_unsigned_data_are_not_attributed() {
    let fx = Fixture::new();
    for (name, error) in [
        ("wrong-dataset", OpenError::WrongDataset),
        ("unknown-signer", OpenError::UnknownSigner),
        ("legacy-signer", OpenError::LegacySigner),
        ("wrong-signature", OpenError::BadSignature),
        ("unknown-version", OpenError::UnknownVersion),
        ("unknown-class", OpenError::UnknownClass),
    ] {
        assert_eq!(
            attributed(&fx, &negative(&fx, name)),
            (Err(error), false),
            "{name}"
        );
    }
    let (result, attributed_) = attributed(&fx, &vec![0u8; MAX_ENVELOPE_LEN + 1]);
    assert_eq!((result, attributed_), (Err(OpenError::TooLarge), false));
    let (result, attributed_) = attributed(&fx, b"garbage");
    assert!(matches!(result, Err(OpenError::Malformed(_))));
    assert!(!attributed_);
}

#[test]
fn the_signature_is_checked_before_the_clock_device() {
    // E3: a server edits the clock device of an honest cell. It used to read as `scope`
    // (hostile, blamed on the author); now the signature fails first: `decrypt`, unattributed.
    let fx = Fixture::new();
    let edited = with_bad_signature(&negative(&fx, "foreign-clock-device"));
    assert_eq!(
        attributed(&fx, &edited),
        (Err(OpenError::BadSignature), false)
    );
    // The same cell with its own signature: the author really named a foreign device.
    assert_eq!(
        attributed(&fx, &negative(&fx, "foreign-clock-device")),
        (Err(OpenError::ForeignClock), true)
    );
}

#[test]
fn unknown_signer_stays_before_the_signature_and_parks() {
    let fx = Fixture::new();
    let env = negative(&fx, "unknown-signer");
    let out = open_cell_attributed(&env, &fx.context(&fx.keys));
    let err = out.result.unwrap_err();
    assert_eq!((err.reason(), out.attributed), ("key", false));
    // Also with a broken signature: nothing to verify with yet, so it parks.
    let err = open_cell_attributed(&with_bad_signature(&env), &fx.context(&fx.keys))
        .result
        .unwrap_err();
    assert_eq!(err, OpenError::UnknownSigner);
}

fn records(out: &[u8]) -> Vec<(u8, Value)> {
    let mut rest = out;
    let mut records = Vec::new();
    while !rest.is_empty() {
        let (status, tail) = rest.split_first().unwrap();
        let (len, tail) = tail.split_at(4);
        let len = u32::from_be_bytes(len.try_into().unwrap()) as usize;
        let (payload, tail) = tail.split_at(len);
        records.push((*status, cbor::decode(payload).unwrap()));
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
fn a_batch_reports_attribution_per_failed_cell() {
    let fx = Fixture::new();
    let good = fx.seal(&fx.upsert(), "upsert");
    let signed_wrong = negative(&fx, "wrong-kd");
    let unsigned_wrong = negative(&fx, "wrong-dataset");
    let input = frame_envelopes(&[&good, &signed_wrong, &unsigned_wrong]);
    let out = open_cells_framed(&input, &fx.context(&fx.keys)).unwrap();
    let records = records(&out);
    assert_eq!(records[0].0, 0);
    assert_eq!(field(&records[1].1, 3), Some(&Value::Uint(1)));
    assert_eq!(field(&records[2].1, 3), Some(&Value::Uint(0)));
}

/// Words a log line may carry: the variant name and nothing else.
fn is_a_variant_name(text: &str) -> bool {
    !text.is_empty() && text.chars().all(|c| c.is_ascii_alphabetic())
}

#[test]
fn failure_text_names_the_variant_and_nothing_from_the_cell() {
    // R3: the fixture's table, field and primary key must not show up in any failure text.
    let fx = Fixture::new();
    let row = common::row(&fx.upsert()).clone();
    let secrets: Vec<String> = [row.table.clone(), row.pk[0].clone()]
        .into_iter()
        .chain(row.field.clone())
        .collect();

    let mut envelopes: Vec<Vec<u8>> = fx
        .negative_cells()
        .into_iter()
        .filter(|c| c.receiver == Receiver::Member)
        .map(|c| c.envelope)
        .collect();
    envelopes.push(b"garbage".to_vec());
    envelopes.push(vec![0; MAX_ENVELOPE_LEN + 1]);
    let refs: Vec<&[u8]> = envelopes.iter().map(Vec::as_slice).collect();
    let out = open_cells_framed(&frame_envelopes(&refs), &fx.context(&fx.keys)).unwrap();
    let mut seen = 0;
    for (status, payload) in records(&out) {
        if status == 0 {
            continue;
        }
        let Some(Value::Text(reason)) = field(&payload, 1) else {
            panic!("a reason")
        };
        let Some(Value::Text(text)) = field(&payload, 2) else {
            panic!("a text")
        };
        assert!(is_a_variant_name(reason), "{reason}");
        assert!(is_a_variant_name(text), "{text}");
        for secret in &secrets {
            assert!(!text.contains(secret.as_str()), "{text} leaks {secret}");
        }
        seen += 1;
    }
    assert!(seen > 20, "{seen} failures checked");

    // The numbers of a failure are not in its text either, in Debug or in the batch output.
    let held = OpenError::ClockAhead {
        ahead_ms: 7_654_321,
    };
    assert_eq!(format!("{held:?}"), "ClockAhead");
    assert_eq!(held.name(), "ClockAhead");
    assert!(!held.to_string().contains("7654321"));
    let malformed = OpenError::Malformed("rid");
    assert_eq!(format!("{malformed:?}"), "Malformed");
    assert_eq!(malformed.name(), "Malformed");
}

#[test]
fn a_clock_far_ahead_reports_only_its_name_in_a_batch() {
    let fx = Fixture::new();
    let env = fx.seal(&fx.upsert(), "upsert");
    let ctx = OpenContext {
        now_millis: fx.upsert().clock.millis - 5 * 3_600_000,
        ..fx.context(&fx.keys)
    };
    let out = open_cells_framed(&frame_envelopes(&[&env]), &ctx).unwrap();
    let records = records(&out);
    assert_eq!(field(&records[0].1, 1), Some(&Value::Text("clock".into())));
    assert_eq!(
        field(&records[0].1, 2),
        Some(&Value::Text("ClockAhead".into()))
    );
}
