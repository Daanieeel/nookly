//! The receiver checks beyond the cell itself: clock (T2), revoked devices (T11), `self` rows
//! (T1), the pinned log (T4, T6, T18, T22) and the document ops (T19).

mod common;

use common::Fixture;
use nookly_crypto::cbor::Value;
use nookly_crypto::envelope::{
    aad_key, parse_envelope, seal_parts, Arrival, BlobPointer, DatasetKind, SnapshotBody,
    SnapshotState, YjsBody, MAX_SNAPSHOT_INLINE_LEN,
};
use nookly_crypto::log::{
    EpochLimits, LogEntry, LogOp, LogState, RemoveReason, Role, Rotation, GENESIS_PREV_HASH,
};
use nookly_crypto::{
    open_cell, seal_cell, CellBody, Class, Clock, Delivery, Id16, Op, OpenContext, OpenError,
    SecretKey,
};

fn open_at(
    fx: &Fixture,
    env: &[u8],
    now: u64,
    kind: DatasetKind,
) -> Result<nookly_crypto::OpenedCell, OpenError> {
    open_cell(
        env,
        &OpenContext {
            now_millis: now,
            dataset_kind: kind,
            ..fx.context(&fx.keys)
        },
    )
}

#[test]
fn a_clock_far_ahead_is_held_with_its_own_reason() {
    let fx = Fixture::new();
    let env = fx.seal(&fx.upsert(), "upsert");
    let at = fx.upsert().clock.millis;
    let hour = 3_600_000;
    // Inside the limit, in both kinds.
    assert!(open_at(&fx, &env, at - hour, DatasetKind::Shared).is_ok());
    assert!(open_at(&fx, &env, at - 23 * hour, DatasetKind::Personal).is_ok());
    // Shared: 1 hour. One millisecond over is held, time passing releases it.
    let held = open_at(&fx, &env, at - hour - 1, DatasetKind::Shared).unwrap_err();
    assert_eq!(held, OpenError::ClockAhead { ahead_ms: hour + 1 });
    assert_eq!(held.reason(), "clock");
    assert!(!held.needs_adoption());
    assert!(open_at(&fx, &env, at - hour - 1 + 2, DatasetKind::Shared).is_ok());
    // Personal: one day.
    assert_eq!(
        open_at(&fx, &env, at - 25 * hour, DatasetKind::Personal)
            .unwrap_err()
            .reason(),
        "clock"
    );
    // More than 24 hours ahead in a shared dataset stays held until an owner adopts it.
    let far = open_at(&fx, &env, at - 48 * hour, DatasetKind::Shared).unwrap_err();
    assert!(far.needs_adoption());
}

#[test]
fn a_revoked_device_is_void_from_the_cut_on_and_not_before() {
    let mut fx = Fixture::new();
    let old = fx.upsert();
    let mut late = fx.upsert();
    late.clock = fx.clock(old.clock.millis + 1_000, 0);
    let (old_env, late_env) = (fx.seal(&old, "old"), fx.seal(&late, "late"));
    fx.directory.revoke_from(&fx.device, late.clock);
    assert!(open_cell(&old_env, &fx.context(&fx.keys)).is_ok());
    let err = open_cell(&late_env, &fx.context(&fx.keys)).unwrap_err();
    assert_eq!(err, OpenError::Revoked);
    assert_eq!(err.reason(), "revoked");
    // The earlier cut stays when a later one arrives.
    fx.directory.revoke_from(
        &fx.device,
        Clock {
            millis: 0,
            counter: 0,
            device: fx.device,
        },
    );
    assert_eq!(
        open_cell(&old_env, &fx.context(&fx.keys)).unwrap_err(),
        OpenError::Revoked
    );
}

