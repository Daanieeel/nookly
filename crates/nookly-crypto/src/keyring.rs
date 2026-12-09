//! The keys a device holds for one dataset, and the device directory it checks signers in.

use std::collections::{BTreeMap, HashMap};

use crate::kdf::{
    domain_key, index_key, item_index_key, item_key, scope_id, space_cells_key, SecretKey,
};
use crate::types::{Id16, KeyDomain};

/// A key a cell needs is not held (yet): park the cell with reason `key`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Missing;

/// Keys of one dataset. A member holds Space root keys (`SRK_e`), from which everything else
/// derives; `SRK_0` gives `K_index`. A guest holds domain keys and per item index keys.
pub struct KeyRing {
    dataset: Id16,
    space_keys: BTreeMap<u32, SecretKey>,
    index: Option<SecretKey>,
    domain_keys: HashMap<(u32, KeyDomain), SecretKey>,
    item_index_keys: HashMap<Id16, SecretKey>,
}

impl KeyRing {
    pub fn new(dataset: Id16) -> KeyRing {
        KeyRing {
            dataset,
            space_keys: BTreeMap::new(),
            index: None,
            domain_keys: HashMap::new(),
            item_index_keys: HashMap::new(),
        }
    }

    pub fn dataset(&self) -> &Id16 {
        &self.dataset
    }

    /// Adds `SRK_epoch`. `SRK_0` also sets `K_index`.
    pub fn add_space_key(&mut self, epoch: u32, srk: SecretKey) {
        if epoch == 0 {
            self.index = Some(index_key(&srk, &self.dataset));
        }
        self.space_keys.insert(epoch, srk);
    }

    /// A guest's `DK_epoch(kd)` from a grant.
    pub fn add_domain_key(&mut self, epoch: u32, kd: KeyDomain, dk: SecretKey) {
        self.domain_keys.insert((epoch, kd), dk);
    }

    /// A guest's `K_idx_item` from the `item_index_keys` cell.
    pub fn add_item_index_key(&mut self, scope_id: Id16, key: SecretKey) {
        self.item_index_keys.insert(scope_id, key);
    }

    pub fn space_key(&self, epoch: u32) -> Option<&SecretKey> {
        self.space_keys.get(&epoch)
    }

    /// The newest epoch whose Space key is held.
    pub fn latest_epoch(&self) -> Option<u32> {
        self.space_keys.keys().next_back().copied()
    }

    pub fn index_key(&self) -> Option<&SecretKey> {
        self.index.as_ref()
    }

    /// `scope_id` of an entity. Members only.
    pub fn scope_id(&self, entity_id: &Id16) -> Result<Id16, Missing> {
        Ok(scope_id(self.index.as_ref().ok_or(Missing)?, entity_id))
    }

    /// `DK_epoch(kd)`, derived from the Space key or taken from a grant.
    pub fn domain_key(&self, epoch: u32, kd: &KeyDomain) -> Result<SecretKey, Missing> {
        if let Some(srk) = self.space_keys.get(&epoch) {
            return Ok(domain_key(srk, &self.dataset, epoch, kd));
        }
        self.domain_keys.get(&(epoch, *kd)).cloned().ok_or(Missing)
    }

    /// The key a cell is encrypted with.
    pub fn cell_key(
        &self,
        epoch: u32,
        kd: &KeyDomain,
        scope_id: Option<&Id16>,
    ) -> Result<SecretKey, Missing> {
        let dk = self.domain_key(epoch, kd)?;
        Ok(match scope_id {
            Some(scope) => item_key(&dk, scope),
            None => space_cells_key(&dk),
        })
    }

    /// The key `rid` and `fid` are computed with: `K_idx_item` of the scope, or `K_index` for
    /// Space tables.
    pub fn index_key_for(&self, scope_id: Option<&Id16>) -> Result<SecretKey, Missing> {
        match (scope_id, &self.index) {
            (Some(scope), Some(index)) => Ok(item_index_key(index, scope)),
            (Some(scope), None) => self.item_index_keys.get(scope).cloned().ok_or(Missing),
            (None, Some(index)) => Ok(index.clone()),
            (None, None) => Err(Missing),
        }
    }
}

/// A device as the sigchain describes it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct DeviceEntry {
    pub account: Id16,
    /// `None` for a `legacy_device` (FINDINGS 21): its id may appear in clocks of migrated
    /// cells, it cannot sign.
    pub signing_key: Option<[u8; 32]>,
    /// Cells of this device with a clock at or above this are void (FINDINGS T11: a revoke
    /// signed by the recovery root with `trusted_until`).
    pub revoked_from: Option<crate::types::Clock>,
}

/// The devices a receiver knows, built from the sigchains of the dataset's members.
#[derive(Debug, Default, Clone)]
pub struct Directory {
    devices: HashMap<Id16, DeviceEntry>,
}

impl Directory {
    pub fn new() -> Directory {
        Directory::default()
    }

    pub fn add_device(&mut self, device: Id16, account: Id16, signing_key: [u8; 32]) {
        self.devices.insert(
            device,
            DeviceEntry {
                account,
                signing_key: Some(signing_key),
                revoked_from: None,
            },
        );
    }

    pub fn add_legacy_device(&mut self, device: Id16, account: Id16) {
        self.devices.insert(
            device,
            DeviceEntry {
                account,
                signing_key: None,
                revoked_from: None,
            },
        );
    }

    /// Voids the device's cells from `cut` on. A cut at clock zero voids every cell it ever
    /// signed. The caller also revokes the devices it added after the cut (FINDINGS T11). The
    /// earliest cut stays.
    pub fn revoke_from(&mut self, device: &Id16, cut: crate::types::Clock) {
        if let Some(entry) = self.devices.get_mut(device) {
            entry.revoked_from = Some(entry.revoked_from.map_or(cut, |old| old.min(cut)));
        }
    }

    pub fn get(&self, device: &Id16) -> Option<DeviceEntry> {
        self.devices.get(device).copied()
    }
}
