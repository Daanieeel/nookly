// A build script has no one to report a failure to but the build log, so it stops there.
#![allow(clippy::unwrap_used, clippy::expect_used)]

/// PaddleOCR's models (Apache 2.0), at one fixed revision.
const MODELS: &str = "https://huggingface.co/xberg-io/paddleocr-onnx-models/resolve/\
                      bc5ec866cf0e798e667808dfa51b0ba8ad0dafc8";

/// Each model's name here, where it is there and what it must hash to.
const MODEL_FILES: [(&str, &str, &str); 4] = [
    (
        "det.onnx",
        "v6/det/small/model.onnx",
        "b1a4f07289eda88d29239890b94ea2f9e29f5635a33ff6e165bb1b27dcea25fc",
    ),
    (
        "cls.onnx",
        "v2/classifiers/PP-LCNet_x1_0_textline_ori.onnx",
        "1090f9f483a115f904beefe04acc9d28edf0c0b7b08cf0dd8d0ea59a9e0f2735",
    ),
    (
        "rec.onnx",
        "v6/rec/small/model.onnx",
        "0cc734c53747ea66968d286f6e6597fc1c91df121964ab4be5085c156fcac892",
    ),
    (
        "dict.txt",
        "v6/rec/small/dict.txt",
        "b5f2bfe2bdd9448429e3e82b51c789775d9b42f2403d082b00662eb77e401c5d",
    ),
];

fn hash_of(path: &std::path::Path) -> Option<String> {
    use sha2::{Digest, Sha256};
    let bytes = std::fs::read(path).ok()?;
    Some(
        Sha256::digest(bytes)
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect(),
    )
}

/// Puts the models Windows and Linux read pictures with into the build folder, from where
/// the program takes them in (`extract::paddle`). `NOOKLY_OCR_MODELS` names a folder that
/// already holds them, for a build without a network. A Mac needs none.
fn picture_models() {
    println!("cargo:rerun-if-env-changed=NOOKLY_OCR_MODELS");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        return;
    }
    let folder = std::path::PathBuf::from(std::env::var("OUT_DIR").unwrap()).join("ocr-models");
    std::fs::create_dir_all(&folder).expect("cannot create the model folder");
    for (name, remote, hash) in MODEL_FILES {
        let target = folder.join(name);
        if hash_of(&target).as_deref() == Some(hash) {
            continue;
        }
        if let Some(local) = std::env::var_os("NOOKLY_OCR_MODELS") {
            std::fs::copy(std::path::Path::new(&local).join(name), &target)
                .unwrap_or_else(|e| panic!("cannot copy {name} from NOOKLY_OCR_MODELS: {e}"));
        } else {
            let fetched = std::process::Command::new("curl")
                .args(["--fail", "--silent", "--show-error", "--location"])
                .args(["--retry", "3", "--output"])
                .arg(&target)
                .arg(format!("{MODELS}/{remote}"))
                .status()
                .is_ok_and(|status| status.success());
            assert!(fetched, "cannot fetch the picture reading model {remote}");
        }
        assert_eq!(
            hash_of(&target).as_deref(),
            Some(hash),
            "the picture reading model {name} is not the expected one"
        );
    }
}

fn main() {
    picture_models();

    let on_windows_msvc = std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows")
        && std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc");

    if !on_windows_msvc {
        tauri_build::build();
        return;
    }

    // Windows needs the Common Controls v6 manifest (`windows-app-manifest.xml`) for the
    // native dialogs (`TaskDialogIndirect`). tauri-build embeds it in the app binary
    // only, so the unit test executable, which links the same dialog code through the
    // IPC command tests, fails to start with STATUS_ENTRYPOINT_NOT_FOUND. Embedding it
    // here puts it in every executable this package links, tests included.
    let windows = tauri_build::WindowsAttributes::new_without_app_manifest();
    tauri_build::try_build(tauri_build::Attributes::new().windows_attributes(windows))
        .expect("failed to run tauri-build");

    let manifest = std::path::Path::new(&std::env::var("CARGO_MANIFEST_DIR").unwrap())
        .join("windows-app-manifest.xml");
    println!("cargo:rerun-if-changed={}", manifest.display());
    println!("cargo:rustc-link-arg=/MANIFEST:EMBED");
    println!("cargo:rustc-link-arg=/MANIFESTINPUT:{}", manifest.display());
}