#[test]
fn a_self_row_is_the_authors_own() {
    let fx = Fixture::new();
    let ok = open_cell(&fx.seal(&fx.self_row(), "self"), &fx.context(&fx.keys)).unwrap();
    assert_eq!(ok.header.class, Class::SelfOwned);

    // Someone else's account as scope: pre-empting a profile row.
    let mut wrong_scope = fx.self_row();
    wrong_scope.scope_id = Some(fx.other_account);
    let err = open_cell(&fx.seal(&wrong_scope, "wrong-scope"), &fx.context(&fx.keys)).unwrap_err();
    assert_eq!(
        (err.clone(), err.reason()),
        (OpenError::SelfMismatch, "scope")
    );

    // Right scope, but the row is another account's.
    let mut wrong_pk = fx.self_row();
    common::row_mut(&mut wrong_pk).pk = vec![nookly_crypto::types::uuid_text(&fx.other_account)];
    let err = open_cell(&fx.seal(&wrong_pk, "wrong-pk"), &fx.context(&fx.keys)).unwrap_err();
    assert_eq!(err, OpenError::SelfMismatch);
}

#[test]
fn row_families_keep_self_comment_and_overlay_apart() {
    use nookly_crypto::types::RowFamily;
    for c in [Class::Content, Class::Structure, Class::Space, Class::Admin] {
        assert_eq!(c.family(), RowFamily::Shared);
    }
    let apart = [Class::Comment, Class::SelfOwned, Class::Overlay].map(Class::family);
    assert_eq!(
        apart,
        [RowFamily::Comment, RowFamily::SelfOwned, RowFamily::Overlay]
    );
}

/// Applies an entry as history: the fixture directory says which account a device belongs to.
fn apply(
    fx: &Fixture,
    state: &mut LogState,
    entry: &LogEntry,
) -> Result<(), nookly_crypto::log::LogError> {
    let accounts = |device: &Id16, _: u64| fx.directory.get(device).map(|d| d.account);
    state.apply(
        entry,
        &accounts,
        Delivery::Catchup {
            now_ms: u64::MAX / 2,
        },
    )
}

fn log_with(fx: &Fixture, limits: EpochLimits) -> (LogState, Vec<LogEntry>) {
    let create = LogEntry {
        dataset: fx.dataset,
        seq: 0,
        prev_hash: GENESIS_PREV_HASH,
        op: LogOp::Create {
            identity: [1; 32],
            limits,
        },
        // The owner is the other account, the cells under test are the editor's.
        subject: Some(fx.other_account),
        epoch: 0,
        role: None,
        signers: vec![fx.foreign_device],
        time: 1_765_000_000_000,
    };
    let add = LogEntry {
        seq: 1,
        prev_hash: create.hash(),
        op: LogOp::Add { identity: [2; 32] },
        subject: Some(fx.account),
        role: Some(Role::Editor),
        ..create.clone()
    };
    let rotate = LogEntry {
        seq: 2,
        prev_hash: add.hash(),
        op: LogOp::Rotate(Rotation {
            limits,
            from: 0,
            to: 1,
            kcv: [0; 16],
            members: vec![[1; 32], [2; 32]],
            grants: vec![],
        }),
        subject: None,
        role: None,
        epoch: 1,
        ..create.clone()
    };
    let mut state = LogState::new(fx.dataset);
    for e in [&create, &add, &rotate] {
        apply(fx, &mut state, e).unwrap();
    }
    (state, vec![create, add, rotate])
}

const LIMITS: EpochLimits = EpochLimits {
    cell_suite: 1,
    max_v: 1,
    rules_version: 1,
};

fn open_with_log(
    fx: &Fixture,
    env: &[u8],
    log: &LogState,
) -> Result<nookly_crypto::OpenedCell, OpenError> {
    open_cell(
        env,
        &OpenContext {
            log: Some(log),
            ..fx.context(&fx.keys)
        },
    )
}

