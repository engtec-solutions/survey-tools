//! The calculator for a web page: one function, text in and text out.

use wasm_bindgen::prelude::*;

/// Takes a traverse as JSON and gives the result as JSON.
///
/// Refused input gives `{"ok": false, "errors": [...]}`.
#[wasm_bindgen]
pub fn adjust_traverse(input: &str) -> String {
    traverse_core::compute_json(input, None).1
}
