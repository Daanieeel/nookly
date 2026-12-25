//! The test vector generator. Fixed seeds, no randomness: every secret and every nonce comes
//! from a label (`common::bytes32`, `common::rng`). The result is
//! `packages/shared/src/generated/crypto-vectors.json`, which TypeScript and the phone verify
//! against. A test fails when the committed file differs from the generator's output;
//! `NOOKLY_UPDATE_VECTORS=1 cargo test --test vectors` rewrites it after a deliberate format change.

mod common;

use std::path::PathBuf;

use common::{bytes32, id16, rng, row_mut, CellCase, Fixture, Receiver};
use nookly_crypto::batch::{frame_envelopes, open_cells_framed};
use nookly_crypto::cbor::{self, Value};
use nookly_crypto::envelope::{
    aad_key, pad_len, parse_envelope, seal_parts, DatasetKind, SnapshotBody, SnapshotState, YjsBody,
};
use nookly_crypto::formats::*;
use nookly_crypto::kdf::{self, SecretKey};
use nookly_crypto::keys::{
    open_chain_row, open_with_ark, seal_chain_row, seal_with_ark, ArkBox, DeviceSigner, WrapKeyPair,
};
use nookly_crypto::log::{
    EpochLimits, Grant, KeyAck, LogEntry, LogOp, LogState, RemoveReason, Role, Rotation,
    SigchainView, GENESIS_PREV_HASH, KNOWN_RULES,
};
use nookly_crypto::pairing::{pairing_code, pairing_commitment, seal_device_name};
use nookly_crypto::recovery::{open_ark_with_recovery, seal_ark_for_recovery};
use nookly_crypto::sigchain::{
    ChainOp, ChainSigner, ChainState, DeviceCert, DeviceScope, Platform, SigchainEntry,
    GENESIS_PREV_HASH as CHAIN_GENESIS,
};
use nookly_crypto::wrap::{
    kcv_ark, open_authenticated_wrap, seal_authenticated_wrap, unwrap_secret, wrap_secret,
    WrapContext, WrapPurpose,
};
use nookly_crypto::{
    hex, open_cell, CellBody, Clock, Delivery, Directory, Id16, KeyDomain, KeyRing, Op,
    OpenContext, OpenError, RecoveryKey,
};
use serde_json::{json, Map, Value as Json};

fn h(bytes: &[u8]) -> String {
    hex(bytes)
}

fn file() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../../packages/shared/src/generated/crypto-vectors.json")
}

fn error_name<E: std::fmt::Debug>(err: &E) -> String {
    let text = format!("{err:?}");
    text.split(['(', ' ', '{'])
        .next()
        .unwrap_or_default()
        .to_owned()
}

// ---- Cells --------------------------------------------------------------------------------

/// What a receiver holds besides keys: time, dataset kind, a revoked device, a pinned log.
struct Ctx {
    name: &'static str,
    description: &'static str,
    now_millis: u64,
    kind: DatasetKind,
    revoked: Option<(Id16, Clock)>,
    log: Option<(LogState, Vec<LogEntry>)>,
}

impl Ctx {
    fn json(&self, fx: &Fixture) -> Json {
        let log = self.log.as_ref().map(|(_, entries)| {
            entries
                .iter()
                .map(|e| h(&e.sign(&[&fx.foreign_signer]).unwrap()))
                .collect::<Vec<_>>()
        });
        json!({
            "name": self.name,
            "description": self.description,
            "now_millis": self.now_millis,
            "dataset_kind": match self.kind { DatasetKind::Shared => "shared", DatasetKind::Personal => "personal" },
            "revoked": self.revoked.map(|(d, cut)| json!({"device": h(&d), "cut": h(&cut.to_bytes())})),
            "log_entries": log,
        })
    }
}

const LIMITS: EpochLimits = EpochLimits {
    cell_suite: 1,
    max_v: 1,
    rules_version: 1,
};

/// The identities of the fixture log's two members, sorted (a rotate lists exactly these).
fn both_identities() -> Vec<[u8; 32]> {
    let mut all = vec![bytes32("owner identity"), bytes32("editor identity")];
    all.sort();
    all
}

/// Applies an entry as history: the fixture directory says which account a device belongs to.
fn apply_log(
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

fn fixture_log(fx: &Fixture, limits: EpochLimits) -> (LogState, Vec<LogEntry>) {
    let create = LogEntry {
        dataset: fx.dataset,
        seq: 0,
        prev_hash: GENESIS_PREV_HASH,
        op: LogOp::Create {
            identity: bytes32("owner identity"),
            limits,
        },
        // The owner is the other account (its device signs the log); the cells under test
        // belong to the editor, `fx.account`.
        subject: Some(fx.other_account),
        epoch: 0,
        role: None,
        signers: vec![fx.foreign_device],
        time: 1_764_999_000_000,
    };
    let add = LogEntry {
        seq: 1,
        prev_hash: create.hash(),
        op: LogOp::Add {
            identity: bytes32("editor identity"),
        },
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
            kcv: kdf::kcv(&fx.srk1, &fx.dataset, 1),
            members: vec![],
            grants: vec![],
        }),
        subject: None,
        role: None,
        epoch: 1,
        ..create.clone()
    };
    let rotate = LogEntry {
        op: LogOp::Rotate(Rotation {
            limits,
            from: 0,
            to: 1,
            kcv: kdf::kcv(&fx.srk1, &fx.dataset, 1),
            members: both_identities(),
            grants: vec![],
        }),
        ..rotate
    };
    let mut state = LogState::new(fx.dataset);
    for e in [&create, &add, &rotate] {
        apply_log(fx, &mut state, e).unwrap();
    }
    (state, vec![create, add, rotate])
}

fn open_in(
    fx: &Fixture,
    ctx: &Ctx,
    receiver: Receiver,
    envelope: &[u8],
) -> Result<nookly_crypto::OpenedCell, OpenError> {
    let guest = fx.guest_keys();
    let keys: &KeyRing = match receiver {
        Receiver::Member => &fx.keys,
        Receiver::Guest => &guest,
    };
    let mut directory: Directory = fx.directory.clone();
    if let Some((device, cut)) = ctx.revoked {
        directory.revoke_from(&device, cut);
    }
    open_cell(
        envelope,
        &OpenContext {
            keys,
            directory: &directory,
            roles: &common::FixtureRoles,
            now_millis: ctx.now_millis,
            dataset_kind: ctx.kind,
            log: ctx.log.as_ref().map(|(s, _)| s),
            arrival: nookly_crypto::Arrival::History {
                after_removal: false,
            },
        },
    )
}

struct Vector {
    name: String,
    description: String,
    ctx: &'static str,
    receiver: Receiver,
    envelope: Vec<u8>,
}

fn cell_json(fx: &Fixture, contexts: &[Ctx], v: &Vector) -> Json {
    let ctx = contexts.iter().find(|c| c.name == v.ctx).expect("context");
    let result = open_in(fx, ctx, v.receiver, &v.envelope);
    let mut out = Map::new();
    out.insert("name".into(), json!(v.name));
    out.insert("description".into(), json!(v.description));
    out.insert("context".into(), json!(v.ctx));
    out.insert("receiver".into(), json!(v.receiver.name()));
    out.insert("envelope".into(), json!(h(&v.envelope)));
    match result {
        Ok(opened) => {
            out.insert("ok".into(), json!(true));
            out.insert("opened".into(), json!(h(&opened.to_cbor())));
        }
        Err(err) => {
            out.insert("ok".into(), json!(false));
            out.insert("error".into(), json!(error_name(&err)));
            out.insert("reason".into(), json!(err.reason()));
        }
    }
    Json::Object(out)
}

fn from_case(case: &CellCase) -> Vector {
    Vector {
        name: case.name.to_owned(),
        description: case.description.to_owned(),
        ctx: "shared",
        receiver: case.receiver,
        envelope: case.envelope.clone(),
    }
}

