//! Reads a traverse JSON file and prints the full result as JSON.
//!
//! Exit code: 0 for a result, 1 for refused input, 2 for wrong use or a file that cannot be read.

#![forbid(unsafe_code)]

use std::io::Read;
use std::process::ExitCode;

const USAGE: &str = "\
Usage: traverse-cli [--k SECONDS] FILE

  FILE          a traverse JSON file, or - for standard input
  --k SECONDS   factor K of the allowable angular misclosure K x sqrt(number of angles)";

fn main() -> ExitCode {
    let mut k = None;
    let mut file = None;
    let mut args = std::env::args().skip(1);
    while let Some(arg) = args.next() {
        match arg.as_str() {
            "-h" | "--help" => {
                println!("{USAGE}");
                return ExitCode::SUCCESS;
            }
            "--k" => match args.next().and_then(|v| v.parse::<f64>().ok()) {
                Some(v) => k = Some(v),
                None => return wrong_use("--k needs a number of seconds."),
            },
            _ if file.is_none() => file = Some(arg),
            _ => return wrong_use("Give one file only."),
        }
    }
    let Some(file) = file else {
        return wrong_use("Give the name of a file.");
    };
    let text = match read(&file) {
        Ok(text) => text,
        Err(e) => {
            eprintln!("Cannot read {file}: {e}");
            return ExitCode::from(2);
        }
    };
    let (ok, json) = traverse_core::compute_json(&text, k);
    println!("{json}");
    ExitCode::from(u8::from(!ok))
}

fn read(file: &str) -> std::io::Result<String> {
    if file == "-" {
        let mut text = String::new();
        std::io::stdin().read_to_string(&mut text)?;
        Ok(text)
    } else {
        std::fs::read_to_string(file)
    }
}

fn wrong_use(problem: &str) -> ExitCode {
    eprintln!("{problem}\n\n{USAGE}");
    ExitCode::from(2)
}
