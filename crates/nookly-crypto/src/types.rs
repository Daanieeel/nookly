//! Plain value types shared by every structure: ids, class, op, key domain, clock.

use sha2::{Digest, Sha256};

use crate::kdf::{frame, labels};

/// A 16 byte id: dataset, account, device, entity, share, `rid`, `fid`, `scope_id`.
pub type Id16 = [u8; 16];

/// The coarse plaintext class of a cell the server checks against the role.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
#[repr(u8)]
pub enum Class {
    Content = 1,
    Structure = 2,
    Comment = 3,
    Space = 4,
    Admin = 5,
    /// Only in personal datasets.
    Overlay = 6,
    /// Rows whose author is the signer (profile).
    SelfOwned = 7,
}

impl Class {
    pub const ALL: [Class; 7] = [
        Class::Content,
        Class::Structure,
        Class::Comment,
        Class::Space,
        Class::Admin,
        Class::Overlay,
        Class::SelfOwned,
    ];

    pub fn from_u64(n: u64) -> Option<Class> {
        Class::ALL.into_iter().find(|c| *c as u64 == n)
    }

    /// The row family on the server (FINDINGS T1): `content`, `structure`, `space` and `admin`
    /// rows may mix classes per `rid`; `comment`, `self` and `overlay` rows only with themselves.
    pub fn family(self) -> RowFamily {
        match self {
            Class::Content | Class::Structure | Class::Space | Class::Admin => RowFamily::Shared,
            Class::Comment => RowFamily::Comment,
            Class::Overlay => RowFamily::Overlay,
            Class::SelfOwned => RowFamily::SelfOwned,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Class::Content => "content",
            Class::Structure => "structure",
            Class::Comment => "comment",
            Class::Space => "space",
            Class::Admin => "admin",
            Class::Overlay => "overlay",
            Class::SelfOwned => "self",
        }
    }
}

/// Classes a `rid` may hold together (FINDINGS T1). A `rid` bound to one family refuses writes
/// of another family on any `fid`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum RowFamily {
    Shared,
    Comment,
    Overlay,
    SelfOwned,
}

/// What a cell does to its `(rid, fid)`.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
#[repr(u8)]
pub enum Op {
    Upsert = 1,
    Tombstone = 2,
    /// Same value and clock under a new key domain, by an owner.
    Rekey = 3,
    /// One Yjs update of a document (FINDINGS T19).
    YjsUpdate = 4,
    /// A Yjs snapshot of a document with the hash of its materialized rows (T19).
    Snapshot = 5,
}

impl Op {
    pub fn from_u64(n: u64) -> Option<Op> {
        match n {
            1 => Some(Op::Upsert),
            2 => Some(Op::Tombstone),
            3 => Some(Op::Rekey),
            4 => Some(Op::YjsUpdate),
            5 => Some(Op::Snapshot),
            _ => None,
        }
    }

    pub fn name(self) -> &'static str {
        match self {
            Op::Upsert => "upsert",
            Op::Tombstone => "tombstone",
            Op::Rekey => "rekey",
            Op::YjsUpdate => "yjs_update",
            Op::Snapshot => "snapshot",
        }
    }
}

/// The key domain `kd` of a cell (FINDINGS 20): one tag byte, then the share id or the
/// hash of several share ids. At most 17 bytes.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum KeyDomain {
    /// `0x00`: the whole Space, members only.
    Space,
    /// `0x01 || share_id`: one guest share.
    Share(Id16),
    /// `0x02 || hash16(sorted share ids)`: an item in several shares.
    Shares(Id16),
}

impl KeyDomain {
    /// The domain of an item in `share_ids` (order and duplicates do not matter). No share is
    /// [`KeyDomain::Space`], one is [`KeyDomain::Share`].
    pub fn for_shares(share_ids: &[Id16]) -> KeyDomain {
        let mut ids = share_ids.to_vec();
        ids.sort_unstable();
        ids.dedup();
        match ids.as_slice() {
            [] => KeyDomain::Space,
            [one] => KeyDomain::Share(*one),
            many => {
                let mut parts: Vec<&[u8]> = vec![labels::KD_SHARES];
                parts.extend(many.iter().map(|id| id.as_slice()));
                let digest = Sha256::digest(frame(&parts));
                KeyDomain::Shares(first16(&digest))
            }
        }
    }