#[test]
fn a_cell_names_a_log_entry_the_pinned_log_has() {
    let fx = Fixture::new();
    let (log, entries) = log_with(&fx, LIMITS);
    let mut draft = fx.upsert();
    (draft.log_seq, draft.log_hash) = (2, entries[2].log_hash());
    let ok = open_with_log(&fx, &fx.seal(&draft, "known"), &log).unwrap();
    assert_eq!(ok.log_ref, Some(nookly_crypto::log::LogRef::Known));

    // A hash the log does not have at that seq: fork.
    draft.log_hash = entries[1].log_hash();
    let err = open_with_log(&fx, &fx.seal(&draft, "fork"), &log).unwrap_err();
    assert_eq!((err.clone(), err.reason()), (OpenError::LogFork, "fork"));

    // A seq the log has not reached: the cell is fine, the caller pulls the log.
    draft.log_seq = 40;
    let ahead = open_with_log(&fx, &fx.seal(&draft, "ahead"), &log).unwrap();
    assert_eq!(ahead.log_ref, Some(nookly_crypto::log::LogRef::Ahead));
}

#[test]
fn the_log_is_the_version_authority() {
    let fx = Fixture::new();
    let (log, entries) = log_with(&fx, LIMITS);
    let mut draft = fx.upsert();
    (draft.log_seq, draft.log_hash) = (2, entries[2].log_hash());
    let good = fx.seal(&draft, "good");
    let env = parse_envelope(&good).unwrap();
    let key = fx
        .keys
        .cell_key(1, &draft.kd, draft.scope_id.as_ref())
        .unwrap();
    let pt = draft.content.to_plaintext();
    let with = |key_id: u64, value: u64, label: &[u8]| {
        let aad = common::edit_aad(&env.aad, key_id, Some(Value::Uint(value)));
        let nonce: [u8; 24] = common::bytes32(&String::from_utf8_lossy(label))[..24]
            .try_into()
            .unwrap();
        seal_parts(&aad, &key, &pt, nonce, &fx.signer)
    };
    // v = 2: the log allows only v 1, so a cell above it is hostile.
    let hostile = open_with_log(&fx, &with(aad_key::V, 2, b"v2"), &log).unwrap_err();
    assert_eq!(
        (hostile.clone(), hostile.reason()),
        (OpenError::AboveLogLimit, "scope")
    );
    // Without a log, or when the log allows it, the same cell is just unknown to this client.
    assert_eq!(
        open_cell(&with(aad_key::V, 2, b"v2"), &fx.context(&fx.keys)).unwrap_err(),
        OpenError::UnknownVersion
    );
    let (newer, _) = log_with(
        &fx,
        EpochLimits {
            cell_suite: 2,
            max_v: 2,
            rules_version: 1,
        },
    );
    let unknown = open_with_log(&fx, &with(aad_key::V, 2, b"v2"), &newer).unwrap_err();
    assert_eq!(
        (unknown.clone(), unknown.reason()),
        (OpenError::UnknownVersion, "unknown")
    );
    // The epoch's suite in the log (2) is not the suite of this cell (1).
    let mismatch = open_with_log(&fx, &good, &newer).unwrap_err();
    assert_eq!(
        (mismatch.clone(), mismatch.reason()),
        (OpenError::SuiteMismatch, "scope")
    );
}

#[test]
fn a_change_by_a_member_the_log_already_removed_needs_adoption() {
    let fx = Fixture::new();
    let (mut log, entries) = log_with(&fx, LIMITS);
    let remove = LogEntry {
        seq: 3,
        prev_hash: entries[2].hash(),
        op: LogOp::Remove {
            reason: RemoveReason::Removed,
            evidence: None,
        },
        subject: Some(fx.account),
        role: None,
        epoch: 1,
        ..entries[0].clone()
    };
    apply(&fx, &mut log, &remove).unwrap();
    let mut before = fx.upsert();
    (before.log_seq, before.log_hash) = (2, entries[2].log_hash());
    assert!(open_with_log(&fx, &fx.seal(&before, "before"), &log).is_ok());
    let mut after = fx.upsert();
    (after.log_seq, after.log_hash) = (3, remove.log_hash());
    let err = open_with_log(&fx, &fx.seal(&after, "after"), &log).unwrap_err();
    assert_eq!(
        (err.clone(), err.reason()),
        (OpenError::FromRemoved, "role")
    );
}

