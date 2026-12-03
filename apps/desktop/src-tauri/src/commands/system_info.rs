//! The Report an Issue dialog fills in the system from here (`system_info.rs`).

use crate::system_info::{self, SystemInfo};

/// The system this runs on and its version, for a bug report.
#[tauri::command]
pub fn system_info() -> SystemInfo {
    system_info::detect()
}