    pub fn to_bytes(&self) -> Vec<u8> {
        match self {
            KeyDomain::Space => vec![0],
            KeyDomain::Share(id) => [&[1u8][..], id].concat(),
            KeyDomain::Shares(hash) => [&[2u8][..], hash].concat(),
        }
    }

    pub fn from_bytes(bytes: &[u8]) -> Option<KeyDomain> {
        match bytes {
            [0] => Some(KeyDomain::Space),
            [1, rest @ ..] => rest.try_into().ok().map(KeyDomain::Share),
            [2, rest @ ..] => rest.try_into().ok().map(KeyDomain::Shares),
            _ => None,
        }
    }
}

/// The largest wall time and counter the text clock `<13 digits>-<6 digits>-<device>` holds.
pub const MAX_CLOCK_MILLIS: u64 = 9_999_999_999_999;
pub const MAX_CLOCK_COUNTER: u32 = 999_999;
/// The device of clocks the old server stamped itself (`...-server`). `server` sorts after
/// every hex device id as text, and all ones sorts after every device id as bytes.
pub const SERVER_DEVICE: Id16 = [0xff; 16];

/// A hybrid logical clock in 28 bytes (spike 5): `u64be millis || u32be counter || device`.
/// Byte order is clock order, as string order is for the text form.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct Clock {
    pub millis: u64,
    pub counter: u32,
    pub device: Id16,
}

impl Clock {
    pub const LEN: usize = 28;

    pub fn to_bytes(&self) -> [u8; 28] {
        let mut out = [0u8; 28];
        out[..8].copy_from_slice(&self.millis.to_be_bytes());
        out[8..12].copy_from_slice(&self.counter.to_be_bytes());
        out[12..].copy_from_slice(&self.device);
        out
    }

    /// `None` unless 28 bytes whose time and counter fit the text form.
    pub fn from_bytes(bytes: &[u8]) -> Option<Clock> {
        let bytes: &[u8; 28] = bytes.try_into().ok()?;
        let clock = Clock {
            millis: u64::from_be_bytes(bytes[..8].try_into().ok()?),
            counter: u32::from_be_bytes(bytes[8..12].try_into().ok()?),
            device: bytes[12..].try_into().ok()?,
        };
        (clock.millis <= MAX_CLOCK_MILLIS && clock.counter <= MAX_CLOCK_COUNTER).then_some(clock)
    }

    /// Reads the text clock of the sync engine (`hlc.ts`): 13 digits, `-`, 6 digits, `-`, and
    /// a device id of 32 lowercase hex digits or `server`.
    pub fn parse_text(text: &str) -> Option<Clock> {
        let (millis, rest) = text.split_at_checked(13)?;
        let rest = rest.strip_prefix('-')?;
        let (counter, rest) = rest.split_at_checked(6)?;
        let device = rest.strip_prefix('-')?;
        if !millis
            .bytes()
            .chain(counter.bytes())
            .all(|b| b.is_ascii_digit())
        {
            return None;
        }
        let device = if device == "server" {
            SERVER_DEVICE
        } else {
            parse_hex16(device)?
        };
        Some(Clock {
            millis: millis.parse().ok()?,
            counter: counter.parse().ok()?,
            device,
        })
    }

    /// The text form; [`Clock::parse_text`] reads it back.
    pub fn to_text(&self) -> String {
        let device = if self.device == SERVER_DEVICE {
            "server".to_owned()
        } else {
            crate::hex(&self.device)
        };
        format!("{:013}-{:06}-{device}", self.millis, self.counter)
    }
}