fn cells(fx: &Fixture) -> Json {
    let at = fx.upsert().clock.millis;
    let hour = 3_600_000;
    let (log, entries) = fixture_log(fx, LIMITS);
    let (newer_log, newer_entries) = fixture_log(
        fx,
        EpochLimits {
            cell_suite: 2,
            max_v: 2,
            rules_version: 1,
        },
    );
    let contexts = vec![
        Ctx {
            name: "shared",
            description: "a shared dataset, a minute after the cells, no log",
            now_millis: Fixture::NOW,
            kind: DatasetKind::Shared,
            revoked: None,
            log: None,
        },
        Ctx {
            name: "shared-1h-early",
            description: "the receiver's time is 1 hour and 1 ms before the cell's clock",
            now_millis: at - hour - 1,
            kind: DatasetKind::Shared,
            revoked: None,
            log: None,
        },
        Ctx {
            name: "shared-1h-early-edge",
            description: "the receiver's time is exactly 1 hour before the cell's clock",
            now_millis: at - hour,
            kind: DatasetKind::Shared,
            revoked: None,
            log: None,
        },
        Ctx {
            name: "shared-2d-early",
            description: "the receiver's time is 48 hours before the cell's clock",
            now_millis: at - 48 * hour,
            kind: DatasetKind::Shared,
            revoked: None,
            log: None,
        },
        Ctx {
            name: "personal-23h-early",
            description: "a personal dataset, 23 hours before the cell's clock",
            now_millis: at - 23 * hour,
            kind: DatasetKind::Personal,
            revoked: None,
            log: None,
        },
        Ctx {
            name: "personal-25h-early",
            description: "a personal dataset, 25 hours before the cell's clock",
            now_millis: at - 25 * hour,
            kind: DatasetKind::Personal,
            revoked: None,
            log: None,
        },
        Ctx {
            name: "device-revoked",
            description: "the signing device is revoked with a cut at the upsert's clock",
            now_millis: Fixture::NOW,
            kind: DatasetKind::Shared,
            revoked: Some((fx.device, fx.upsert().clock)),
            log: None,
        },
        Ctx {
            name: "log",
            description: "the pinned log: create, add, rotate to epoch 1, limits v1 suite 1",
            now_millis: Fixture::NOW,
            kind: DatasetKind::Shared,
            revoked: None,
            log: Some((log, entries.clone())),
        },
        Ctx {
            name: "log-newer-limits",
            description: "the pinned log allows v2 and suite 2 from epoch 0",
            now_millis: Fixture::NOW,
            kind: DatasetKind::Shared,
            revoked: None,
            log: Some((newer_log, newer_entries)),
        },
    ];
    let mut positive: Vec<Vector> = fx.positive_cells().iter().map(from_case).collect();
    let mut negative: Vec<Vector> = fx.negative_cells().iter().map(from_case).collect();
    // `legacy-clock-device` opens: it moves to the positive list.
    let (ok, bad): (Vec<_>, Vec<_>) = negative
        .drain(..)
        .partition(|v| open_in(fx, &contexts[0], v.receiver, &v.envelope).is_ok());
    positive.extend(ok);
    negative = bad;

    let upsert = fx.seal(&fx.upsert(), "upsert");
    let make = |name: &str, description: &str, ctx: &'static str, envelope: Vec<u8>| Vector {
        name: name.into(),
        description: description.into(),
        ctx,
        receiver: Receiver::Member,
        envelope,
    };
    let mut cases = vec![];
    cases.push(make(
        "clock-1h-edge",
        "the clock is exactly 1 hour ahead: held only above it",
        "shared-1h-early-edge",
        upsert.clone(),
    ));
    cases.push(make(
        "personal-clock-23h",
        "23 hours ahead in a personal dataset is fine",
        "personal-23h-early",
        upsert.clone(),
    ));
    let clock_cases = [
        make(
            "clock-ahead-shared",
            "1 hour and 1 ms ahead in a shared dataset: held",
            "shared-1h-early",
            upsert.clone(),
        ),
        make(
            "clock-ahead-needs-adoption",
            "48 hours ahead: held until an owner adopts it",
            "shared-2d-early",
            upsert.clone(),
        ),
        make(
            "clock-ahead-personal",
            "25 hours ahead in a personal dataset: held",
            "personal-25h-early",
            upsert.clone(),
        ),
        make(
            "device-revoked",
            "the device was revoked with a cut at this clock (T11)",
            "device-revoked",
            upsert.clone(),
        ),
    ];

    // Self rows (T1).
    let self_ok = fx.seal(&fx.self_row(), "self");
    cases.push(make(
        "self-row",
        "class self: scope_id and pk are the signer's account",
        "shared",
        self_ok,
    ));
    let mut self_scope = fx.self_row();
    self_scope.scope_id = Some(fx.other_account);
    let mut self_pk = fx.self_row();
    row_mut(&mut self_pk).pk = vec![nookly_crypto::types::uuid_text(&fx.other_account)];
    let self_cases = [
        make(
            "self-foreign-scope",
            "class self with another account as scope_id",
            "shared",
            fx.seal(&self_scope, "self-scope"),
        ),
        make(
            "self-foreign-pk",
            "class self whose pk is another account",
            "shared",
            fx.seal(&self_pk, "self-pk"),
        ),
    ];

    // The pinned log (T4, T18, T22, T6).
    let mut at_head = fx.upsert();
    (at_head.log_seq, at_head.log_hash) = (2, entries[2].log_hash());
    cases.push(make(
        "log-known",
        "names the pinned rotate entry",
        "log",
        fx.seal(&at_head, "log-known"),
    ));
    let mut ahead = at_head.clone();
    ahead.log_seq = 40;
    cases.push(make(
        "log-ahead",
        "names a seq the log has not reached: the cell is fine",
        "log",
        fx.seal(&ahead, "log-ahead"),
    ));
    let mut forked = at_head.clone();
    forked.log_hash = entries[1].log_hash();
    let log_cases = [make(
        "log-fork",
        "log_hash differs from the pinned entry at that seq (T4)",
        "log",
        fx.seal(&forked, "log-fork"),
    )];
    let parsed = parse_envelope(&fx.seal(&at_head, "log-known")).unwrap();
    let key = fx
        .keys
        .cell_key(1, &KeyDomain::Space, at_head.scope_id.as_ref())
        .unwrap();
    let forge = |key_id: u64, value: u64, label: &str| {
        let aad = common::edit_aad(&parsed.aad, key_id, Some(Value::Uint(value)));
        let nonce: [u8; 24] = bytes32(&format!("nonce {label}"))[..24].try_into().unwrap();
        seal_parts(
            &aad,
            &key,
            &at_head.content.to_plaintext(),
            nonce,
            &fx.signer,
        )
    };
    let limit_cases = [
        make(
            "above-log-limit",
            "v = 2 while the log allows v 1: hostile (T22)",
            "log",
            forge(aad_key::V, 2, "above-limit"),
        ),
        make(
            "unknown-within-log-limit",
            "v = 2 while the log allows v 2: this client is too old (T22)",
            "log-newer-limits",
            forge(aad_key::V, 2, "within-limit"),
        ),
        make(
            "suite-differs-from-epoch",
            "the log says epoch 1 uses suite 2, the cell has suite 1 (T18)",
            "log-newer-limits",
            fx.seal(&at_head, "suite-mismatch"),
        ),
    ];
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
    let (mut removed_log, mut removed_entries) = fixture_log(fx, LIMITS);
    apply_log(fx, &mut removed_log, &remove).unwrap();
    removed_entries.push(remove.clone());
    let mut late = fx.upsert();
    (late.log_seq, late.log_hash) = (3, remove.log_hash());
    let mut contexts = contexts;
    contexts.push(Ctx {
        name: "log-removed",
        description: "the pinned log removed the signer's account at seq 3",
        now_millis: Fixture::NOW,
        kind: DatasetKind::Shared,
        revoked: None,
        log: Some((removed_log, removed_entries)),
    });
    let removed_cases = [make(
        "from-removed-member",
        "a change whose log_seq is at or after the signer's removal (T6)",
        "log-removed",
        fx.seal(&late, "removed"),
    )];
    cases.push(make(
        "before-removal",
        "a change from before the removal still applies",
        "log-removed",
        fx.seal(&at_head, "before-removal"),
    ));

    // Yjs updates and snapshots (T19).
    let mut yjs = fx.upsert();
    yjs.op = Op::YjsUpdate;
    yjs.base_clock = None;
    yjs.content = CellBody::Yjs(YjsBody {
        update_id: id16("yjs update"),
        update: vec![1, 2, 3, 4, 5],
    });
    let yjs_env = fx.seal(&yjs, "yjs");
    let mut snapshot = yjs.clone();
    snapshot.op = Op::Snapshot;
    snapshot.content = CellBody::Snapshot(SnapshotBody {
        snapshot_id: id16("snapshot"),
        state_vector: vec![9; 12],
        content_hash: bytes32("materialized rows"),
        state: SnapshotState::Inline(vec![7; 100]),
    });
    cases.push(make(
        "yjs-update",
        "op 4: one Yjs update, rid from the update id",
        "shared",
        yjs_env.clone(),
    ));
    cases.push(make(
        "snapshot",
        "op 5: state, state vector and content_hash",
        "shared",
        fx.seal(&snapshot, "snapshot"),
    ));
    let ypar = parse_envelope(&yjs_env).unwrap();
    let swapped_op = common::edit_aad(
        &ypar.aad,
        aad_key::OP,
        Some(Value::Uint(Op::Snapshot as u64)),
    );
    let op_cases = [make(
        "yjs-op-swapped",
        "a Yjs update whose op was changed to snapshot after signing (own signature domain per op)",
        "shared",
        common::reassemble(&swapped_op, &ypar.nonce, &ypar.ct, &ypar.sig),
    )];

    let positive_names: Vec<&str> = vec![];
    let _ = positive_names;
    // Split: the vectors above that open are positive.
    let mut all_new: Vec<Vector> = cases;
    all_new.extend(clock_cases);
    all_new.extend(self_cases);
    all_new.extend(log_cases);
    all_new.extend(limit_cases);
    all_new.extend(removed_cases);
    all_new.extend(op_cases);
    for v in all_new {
        let ok = open_in(
            fx,
            contexts.iter().find(|c| c.name == v.ctx).unwrap(),
            v.receiver,
            &v.envelope,
        )
        .is_ok();
        if ok {
            positive.push(v)
        } else {
            negative.push(v)
        }
    }
    json!({
        "fixture": fixture_json(fx),
        "contexts": contexts.iter().map(|c| c.json(fx)).collect::<Vec<_>>(),
        "positive": positive.iter().map(|v| cell_json(fx, &contexts, v)).collect::<Vec<_>>(),
        "negative": negative.iter().map(|v| cell_json(fx, &contexts, v)).collect::<Vec<_>>(),
    })
}

fn fixture_json(fx: &Fixture) -> Json {
    let kd = KeyDomain::Share(fx.share);
    json!({
        "dataset": h(&fx.dataset),
        "account": h(&fx.account),
        "other_account": h(&fx.other_account),
        "entity": h(&fx.entity),
        "share": h(&fx.share),
        "srk0": h(fx.srk0.as_bytes()),
        "srk1": h(fx.srk1.as_bytes()),
        "directory": [
            {"device": h(&fx.device), "account": h(&fx.account), "signing_key": h(&fx.signer.public())},
            {"device": h(&fx.second_device), "account": h(&fx.account), "signing_key": h(&fx.second_signer.public())},
            {"device": h(&fx.legacy_device), "account": h(&fx.account), "signing_key": null},
            {"device": h(&fx.foreign_device), "account": h(&fx.other_account), "signing_key": h(&fx.foreign_signer.public())},
        ],
        "guest": {
            "domain_key_epoch1": h(fx.keys.domain_key(1, &kd).unwrap().as_bytes()),
            "kd": h(&kd.to_bytes()),
            "scope_id": h(&fx.scope()),
            "item_index_key": h(fx.keys.index_key_for(Some(&fx.scope())).unwrap().as_bytes()),
        },
    })
}

// ---- Key schedule -------------------------------------------------------------------------

