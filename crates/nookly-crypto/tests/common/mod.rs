//! A fixed Space with one owner account, two devices and two epochs, shared by the envelope
//! tests and the vector generator. Every secret comes from a label, never from randomness.
#![allow(dead_code)]

use nookly_crypto::envelope::CellBody;
use nookly_crypto::envelope::{CellHeader, RoleCheck, RoleViolation};
use nookly_crypto::kdf::SecretKey;
use nookly_crypto::{
    CellContent, CellDraft, Class, Clock, DeviceSigner, Directory, Id16, KeyDomain, KeyRing, Op,
};
use rand_chacha::rand_core::SeedableRng;
use rand_chacha::ChaCha20Rng;
use sha2::{Digest, Sha256};

/// 32 bytes named by a label.
pub fn bytes32(label: &str) -> [u8; 32] {
    Sha256::digest(format!("nookly test vector: {label}")).into()
}

pub fn row_mut(draft: &mut CellDraft) -> &mut CellContent {
    match &mut draft.content {
        CellBody::Row(row) => row,
        _ => panic!("not a row draft"),
    }
}

pub fn row(draft: &CellDraft) -> &CellContent {
    draft.content.row().expect("a row draft")
}

pub fn id16(label: &str) -> Id16 {
    bytes32(label)[..16].try_into().unwrap()
}

/// A deterministic RNG per label, so adding a vector never shifts the others.
pub fn rng(label: &str) -> ChaCha20Rng {
    ChaCha20Rng::from_seed(bytes32(&format!("rng {label}")))
}

pub struct Fixture {
    pub dataset: Id16,
    pub account: Id16,
    pub other_account: Id16,
    pub device: Id16,
    pub signer: DeviceSigner,
    pub second_device: Id16,
    pub second_signer: DeviceSigner,
    pub legacy_device: Id16,
    pub foreign_device: Id16,
    pub foreign_signer: DeviceSigner,
    pub srk0: SecretKey,
    pub srk1: SecretKey,
    pub entity: Id16,
    pub share: Id16,
    pub keys: KeyRing,
    pub directory: Directory,
}

impl Fixture {
    pub fn new() -> Fixture {
        let dataset = id16("dataset");
        let account = id16("account");
        let other_account = id16("other account");
        let device = id16("device");
        let signer = DeviceSigner::from_seed(&bytes32("device seed"));
        let second_device = id16("second device");
        let second_signer = DeviceSigner::from_seed(&bytes32("second device seed"));
        let legacy_device = id16("legacy device");
        let foreign_device = id16("foreign device");
        let foreign_signer = DeviceSigner::from_seed(&bytes32("foreign device seed"));
        let srk0 = SecretKey::from_bytes(bytes32("srk 0"));
        let srk1 = SecretKey::from_bytes(bytes32("srk 1"));
        let mut keys = KeyRing::new(dataset);
        keys.add_space_key(0, srk0.clone());
        keys.add_space_key(1, srk1.clone());
        let mut directory = Directory::new();
        directory.add_device(device, account, signer.public());
        directory.add_device(second_device, account, second_signer.public());
        directory.add_legacy_device(legacy_device, account);
        directory.add_device(foreign_device, other_account, foreign_signer.public());
        Fixture {
            dataset,
            account,
            other_account,
            device,
            signer,
            second_device,
            second_signer,
            legacy_device,
            foreign_device,
            foreign_signer,
            srk0,
            srk1,
            entity: id16("entity"),
            share: id16("share"),
            keys,
            directory,
        }
    }

    /// The time the receiver's clock shows in the tests: a minute after the fixture's cells.
    pub const NOW: u64 = 1_765_000_060_000;

    pub fn context<'a>(&'a self, keys: &'a KeyRing) -> nookly_crypto::OpenContext<'a> {
        nookly_crypto::OpenContext {
            keys,
            directory: &self.directory,
            roles: &FixtureRoles,
            now_millis: Self::NOW,
            dataset_kind: nookly_crypto::envelope::DatasetKind::Shared,
            log: None,
            arrival: nookly_crypto::envelope::Arrival::History {
                after_removal: false,
            },
        }
    }

