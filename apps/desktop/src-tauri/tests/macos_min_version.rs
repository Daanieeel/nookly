//! Guards the Intel Mac build from the v1.2.1 launch crash. Below macOS 10.15 the linker
//! records `@rpath/libswiftCoreMedia.dylib` instead of the system's CoreMedia (pulled in by
//! text recognition), and the app has no rpath, so it dies before it starts. Apple Silicon
//! never sees this: its oldest macOS is 11.0.

use std::{fs, path::Path};

use serde_json::Value;

/// Also the first macOS with Vision's text recognition.
const OLDEST_SUPPORTED: (u32, u32) = (10, 15);

#[test]
fn bundle_requires_a_macos_that_can_load_every_linked_library() {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("tauri.conf.json");
    let raw = fs::read_to_string(path).expect("tauri.conf.json is readable");
    let config: Value = serde_json::from_str(&raw).expect("tauri.conf.json is valid JSON");
    let minimum = config["bundle"]["macOS"]["minimumSystemVersion"]
        .as_str()
        .expect("the macOS bundle sets minimumSystemVersion, or Tauri builds for 10.13");
    let mut parts = minimum.split('.').map(|part| {
        part.parse::<u32>()
            .expect("minimumSystemVersion is made of numbers")
    });
    let version = (parts.next().unwrap_or(0), parts.next().unwrap_or(0));
    assert!(
        version >= OLDEST_SUPPORTED,
        "minimumSystemVersion {minimum} is below 10.15"
    );
}