fn key_schedule(fx: &Fixture) -> Json {
    let dataset = &fx.dataset;
    let space = KeyDomain::Space;
    let share = KeyDomain::Share(fx.share);
    let shares = KeyDomain::for_shares(&[id16("share b"), fx.share]);
    let dk = kdf::domain_key(&fx.srk1, dataset, 1, &space);
    let dk_share = kdf::domain_key(&fx.srk1, dataset, 1, &share);
    let k_index = kdf::index_key(&fx.srk0, dataset);
    let scope = kdf::scope_id(&k_index, &fx.entity);
    let item_index = kdf::item_index_key(&k_index, &scope);
    let ik = kdf::item_key(&dk, &scope);
    let ark = SecretKey::from_bytes(bytes32("ark"));
    let pk = vec!["0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b".to_owned()];
    let clock = fx.clock(1_765_000_000_000, 1);
    json!({
        "inputs": {"dataset": h(dataset), "srk0": h(fx.srk0.as_bytes()), "srk1": h(fx.srk1.as_bytes()), "epoch": 1, "entity": h(&fx.entity), "ark": h(ark.as_bytes())},
        "key_domains": {
            "space": h(&space.to_bytes()),
            "share": h(&share.to_bytes()),
            "shares_of_two": h(&shares.to_bytes()),
            "shares_order_free": h(&KeyDomain::for_shares(&[fx.share, id16("share b"), fx.share]).to_bytes()),
        },
        "domain_key_space_epoch1": h(dk.as_bytes()),
        "domain_key_share_epoch1": h(dk_share.as_bytes()),
        "item_key": h(ik.as_bytes()),
        "space_cells_key": h(kdf::space_cells_key(&dk).as_bytes()),
        "k_index": h(k_index.as_bytes()),
        "scope_id": h(&scope),
        "item_index_key": h(item_index.as_bytes()),
        "rid": h(&kdf::rid(&item_index, "blocks", &pk)),
        "rid_space_table": h(&kdf::rid(&k_index, "labels", &["0193a1b2-0000-7000-8000-00000000abcd".to_owned()])),
        "rid_two_part_pk": h(&kdf::rid(&item_index, "links", &["a".to_owned(), "b".to_owned()])),
        "fid": h(&kdf::fid(&item_index, "blocks", "content")),
        "yjs_rid": h(&kdf::yjs_rid(&item_index, &id16("yjs update"))),
        "snapshot_rid": h(&kdf::snapshot_rid(&item_index, &id16("snapshot"))),
        "kcv_epoch1": h(&kdf::kcv(&fx.srk1, dataset, 1)),
        "kcv_kd_share_epoch1": h(&kdf::kcv_kd(&dk_share, dataset, 1, &share)),
        "awareness_key": h(kdf::awareness_key(&ik, 1).as_bytes()),
        "device_name_key": h(kdf::device_name_key(&ark).as_bytes()),
        "kcv_ark_generation1": h(&kcv_ark(&ark, &fx.account, 1)),
        "backward_chain": {
            "row": {
                "srk_next": h(fx.srk1.as_bytes()),
                "srk_prev": h(fx.srk0.as_bytes()),
                "prev_epoch": 0,
                "box": h(&seal_chain_row(&fx.srk1, &fx.srk0, dataset, 0, &mut rng("chain row"))),
            },
        },
        "clock": {
            "text": clock.to_text(),
            "bytes": h(&clock.to_bytes()),
            "server_text": "1733700000000-000001-server",
            "server_bytes": h(&Clock::parse_text("1733700000000-000001-server").unwrap().to_bytes()),
        },
        "ark_boxes": {
            "identity": h(&seal_with_ark(&ark, ArkBox::Identity, &fx.account, 1, b"identity secrets", &mut rng("ark box"))),
            "account": h(&fx.account),
            "generation": 1,
            "plaintext": h(b"identity secrets"),
        },
    })
}

fn key_schedule_negatives(fx: &Fixture) -> Json {
    let row = seal_chain_row(&fx.srk1, &fx.srk0, &fx.dataset, 0, &mut rng("chain row"));
    let ark = SecretKey::from_bytes(bytes32("ark"));
    let boxed = seal_with_ark(
        &ark,
        ArkBox::Identity,
        &fx.account,
        1,
        b"identity secrets",
        &mut rng("ark box"),
    );
    let check = |ok: bool| if ok { "opens" } else { "fails" };
    json!([
        {"name": "chain-row-right-binding", "result": check(open_chain_row(&fx.srk1, &row, &fx.dataset, 0).is_some())},
        {"name": "chain-row-wrong-epoch", "result": check(open_chain_row(&fx.srk1, &row, &fx.dataset, 1).is_some())},
        {"name": "chain-row-wrong-dataset", "result": check(open_chain_row(&fx.srk1, &row, &id16("other"), 0).is_some())},
        {"name": "chain-row-truncated", "result": check(open_chain_row(&fx.srk1, &row[..row.len() - 1], &fx.dataset, 0).is_some())},
        {"name": "ark-box-wrong-purpose", "result": check(open_with_ark(&ark, ArkBox::PersonalKey, &fx.account, 1, &boxed).is_some())},
        {"name": "ark-box-wrong-generation", "result": check(open_with_ark(&ark, ArkBox::Identity, &fx.account, 2, &boxed).is_some())},
    ])
}

fn padding() -> Json {
    Json::Array(
        [
            1usize, 20, 31, 32, 33, 64, 100, 127, 128, 129, 300, 1000, 4000, 4094, 4095, 4096,
            4097, 10_000,
        ]
        .into_iter()
        .map(|unpadded| json!({"unpadded_len": unpadded, "pad_len": pad_len(unpadded)}))
        .collect(),
    )
}

fn cbor_vectors() -> Json {
    let ok = |name: &str, v: Value| json!({"name": name, "hex": h(&cbor::encode(&v))});
    let bad = |name: &str, bytes: &[u8]| json!({"name": name, "hex": h(bytes), "error": error_name(&cbor::decode(bytes).unwrap_err())});
    json!({
        "positive": [
            ok("uint-0", Value::Uint(0)),
            ok("uint-23", Value::Uint(23)),
            ok("uint-24", Value::Uint(24)),
            ok("uint-1000", Value::Uint(1000)),
            ok("uint-2-pow-32", Value::Uint(1 << 32)),
            ok("bytes", Value::Bytes(vec![1, 2, 3, 4])),
            ok("text", Value::Text("IETF".into())),
            ok("array", Value::Array(vec![Value::Uint(1), Value::Uint(2)])),
            ok("map-sorted-by-encoded-key", Value::Map(vec![
                (Value::Text("a".into()), Value::Uint(1)),
                (Value::Uint(100), Value::Uint(2)),
                (Value::Uint(10), Value::Uint(3)),
            ])),
        ],
        "negative": [
            bad("head-longer-than-needed", &[0x18, 0x05]),
            bad("two-byte-head-for-small-number", &[0x19, 0x00, 0x18]),
            bad("indefinite-length", &[0x5f, 0xff]),
            bad("negative-integer", &[0x20]),
            bad("tag", &[0xc0, 0x00]),
            bad("simple-value", &[0xf5]),
            bad("map-keys-unsorted", &[0xa2, 0x02, 0x00, 0x01, 0x00]),
            bad("map-keys-duplicated", &[0xa2, 0x01, 0x00, 0x01, 0x00]),
            bad("trailing-bytes", &[0x00, 0x00]),
            bad("truncated-bytes", &[0x44, 1, 2]),
            bad("array-count-over-input", &[0x9b, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]),
            bad("text-not-utf8", &[0x62, 0xff, 0xfe]),
        ],
    })
}

// ---- Batch --------------------------------------------------------------------------------

fn batch(fx: &Fixture) -> Json {
    let good = fx.seal(&fx.upsert(), "upsert");
    let mut bad_sig = good.clone();
    let last = bad_sig.len() - 1;
    bad_sig[last] ^= 1;
    let tombstone = fx.seal(&fx.tombstone(), "tombstone");
    let ctx = fx.context(&fx.keys);
    let input = frame_envelopes(&[&good, &bad_sig, &tombstone, b"garbage"]);
    let output = open_cells_framed(&input, &ctx).unwrap();
    let framing_error = |name: &str, bytes: Vec<u8>| json!({"name": name, "input": h(&bytes), "error": error_name(&open_cells_framed(&bytes, &ctx).unwrap_err())});
    let framed_two = frame_envelopes(&[&good, &good]);
    let mut overlong = u32::MAX.to_be_bytes().to_vec();
    overlong.extend_from_slice(&good);
    json!({
        "description": "input: count times u32be(len) || envelope. output: per cell status u8 (0 opened, 1 error) || u32be(len) || CBOR payload",
        "mixed": {"input": h(&input), "output": h(&output), "statuses": [0, 1, 0, 1]},
        "negative": [
            framing_error("truncated-inside-an-envelope", framed_two[..framed_two.len() - 5].to_vec()),
            framing_error("truncated-inside-a-length", framed_two[..framed_two.len() - good.len() - 2].to_vec()),
            framing_error("length-over-input", overlong),
            framing_error("three-bytes-only", vec![0, 0, 0]),
        ],
    })
}

// ---- Wraps and recovery -------------------------------------------------------------------