    pub fn scope(&self) -> Id16 {
        self.keys.scope_id(&self.entity).unwrap()
    }

    pub fn clock(&self, millis: u64, counter: u32) -> Clock {
        Clock {
            millis,
            counter,
            device: self.device,
        }
    }

    pub fn log_hash(&self) -> [u8; 16] {
        bytes32("log entry 7")[..16].try_into().unwrap()
    }

    /// An upsert of a block's text in epoch 1.
    pub fn upsert(&self) -> CellDraft {
        CellDraft {
            scope_id: Some(self.scope()),
            class: Class::Content,
            op: Op::Upsert,
            epoch: 1,
            kd: KeyDomain::Space,
            clock: self.clock(1_765_000_000_000, 1),
            base_clock: Some(Clock {
                millis: 1_764_000_000_000,
                counter: 3,
                device: self.second_device,
            }),
            log_seq: 7,
            log_hash: self.log_hash(),
            device_id: self.device,
            prev_ct_hash: None,
            content: CellBody::Row(CellContent {
                table: "blocks".into(),
                pk: vec!["0193a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b".into()],
                field: Some("content".into()),
                value: Some(br#""Buy milk and bread""#.to_vec()),
            }),
        }
    }

    pub fn tombstone(&self) -> CellDraft {
        let mut draft = self.upsert();
        draft.op = Op::Tombstone;
        draft.class = Class::Structure;
        draft.base_clock = None;
        let row = row_mut(&mut draft);
        row.field = None;
        row.value = None;
        draft
    }

    /// A label rename: a Space table, no scope.
    pub fn space_row(&self) -> CellDraft {
        let mut draft = self.upsert();
        draft.scope_id = None;
        draft.class = Class::Space;
        draft.base_clock = None;
        draft.content = CellBody::Row(CellContent {
            table: "labels".into(),
            pk: vec!["0193a1b2-0000-7000-8000-00000000abcd".into()],
            field: Some("name".into()),
            value: Some(br#""Groceries""#.to_vec()),
        });
        draft
    }

    /// The author's own profile row: class self, scope_id and pk are the account.
    pub fn self_row(&self) -> CellDraft {
        let mut draft = self.upsert();
        draft.scope_id = Some(self.account);
        draft.class = Class::SelfOwned;
        draft.base_clock = None;
        draft.content = CellBody::Row(CellContent {
            table: "members".into(),
            pk: vec![nookly_crypto::types::uuid_text(&self.account)],
            field: Some("name".into()),
            value: Some(br#""Ada""#.to_vec()),
        });
        draft
    }

    pub fn header(&self, draft: &CellDraft) -> CellHeader {
        let index = self.keys.index_key_for(draft.scope_id.as_ref()).unwrap();
        let c = row(draft);
        CellHeader {
            dataset: self.dataset,
            scope_id: draft.scope_id,
            class: draft.class,
            op: draft.op,
            rid: nookly_crypto::kdf::rid(&index, &c.table, &c.pk),
            fid: c
                .field
                .as_deref()
                .map(|f| nookly_crypto::kdf::fid(&index, &c.table, f)),
            epoch: draft.epoch,
            kd: draft.kd,
            clock: draft.clock,
            base_clock: draft.base_clock,
            log_seq: draft.log_seq,
            log_hash: draft.log_hash,
            device_id: draft.device_id,
            prev_ct_hash: draft.prev_ct_hash,
        }
    }
}

/// The role matrix of the fixture: block text is `content`, block tombstones `structure`,
/// label names `space`. Any other table is unknown.
pub struct FixtureRoles;

impl RoleCheck for FixtureRoles {
    fn check(
        &self,
        header: &CellHeader,
        content: &CellContent,
        _: &Id16,
    ) -> Result<(), RoleViolation> {
        let expected = match (content.table.as_str(), content.field.as_deref()) {
            ("blocks", Some("content")) => Class::Content,
            ("blocks", None) => Class::Structure,
            ("labels", Some("name")) => Class::Space,
            ("members", Some("name")) => Class::SelfOwned,
            _ => return Err(RoleViolation::UnknownTable),
        };
        if header.class == expected {
            Ok(())
        } else {
            Err(RoleViolation::Role)
        }
    }
}

use nookly_crypto::cbor::{self, Value};
use nookly_crypto::envelope::{parse_envelope, seal_parts};
use nookly_crypto::{seal_cell, OpenError};

pub fn reassemble(aad: &[u8], nonce: &[u8], ct: &[u8], sig: &[u8]) -> Vec<u8> {
    cbor::encode(&Value::Array(vec![
        Value::Bytes(aad.to_vec()),
        Value::Bytes(nonce.to_vec()),
        Value::Bytes(ct.to_vec()),
        Value::Bytes(sig.to_vec()),
    ]))
}

/// The header map with `key` set to `value` (or removed when `None`).
pub fn edit_aad(aad: &[u8], key: u64, value: Option<Value>) -> Vec<u8> {
    let Value::Map(mut pairs) = cbor::decode(aad).unwrap() else {
        panic!("header is a map")
    };
    pairs.retain(|(k, _)| *k != Value::Uint(key));
    if let Some(value) = value {
        pairs.push((Value::Uint(key), value));
    }
    cbor::encode(&Value::Map(pairs))
}

/// A plaintext map with an explicit pad, for padding vectors.
pub fn plaintext_with_pad(content: &CellContent, pad: Vec<u8>) -> Vec<u8> {
    let mut pairs = vec![
        (Value::Uint(1), Value::Text(content.table.clone())),
        (
            Value::Uint(2),
            Value::Array(content.pk.iter().map(|p| Value::Text(p.clone())).collect()),
        ),
        (Value::Uint(5), Value::Bytes(pad)),
    ];
    if let (Some(field), Some(value)) = (&content.field, &content.value) {
        pairs.push((Value::Uint(3), Value::Text(field.clone())));
        pairs.push((Value::Uint(4), Value::Bytes(value.clone())));
    }
    cbor::encode(&Value::Map(pairs))
}

pub struct CellCase {
    pub name: &'static str,
    pub description: &'static str,
    pub receiver: Receiver,
    pub envelope: Vec<u8>,
    /// `None` when the cell opens.
    pub error: Option<OpenError>,
}

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Receiver {
    /// Holds `SRK_0` and `SRK_1`.
    Member,
    /// Holds only `DK_1(share)` and the item index key of the fixture's entity.
    Guest,
}

impl Receiver {
    pub fn name(self) -> &'static str {
        match self {
            Receiver::Member => "member",
            Receiver::Guest => "guest",
        }
    }
}

impl Fixture {
    pub fn guest_keys(&self) -> KeyRing {
        let mut keys = KeyRing::new(self.dataset);
        let kd = KeyDomain::Share(self.share);
        keys.add_domain_key(1, kd, self.keys.domain_key(1, &kd).unwrap());
        keys.add_item_index_key(
            self.scope(),
            self.keys.index_key_for(Some(&self.scope())).unwrap(),
        );
        keys
    }

    pub fn seal(&self, draft: &CellDraft, label: &str) -> Vec<u8> {
        seal_cell(&self.keys, draft, &self.signer, &mut rng(label)).unwrap()
    }

    fn nonce(label: &str) -> [u8; 24] {
        bytes32(&format!("nonce {label}"))[..24].try_into().unwrap()
    }

    /// A validly signed cell built from parts: what a hostile member with the keys can send.
    fn forge(
        &self,
        header: &CellHeader,
        key_epoch: u32,
        key_kd: KeyDomain,
        plaintext: &[u8],
        label: &str,
    ) -> Vec<u8> {
        let key = self
            .keys
            .cell_key(key_epoch, &key_kd, header.scope_id.as_ref())
            .unwrap();
        seal_parts(
            &header.to_aad(),
            &key,
            plaintext,
            Self::nonce(label),
            &self.signer,
        )
    }

    fn forge_aad(&self, aad: &[u8], draft: &CellDraft, label: &str) -> Vec<u8> {
        let key = self
            .keys
            .cell_key(draft.epoch, &draft.kd, draft.scope_id.as_ref())
            .unwrap();
        seal_parts(
            aad,
            &key,
            &draft.content.to_plaintext(),
            Self::nonce(label),
            &self.signer,
        )
    }

    pub fn rekey_draft(&self) -> CellDraft {
        let previous = parse_envelope(&self.seal(&self.upsert(), "upsert")).unwrap();
        let mut draft = self.upsert();
        draft.op = Op::Rekey;
        draft.kd = KeyDomain::Share(self.share);
        draft.prev_ct_hash = Some(previous.ct_hash());
        draft
    }

    pub fn positive_cells(&self) -> Vec<CellCase> {
        let ok = |name, description, receiver, envelope| CellCase {
            name,
            description,
            receiver,
            envelope,
            error: None,
        };
        let mut shared = self.upsert();
        shared.kd = KeyDomain::Share(self.share);
        vec![
            ok(
                "upsert",
                "a block's text, epoch 1, domain space",
                Receiver::Member,
                self.seal(&self.upsert(), "upsert"),
            ),
            ok(
                "tombstone",
                "the block's tombstone: table and pk only, no fid",
                Receiver::Member,
                self.seal(&self.tombstone(), "tombstone"),
            ),
            ok(
                "space-row",
                "a label name: Space table, no scope_id, K_index",
                Receiver::Member,
                self.seal(&self.space_row(), "space-row"),
            ),
            ok(
                "rekey",
                "the upsert moved into a share's domain, prev_ct_hash of the upsert",
                Receiver::Member,
                self.seal(&self.rekey_draft(), "rekey"),
            ),
            ok(
                "guest-upsert",
                "a cell in a share's domain, opened by a guest of that share",
                Receiver::Guest,
                self.seal(&shared, "guest-upsert"),
            ),
        ]
    }

    pub fn negative_cells(&self) -> Vec<CellCase> {
        use nookly_crypto::envelope::aad_key;
        let upsert = self.upsert();
        let good = self.seal(&upsert, "upsert");
        let env = parse_envelope(&good).unwrap();
        let header = self.header(&upsert);
        let pt = upsert.content.to_plaintext();
        let mut cases = Vec::new();
        let mut add = |name, description, envelope, error| {
            cases.push(CellCase {
                name,
                description,
                receiver: Receiver::Member,
                envelope,
                error: Some(error),
            })
        };

        let mut sig = env.sig;
        sig[63] ^= 0x01;
        add(
            "wrong-signature",
            "one bit of the signature flipped",
            reassemble(&env.aad, &env.nonce, &env.ct, &sig),
            OpenError::BadSignature,
        );

        let class_changed = edit_aad(&env.aad, aad_key::CLASS, Some(Value::Uint(3)));
        add(
            "changed-aad-class",
            "class changed in the header after signing",
            reassemble(&class_changed, &env.nonce, &env.ct, &env.sig),
            OpenError::BadSignature,
        );

        let epoch_changed = edit_aad(&env.aad, aad_key::EPOCH, Some(Value::Uint(0)));
        add(
            "changed-aad-epoch",
            "epoch changed in the header after signing",
            reassemble(&epoch_changed, &env.nonce, &env.ct, &env.sig),
            OpenError::BadSignature,
        );

        let other_signer = seal_parts(
            &env.aad,
            &self
                .keys
                .cell_key(1, &KeyDomain::Space, Some(&self.scope()))
                .unwrap(),
            &pt,
            env.nonce,
            &self.second_signer,
        );
        add(
            "signed-by-other-device",
            "header names one device, another device of the account signed",
            other_signer,
            OpenError::BadSignature,
        );

        add(
            "truncated-ciphertext",
            "the last 4 bytes of the ciphertext cut off",
            reassemble(&env.aad, &env.nonce, &env.ct[..env.ct.len() - 4], &env.sig),
            OpenError::BadSignature,
        );

        add(
            "ciphertext-shorter-than-tag",
            "a ciphertext of 15 bytes",
            reassemble(&env.aad, &env.nonce, &env.ct[..15], &env.sig),
            OpenError::Malformed("ciphertext shorter than the tag"),
        );

        let mut wrong_class = upsert.clone();
        wrong_class.class = Class::Comment;
        add(
            "wrong-class",
            "block text declared as class comment, validly signed",
            self.seal(&wrong_class, "wrong-class"),
            OpenError::Role,
        );

        let kd_header = CellHeader {
            kd: KeyDomain::Share(self.share),
            ..header.clone()
        };
        add(
            "wrong-kd",
            "header says the share's domain, sealed with the space domain key",
            self.forge(&kd_header, 1, KeyDomain::Space, &pt, "wrong-kd"),
            OpenError::Decrypt,
        );

        let epoch_header = CellHeader {
            epoch: 0,
            ..header.clone()
        };
        add(
            "wrong-epoch",
            "header says epoch 0, sealed with the epoch 1 key",
            self.forge(&epoch_header, 1, KeyDomain::Space, &pt, "wrong-epoch"),
            OpenError::Decrypt,
        );

        let mut later = KeyRing::new(self.dataset);
        later.add_space_key(0, self.srk0.clone());
        later.add_space_key(2, SecretKey::from_bytes(bytes32("srk 2")));
        let mut epoch2 = upsert.clone();
        epoch2.epoch = 2;
        add(
            "missing-epoch-key",
            "a cell of epoch 2, the receiver holds epochs 0 and 1",
            seal_cell(&later, &epoch2, &self.signer, &mut rng("missing-epoch-key")).unwrap(),
            OpenError::MissingKey,
        );

        let index = self.keys.index_key_for(Some(&self.scope())).unwrap();
        let swapped_rid = CellHeader {
            rid: nookly_crypto::kdf::rid(&index, "blocks", &["another-block".into()]),
            ..header.clone()
        };
        add(
            "swapped-rid",
            "rid of another row, plaintext of this one",
            self.forge(&swapped_rid, 1, KeyDomain::Space, &pt, "swapped-rid"),
            OpenError::RidMismatch,
        );

        let swapped_fid = CellHeader {
            fid: Some(nookly_crypto::kdf::fid(&index, "blocks", "position")),
            ..header.clone()
        };
        add(
            "swapped-fid",
            "fid of another field, plaintext of this one",
            self.forge(&swapped_fid, 1, KeyDomain::Space, &pt, "swapped-fid"),
            OpenError::FidMismatch,
        );

        let canonical_pad =
            nookly_crypto::envelope::pad_len(plaintext_with_pad(row(&upsert), vec![]).len());
        let mut nonzero = vec![0u8; canonical_pad];
        nonzero[0] = 1;
        add(
            "bad-padding-bytes",
            "a pad of the right length that is not all zero",
            self.forge(
                &header,
                1,
                KeyDomain::Space,
                &plaintext_with_pad(row(&upsert), nonzero),
                "bad-padding-bytes",
            ),
            OpenError::BadPadding,
        );

        add(
            "bad-padding-length",
            "a zero pad 32 bytes longer than the rule says",
            self.forge(
                &header,
                1,
                KeyDomain::Space,
                &plaintext_with_pad(row(&upsert), vec![0; canonical_pad + 32]),
                "bad-padding-length",
            ),
            OpenError::BadPadding,
        );

        let tombstone_pt = self.tombstone().content.to_plaintext();
        add(
            "upsert-with-tombstone-plaintext",
            "an upsert header (fid set) over a plaintext without field",
            self.forge(
                &header,
                1,
                KeyDomain::Space,
                &tombstone_pt,
                "upsert-with-tombstone-plaintext",
            ),
            OpenError::Shape,
        );

        add(
            "unknown-version",
            "v = 2",
            self.forge_aad(
                &edit_aad(&env.aad, aad_key::V, Some(Value::Uint(2))),
                &upsert,
                "unknown-version",
            ),
            OpenError::UnknownVersion,
        );

        add(
            "unknown-suite",
            "suite = 2",
            self.forge_aad(
                &edit_aad(&env.aad, aad_key::SUITE, Some(Value::Uint(2))),
                &upsert,
                "unknown-suite",
            ),
            OpenError::UnknownVersion,
        );

        add(
            "unknown-class",
            "class = 9",
            self.forge_aad(
                &edit_aad(&env.aad, aad_key::CLASS, Some(Value::Uint(9))),
                &upsert,
                "unknown-class",
            ),
            OpenError::UnknownClass,
        );

        let mut unknown_table = upsert.clone();
        row_mut(&mut unknown_table).table = "flashcards_v9".into();
        add(
            "unknown-table",
            "a table this client does not know",
            self.seal(&unknown_table, "unknown-table"),
            OpenError::UnknownTable,
        );

        add(
            "unknown-header-field",
            "an extra header field 99",
            self.forge_aad(
                &edit_aad(&env.aad, 99, Some(Value::Uint(1))),
                &upsert,
                "unknown-header-field",
            ),
            OpenError::Malformed("unknown header field"),
        );

        let mut non_shortest = vec![env.aad[0], 0x18];
        non_shortest.extend_from_slice(&env.aad[1..]);
        add(
            "non-canonical-header",
            "header key 1 written as 0x18 0x01",
            self.forge_aad(&non_shortest, &upsert, "non-canonical-header"),
            OpenError::Malformed("header is not a map"),
        );

        let tomb_fid = CellHeader {
            op: Op::Tombstone,
            class: Class::Structure,
            base_clock: None,
            ..header.clone()
        };
        add(
            "tombstone-with-fid",
            "a tombstone header that carries a fid",
            self.forge(
                &tomb_fid,
                1,
                KeyDomain::Space,
                &tombstone_pt,
                "tombstone-with-fid",
            ),
            OpenError::Malformed("fields do not fit the op"),
        );

        let rekey_no_prev = CellHeader {
            op: Op::Rekey,
            prev_ct_hash: None,
            ..header.clone()
        };
        add(
            "rekey-without-prev-hash",
            "a rekey header without prev_ct_hash",
            self.forge(
                &rekey_no_prev,
                1,
                KeyDomain::Space,
                &pt,
                "rekey-without-prev-hash",
            ),
            OpenError::Malformed("fields do not fit the op"),
        );

        let other_dataset = CellHeader {
            dataset: id16("another dataset"),
            ..header.clone()
        };
        add(
            "wrong-dataset",
            "a cell of another dataset",
            self.forge(&other_dataset, 1, KeyDomain::Space, &pt, "wrong-dataset"),
            OpenError::WrongDataset,
        );

        let foreign_clock = CellHeader {
            clock: Clock {
                device: self.foreign_device,
                ..header.clock
            },
            ..header.clone()
        };
        add(
            "foreign-clock-device",
            "the clock names a device of another account",
            self.forge(
                &foreign_clock,
                1,
                KeyDomain::Space,
                &pt,
                "foreign-clock-device",
            ),
            OpenError::ForeignClock,
        );

        let legacy_clock = CellHeader {
            clock: Clock {
                device: self.legacy_device,
                ..header.clock
            },
            ..header.clone()
        };
        let legacy_ok = self.forge(
            &legacy_clock,
            1,
            KeyDomain::Space,
            &pt,
            "legacy-clock-device",
        );

        let legacy_signer = CellHeader {
            device_id: self.legacy_device,
            ..header.clone()
        };
        add(
            "legacy-signer",
            "signed in the name of a legacy device, which has no key",
            self.forge(&legacy_signer, 1, KeyDomain::Space, &pt, "legacy-signer"),
            OpenError::LegacySigner,
        );

        let unknown_signer = CellHeader {
            device_id: id16("unknown device"),
            ..header.clone()
        };
        add(
            "unknown-signer",
            "a device the receiver's directory does not list yet",
            self.forge(&unknown_signer, 1, KeyDomain::Space, &pt, "unknown-signer"),
            OpenError::UnknownSigner,
        );

        cases.push(CellCase {
            name: "legacy-clock-device",
            description: "a migrated cell: the clock names a legacy device of the signer's account",
            receiver: Receiver::Member,
            envelope: legacy_ok,
            error: None,
        });

        let mut guest_space = upsert.clone();
        guest_space.kd = KeyDomain::Space;
        cases.push(CellCase {
            name: "guest-without-domain",
            description: "a guest gets a cell of the space domain it holds no key for",
            receiver: Receiver::Guest,
            envelope: self.seal(&guest_space, "guest-without-domain"),
            error: Some(OpenError::MissingKey),
        });
        cases
    }
}
