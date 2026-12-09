//! The deterministic CBOR subset (RFC 8949 section 4.2.1) every Nookly crypto structure uses.
//!
//! Only unsigned integers, byte strings, text strings, arrays and maps exist. The encoder
//! always writes the shortest head and sorts map keys by their encoded bytes. The decoder
//! accepts nothing else: no indefinite lengths, no longer than needed heads, no tags, no
//! negative integers, no floats or simple values, no unsorted or duplicate map keys, no
//! trailing bytes, at most [`MAX_DEPTH`] levels. So one value has exactly one encoding, and a
//! decoded value encodes back to the same bytes.

use std::fmt;

/// Deepest nesting the decoder accepts. Envelope structures use three levels.
pub const MAX_DEPTH: usize = 8;

/// A CBOR value of the deterministic subset.
#[derive(Clone, PartialEq, Eq)]
pub enum Value {
    Uint(u64),
    Bytes(Vec<u8>),
    Text(String),
    Array(Vec<Value>),
    /// Pairs in any order; [`encode`] sorts them by encoded key.
    Map(Vec<(Value, Value)>),
}

impl fmt::Debug for Value {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Value::Uint(n) => write!(f, "{n}"),
            Value::Bytes(b) => write!(f, "h'{}'", crate::hex(b)),
            Value::Text(t) => write!(f, "{t:?}"),
            Value::Array(items) => f.debug_list().entries(items).finish(),
            Value::Map(pairs) => f
                .debug_map()
                .entries(pairs.iter().map(|(k, v)| (k, v)))
                .finish(),
        }
    }
}

/// Why bytes are not a deterministic CBOR value of the subset.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
pub enum CborError {
    #[error("input ends early")]
    Truncated,
    #[error("bytes after the value")]
    Trailing,
    #[error("major type or additional info not allowed")]
    Unsupported,
    #[error("head longer than needed")]
    NotShortest,
    #[error("map keys not sorted or duplicated")]
    MapOrder,
    #[error("text is not UTF-8")]
    Utf8,
    #[error("nested too deep")]
    Depth,
}

fn head(out: &mut Vec<u8>, major: u8, n: u64) {
    let m = major << 5;
    if n < 24 {
        out.push(m | n as u8);
    } else if n <= u64::from(u8::MAX) {
        out.extend_from_slice(&[m | 24, n as u8]);
    } else if n <= u64::from(u16::MAX) {
        out.push(m | 25);
        out.extend_from_slice(&(n as u16).to_be_bytes());
    } else if n <= u64::from(u32::MAX) {
        out.push(m | 26);
        out.extend_from_slice(&(n as u32).to_be_bytes());
    } else {
        out.push(m | 27);
        out.extend_from_slice(&n.to_be_bytes());
    }
}

/// Length of the head for a length or integer `n`.
pub fn head_len(n: u64) -> usize {
    match n {
        0..=23 => 1,
        24..=0xff => 2,
        0x100..=0xffff => 3,
        0x1_0000..=0xffff_ffff => 5,
        _ => 9,
    }
}

/// Appends the deterministic encoding of `value`.
pub fn encode_into(out: &mut Vec<u8>, value: &Value) {
    match value {
        Value::Uint(n) => head(out, 0, *n),
        Value::Bytes(b) => {
            head(out, 2, b.len() as u64);
            out.extend_from_slice(b);
        }
        Value::Text(t) => {
            head(out, 3, t.len() as u64);
            out.extend_from_slice(t.as_bytes());
        }
        Value::Array(items) => {
            head(out, 4, items.len() as u64);
            for item in items {
                encode_into(out, item);
            }
        }
        Value::Map(pairs) => {
            let mut encoded: Vec<(Vec<u8>, &Value)> = pairs
                .iter()
                .map(|(k, v)| {
                    let mut key = Vec::new();
                    encode_into(&mut key, k);
                    (key, v)
                })
                .collect();
            encoded.sort_by(|a, b| a.0.cmp(&b.0));
            head(out, 5, encoded.len() as u64);
            for (key, v) in encoded {
                out.extend_from_slice(&key);
                encode_into(out, v);
            }
        }
    }
}

/// The deterministic encoding of `value`.
pub fn encode(value: &Value) -> Vec<u8> {
    let mut out = Vec::new();
    encode_into(&mut out, value);
    out
}

/// Decodes exactly one value that fills `bytes`, refusing anything not deterministic.
pub fn decode(bytes: &[u8]) -> Result<Value, CborError> {
    let mut reader = Reader { bytes, pos: 0 };
    let value = reader.value(0)?;
    if reader.pos != bytes.len() {
        return Err(CborError::Trailing);
    }
    Ok(value)
}

struct Reader<'a> {
    bytes: &'a [u8],
    pos: usize,
}