fn parse_hex16(text: &str) -> Option<Id16> {
    if text.len() != 32 || !text.bytes().all(|b| matches!(b, b'0'..=b'9' | b'a'..=b'f')) {
        return None;
    }
    let mut out = [0u8; 16];
    for (i, byte) in out.iter_mut().enumerate() {
        *byte = u8::from_str_radix(&text[2 * i..2 * i + 2], 16).ok()?;
    }
    Some(out)
}

/// The text form of an account id as row keys hold it: a lowercase UUID with dashes.
pub fn uuid_text(id: &Id16) -> String {
    let h = crate::hex(id);
    format!(
        "{}-{}-{}-{}-{}",
        &h[..8],
        &h[8..12],
        &h[12..16],
        &h[16..20],
        &h[20..]
    )
}

pub(crate) fn first16(bytes: &[u8]) -> Id16 {
    let mut out = [0u8; 16];
    out.copy_from_slice(&bytes[..16]);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn key_domain_bytes_round_trip_and_stay_at_17() {
        let a = [7u8; 16];
        let b = [9u8; 16];
        assert_eq!(KeyDomain::for_shares(&[]), KeyDomain::Space);
        assert_eq!(KeyDomain::for_shares(&[a, a]), KeyDomain::Share(a));
        let multi = KeyDomain::for_shares(&[b, a]);
        assert_eq!(multi, KeyDomain::for_shares(&[a, b, a]));
        for kd in [KeyDomain::Space, KeyDomain::Share(a), multi] {
            let bytes = kd.to_bytes();
            assert!(bytes.len() <= 17);
            assert_eq!(KeyDomain::from_bytes(&bytes), Some(kd));
        }
        assert_eq!(KeyDomain::from_bytes(&[]), None);
        assert_eq!(KeyDomain::from_bytes(&[0, 0]), None);
        assert_eq!(KeyDomain::from_bytes(&[1; 16]), None);
        assert_eq!(KeyDomain::from_bytes(&[3; 17]), None);
    }

    #[test]
    fn binary_clock_keeps_text_order() {
        let texts = [
            "0001733700000000-000001-00000000000000000000000000000000",
            "1733700000000-000001-0123456789abcdef0123456789abcdef",
            "1733700000000-000001-f123456789abcdef0123456789abcdef",
            "1733700000000-000001-server",
            "1733700000000-000002-0123456789abcdef0123456789abcdef",
            "1733700000001-000000-0123456789abcdef0123456789abcdef",
        ];
        assert!(Clock::parse_text(texts[0]).is_none());
        let clocks: Vec<Clock> = texts[1..]
            .iter()
            .map(|t| Clock::parse_text(t).unwrap())
            .collect();
        for pair in clocks.windows(2) {
            assert!(pair[0] < pair[1]);
            assert!(pair[0].to_bytes() < pair[1].to_bytes());
        }
        for (clock, text) in clocks.iter().zip(&texts[1..]) {
            assert_eq!(clock.to_text(), *text);
            assert_eq!(Clock::from_bytes(&clock.to_bytes()), Some(*clock));
        }
    }

    #[test]
    fn refuses_clocks_the_text_form_cannot_hold() {
        let mut bytes = Clock {
            millis: MAX_CLOCK_MILLIS + 1,
            counter: 0,
            device: [0; 16],
        }
        .to_bytes();
        assert_eq!(Clock::from_bytes(&bytes), None);
        bytes = Clock {
            millis: 0,
            counter: MAX_CLOCK_COUNTER + 1,
            device: [0; 16],
        }
        .to_bytes();
        assert_eq!(Clock::from_bytes(&bytes), None);
        assert_eq!(Clock::from_bytes(&[0; 27]), None);
        assert!(
            Clock::parse_text("1733700000000-000001-0123456789ABCDEF0123456789abcdef").is_none()
        );
        assert!(
            Clock::parse_text("1733700000000-00001-0123456789abcdef0123456789abcdef").is_none()
        );
    }
}
