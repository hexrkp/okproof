//! Launcher for okproof. okproof is a Node.js tool; this binary only makes `cargo install okproof` give you the
//! `okproof` command by running the npm package of the same version with npx. Node.js 20 or newer is required.
//! Source, docs and issues: https://github.com/okproof/okproof

use std::process::{exit, Command};

const VERSION: &str = env!("CARGO_PKG_VERSION");

const NODE_HELP: &str = "okproof needs Node.js 20 or newer (it provides npx). Install it from https://nodejs.org and run this again.\nDocs: https://okproof.github.io/okproof/";

/// npx is a .cmd shim on Windows.
fn npx_name() -> &'static str {
    if cfg!(windows) {
        "npx.cmd"
    } else {
        "npx"
    }
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let status = Command::new(npx_name())
        .arg("--yes")
        .arg(format!("okproof@{VERSION}"))
        .args(&args)
        .status();
    match status {
        Ok(s) => exit(s.code().unwrap_or(1)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            eprintln!("{NODE_HELP}");
            exit(127);
        }
        Err(e) => {
            eprintln!("okproof: could not start npx: {e}");
            exit(1);
        }
    }
}
