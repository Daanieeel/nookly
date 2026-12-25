//! The recovery key: 12 words of the BIP39 English list (FINDINGS 36).
//!
//! 128 bits of entropy plus a 4 bit checksum (the first 4 bits of SHA-256(entropy)), 11 bits
//! per word. Only the encoding is BIP39: the entropy itself is the key material (no BIP39
//! passphrase, no PBKDF2 seed), and two HKDF labels derive the two keys from it:
//!
//! - `HKDF(entropy, "nookly/recovery/wrap")` wraps the ARK.
//! - `HKDF(entropy, "nookly/recovery/root")` is the Ed25519 seed of the sigchain recovery root.
//!
//! No slow password hash: the entropy is uniformly random and 128 bits long, so an attacker
//! holding the wrapped ARK has to try 2^128 keys, the same level as XChaCha20 and X25519. A
//! password hash only helps when the input has little entropy.

use rand_core::CryptoRngCore;
use sha2::{Digest, Sha256};
use zeroize::{Zeroize, ZeroizeOnDrop};

use crate::kdf::{frame, hkdf32, labels, SecretKey};
use crate::keys::{open_box, seal_box, DeviceSigner};
use crate::types::Id16;

pub const WORD_COUNT: usize = 12;

const WORDLIST_TEXT: &str = include_str!("bip39-english.txt");

/// The 2,048 words of the BIP39 English list, in order.
pub fn wordlist() -> &'static [&'static str; 2048] {
    use std::sync::OnceLock;
    static WORDS: OnceLock<[&'static str; 2048]> = OnceLock::new();
    WORDS.get_or_init(|| {
        let words: Vec<&'static str> = WORDLIST_TEXT.lines().collect();
        words
            .try_into()
            .expect("the BIP39 English list has 2048 words")
    })
}

fn index_of(word: &str) -> Option<usize> {
    wordlist().binary_search(&word).ok()
}

/// A recovery key's 16 bytes of entropy. Wiped on drop.
#[derive(Clone, PartialEq, Eq, Zeroize, ZeroizeOnDrop)]
pub struct RecoveryKey([u8; 16]);

impl std::fmt::Debug for RecoveryKey {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str("RecoveryKey(..)")
    }
}

/// Why typed words are not a recovery key. Positions count from 1, as shown to people.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum RecoveryError {
    #[error("expected 12 words, got {0}")]
    WordCount(usize),
    #[error("word {position} is not on the list")]
    UnknownWord {
        position: usize,
        /// List words close to the typed one (same first letters, or one letter off).
        suggestions: Vec<&'static str>,
    },
    #[error("the words do not fit together (checksum); one is probably mistyped")]
    Checksum,
}

impl RecoveryKey {
    pub fn generate(rng: &mut impl CryptoRngCore) -> RecoveryKey {
        let mut bytes = [0u8; 16];
        rng.fill_bytes(&mut bytes);
        RecoveryKey(bytes)
    }

    pub fn from_entropy(entropy: [u8; 16]) -> RecoveryKey {
        RecoveryKey(entropy)
    }

    pub fn entropy(&self) -> &[u8; 16] {
        &self.0
    }

    fn checksum(entropy: &[u8; 16]) -> u8 {
        Sha256::digest(entropy)[0] >> 4
    }

    /// The 12 words, lowercase.
    pub fn words(&self) -> [&'static str; WORD_COUNT] {
        // 132 bits: the entropy, then the 4 bit checksum, read 11 bits per word.
        let entropy = u128::from_be_bytes(self.0);
        let checksum = Self::checksum(&self.0);
        let bit = |pos: usize| -> usize {
            if pos < 128 {
                ((entropy >> (127 - pos)) & 1) as usize
            } else {
                usize::from((checksum >> (131 - pos)) & 1)
            }
        };
        let list = wordlist();
        std::array::from_fn(|i| list[(0..11).fold(0, |index, j| index << 1 | bit(i * 11 + j))])
    }

    /// Reads typed words: any case, any whitespace between them. A word of four letters or more
    /// may be shortened to its first four (every list word is unique in them).
    pub fn parse(text: &str) -> Result<RecoveryKey, RecoveryError> {
        Self::parse_with_words(text).map(|(key, _)| key)
    }