#[test]
fn yjs_updates_and_snapshots_are_cells_with_their_own_signature_domain() {
    let fx = Fixture::new();
    let mut yjs = fx.upsert();
    yjs.op = Op::YjsUpdate;
    yjs.base_clock = None;
    yjs.content = CellBody::Yjs(YjsBody {
        update_id: common::id16("update"),
        update: vec![1, 2, 3, 4],
    });
    let env = fx.seal(&yjs, "yjs");
    let opened = open_cell(&env, &fx.context(&fx.keys)).unwrap();
    assert_eq!(opened.content, yjs.content);
    let index = fx.keys.index_key_for(yjs.scope_id.as_ref()).unwrap();
    assert_eq!(
        opened.header.rid,
        nookly_crypto::kdf::yjs_rid(&index, &common::id16("update"))
    );
    assert_eq!(opened.header.fid, None);

    let mut snap = yjs.clone();
    snap.op = Op::Snapshot;
    snap.content = CellBody::Snapshot(SnapshotBody {
        snapshot_id: common::id16("snapshot"),
        state_vector: vec![9; 12],
        content_hash: common::bytes32("rows"),
        state: SnapshotState::Inline(vec![7; 300]),
    });
    let opened = open_cell(&fx.seal(&snap, "snapshot"), &fx.context(&fx.keys)).unwrap();
    assert_eq!(opened.content, snap.content);

    // The op is signed: turning the Yjs update into a snapshot or a row breaks the signature,
    // since each op has its own domain string.
    let parsed = parse_envelope(&env).unwrap();
    let aad = common::edit_aad(
        &parsed.aad,
        aad_key::OP,
        Some(Value::Uint(Op::Snapshot as u64)),
    );
    let swapped = common::reassemble(&aad, &parsed.nonce, &parsed.ct, &parsed.sig);
    assert_eq!(
        open_cell(&swapped, &fx.context(&fx.keys)).unwrap_err(),
        OpenError::BadSignature
    );
    // As a row op the header fails its shape before any signature check.
    let aad = common::edit_aad(
        &parsed.aad,
        aad_key::OP,
        Some(Value::Uint(Op::Upsert as u64)),
    );
    let swapped = common::reassemble(&aad, &parsed.nonce, &parsed.ct, &parsed.sig);
    assert!(open_cell(&swapped, &fx.context(&fx.keys)).is_err());

    // A document op without a scope, a body that does not fit the op, an oversized update.
    let mut no_scope = yjs.clone();
    no_scope.scope_id = None;
    assert!(seal_cell(&fx.keys, &no_scope, &fx.signer, &mut common::rng("x")).is_err());
    let mut wrong_body = yjs.clone();
    wrong_body.op = Op::Snapshot;
    assert!(seal_cell(&fx.keys, &wrong_body, &fx.signer, &mut common::rng("x")).is_err());
    let mut big = yjs.clone();
    big.content = CellBody::Yjs(YjsBody {
        update_id: [1; 16],
        update: vec![0; 512 * 1024 + 1],
    });
    assert!(seal_cell(&fx.keys, &big, &fx.signer, &mut common::rng("x")).is_err());
}

fn snapshot_draft(fx: &Fixture, state: SnapshotState) -> nookly_crypto::CellDraft {
    let mut draft = fx.upsert();
    draft.op = Op::Snapshot;
    draft.base_clock = None;
    draft.content = CellBody::Snapshot(SnapshotBody {
        snapshot_id: common::id16("snapshot"),
        state_vector: vec![9; 12],
        content_hash: common::bytes32("rows"),
        state,
    });
    draft
}

