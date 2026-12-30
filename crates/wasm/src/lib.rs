//! The calculator for a web page: text in and text out.

use wasm_bindgen::prelude::*;

/// Takes a traverse as JSON and gives the result as JSON.
///
/// Refused input gives `{"ok": false, "errors": [...]}`.
#[wasm_bindgen]
pub fn adjust_traverse(input: &str) -> String {
    traverse_core::compute_json(input, None).1
}

/// Takes a grid transformation as JSON and gives its parameters and residuals as JSON.
#[wasm_bindgen]
pub fn fit_grid(input: &str) -> String {
    traverse_core::grid::compute_json(input).1
}

/// Converts many positions with a grid transformation: Easting, Northing, Easting and so on.
#[wasm_bindgen]
pub fn convert_points(input: &str, coordinates: &[f64]) -> Vec<f64> {
    traverse_core::grid::convert(input, coordinates)
}
