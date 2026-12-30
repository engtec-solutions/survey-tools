//! Reads a grid transformation JSON file and prints the parameters, the residuals and the converted
//! points as JSON.
//!
//! Exit code: 0 for a result, 1 for refused input, 2 for wrong use or a file that cannot be read.

#![forbid(unsafe_code)]

mod files;

use std::process::ExitCode;

const USAGE: &str = "\
Usage: grid-cli FILE

  FILE   a grid transformation JSON file, or - for standard input. Its points are converted
         if it has a list of them in \"points\".";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let file = match args.as_slice() {
        [help] if help == "-h" || help == "--help" => {
            println!("{USAGE}");
            return ExitCode::SUCCESS;
        }
        [file] => file,
        _ => {
            eprintln!("Give the name of one file.\n\n{USAGE}");
            return ExitCode::from(2);
        }
    };
    let text = match files::read(file) {
        Ok(text) => text,
        Err(e) => {
            eprintln!("Cannot read {file}: {e}");
            return ExitCode::from(2);
        }
    };
    let (ok, json) = traverse_core::grid::compute_json(&text);
    println!("{json}");
    ExitCode::from(u8::from(!ok))
}
