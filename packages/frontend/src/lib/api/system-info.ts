import { invoke } from "@tauri-apps/api/core";

/// The system Nookly runs on, read from the system itself (`src-tauri/src/system_info.rs`).
export interface SystemInfo {
  /// `macOS`, `Windows` or `Linux`.
  os: string;
  /// Such as `macOS 15.1`, or null when it could not be read.
  osVersion: string | null;
}

export function systemInfo(): Promise<SystemInfo> {
  return invoke("system_info");
}
