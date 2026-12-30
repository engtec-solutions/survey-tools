//! Reads the input of the command line tools.

use std::io::Read;

/// Reads a file, or standard input when the name is `-`.
pub fn read(file: &str) -> std::io::Result<String> {
    if file == "-" {
        let mut text = String::new();
        std::io::stdin().read_to_string(&mut text)?;
        Ok(text)
    } else {
        std::fs::read_to_string(file)
    }
}