fn wraps(fx: &Fixture) -> Json {
    let recipient = WrapKeyPair::from_secret(bytes32("wrap recipient"));
    let secret = SecretKey::from_bytes(bytes32("wrapped secret"));
    let space_ctx = WrapContext {
        purpose: WrapPurpose::SpaceKey,
        scope: fx.dataset,
        epoch: 1,
        kd: None,
        recipient: fx.account,
    };
    let domain_ctx = WrapContext {
        purpose: WrapPurpose::DomainKey,
        scope: fx.dataset,
        epoch: 1,
        kd: Some(KeyDomain::Share(fx.share)),
        recipient: fx.other_account,
    };
    let space_wrap = wrap_secret(
        &recipient.public(),
        &space_ctx,
        &secret,
        &mut rng("space wrap"),
    )
    .unwrap();
    let domain_wrap = wrap_secret(
        &recipient.public(),
        &domain_ctx,
        &secret,
        &mut rng("domain wrap"),
    )
    .unwrap();
    let ctx_json = |c: &WrapContext| {
        json!({
            "purpose": c.purpose as u8, "scope": h(&c.scope), "epoch": c.epoch, "recipient": h(&c.recipient),
            "kd": c.kd.map(|kd| h(&kd.to_bytes())),
        })
    };
    let outcome = |ctx: &WrapContext, wrap: &[u8]| match unwrap_secret(&recipient, ctx, wrap) {
        Ok(s) => json!({"ok": true, "secret": h(s.as_bytes())}),
        Err(e) => json!({"ok": false, "error": error_name(&e)}),
    };
    let stranger = WrapKeyPair::from_secret(bytes32("wrap stranger"));
    let negatives = [
        (
            "wrong-epoch",
            WrapContext {
                epoch: 2,
                ..space_ctx
            },
            space_wrap.clone(),
        ),
        (
            "wrong-dataset",
            WrapContext {
                scope: id16("other"),
                ..space_ctx
            },
            space_wrap.clone(),
        ),
        (
            "wrong-recipient",
            WrapContext {
                recipient: id16("other"),
                ..space_ctx
            },
            space_wrap.clone(),
        ),
        (
            "wrong-purpose",
            WrapContext {
                purpose: WrapPurpose::Ark,
                ..space_ctx
            },
            space_wrap.clone(),
        ),
        (
            "wrong-domain",
            WrapContext {
                kd: Some(KeyDomain::Share(id16("other share"))),
                ..domain_ctx
            },
            domain_wrap.clone(),
        ),
        (
            "truncated",
            space_ctx,
            space_wrap[..space_wrap.len() - 1].to_vec(),
        ),
        ("flipped-tag", space_ctx, {
            let mut w = space_wrap.clone();
            let n = w.len();
            w[n - 1] ^= 1;
            w
        }),
    ];

    // Authenticated ARK wrap (FINDINGS 4).
    let manage = DeviceSigner::from_seed(&bytes32("manage device"));
    let (device_id, manage_id, ark) = (
        id16("new device"),
        id16("manage device"),
        SecretKey::from_bytes(bytes32("ark")),
    );
    let (wrap, statement) = seal_authenticated_wrap(
        &WrapContext {
            purpose: WrapPurpose::Ark,
            scope: fx.account,
            epoch: 1,
            kd: None,
            recipient: device_id,
        },
        &recipient.public(),
        &ark,
        &manage_id,
        &manage,
        &mut rng("ark wrap"),
    )
    .unwrap();
    let auth = |statement: &[u8], signer: &[u8; 32], wrap: &[u8]| match open_authenticated_wrap(
        statement,
        signer,
        WrapPurpose::Ark,
        &device_id,
        &recipient,
        wrap,
    ) {
        Ok((_, s)) => json!({"ok": true, "secret": h(s.as_bytes())}),
        Err(e) => json!({"ok": false, "error": error_name(&e)}),
    };
    let server_key = WrapKeyPair::from_secret(bytes32("server key"));
    let fake = wrap_secret(
        &recipient.public(),
        &WrapContext {
            purpose: WrapPurpose::Ark,
            scope: fx.account,
            epoch: 1,
            kd: None,
            recipient: device_id,
        },
        &SecretKey::from_bytes(server_key.public()),
        &mut rng("fake ark"),
    )
    .unwrap();
    let other_signer = DeviceSigner::from_seed(&bytes32("server signer"));
    json!({
        "recipient": {"secret": h(&bytes32("wrap recipient")), "public": h(&recipient.public())},
        "secret": h(secret.as_bytes()),
        "positive": [
            {"name": "space-key", "context": ctx_json(&space_ctx), "wrap": h(&space_wrap), "result": outcome(&space_ctx, &space_wrap)},
            {"name": "domain-key", "context": ctx_json(&domain_ctx), "wrap": h(&domain_wrap), "result": outcome(&domain_ctx, &domain_wrap)},
        ],
        "negative": negatives.iter().map(|(name, ctx, wrap)| json!({"name": name, "context": ctx_json(ctx), "wrap": h(wrap), "result": outcome(ctx, wrap)})).collect::<Vec<_>>(),
        "stranger_cannot_open": {"public": h(&stranger.public()), "result": match unwrap_secret(&stranger, &space_ctx, &space_wrap) { Ok(_) => json!({"ok": true}), Err(e) => json!({"ok": false, "error": error_name(&e)}) }},
        "authenticated_ark": {
            "scope_account": h(&fx.account), "generation": 1, "device": h(&device_id),
            "ark": h(ark.as_bytes()), "wrap": h(&wrap), "statement": h(&statement),
            "signer_public": h(&manage.public()),
            "kcv_ark": h(&kcv_ark(&ark, &fx.account, 1)),
            "positive": auth(&statement, &manage.public(), &wrap),
            "negative": [
                {"name": "wrap-without-statement-for-it", "result": auth(&statement, &manage.public(), &fake)},
                {"name": "statement-signed-by-another-key", "result": auth(&statement, &other_signer.public(), &wrap)},
            ],
        },
    })
}

fn recovery(fx: &Fixture) -> Json {
    let key = RecoveryKey::from_entropy(bytes32("recovery entropy")[..16].try_into().unwrap());
    let words = key.words().join(" ");
    let ark = SecretKey::from_bytes(bytes32("ark"));
    let boxed = seal_ark_for_recovery(&key, &fx.account, 1, &ark, &mut rng("recovery ark"));
    let parse = |text: &str| match RecoveryKey::parse(text) {
        Ok(k) => json!({"ok": true, "entropy": h(k.entropy())}),
        Err(e) => json!({"ok": false, "error": error_name(&e)}),
    };
    let reference = [
        ("00000000000000000000000000000000", "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about"),
        ("7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f", "legal winner thank year wave sausage worth useful legal winner thank yellow"),
        ("ffffffffffffffffffffffffffffffff", "zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo wrong"),
    ];
    let other = RecoveryKey::from_entropy([1; 16]);
    json!({
        "wordlist_sha256": "2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda",
        "reference": reference.iter().map(|(e, w)| json!({"entropy": e, "words": w})).collect::<Vec<_>>(),
        "key": {
            "entropy": h(key.entropy()), "words": words,
            "wrap_key": h(key.wrap_key().as_bytes()),
            "root_seed": h(&key.root_signer().seed()),
            "root_public": h(&key.root_signer().public()),
        },
        "ark_box": {
            "account": h(&fx.account), "generation": 1, "ark": h(ark.as_bytes()), "box": h(&boxed),
            "open_with_wrong_key": open_ark_with_recovery(&other, &fx.account, 1, &boxed).is_some(),
            "open_with_wrong_generation": open_ark_with_recovery(&key, &fx.account, 2, &boxed).is_some(),
        },
        "parse_negative": [
            {"name": "bad-checksum", "words": "legal winner thank year wave sausage worth useful legal winner thank year", "result": parse("legal winner thank year wave sausage worth useful legal winner thank year")},
            {"name": "unknown-word", "words": "legal winner thank year wave sasuage worth useful legal winner thank yellow", "result": parse("legal winner thank year wave sasuage worth useful legal winner thank yellow")},
            {"name": "eleven-words", "words": "legal winner thank year wave sausage worth useful legal winner thank", "result": parse("legal winner thank year wave sausage worth useful legal winner thank")},
            {"name": "thirteen-words", "words": "legal winner thank year wave sausage worth useful legal winner thank yellow yellow", "result": parse("legal winner thank year wave sausage worth useful legal winner thank yellow yellow")},
        ],
        "parse_forgiving": [
            {"name": "upper-case-and-newlines", "words": "LEGAL  winner\nthank year wave sausage worth useful legal winner thank YELLOW", "result": parse("LEGAL  winner\nthank year wave sausage worth useful legal winner thank YELLOW")},
            {"name": "first-four-letters", "words": "lega winn than year wave saus wort usef lega winn than yell", "result": parse("lega winn than year wave saus wort usef lega winn than yell")},
        ],
    })
}

// ---- Log and sigchain ---------------------------------------------------------------------