/// A validly signed snapshot cell with a hand made plaintext, as a hostile member sends it.
fn forged_snapshot(fx: &Fixture, key4: Option<Value>, label: &str) -> Vec<u8> {
    let draft = snapshot_draft(fx, SnapshotState::Inline(vec![]));
    let aad = parse_envelope(&fx.seal(&draft, "header")).unwrap().aad;
    let key = fx
        .keys
        .cell_key(draft.epoch, &draft.kd, draft.scope_id.as_ref())
        .unwrap();
    let mut pairs = vec![
        (
            Value::Uint(1),
            Value::Bytes(common::id16("snapshot").to_vec()),
        ),
        (Value::Uint(2), Value::Bytes(vec![9; 12])),
        (
            Value::Uint(3),
            Value::Bytes(common::bytes32("rows").to_vec()),
        ),
    ];
    if let Some(value) = key4 {
        pairs.push((Value::Uint(4), value));
    }
    // The pad a receiver recomputes, so only key 4 is wrong in the bad cases.
    let probe = [pairs.clone(), vec![(Value::Uint(5), Value::Bytes(vec![]))]].concat();
    let pad =
        nookly_crypto::envelope::pad_len(nookly_crypto::cbor::encode(&Value::Map(probe)).len());
    pairs.push((Value::Uint(5), Value::Bytes(vec![0; pad])));
    let nonce: [u8; 24] = common::bytes32(label)[..24].try_into().unwrap();
    seal_parts(
        &aad,
        &key,
        &nookly_crypto::cbor::encode(&Value::Map(pairs)),
        nonce,
        &fx.signer,
    )
}

fn pointer_value(id: Vec<u8>, key: Vec<u8>, size: Value, extra: bool) -> Value {
    let mut pairs = vec![
        (Value::Uint(5), Value::Bytes(id)),
        (Value::Uint(6), Value::Bytes(key)),
        (Value::Uint(7), size),
    ];
    if extra {
        pairs.push((Value::Uint(8), Value::Uint(1)));
    }
    Value::Map(pairs)
}

#[test]
fn a_snapshot_holds_its_state_inline_or_as_a_blob_pointer() {
    // E6: key 4 of the plaintext is exactly one of inline `state` (at most 512 KiB) or a pointer
    // `{5 blob_id, 6 blob_key, 7 size}` to a blob stream.
    let fx = Fixture::new();
    let ctx = fx.context(&fx.keys);
    let pointer = BlobPointer {
        blob_id: common::id16("state blob"),
        blob_key: SecretKey::from_bytes(common::bytes32("state blob key")),
        size: 9 * 1024 * 1024,
    };
    for (name, state) in [
        ("empty", SnapshotState::Inline(vec![])),
        ("inline", SnapshotState::Inline(vec![7; 1000])),
        (
            "largest inline",
            SnapshotState::Inline(vec![1; MAX_SNAPSHOT_INLINE_LEN]),
        ),
        ("pointer", SnapshotState::Blob(pointer.clone())),
    ] {
        let draft = snapshot_draft(&fx, state.clone());
        let opened = open_cell(&fx.seal(&draft, name), &ctx).expect(name);
        assert_eq!(opened.content, draft.content, "{name}");
    }
    assert_eq!(MAX_SNAPSHOT_INLINE_LEN, 512 * 1024);

    // One byte over the inline limit is refused when sealing and when opening: it must be a blob.
    let big = snapshot_draft(
        &fx,
        SnapshotState::Inline(vec![1; MAX_SNAPSHOT_INLINE_LEN + 1]),
    );
    assert!(seal_cell(&fx.keys, &big, &fx.signer, &mut common::rng("big")).is_err());
    let big_env = forged_snapshot(
        &fx,
        Some(Value::Bytes(vec![1; MAX_SNAPSHOT_INLINE_LEN + 1])),
        "big inline",
    );
    assert_eq!(open_cell(&big_env, &ctx).unwrap_err(), OpenError::TooLarge);

    // The pointer is a map of exactly three keys with the right lengths.
    let good = pointer_value(vec![3; 16], vec![4; 32], Value::Uint(10), false);
    assert!(open_cell(&forged_snapshot(&fx, Some(good), "good"), &ctx).is_ok());
    for (name, key4) in [
        ("neither", None),
        ("array", Some(Value::Array(vec![]))),
        ("text", Some(Value::Text("state".into()))),
        ("uint", Some(Value::Uint(1))),
        ("empty map", Some(Value::Map(vec![]))),
        (
            "short blob id",
            Some(pointer_value(
                vec![3; 15],
                vec![4; 32],
                Value::Uint(10),
                false,
            )),
        ),
        (
            "short blob key",
            Some(pointer_value(
                vec![3; 16],
                vec![4; 31],
                Value::Uint(10),
                false,
            )),
        ),
        (
            "size as bytes",
            Some(pointer_value(
                vec![3; 16],
                vec![4; 32],
                Value::Bytes(vec![1]),
                false,
            )),
        ),
        (
            "extra key",
            Some(pointer_value(
                vec![3; 16],
                vec![4; 32],
                Value::Uint(10),
                true,
            )),
        ),
    ] {
        assert_eq!(
            open_cell(&forged_snapshot(&fx, key4, name), &ctx).unwrap_err(),
            OpenError::BadPlaintext,
            "{name}"
        );
    }
}