    /// [`RecoveryKey::parse`] that also returns the full words that were understood (E10), so
    /// the app can show them again for the person to confirm after typing four letters each.
    pub fn parse_with_words(
        text: &str,
    ) -> Result<(RecoveryKey, [&'static str; WORD_COUNT]), RecoveryError> {
        let typed: Vec<String> = text.split_whitespace().map(str::to_lowercase).collect();
        if typed.len() != WORD_COUNT {
            return Err(RecoveryError::WordCount(typed.len()));
        }
        let mut indices = [0u16; WORD_COUNT];
        for (i, word) in typed.iter().enumerate() {
            let index = resolve(word).ok_or_else(|| RecoveryError::UnknownWord {
                position: i + 1,
                suggestions: suggestions(word),
            })?;
            indices[i] = index as u16;
        }
        let mut bits: u128 = 0; // the first 128 bits
        let mut checksum: u8 = 0;
        for (i, index) in indices.iter().enumerate() {
            for b in (0..11).rev() {
                let bit = (index >> b) & 1;
                let pos = i * 11 + (10 - b);
                if pos < 128 {
                    bits |= u128::from(bit) << (127 - pos);
                } else {
                    checksum |= (bit as u8) << (131 - pos);
                }
            }
        }
        let entropy = bits.to_be_bytes();
        if checksum != Self::checksum(&entropy) {
            return Err(RecoveryError::Checksum);
        }
        let list = wordlist();
        Ok((RecoveryKey(entropy), indices.map(|i| list[usize::from(i)])))
    }

    /// The key that wraps the ARK.
    pub fn wrap_key(&self) -> SecretKey {
        hkdf32(&self.0, &frame(&[labels::RECOVERY_WRAP]))
    }

    /// The sigchain recovery root.
    pub fn root_signer(&self) -> DeviceSigner {
        DeviceSigner::from_seed(hkdf32(&self.0, &frame(&[labels::RECOVERY_ROOT])).as_bytes())
    }
}

fn resolve(word: &str) -> Option<usize> {
    if let Some(index) = index_of(word) {
        return Some(index);
    }
    if word.len() < 4 {
        return None;
    }
    let list = wordlist();
    let start = list.partition_point(|w| *w < word);
    let count = list[start..]
        .iter()
        .take_while(|w| w.starts_with(word))
        .count();
    (count == 1).then_some(start)
}

/// Up to five list words close to `typed`: sharing its first four letters, or one edit away.
pub fn suggestions(typed: &str) -> Vec<&'static str> {
    let typed = typed.to_lowercase();
    let prefix: String = typed.chars().take(4).collect();
    let mut out: Vec<&'static str> = wordlist()
        .iter()
        .copied()
        .filter(|w| (prefix.len() == 4 && w.starts_with(&prefix)) || within_one_edit(w, &typed))
        .collect();
    out.truncate(5);
    out
}

fn within_one_edit(a: &str, b: &str) -> bool {
    let (a, b) = (a.as_bytes(), b.as_bytes());
    let (short, long) = if a.len() <= b.len() { (a, b) } else { (b, a) };
    if long.len() - short.len() > 1 {
        return false;
    }
    let prefix = short.iter().zip(long).take_while(|(x, y)| x == y).count();
    if short.len() == long.len() {
        // One substitution or one swap of neighbours.
        let rest = |n: usize| short[prefix + n..] == long[prefix + n..];
        prefix == short.len()
            || rest(1)
            || (prefix + 1 < short.len()
                && short[prefix] == long[prefix + 1]
                && short[prefix + 1] == long[prefix]
                && rest(2))
    } else {
        short[prefix..] == long[prefix + 1..]
    }
}

fn recovery_aad(account: &Id16, generation: u32) -> Vec<u8> {
    frame(&[labels::RECOVERY_ARK, account, &generation.to_be_bytes()])
}

/// The ARK of `generation`, encrypted under the recovery key's wrap key. Kept by the server.
pub fn seal_ark_for_recovery(
    recovery: &RecoveryKey,
    account: &Id16,
    generation: u32,
    ark: &SecretKey,
    rng: &mut impl CryptoRngCore,
) -> Vec<u8> {
    seal_box(
        &recovery.wrap_key(),
        &recovery_aad(account, generation),
        ark.as_bytes(),
        rng,
    )
}

/// Opens a [`seal_ark_for_recovery`] box: the test decrypt after the words are confirmed.
pub fn open_ark_with_recovery(
    recovery: &RecoveryKey,
    account: &Id16,
    generation: u32,
    boxed: &[u8],
) -> Option<SecretKey> {
    let pt = open_box(
        &recovery.wrap_key(),
        &recovery_aad(account, generation),
        boxed,
    )?;
    Some(SecretKey::from_bytes(pt.as_slice().try_into().ok()?))
}

#[cfg(test)]
mod tests {
    use super::*;
    use rand_core::OsRng;