fn log_vectors(fx: &Fixture) -> Json {
    let (_, entries) = fixture_log(fx, LIMITS);
    let signed: Vec<Vec<u8>> = entries
        .iter()
        .map(|e| e.sign(&[&fx.foreign_signer]).unwrap())
        .collect();
    let keys = |d: &Id16| (d == &fx.foreign_device).then(|| fx.foreign_signer.public());
    let entry_json = |e: &LogEntry, signed: &[u8]| json!({"seq": e.seq, "signed": h(signed), "body": h(&e.body()), "hash": h(&e.hash()), "log_hash": h(&e.log_hash())});
    let ack = KeyAck {
        dataset: fx.dataset,
        epoch: 1,
        device_id: fx.device,
        kcv: kdf::kcv(&fx.srk1, &fx.dataset, 1),
        log_seq: 2,
    };
    let ack_signed = ack.sign(&fx.signer);
    let mut bad_sig = signed[1].clone();
    let n = bad_sig.len();
    bad_sig[n - 1] ^= 1;
    let mut state = LogState::new(fx.dataset);
    apply_log(fx, &mut state, &entries[0]).unwrap();
    apply_log(fx, &mut state, &entries[1]).unwrap();
    let other_branch = LogEntry {
        subject: Some(id16("someone else")),
        ..entries[1].clone()
    };
    let up = EpochLimits {
        cell_suite: 2,
        max_v: 2,
        rules_version: 3,
    };
    let rotate = |from: u32, limits: EpochLimits, prev: &LogEntry| LogEntry {
        seq: prev.seq + 1,
        prev_hash: prev.hash(),
        op: LogOp::Rotate(Rotation {
            limits,
            from,
            to: from + 1,
            kcv: [4; 16],
            members: both_identities(),
            grants: vec![Grant {
                guest: [5; 16],
                kd: KeyDomain::Share([6; 16]),
                kcv_kd: [8; 16],
            }],
        }),
        subject: None,
        role: None,
        epoch: from + 1,
        ..prev.clone()
    };
    let r1 = rotate(0, up, &entries[1]);
    let down = rotate(
        1,
        EpochLimits {
            cell_suite: 1,
            ..up
        },
        &r1,
    );
    let mut sequence = LogState::new(fx.dataset);
    for e in [&entries[0], &entries[1], &r1] {
        apply_log(fx, &mut sequence, e).unwrap();
    }
    json!({
        "signer": {"device": h(&fx.foreign_device), "public": h(&fx.foreign_signer.public())},
        "entries": entries.iter().zip(&signed).map(|(e, s)| entry_json(e, s)).collect::<Vec<_>>(),
        "downgrade_check": {
            "entries": [h(&entries[0].sign(&[&fx.foreign_signer]).unwrap()), h(&entries[1].sign(&[&fx.foreign_signer]).unwrap()), h(&r1.sign(&[&fx.foreign_signer]).unwrap())],
            "then_rotate_to_lower_suite": {"signed": h(&down.sign(&[&fx.foreign_signer]).unwrap()), "error": error_name(&apply_log(fx, &mut sequence.clone(), &down).unwrap_err())},
        },
        "key_ack": {"signed": h(&ack_signed), "verifies": KeyAck::verify(&ack_signed, &fx.signer.public()).is_ok()},
        "rights": rights_vectors(fx),
        "negative": [
            {"name": "wrong-signature", "signed": h(&bad_sig), "error": error_name(&LogEntry::verify(&bad_sig, keys).unwrap_err())},
            {"name": "unknown-signer", "signed": h(&signed[0]), "error": error_name(&LogEntry::verify(&signed[0], |_| None).unwrap_err())},
            {"name": "second-entry-at-pinned-seq", "signed": h(&other_branch.sign(&[&fx.foreign_signer]).unwrap()), "error": error_name(&apply_log(fx, &mut state.clone(), &other_branch).unwrap_err())},
            {"name": "key-ack-by-another-key", "signed": h(&ack_signed), "verifies": KeyAck::verify(&ack_signed, &fx.second_signer.public()).is_ok()},
        ],
    })
}

/// What the fixture chains tell the log: device 0 (the owner's), device 1 (the second
/// account's) from the directory, a third device of the owner's account (the thief's in the
/// rebuild script), a closed account and a renewed identity as the script says.
struct FixtureView<'a> {
    fx: &'a Fixture,
    thief: Id16,
    closed: Option<(Id16, [u8; 32])>,
    rotation: Option<(Id16, [u8; 32], [u8; 32])>,
    voided: Option<(Id16, u64)>,
}

impl<'a> FixtureView<'a> {
    fn new(fx: &'a Fixture) -> FixtureView<'a> {
        FixtureView {
            fx,
            thief: id16("thief device"),
            closed: None,
            rotation: None,
            voided: None,
        }
    }
}

impl SigchainView for FixtureView<'_> {
    fn log_signer(&self, device: &Id16, at_ms: u64) -> Option<Id16> {
        if self.voided(device, at_ms) {
            return None;
        }
        if *device == self.thief {
            return Some(self.fx.other_account);
        }
        self.fx.directory.get(device).map(|d| d.account)
    }

    fn closed_hash(&self, account: &Id16) -> Option<[u8; 32]> {
        self.closed.filter(|(a, _)| a == account).map(|(_, h)| h)
    }

    fn identity_rotation(&self, account: &Id16, hash: &[u8; 32], identity: &[u8; 32]) -> bool {
        self.rotation == Some((*account, *hash, *identity))
    }

    fn voided(&self, device: &Id16, at_ms: u64) -> bool {
        self.voided
            .is_some_and(|(d, cut)| d == *device && at_ms >= cut)
    }
}

/// Who may sign what, the pending rules and the time rule (FINDINGS E4, E11, S2, P1): scripts
/// of entries with the result `LogState::apply` gives each. Device 0 is the owner's, device 1
/// the second account's, device 2 a third device of the owner's account. An entry that is
/// refused is not part of the chain: the next one follows the last applied entry.
struct Script<'a> {
    fx: &'a Fixture,
    view: FixtureView<'a>,
    state: LogState,
    head: Option<LogEntry>,
    applied: Vec<LogEntry>,
    steps: Vec<Json>,
}

const THIEF_SEED: &str = "thief device seed";