#[test]
fn a_removed_signer_cannot_backdate_log_seq_past_the_removal() {
    // R2 (T6): the claimed `log_seq` is the writer's word. What counts is how the cell arrived.
    let fx = Fixture::new();
    let (mut log, entries) = log_with(&fx, LIMITS);
    let remove = LogEntry {
        seq: 3,
        prev_hash: entries[2].hash(),
        op: LogOp::Remove {
            reason: RemoveReason::Removed,
            evidence: None,
        },
        subject: Some(fx.account),
        role: None,
        epoch: 1,
        ..entries[0].clone()
    };
    apply(&fx, &mut log, &remove).unwrap();
    // The removed member claims it still saw entry 2.
    let mut backdated = fx.upsert();
    (backdated.log_seq, backdated.log_hash) = (2, entries[2].log_hash());
    let env = fx.seal(&backdated, "backdated");
    let open = |arrival: Arrival| {
        open_cell(
            &env,
            &OpenContext {
                log: Some(&log),
                arrival,
                ..fx.context(&fx.keys)
            },
        )
    };
    // Live, after the receiver pinned the removal: refused.
    let live = open(Arrival::Live).unwrap_err();
    assert_eq!(
        (live.clone(), live.reason()),
        (OpenError::FromRemoved, "role")
    );
    // History after the removal in server order: refused.
    assert_eq!(
        open(Arrival::History {
            after_removal: true
        })
        .unwrap_err(),
        OpenError::FromRemoved
    );
    // History before the removal in server order: a real change from before, it applies.
    assert!(open(Arrival::History {
        after_removal: false
    })
    .is_ok());
    // A claimed log_seq at or after the removal is refused in every arrival.
    let mut claims_after = fx.upsert();
    (claims_after.log_seq, claims_after.log_hash) = (3, remove.log_hash());
    let env = fx.seal(&claims_after, "claims-after");
    for arrival in [
        Arrival::Live,
        Arrival::History {
            after_removal: false,
        },
    ] {
        let result = open_cell(
            &env,
            &OpenContext {
                log: Some(&log),
                arrival,
                ..fx.context(&fx.keys)
            },
        );
        assert_eq!(result.unwrap_err(), OpenError::FromRemoved, "{arrival:?}");
    }
    // A member the log never removed is not touched by the arrival.
    let mut other = fx.upsert();
    (other.log_seq, other.log_hash) = (2, entries[2].log_hash());
    other.device_id = fx.foreign_device;
    other.clock = Clock {
        device: fx.foreign_device,
        ..other.clock
    };
    let env = seal_cell(
        &fx.keys,
        &other,
        &fx.foreign_signer,
        &mut common::rng("other"),
    )
    .unwrap();
    let result = open_cell(
        &env,
        &OpenContext {
            log: Some(&log),
            arrival: Arrival::Live,
            ..fx.context(&fx.keys)
        },
    );
    assert!(result.is_ok(), "{result:?}");
}