    #[test]
    fn parsing_returns_the_full_words_for_the_confirmation_step() {
        // E10: typing four letters is input only. The app shows the full words again, so the
        // person reads back what was understood before the key is used.
        let key = RecoveryKey::generate(&mut OsRng);
        let words = key.words();
        let typed: Vec<String> = words.iter().map(|w| w.chars().take(4).collect()).collect();
        let (parsed, full) =
            RecoveryKey::parse_with_words(&typed.join(" ").to_uppercase()).unwrap();
        assert_eq!(parsed, key);
        assert_eq!(full, words);
        assert!(full
            .iter()
            .zip(&typed)
            .all(|(w, t)| w.starts_with(t.as_str())));
        // The same errors as `parse`.
        assert_eq!(
            RecoveryKey::parse_with_words("abandon"),
            Err(RecoveryError::WordCount(1))
        );
        assert_eq!(
            RecoveryKey::parse_with_words(&typed.join(" ")).unwrap().0,
            key
        );
    }

    #[test]
    fn wordlist_is_the_official_one() {
        assert_eq!(
            crate::hex(&Sha256::digest(WORDLIST_TEXT)),
            "2f5eed53a4727b4bf8880d8f3f199efc90e58503646d9ff8eff3a2ed3b24dbda"
        );
        let list = wordlist();
        assert!(list.windows(2).all(|w| w[0] < w[1]));
    }

    #[test]
    fn matches_the_bip39_reference_vectors() {
        // From the BIP39 reference vectors (trezor/python-mnemonic vectors.json), 128 bit cases.
        let cases = [
            ("00000000000000000000000000000000", "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about"),
            ("7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f7f", "legal winner thank year wave sausage worth useful legal winner thank yellow"),
            ("80808080808080808080808080808080", "letter advice cage absurd amount doctor acoustic avoid letter advice cage above"),
            ("ffffffffffffffffffffffffffffffff", "zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo zoo wrong"),
            ("9e885d952ad362caeb4efe34a8e91bd2", "ozone drill grab fiber curtain grace pudding thank cruise elder eight picnic"),
            ("c0ba5a8e914111210f2bd131f3d5e08d", "scheme spot photo card baby mountain device kick cradle pact join borrow"),
        ];
        for (hex, words) in cases {
            let entropy: [u8; 16] = crate::unhex(hex).try_into().unwrap();
            let key = RecoveryKey::from_entropy(entropy);
            assert_eq!(key.words().join(" "), words);
            assert_eq!(RecoveryKey::parse(words).unwrap(), key);
        }
    }

    #[test]
    fn parse_is_forgiving_about_case_spaces_and_short_words() {
        let key = RecoveryKey::generate(&mut OsRng);
        let words = key.words();
        let shouty = words.map(str::to_uppercase).join("  \n ");
        assert_eq!(RecoveryKey::parse(&shouty).unwrap(), key);
        let short: Vec<String> = words.iter().map(|w| w.chars().take(4).collect()).collect();
        assert_eq!(RecoveryKey::parse(&short.join(" ")).unwrap(), key);
    }

    #[test]
    fn typos_are_reported_where_they_are() {
        let words = "legal winner thank year wave sausage worth useful legal winner thank yellow";
        assert_eq!(
            RecoveryKey::parse("legal winner"),
            Err(RecoveryError::WordCount(2))
        );
        let typo = words.replace("sausage", "sasuage");
        match RecoveryKey::parse(&typo) {
            Err(RecoveryError::UnknownWord {
                position,
                suggestions,
            }) => {
                assert_eq!(position, 6);
                assert!(suggestions.contains(&"sausage"), "{suggestions:?}");
            }
            other => panic!("{other:?}"),
        }
        // A real word in the wrong place passes the list check and fails the checksum.
        let swapped = words.replace("yellow", "year");
        assert_eq!(RecoveryKey::parse(&swapped), Err(RecoveryError::Checksum));
    }

    #[test]
    fn ark_round_trips_through_the_recovery_key() {
        let recovery = RecoveryKey::generate(&mut OsRng);
        let ark = SecretKey::generate(&mut OsRng);
        let boxed = seal_ark_for_recovery(&recovery, &[1; 16], 1, &ark, &mut OsRng);
        assert_eq!(
            open_ark_with_recovery(&recovery, &[1; 16], 1, &boxed),
            Some(ark)
        );
        assert_eq!(open_ark_with_recovery(&recovery, &[1; 16], 2, &boxed), None);
        let other = RecoveryKey::generate(&mut OsRng);
        assert_eq!(open_ark_with_recovery(&other, &[1; 16], 1, &boxed), None);
        assert_ne!(
            recovery.wrap_key().as_bytes(),
            recovery.root_signer().seed().as_slice()
        );
    }
}