impl<'a> Script<'a> {
    fn new(fx: &'a Fixture, pending_rules: bool) -> Script<'a> {
        Script {
            fx,
            view: FixtureView::new(fx),
            state: LogState::new(fx.dataset).with_pending_rules(pending_rules),
            head: None,
            applied: Vec::new(),
            steps: Vec::new(),
        }
    }

    /// `who` lists the signing devices: 0 the owner's, 1 the second account's, 2 the thief's.
    fn step(
        &mut self,
        name: &str,
        (op, subject, role): (LogOp, Option<Id16>, Option<Role>),
        who: &[usize],
        time: u64,
        delivery: Delivery,
    ) {
        let fx = self.fx;
        let thief_signer = DeviceSigner::from_seed(&bytes32(THIEF_SEED));
        let devices = [
            (fx.foreign_device, &fx.foreign_signer),
            (fx.device, &fx.signer),
            (self.view.thief, &thief_signer),
        ];
        let epoch = match &op {
            LogOp::Create { .. } => 0,
            LogOp::Rotate(r) => r.to,
            _ => self.state.epoch(),
        };
        let entry = LogEntry {
            dataset: fx.dataset,
            seq: self.head.as_ref().map_or(0, |e| e.seq + 1),
            prev_hash: self.head.as_ref().map_or(GENESIS_PREV_HASH, |e| e.hash()),
            op,
            subject,
            epoch,
            role,
            signers: who.iter().map(|i| devices[*i].0).collect(),
            time,
        };
        let keys: Vec<&DeviceSigner> = who.iter().map(|i| devices[*i].1).collect();
        let result = self.state.apply(&entry, &self.view, delivery);
        let (mode, now_ms) = match delivery {
            Delivery::Live { now_ms } => ("live", now_ms),
            Delivery::Catchup { now_ms } => ("catchup", now_ms),
        };
        self.steps.push(json!({
            "name": name,
            "signed": h(&entry.sign(&keys).unwrap()),
            "delivery": mode,
            "now_ms": now_ms,
            "result": match &result { Ok(()) => "ok".to_owned(), Err(e) => error_name(e) },
        }));
        if result.is_ok() {
            self.applied.push(entry.clone());
            self.head = Some(entry);
        }
    }

    /// The role of an account at a time after all steps, pending entries settled virtually.
    fn queries(&self, asks: &[(&str, Id16, u64)]) -> Vec<Json> {
        asks.iter()
            .map(|(name, account, at_ms)| {
                let role = self
                    .state
                    .role_at(account, *at_ms)
                    .map(|r| format!("{r:?}"));
                json!({"name": name, "account": h(account), "at_ms": at_ms, "role": role})
            })
            .collect()
    }

    fn json(self, name: &str, description: &str, pending_rules: bool, queries: Vec<Json>) -> Json {
        json!({
            "name": name,
            "description": description,
            "pending_rules": pending_rules,
            "closed": self.view.closed.map(|(a, e)| json!({"account": h(&a), "evidence": h(&e)})),
            "rotation": self.view.rotation.map(|(a, s, i)| json!({"account": h(&a), "sigchain_hash": h(&s), "identity": h(&i)})),
            "steps": self.steps,
            "queries": queries,
            "keys_stale": self.state.keys_stale(),
        })
    }
}

fn rights_vectors(fx: &Fixture) -> Json {
    const T0: u64 = 1_764_999_000_000;
    const HOUR: u64 = 3_600_000;
    const DAY: u64 = 24 * HOUR;
    let now = Delivery::Catchup {
        now_ms: T0 + 1_000 * HOUR,
    };
    let live = |now_ms: u64| Delivery::Live { now_ms };
    let (owner, second, third) = (fx.other_account, fx.account, id16("third member"));
    let fourth = id16("fourth member");
    let ident = |name: &str| bytes32(name);
    let create = (
        LogOp::Create {
            identity: ident("owner identity"),
            limits: LIMITS,
        },
        Some(owner),
        None,
    );
    let add = |who: Id16, name: &str, role: Role| {
        (
            LogOp::Add {
                identity: ident(name),
            },
            Some(who),
            Some(role),
        )
    };
    let remove = |who: Id16| {
        (
            LogOp::Remove {
                reason: RemoveReason::Removed,
                evidence: None,
            },
            Some(who),
            None,
        )
    };
    let transfer = (LogOp::Transfer, Some(second), None);
    let ack = |target_seq: u64| (LogOp::Ack { target_seq }, None, None);
    let cancel = |target_seq: u64| (LogOp::Cancel { target_seq }, None, None);

    // S2: until the pending rules are switched on, owner removal, owner demotion and Space
    // delete with another owner are refused.
    let mut off = Script::new(fx, false);
    off.step("create", create.clone(), &[0], T0, now);
    off.step(
        "add-editor",
        add(second, "second identity", Role::Editor),
        &[0],
        T0 + 1,
        now,
    );
    off.step(
        "editor-cannot-add",
        add(third, "third identity", Role::Viewer),
        &[1],
        T0 + 2,
        now,
    );
    off.step("transfer", transfer.clone(), &[0, 1], T0 + 3, now);
    off.step("remove-an-owner", remove(second), &[0], T0 + 4, now);
    off.step(
        "demote-an-owner",
        (LogOp::Role, Some(second), Some(Role::Viewer)),
        &[0],
        T0 + 5,
        now,
    );
    off.step(
        "delete-the-space",
        (LogOp::SpaceDelete, None, None),
        &[0],
        T0 + 6,
        now,
    );
    off.step(
        "self-demotion",
        (LogOp::Role, Some(owner), Some(Role::Editor)),
        &[0],
        T0 + 7,
        now,
    );
    off.step(
        "last-owner-cannot-leave",
        (LogOp::Leave, Some(second), None),
        &[1],
        T0 + 8,
        now,
    );
    let off = off.json(
        "pending-refused",
        "pending rules off: an owner removal, demotion and Space delete with another owner are PendingUnsupported",
        false,
        vec![],
    );

    // The pending rules on: the wait starts with the ack, cancel and cooldown, a frozen owner.
    let mut on = Script::new(fx, true);
    on.step("create", create.clone(), &[0], T0, now);
    on.step(
        "add-editor",
        add(second, "second identity", Role::Editor),
        &[0],
        T0 + 1,
        now,
    );
    on.step("transfer", transfer.clone(), &[0, 1], T0 + 2, now);
    on.step("remove-an-owner", remove(second), &[0], T0 + HOUR, now);
    on.step(
        "frozen-owner-cannot-add",
        add(third, "third identity", Role::Viewer),
        &[1],
        T0 + 2 * HOUR,
        now,
    );
    on.step(
        "signer-cannot-ack-its-own-entry",
        ack(3),
        &[0],
        T0 + 3 * HOUR,
        now,
    );
    on.step("the-target-acks", ack(3), &[1], T0 + 4 * HOUR, now);
    on.step("a-second-ack-is-refused", ack(3), &[1], T0 + 5 * HOUR, now);
    on.step("the-target-cancels", cancel(3), &[1], T0 + 40 * HOUR, now);
    on.step(
        "start-again-in-the-cooldown",
        remove(second),
        &[0],
        T0 + 41 * HOUR,
        now,
    );
    on.step(
        "start-again-after-7-days",
        remove(second),
        &[0],
        T0 + 40 * HOUR + 7 * DAY,
        now,
    );
    on.step("ack-again", ack(6), &[1], T0 + 41 * HOUR + 7 * DAY, now);
    on.step(
        "settling-add",
        add(third, "third identity", Role::Viewer),
        &[0],
        T0 + 65 * HOUR + 7 * DAY,
        now,
    );
    on.step(
        "removed-owner-cannot-sign",
        add(fourth, "fourth identity", Role::Viewer),
        &[1],
        T0 + 66 * HOUR + 7 * DAY,
        now,
    );
    let queries = on.queries(&[
        (
            "second-is-no-owner-after-the-24-hours",
            second,
            T0 + 65 * HOUR + 7 * DAY,
        ),
        ("owner-stays-owner", owner, T0 + 65 * HOUR + 7 * DAY),
    ]);
    let on = on.json(
        "pending-on",
        "pending rules on: the wait is 24 hours from the first ack of another owner, the target cancels, a cooldown of 7 days follows",
        true,
        queries,
    );

    // FINDINGS P1: the backdated removal. The entry carries the previous entry's time, the
    // log was idle for weeks. Nobody holds it, nothing happens until another owner acked it.
    let mut backdated = Script::new(fx, true);
    backdated.step("create", create.clone(), &[0], T0, now);
    backdated.step(
        "add-editor",
        add(second, "second identity", Role::Editor),
        &[0],
        T0 + 1,
        now,
    );
    backdated.step("transfer", transfer.clone(), &[0, 1], T0 + 2, now);
    backdated.step(
        "backdated-removal",
        remove(second),
        &[0],
        T0 + 2,
        live(T0 + 21 * DAY),
    );
    backdated.step(
        "owner-keeps-writing",
        add(third, "third identity", Role::Viewer),
        &[0],
        T0 + 21 * DAY,
        live(T0 + 21 * DAY),
    );
    backdated.step(
        "a-stale-ack-is-held",
        ack(3),
        &[1],
        T0 + 21 * DAY,
        live(T0 + 21 * DAY + 2 * HOUR),
    );
    let queries = backdated.queries(&[("without-an-ack-the-owner-stays", second, T0 + 400 * DAY)]);
    let backdated = backdated.json(
        "backdated-removal",
        "a removal with the time of the previous entry is neither held nor applied: it waits for an ack",
        true,
        queries,
    );

    // The time rule (E4, E11, P1): only an ack must be fresh when it arrives live.
    let mut time = Script::new(fx, false);
    time.step("create", create.clone(), &[0], T0, live(T0));
    time.step(
        "live-an-hour-late",
        add(second, "second identity", Role::Editor),
        &[0],
        T0 + 1,
        live(T0 + HOUR + 1),
    );
    time.step(
        "live-old-entries-are-fine",
        add(third, "third identity", Role::Viewer),
        &[0],
        T0 + 1,
        live(T0 + 30 * DAY),
    );
    time.step(
        "too-far-ahead",
        add(fourth, "fourth identity", Role::Viewer),
        &[0],
        T0 + 2 * HOUR,
        live(T0 + 5),
    );
    time.step(
        "time-goes-back",
        add(fourth, "fourth identity", Role::Viewer),
        &[0],
        T0,
        now,
    );
    let time = time.json(
        "time-rule",
        "an entry far ahead is held, an old entry is not, time never goes back",
        false,
        vec![],
    );

    // Identity renewal and the evidence of a removal for a deleted account.
    let mut proof = Script::new(fx, true);
    let sigchain_hash = bytes32("identity rotate entry");
    let closed_hash = bytes32("account closed entry");
    proof.view.rotation = Some((second, sigchain_hash, ident("renewed identity")));
    proof.view.closed = Some((third, closed_hash));
    let renew = |hash: [u8; 32]| {
        (
            LogOp::Identity {
                identity: ident("renewed identity"),
                sigchain_hash: hash,
            },
            Some(second),
            None,
        )
    };
    let remove_closed = |evidence: [u8; 32]| {
        (
            LogOp::Remove {
                reason: RemoveReason::AccountDeleted,
                evidence: Some(evidence),
            },
            Some(third),
            None,
        )
    };
    proof.step("create", create.clone(), &[0], T0, now);
    proof.step(
        "add-editor",
        add(second, "second identity", Role::Editor),
        &[0],
        T0 + 1,
        now,
    );
    proof.step(
        "add-viewer",
        add(third, "third identity", Role::Viewer),
        &[0],
        T0 + 2,
        now,
    );
    proof.step(
        "renewal-the-chain-does-not-back",
        renew(bytes32("another entry")),
        &[1],
        T0 + 3,
        now,
    );
    proof.step(
        "renewal-by-another-member",
        renew(sigchain_hash),
        &[0],
        T0 + 3,
        now,
    );
    proof.step("renewal", renew(sigchain_hash), &[1], T0 + 4, now);
    proof.step(
        "removal-with-wrong-evidence",
        remove_closed(bytes32("not the closed entry")),
        &[0],
        T0 + 5,
        now,
    );
    proof.step(
        "removal-with-evidence",
        remove_closed(closed_hash),
        &[0],
        T0 + 6,
        now,
    );
    let proof = proof.json(
        "identity-and-evidence",
        "an identity renewal and a removal for a deleted account need what the sigchain holds",
        true,
        vec![],
    );

    // Rebuild after a sigchain cut: the thief's add is void, the rotate that listed its
    // member and the entries on that member depend on it. The epoch stays.
    let mut story = Script::new(fx, false);
    story.step("create", create, &[0], T0, now);
    story.step(
        "add-editor",
        add(second, "second identity", Role::Editor),
        &[0],
        T0 + 1000,
        now,
    );
    story.step(
        "thief-adds-a-member",
        add(third, "third identity", Role::Editor),
        &[2],
        T0 + 2000,
        now,
    );
    let mut members = vec![
        ident("owner identity"),
        ident("second identity"),
        ident("third identity"),
    ];
    members.sort();
    let rotate = (
        LogOp::Rotate(Rotation {
            limits: LIMITS,
            from: 0,
            to: 1,
            kcv: [4; 16],
            members,
            grants: vec![],
        }),
        None,
        None,
    );
    story.step("rotate-with-that-member", rotate, &[0], T0 + 3000, now);
    story.step(
        "honest-add",
        add(fourth, "fourth identity", Role::Viewer),
        &[0],
        T0 + 4000,
        now,
    );
    story.step(
        "role-of-the-void-member",
        (LogOp::Role, Some(third), Some(Role::Viewer)),
        &[0],
        T0 + 5000,
        now,
    );
    story.step(
        "remove-the-void-member",
        remove(third),
        &[0],
        T0 + 6000,
        now,
    );
    let cut = T0 + 2000;
    let thief = story.view.thief;
    let mut view = FixtureView::new(fx);
    view.voided = Some((thief, cut));
    let rebuilt = LogState::new(fx.dataset)
        .rebuild(
            &story.applied,
            &|e| nookly_crypto::log::signed_by_voided(e, &view),
            &view,
            T0 + 1_000 * HOUR,
        )
        .unwrap();
    let mut accounts: Vec<String> = rebuilt.state.members().keys().map(|a| h(a)).collect();
    accounts.sort();
    let thief_signer = DeviceSigner::from_seed(&bytes32(THIEF_SEED));
    let signed: Vec<String> = story
        .applied
        .iter()
        .map(|e| {
            let key = if e.signers[0] == thief {
                &thief_signer
            } else {
                &fx.foreign_signer
            };
            h(&e.sign(&[key]).unwrap())
        })
        .collect();
    let rebuild = json!({
        "name": "rebuild-after-a-cut",
        "description": "the sigchain voided the thief's device from the cut: its entry is void, what depended on it is skipped, the epoch stays and the keys are stale",
        "entries": signed,
        "cut": {"device": h(&thief), "from_ms": cut},
        "skipped": rebuilt.skipped.iter().map(|s| json!({"seq": s.seq, "reason": format!("{:?}", s.reason)})).collect::<Vec<_>>(),
        "members": accounts,
        "epoch": rebuilt.state.epoch(),
        "head_seq": rebuilt.state.head().map(|h| h.0),
        "keys_stale": rebuilt.state.keys_stale(),
    });

    json!({
        "scenarios": [off, on, backdated, time, proof],
        "rebuild": [rebuild],
        "owner_device": h(&fx.foreign_device),
        "second_device": h(&fx.device),
        "thief_device": h(&thief),
        "thief_public": h(&thief_signer.public()),
        "known_rules": KNOWN_RULES.iter().map(|(v, hash)| json!({"version": v, "hash": h(hash)})).collect::<Vec<_>>(),
    })
}

const HISTORY: Delivery = Delivery::Catchup {
    now_ms: u64::MAX / 2,
};

fn sigchain_vectors(fx: &Fixture) -> Json {
    let root = DeviceSigner::from_seed(&bytes32("chain root"));
    let identity = DeviceSigner::from_seed(&bytes32("chain identity"));
    let manage = DeviceSigner::from_seed(&bytes32("chain manage"));
    let thief = DeviceSigner::from_seed(&bytes32("chain thief"));
    let (account, manage_id, thief_id) =
        (fx.account, id16("chain manage id"), id16("chain thief id"));
    let cert = |id: Id16, key: &DeviceSigner| DeviceCert {
        device: id,
        signing_key: key.public(),
        wrap_key: bytes32("chain wrap key"),
        platform: Platform::Mac,
        scope: DeviceScope::Manage,
        not_after: 0,
        created: 1_000,
        name_box: seal_device_name(
            &SecretKey::from_bytes(bytes32("ark")),
            &id,
            "MacBook Pro",
            &mut rng("device name"),
        )
        .unwrap(),
    };
    let entry = |prev: Option<&SigchainEntry>,
                 time: u64,
                 op: ChainOp,
                 signers: Vec<ChainSigner>| SigchainEntry {
        account,
        seq: prev.map_or(0, |p| p.seq + 1),
        prev_hash: prev.map_or(CHAIN_GENESIS, |p| p.hash()),
        time,
        op,
        signers,
    };
    let genesis = entry(
        None,
        1_000,
        ChainOp::Genesis {
            root_public: root.public(),
            identity_wrap: bytes32("chain identity wrap"),
            identity_sign: identity.public(),
        },
        vec![ChainSigner::Root],
    );
    let add = entry(
        Some(&genesis),
        2_000,
        ChainOp::DeviceAdd(cert(manage_id, &manage)),
        vec![ChainSigner::Root],
    );
    let add_thief = entry(
        Some(&add),
        5_000,
        ChainOp::DeviceAdd(cert(thief_id, &thief)),
        vec![ChainSigner::Device(manage_id)],
    );
    let cut = Clock {
        millis: 4_500,
        counter: 0,
        device: manage_id,
    };
    let revoke = entry(
        Some(&add_thief),
        6_000,
        ChainOp::DeviceRevoke {
            device: manage_id,
            trusted_until: Some(cut),
        },
        vec![ChainSigner::Root],
    );
    let new_root = DeviceSigner::from_seed(&bytes32("chain new root"));
    let rotate_root = entry(
        Some(&add),
        3_000,
        ChainOp::RootRotate {
            new_root_public: new_root.public(),
        },
        vec![ChainSigner::Root, ChainSigner::Device(manage_id)],
    );
    let closed = entry(
        Some(&add),
        3_000,
        ChainOp::AccountClosed,
        vec![ChainSigner::Device(manage_id)],
    );

    let mut state = ChainState::from_genesis(&genesis.sign(&[&root]).unwrap()).unwrap();
    state.apply(&add.sign(&[&root]).unwrap(), HISTORY).unwrap();
    let signed = |e: &SigchainEntry, keys: &[&DeviceSigner]| h(&e.sign(keys).unwrap());
    let mut thief_state = state.clone();
    thief_state
        .apply(&add_thief.sign(&[&manage]).unwrap(), HISTORY)
        .unwrap();
    thief_state
        .apply(&revoke.sign(&[&root]).unwrap(), HISTORY)
        .unwrap();
    let mut directory = Directory::new();
    thief_state.add_to_directory(&mut directory);

    let outcome = |state: &ChainState, signed: Vec<u8>| match state.clone().apply(&signed, HISTORY)
    {
        Ok(_) => json!({"ok": true}),
        Err(e) => json!({"ok": false, "error": error_name(&e)}),
    };
    let alone = entry(
        Some(&add),
        3_000,
        ChainOp::RootRotate {
            new_root_public: new_root.public(),
        },
        vec![ChainSigner::Root],
    );
    let data_cert = DeviceCert {
        scope: DeviceScope::Data,
        ..cert(id16("chain data id"), &thief)
    };
    let add_data = entry(
        Some(&add),
        3_000,
        ChainOp::DeviceAdd(data_cert),
        vec![ChainSigner::Device(manage_id)],
    );
    let mut with_data = state.clone();
    with_data
        .apply(&add_data.sign(&[&manage]).unwrap(), HISTORY)
        .unwrap();
    let escalate = entry(
        Some(&add_data),
        4_000,
        ChainOp::DeviceAdd(cert(id16("chain third id"), &thief)),
        vec![ChainSigner::Device(id16("chain data id"))],
    );
    let fork = entry(
        Some(&genesis),
        2_500,
        ChainOp::E2eeOn,
        vec![ChainSigner::Root],
    );

    let after_closed = {
        let mut closed_state = state.clone();
        closed_state
            .apply(&closed.sign(&[&manage]).unwrap(), HISTORY)
            .unwrap();
        let next = entry(
            Some(&closed),
            4_000,
            ChainOp::E2eeOn,
            vec![ChainSigner::Root],
        );
        outcome(&closed_state, next.sign(&[&root]).unwrap())
    };
    json!({
        "account": h(&account),
        "root": {"seed": h(&bytes32("chain root")), "public": h(&root.public())},
        "identity": {"public": h(&identity.public())},
        "manage_device": {"id": h(&manage_id), "public": h(&manage.public())},
        "entries": {
            "genesis": signed(&genesis, &[&root]),
            "device_add": signed(&add, &[&root]),
            "thief_device_add": signed(&add_thief, &[&manage]),
            "revoke_with_cut": signed(&revoke, &[&root]),
            "root_rotate": signed(&rotate_root, &[&root, &manage]),
            "account_closed": signed(&closed, &[&manage]),
        },
        "hashes": {"genesis": h(&genesis.hash()), "device_add": h(&add.hash()), "revoke_with_cut": h(&revoke.hash())},
        "after_revoke_with_cut": {
            "void_seqs": thief_state.void_seqs().iter().collect::<Vec<_>>(),
            "thief_device_known": thief_state.device(&thief_id).is_some(),
            "manage_device_cut": directory.get(&manage_id).and_then(|d| d.revoked_from).map(|c| h(&c.to_bytes())),
        },
        "negative": [
            {"name": "root-rotate-signed-by-root-alone", "error": error_name(&alone.sign(&[&root]).unwrap_err())},
            {"name": "data-device-adds-a-device", "result": outcome(&with_data, escalate.sign(&[&thief]).unwrap())},
            {"name": "second-entry-at-pinned-seq", "result": outcome(&state, fork.sign(&[&root]).unwrap())},
            {"name": "entry-after-account-closed", "result": after_closed},
        ],
        "pairing": {
            "signing_public": h(&manage.public()), "wrap_public": h(&bytes32("chain wrap key")),
            "commitment": h(&pairing_commitment(&manage.public(), &bytes32("chain wrap key"))),
            "code": h(&pairing_code(&manage.public(), &bytes32("chain wrap key"))),
        },
        "device_name": {
            "ark": h(&bytes32("ark")), "device": h(&manage_id),
            "box": h(&seal_device_name(&SecretKey::from_bytes(bytes32("ark")), &manage_id, "MacBook Pro", &mut rng("device name")).unwrap()),
            "name": "MacBook Pro",
        },
    })
}

// ---- Formats outside the cell -------------------------------------------------------------

fn formats(fx: &Fixture) -> Json {
    let key = SecretKey::from_bytes(bytes32("blob key"));
    let blob_id = id16("blob");
    let data: Vec<u8> = (0..250u32).map(|i| (i * 7) as u8).collect();
    let (header, chunks) =
        seal_blob(&key, &fx.dataset, &blob_id, 100, &data, &mut rng("blob")).unwrap();
    let open =
        |chunks: &[Vec<u8>]| match open_blob(&key, &fx.dataset, &blob_id, 100, header, chunks) {
            Ok(d) => json!({"ok": true, "sha256": h(&sha(&d))}),
            Err(e) => json!({"ok": false, "error": error_name(&e)}),
        };
    let signer = DeviceSigner::from_seed(&bytes32("blob signer"));
    let manifest = BlobManifest {
        dataset: fx.dataset,
        blob_id,
        chunk_size: 100,
        total_size: 250,
        header,
        stream_hash: BlobManifest::stream_hash_of(&chunks),
        device_id: fx.device,
    };
    let (empty_header, empty_chunks) = seal_blob(
        &key,
        &fx.dataset,
        &blob_id,
        100,
        &[],
        &mut rng("empty blob"),
    )
    .unwrap();
    let mut flipped = chunks.clone();
    flipped[1][3] ^= 1;

    let ack_signer = DeviceSigner::from_seed(&bytes32("ack signer"));
    let ack = SnapshotAck {
        dataset: fx.dataset,
        snapshot_id: id16("snapshot"),
        content_hash: bytes32("materialized rows"),
        device_id: fx.second_device,
    };

    let item_key = SecretKey::from_bytes(bytes32("item key"));
    let awareness_signer = DeviceSigner::from_seed(&bytes32("awareness signer"));
    let header_of = |counter: u64| AwarenessHeader {
        dataset: fx.dataset,
        scope_id: fx.scope(),
        device_id: fx.device,
        epoch: 1,
        counter,
    };
    let f1 = seal_awareness(
        &item_key,
        &header_of(1),
        b"cursor at 12",
        &awareness_signer,
        &mut rng("awareness 1"),
    )
    .unwrap();
    let f2 = seal_awareness(
        &item_key,
        &header_of(2),
        b"cursor at 14",
        &awareness_signer,
        &mut rng("awareness 2"),
    )
    .unwrap();
    let open_aw = |frame: &[u8], last: Option<u64>, key: &SecretKey, scope: &Id16| {
        let mut last = last;
        match parse_awareness(frame).and_then(|p| {
            p.open(
                key,
                &fx.dataset,
                scope,
                &awareness_signer.public(),
                &mut last,
            )
        }) {
            Ok(p) => json!({"ok": true, "payload": h(&p)}),
            Err(e) => json!({"ok": false, "error": error_name(&e)}),
        }
    };

    let recipient = WrapKeyPair::from_secret(bytes32("notification key"));
    let sender = DeviceSigner::from_seed(&bytes32("mailbox sender"));
    let (entry_id, sender_id) = (id16("mailbox entry"), id16("mailbox sender id"));
    let sealed = seal_mailbox(
        &recipient.public(),
        &fx.dataset,
        &entry_id,
        3,
        b"{\"item\":1}",
        &sender_id,
        &sender,
        &mut rng("mailbox"),
    )
    .unwrap();
    let impostor = DeviceSigner::from_seed(&bytes32("mailbox impostor"));
    let forged = seal_mailbox(
        &recipient.public(),
        &fx.dataset,
        &entry_id,
        3,
        b"{\"item\":1}",
        &sender_id,
        &impostor,
        &mut rng("mailbox forged"),
    )
    .unwrap();
    let known = |id: &Id16| (id == &sender_id).then(|| sender.public());
    let mb = |dataset: &Id16, entry: &Id16, sealed: &[u8], pinned: bool| {
        let lookup = |id: &Id16| if pinned { known(id) } else { None };
        match open_mailbox(&recipient, dataset, entry, sealed, lookup) {
            Ok(m) => {
                json!({"ok": true, "sender": h(&m.sender_device), "kind": m.kind, "payload": h(&m.payload)})
            }
            Err(e) => json!({"ok": false, "error": error_name(&e)}),
        }
    };

    json!({
        "blob": {
            "key": h(key.as_bytes()), "dataset": h(&fx.dataset), "blob_id": h(&blob_id), "chunk_size": 100,
            "plaintext_sha256": h(&sha(&data)), "plaintext_len": data.len(),
            "header": h(&header), "chunks": chunks.iter().map(|c| h(c)).collect::<Vec<_>>(),
            "manifest": {"signer_public": h(&signer.public()), "signed": h(&manifest.sign(&signer))},
            "empty": {"header": h(&empty_header), "chunks": empty_chunks.iter().map(|c| h(c)).collect::<Vec<_>>()},
            "positive": open(&chunks),
            "negative": [
                {"name": "chunks-reordered", "chunks": [h(&chunks[1]), h(&chunks[0]), h(&chunks[2])], "result": open(&[chunks[1].clone(), chunks[0].clone(), chunks[2].clone()])},
                {"name": "final-chunk-missing", "chunks": [h(&chunks[0]), h(&chunks[1])], "result": open(&chunks[..2])},
                {"name": "middle-chunk-dropped", "chunks": [h(&chunks[0]), h(&chunks[2])], "result": open(&[chunks[0].clone(), chunks[2].clone()])},
                {"name": "chunk-repeated", "chunks": [h(&chunks[0]), h(&chunks[0]), h(&chunks[2])], "result": open(&[chunks[0].clone(), chunks[0].clone(), chunks[2].clone()])},
                {"name": "chunk-after-final", "chunks": [h(&chunks[0]), h(&chunks[1]), h(&chunks[2]), h(&chunks[2])], "result": open(&[chunks[0].clone(), chunks[1].clone(), chunks[2].clone(), chunks[2].clone()])},
                {"name": "bit-flipped", "chunks": flipped.iter().map(|c| h(c)).collect::<Vec<_>>(), "result": open(&flipped)},
                {"name": "chunk-truncated", "chunks": [h(&chunks[0]), h(&chunks[1]), h(&chunks[2][..chunks[2].len() - 1])], "result": open(&[chunks[0].clone(), chunks[1].clone(), chunks[2][..chunks[2].len() - 1].to_vec()])},
            ],
        },
        "snapshot_ack": {
            "signer_public": h(&ack_signer.public()), "signed": h(&ack.sign(&ack_signer)),
            "confirms_for_writer": h(&fx.device),
            "confirms": ack.confirms(&id16("snapshot"), &bytes32("materialized rows"), &fx.device),
            "confirms_when_writer_is_the_acker": ack.confirms(&id16("snapshot"), &bytes32("materialized rows"), &fx.second_device),
        },
        "awareness": {
            "item_key": h(item_key.as_bytes()), "signer_public": h(&awareness_signer.public()),
            "scope_id": h(&fx.scope()),
            "frame_counter_1": h(&f1), "frame_counter_2": h(&f2),
            "positive": open_aw(&f1, None, &item_key, &fx.scope()),
            "negative": [
                {"name": "replayed-counter", "frame": "frame_counter_1", "last_counter": 1, "result": open_aw(&f1, Some(1), &item_key, &fx.scope())},
                {"name": "older-counter", "frame": "frame_counter_1", "last_counter": 2, "result": open_aw(&f1, Some(2), &item_key, &fx.scope())},
                {"name": "other-document", "frame": "frame_counter_2", "result": open_aw(&f2, None, &item_key, &id16("other doc"))},
                {"name": "other-item-key", "frame": "frame_counter_2", "result": open_aw(&f2, None, &SecretKey::from_bytes(bytes32("other item key")), &fx.scope())},
            ],
        },
        "mailbox": {
            "recipient_secret": h(&bytes32("notification key")), "recipient_public": h(&recipient.public()),
            "dataset": h(&fx.dataset), "entry_id": h(&entry_id),
            "sender_device": h(&sender_id), "sender_public": h(&sender.public()),
            "sealed": h(&sealed), "forged": h(&forged),
            "positive": mb(&fx.dataset, &entry_id, &sealed, true),
            "negative": [
                {"name": "other-dataset", "result": mb(&id16("other"), &entry_id, &sealed, true)},
                {"name": "other-entry-id", "result": mb(&fx.dataset, &id16("other"), &sealed, true)},
                {"name": "sender-not-pinned", "result": mb(&fx.dataset, &entry_id, &sealed, false)},
                {"name": "signed-by-another-key", "sealed": "forged", "result": mb(&fx.dataset, &entry_id, &forged, true)},
            ],
        },
    })
}

fn sha(bytes: &[u8]) -> [u8; 32] {
    use sha2::{Digest, Sha256};
    Sha256::digest(bytes).into()
}

// ---- The file -----------------------------------------------------------------------------

fn generate() -> String {
    let fx = Fixture::new();
    let doc = json!({
        "about": "Test vectors of the nookly-crypto crate (envelope v1). Generated by crates/nookly-crypto/tests/vectors.rs from fixed seeds; verify, never edit by hand. Regenerate with NOOKLY_UPDATE_VECTORS=1 cargo test --test vectors. Byte strings are lowercase hex.",
        "version": nookly_crypto::VERSION,
        "suite": nookly_crypto::SUITE,
        "cbor": cbor_vectors(),
        "padding": padding(),
        "key_schedule": key_schedule(&fx),
        "key_schedule_negative": key_schedule_negatives(&fx),
        "cells": cells(&fx),
        "batch": batch(&fx),
        "wraps": wraps(&fx),
        "recovery": recovery(&fx),
        "log": log_vectors(&fx),
        "sigchain": sigchain_vectors(&fx),
        "formats": formats(&fx),
    });
    let mut text = serde_json::to_string_pretty(&doc).expect("json");
    text.push('\n');
    text
}

#[test]
fn the_committed_vectors_are_what_the_generator_writes() {
    let generated = generate();
    let path = file();
    if std::env::var_os("NOOKLY_UPDATE_VECTORS").is_some() {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(&path, &generated).unwrap();
        return;
    }
    let committed = std::fs::read_to_string(&path).unwrap_or_else(|e| {
        panic!(
            "{}: {e}; run NOOKLY_UPDATE_VECTORS=1 cargo test --test vectors",
            path.display()
        )
    });
    assert!(
        committed == generated,
        "crypto-vectors.json is out of date; if the format change is deliberate run NOOKLY_UPDATE_VECTORS=1 cargo test --test vectors"
    );
}

#[test]
fn the_generator_is_deterministic() {
    assert_eq!(generate(), generate());
}

#[test]
fn every_primitive_has_positive_and_negative_vectors() {
    let doc: Json = serde_json::from_str(&generate()).unwrap();
    let names = |v: &Json| {
        v.as_array()
            .unwrap()
            .iter()
            .map(|c| c["name"].as_str().unwrap().to_owned())
            .collect::<Vec<_>>()
    };
    let negative = names(&doc["cells"]["negative"]);
    for needed in [
        "wrong-signature",
        "changed-aad-class",
        "wrong-class",
        "truncated-ciphertext",
        "wrong-kd",
        "swapped-rid",
        "swapped-fid",
        "bad-padding-bytes",
        "bad-padding-length",
        "wrong-epoch",
        "clock-ahead-shared",
        "device-revoked",
        "log-fork",
        "self-foreign-scope",
        "above-log-limit",
        "from-removed-member",
    ] {
        assert!(
            negative.iter().any(|n| n == needed),
            "negative cell vector {needed}"
        );
    }
    let positive = names(&doc["cells"]["positive"]);
    for needed in [
        "upsert",
        "tombstone",
        "space-row",
        "rekey",
        "yjs-update",
        "snapshot",
        "self-row",
        "guest-upsert",
    ] {
        assert!(
            positive.iter().any(|n| n == needed),
            "positive cell vector {needed}"
        );
    }
    assert_eq!(
        doc["recovery"]["parse_negative"][0]["result"]["error"],
        "Checksum"
    );
    assert_eq!(doc["formats"]["blob"]["negative"][0]["result"]["ok"], false);
    assert_eq!(doc["formats"]["blob"]["positive"]["ok"], true);
    // Every cell vector says what it is expected to do, and that matches what happened.
    for v in doc["cells"]["negative"].as_array().unwrap() {
        assert_eq!(v["ok"], false, "{}", v["name"]);
    }
    for v in doc["cells"]["positive"].as_array().unwrap() {
        assert_eq!(v["ok"], true, "{}", v["name"]);
    }
}
