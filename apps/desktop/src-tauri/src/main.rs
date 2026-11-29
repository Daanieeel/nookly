// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Before anything else, so the worker never touches the app's data.
    if nookly_lib::run_extract_worker() {
        return;
    }
    nookly_lib::run()
}
