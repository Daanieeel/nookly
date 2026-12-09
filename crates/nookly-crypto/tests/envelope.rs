mod common;

use common::{Fixture, Receiver};
use nookly_crypto::envelope::{open_cell, MAX_ENVELOPE_LEN};
use nookly_crypto::{check_rekey, Directory, KeyRing, Op, OpenContext, OpenError};

fn open(
    fx: &Fixture,
    receiver: Receiver,
    envelope: &[u8],
) -> Result<nookly_crypto::OpenedCell, OpenError> {
    let guest = fx.guest_keys();
    let keys: &KeyRing = match receiver {
        Receiver::Member => &fx.keys,
        Receiver::Guest => &guest,
    };
    open_cell(envelope, &fx.context(keys))
}

#[test]
fn every_positive_cell_opens_to_its_draft() {
    let fx = Fixture::new();
    for case in fx.positive_cells() {
        let opened = open(&fx, case.receiver, &case.envelope)
            .unwrap_or_else(|e| panic!("{}: {e:?}", case.name));
        assert_eq!(opened.signer_account, fx.account, "{}", case.name);
    }
    let upsert = open(&fx, Receiver::Member, &fx.seal(&fx.upsert(), "upsert")).unwrap();
    assert_eq!(upsert.content, fx.upsert().content);
    assert_eq!(upsert.header, fx.header(&fx.upsert()));
    let tombstone = open(&fx, Receiver::Member, &fx.seal(&fx.tombstone(), "t")).unwrap();
    assert_eq!(tombstone.header.op, Op::Tombstone);
    assert_eq!(tombstone.header.fid, None);
    assert_eq!(tombstone.header.rid, upsert.header.rid);
}

#[test]
fn every_negative_cell_fails_with_its_reason() {
    let fx = Fixture::new();
    for case in fx.negative_cells() {
        let result = open(&fx, case.receiver, &case.envelope);
        match &case.error {
            Some(expected) => assert_eq!(result.as_ref().err(), Some(expected), "{}", case.name),
            None => assert!(result.is_ok(), "{}: {result:?}", case.name),
        }
    }
}

#[test]
fn reasons_map_to_quarantine_and_parking() {
    let fx = Fixture::new();
    let reason = |name: &str| {
        let case = fx
            .negative_cells()
            .into_iter()
            .find(|c| c.name == name)
            .unwrap();
        case.error.unwrap().reason()
    };
    assert_eq!(reason("wrong-signature"), "decrypt");
    assert_eq!(reason("wrong-kd"), "decrypt");
    assert_eq!(reason("swapped-rid"), "scope");
    assert_eq!(reason("bad-padding-bytes"), "scope");
    assert_eq!(reason("wrong-class"), "role");
    assert_eq!(reason("unknown-version"), "unknown");
    assert_eq!(reason("missing-epoch-key"), "key");
}

#[test]
fn rekey_must_match_the_local_cell() {
    let fx = Fixture::new();
    let local = open(&fx, Receiver::Member, &fx.seal(&fx.upsert(), "upsert")).unwrap();
    let rekey = open(&fx, Receiver::Member, &fx.seal(&fx.rekey_draft(), "rekey")).unwrap();
    let value = local.content.row().unwrap().value.as_deref();
    assert_eq!(
        check_rekey(&rekey, &local.ct_hash, &local.header.clock, value),
        Ok(())
    );
    assert_eq!(
        check_rekey(&rekey, &[0; 32], &local.header.clock, value),
        Err(OpenError::RekeyMismatch)
    );
    assert_eq!(
        check_rekey(
            &rekey,
            &local.ct_hash,
            &local.header.clock,
            Some(b"\"other\"")
        ),
        Err(OpenError::RekeyMismatch)
    );
    assert_eq!(
        check_rekey(&local, &local.ct_hash, &local.header.clock, value),
        Err(OpenError::RekeyMismatch)
    );
}

#[test]
fn oversized_envelopes_are_refused_before_parsing() {
    let fx = Fixture::new();
    let huge = vec![0u8; MAX_ENVELOPE_LEN + 1];
    assert_eq!(
        open(&fx, Receiver::Member, &huge).err(),
        Some(OpenError::TooLarge)
    );
    let mut draft = fx.upsert();
    common::row_mut(&mut draft).value = Some(vec![b'a'; 1 << 20]);
    let err = nookly_crypto::seal_cell(&fx.keys, &draft, &fx.signer, &mut common::rng("huge"));
    assert_eq!(err, Err(nookly_crypto::envelope::SealError::TooLarge));
}

#[test]
fn an_empty_directory_parks_every_cell() {
    let fx = Fixture::new();
    let env = fx.seal(&fx.upsert(), "upsert");
    let empty = Directory::new();
    let result = open_cell(
        &env,
        &OpenContext {
            directory: &empty,
            ..fx.context(&fx.keys)
        },
    );
    assert_eq!(result.err(), Some(OpenError::UnknownSigner));
}
