//! Reading and writing CBOR maps with small unsigned integer keys, the shape of every
//! structure here. A reader takes each known key once; [`Fields::finish`] fails when keys
//! are left, so an unknown field is never ignored silently.

use std::collections::BTreeMap;

use crate::cbor::{self, Value};

pub(crate) fn uint(key: u64, value: u64) -> (Value, Value) {
    (Value::Uint(key), Value::Uint(value))
}

pub(crate) fn bytes(key: u64, value: &[u8]) -> (Value, Value) {
    (Value::Uint(key), Value::Bytes(value.to_vec()))
}

pub(crate) fn text(key: u64, value: &str) -> (Value, Value) {
    (Value::Uint(key), Value::Text(value.to_owned()))
}

pub(crate) struct Fields(BTreeMap<u64, Value>);

impl Fields {
    pub fn decode(bytes: &[u8]) -> Option<Fields> {
        Fields::from_value(cbor::decode(bytes).ok()?)
    }

    pub fn from_value(value: Value) -> Option<Fields> {
        let Value::Map(pairs) = value else {
            return None;
        };
        let mut map = BTreeMap::new();
        for (key, value) in pairs {
            let Value::Uint(key) = key else { return None };
            map.insert(key, value);
        }
        Some(Fields(map))
    }

    pub fn empty() -> Fields {
        Fields(BTreeMap::new())
    }

    pub fn has(&self, key: u64) -> bool {
        self.0.contains_key(&key)
    }

    pub fn take(&mut self, key: u64) -> Option<Value> {
        self.0.remove(&key)
    }

    pub fn uint(&mut self, key: u64) -> Option<u64> {
        match self.take(key)? {
            Value::Uint(n) => Some(n),
            _ => None,
        }
    }

    pub fn bytes(&mut self, key: u64) -> Option<Vec<u8>> {
        match self.take(key)? {
            Value::Bytes(b) => Some(b),
            _ => None,
        }
    }

    pub fn text(&mut self, key: u64) -> Option<String> {
        match self.take(key)? {
            Value::Text(t) => Some(t),
            _ => None,
        }
    }

    pub fn fixed<const N: usize>(&mut self, key: u64) -> Option<[u8; N]> {
        self.bytes(key)?.as_slice().try_into().ok()
    }

    /// `Some(None)` when absent, `None` when present with the wrong type or length.
    pub fn opt_fixed<const N: usize>(&mut self, key: u64) -> Option<Option<[u8; N]>> {
        if self.has(key) {
            self.fixed(key).map(Some)
        } else {
            Some(None)
        }
    }

    /// Fails when keys are left over.
    pub fn finish(self) -> Option<()> {
        self.0.is_empty().then_some(())
    }
}

/// Decodes `[body: bstr, sig: bstr 64]`.
pub(crate) fn signed_pair(bytes: &[u8]) -> Option<(Vec<u8>, [u8; 64])> {
    let Value::Array(items) = cbor::decode(bytes).ok()? else {
        return None;
    };
    let [Value::Bytes(body), Value::Bytes(sig)] = <[Value; 2]>::try_from(items).ok()? else {
        return None;
    };
    Some((body, sig.as_slice().try_into().ok()?))
}
