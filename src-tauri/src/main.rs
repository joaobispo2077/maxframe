#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod app;
mod media;
mod process;
mod tools;
mod updater;

fn main() {
    if std::env::args_os().any(|arg| arg == "--verify-bundled-media") {
        match tools::verify_bundled_media() {
            Ok(()) => return,
            Err(error) => {
                eprintln!("{error}");
                std::process::exit(1);
            }
        }
    }

    app::run();
}