impl Reader<'_> {
    fn take(&mut self, n: usize) -> Result<&[u8], CborError> {
        let end = self.pos.checked_add(n).ok_or(CborError::Truncated)?;
        let slice = self.bytes.get(self.pos..end).ok_or(CborError::Truncated)?;
        self.pos = end;
        Ok(slice)
    }

    fn head(&mut self) -> Result<(u8, u64), CborError> {
        let first = self.take(1)?[0];
        let (major, info) = (first >> 5, first & 0x1f);
        let n = match info {
            0..=23 => u64::from(info),
            24 => u64::from(self.take(1)?[0]),
            25 => u64::from(u16::from_be_bytes(fixed(self.take(2)?))),
            26 => u64::from(u32::from_be_bytes(fixed(self.take(4)?))),
            27 => u64::from_be_bytes(fixed(self.take(8)?)),
            _ => return Err(CborError::Unsupported),
        };
        let used = 1 + match info {
            24 => 1,
            25 => 2,
            26 => 4,
            27 => 8,
            _ => 0,
        };
        if head_len(n) != used {
            return Err(CborError::NotShortest);
        }
        Ok((major, n))
    }

    fn len(&mut self, n: u64) -> Result<usize, CborError> {
        let n = usize::try_from(n).map_err(|_| CborError::Truncated)?;
        // Every item takes at least one byte, so a count above what is left is truncated.
        if n > self.bytes.len() - self.pos {
            return Err(CborError::Truncated);
        }
        Ok(n)
    }

    fn value(&mut self, depth: usize) -> Result<Value, CborError> {
        if depth > MAX_DEPTH {
            return Err(CborError::Depth);
        }
        let (major, n) = self.head()?;
        match major {
            0 => Ok(Value::Uint(n)),
            2 => {
                let len = self.len(n)?;
                Ok(Value::Bytes(self.take(len)?.to_vec()))
            }
            3 => {
                let len = self.len(n)?;
                let raw = self.take(len)?.to_vec();
                String::from_utf8(raw)
                    .map(Value::Text)
                    .map_err(|_| CborError::Utf8)
            }
            4 => {
                let count = self.len(n)?;
                let mut items = Vec::with_capacity(count);
                for _ in 0..count {
                    items.push(self.value(depth + 1)?);
                }
                Ok(Value::Array(items))
            }
            5 => {
                let count = self.len(n)?;
                let mut pairs = Vec::with_capacity(count);
                let mut previous: Option<&[u8]> = None;
                let bytes = self.bytes;
                for _ in 0..count {
                    let start = self.pos;
                    let key = self.value(depth + 1)?;
                    let key_bytes = &bytes[start..self.pos];
                    if previous.is_some_and(|p| p >= key_bytes) {
                        return Err(CborError::MapOrder);
                    }
                    previous = Some(key_bytes);
                    let value = self.value(depth + 1)?;
                    pairs.push((key, value));
                }
                Ok(Value::Map(pairs))
            }
            _ => Err(CborError::Unsupported),
        }
    }
}

fn fixed<const N: usize>(slice: &[u8]) -> [u8; N] {
    let mut out = [0u8; N];
    out.copy_from_slice(slice);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    fn round_trip(value: Value, expected: &[u8]) {
        let bytes = encode(&value);
        assert_eq!(bytes, expected);
        assert_eq!(decode(&bytes).unwrap(), value);
    }

    #[test]
    fn encodes_rfc_8949_examples() {
        round_trip(Value::Uint(0), &[0x00]);
        round_trip(Value::Uint(23), &[0x17]);
        round_trip(Value::Uint(24), &[0x18, 0x18]);
        round_trip(Value::Uint(1000), &[0x19, 0x03, 0xe8]);
        round_trip(Value::Uint(1_000_000), &[0x1a, 0x00, 0x0f, 0x42, 0x40]);
        round_trip(
            Value::Uint(1_000_000_000_000),
            &[0x1b, 0x00, 0x00, 0x00, 0xe8, 0xd4, 0xa5, 0x10, 0x00],
        );
        round_trip(Value::Bytes(vec![1, 2, 3, 4]), &[0x44, 1, 2, 3, 4]);
        round_trip(Value::Text("IETF".into()), &[0x64, b'I', b'E', b'T', b'F']);
        round_trip(
            Value::Array(vec![Value::Uint(1), Value::Uint(2)]),
            &[0x82, 1, 2],
        );
    }

    #[test]
    fn sorts_map_keys_by_encoded_bytes() {
        // 10 encodes as 0x0a, 100 as 0x18 0x64, "a" as 0x61 0x61: bytewise order.
        let value = Value::Map(vec![
            (Value::Text("a".into()), Value::Uint(1)),
            (Value::Uint(100), Value::Uint(2)),
            (Value::Uint(10), Value::Uint(3)),
        ]);
        let bytes = encode(&value);
        assert_eq!(
            bytes,
            [0xa3, 0x0a, 0x03, 0x18, 0x64, 0x02, 0x61, b'a', 0x01]
        );
    }

    #[test]
    fn refuses_non_deterministic_input() {
        assert_eq!(decode(&[0x18, 0x05]), Err(CborError::NotShortest));
        assert_eq!(decode(&[0x19, 0x00, 0x18]), Err(CborError::NotShortest));
        assert_eq!(decode(&[0x5f, 0xff]), Err(CborError::Unsupported));
        assert_eq!(decode(&[0x20]), Err(CborError::Unsupported));
        assert_eq!(decode(&[0xc0, 0x00]), Err(CborError::Unsupported));
        assert_eq!(decode(&[0xf5]), Err(CborError::Unsupported));
        assert_eq!(
            decode(&[0xa2, 0x02, 0x00, 0x01, 0x00]),
            Err(CborError::MapOrder)
        );
        assert_eq!(
            decode(&[0xa2, 0x01, 0x00, 0x01, 0x00]),
            Err(CborError::MapOrder)
        );
        assert_eq!(decode(&[0x00, 0x00]), Err(CborError::Trailing));
        assert_eq!(decode(&[0x44, 1, 2]), Err(CborError::Truncated));
        assert_eq!(
            decode(&[0x9b, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff]),
            Err(CborError::Truncated)
        );
        assert_eq!(decode(&[0x62, 0xff, 0xfe]), Err(CborError::Utf8));
    }

    #[test]
    fn refuses_deep_nesting() {
        let mut bytes = vec![0x81; MAX_DEPTH + 1];
        bytes.push(0x00);
        assert_eq!(decode(&bytes), Err(CborError::Depth));
        assert!(decode(&bytes[1..]).is_ok());
    }
}
