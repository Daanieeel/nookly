//! What the Report an Issue dialog tells GitHub about this computer: the system and its
//! version, read from the system itself, as the webview only knows a frozen guess.

use serde::Serialize;
use std::process::Command;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    /// `macOS`, `Windows` or `Linux`, as the bug report form names them.
    pub os: &'static str,
    /// The version as a person writes it, such as `macOS 15.1` or `Windows 11 (build 22631)`,
    /// or none when it could not be read.
    pub os_version: Option<String>,
}

pub fn detect() -> SystemInfo {
    if cfg!(target_os = "macos") {
        SystemInfo {
            os: "macOS",
            os_version: macos_version(),
        }
    } else if cfg!(target_os = "windows") {
        SystemInfo {
            os: "Windows",
            os_version: windows_version(),
        }
    } else {
        SystemInfo {
            os: "Linux",
            os_version: std::fs::read_to_string("/etc/os-release")
                .ok()
                .and_then(|text| parse_os_release(&text)),
        }
    }
}

fn macos_version() -> Option<String> {
    let output = Command::new("sw_vers")
        .arg("-productVersion")
        .output()
        .ok()?;
    parse_sw_vers(&String::from_utf8_lossy(&output.stdout))
}

fn windows_version() -> Option<String> {
    let mut command = Command::new("cmd");
    command.args(["/C", "ver"]);
    #[cfg(windows)]
    {
        // No console window flashing up.
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x0800_0000);
    }
    let output = command.output().ok()?;
    parse_windows_ver(&String::from_utf8_lossy(&output.stdout))
}

/// `15.1` from `sw_vers -productVersion`.
fn parse_sw_vers(output: &str) -> Option<String> {
    let version = output.trim();
    (!version.is_empty()).then(|| format!("macOS {version}"))
}

/// `Windows 11 (build 22631)` from `Microsoft Windows [Version 10.0.22631.4037]`. Windows 11
/// still reports 10.0, so the build number tells the two apart.
fn parse_windows_ver(output: &str) -> Option<String> {
    let version = output.split("Version").nth(1)?.trim_start();
    let version = version.split(']').next()?;
    let mut parts = version.split('.');
    let (major, _minor, build) = (parts.next()?, parts.next()?, parts.next()?);
    let build: u32 = build.trim().parse().ok()?;
    let name = match (major.trim(), build) {
        ("10", 22000..) => "Windows 11",
        ("10", _) => "Windows 10",
        _ => return None,
    };
    Some(format!("{name} (build {build})"))
}

/// The distribution's own name, such as `Ubuntu 24.04.1 LTS`, from `/etc/os-release`.
fn parse_os_release(text: &str) -> Option<String> {
    let value = text
        .lines()
        .find_map(|line| line.strip_prefix("PRETTY_NAME="))?;
    let value = value.trim().trim_matches('"').trim_matches('\'');
    (!value.is_empty()).then(|| value.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_macos_version() {
        assert_eq!(parse_sw_vers("15.1\n"), Some("macOS 15.1".into()));
        assert_eq!(parse_sw_vers("  \n"), None);
    }

    #[test]
    fn tells_windows_11_from_10_by_the_build() {
        let ver = "\r\nMicrosoft Windows [Version 10.0.22631.4037]\r\n";
        assert_eq!(
            parse_windows_ver(ver),
            Some("Windows 11 (build 22631)".into())
        );
        let ver = "Microsoft Windows [Version 10.0.19045.5011]";
        assert_eq!(
            parse_windows_ver(ver),
            Some("Windows 10 (build 19045)".into())
        );
        assert_eq!(parse_windows_ver("nonsense"), None);
    }

    #[test]
    fn reads_the_linux_distribution() {
        let text = "NAME=\"Ubuntu\"\nPRETTY_NAME=\"Ubuntu 24.04.1 LTS\"\nID=ubuntu\n";
        assert_eq!(parse_os_release(text), Some("Ubuntu 24.04.1 LTS".into()));
        assert_eq!(parse_os_release("ID=arch\n"), None);
    }

    #[test]
    fn names_this_system() {
        let info = detect();
        assert!(["macOS", "Windows", "Linux"].contains(&info.os));
        if cfg!(target_os = "macos") {
            assert!(info.os_version.unwrap().starts_with("macOS "));
        }
    }
}
