//! Survey traverse adjustment by the Bowditch method and by least squares.
//!
//! This crate holds all of the calculation. It has no web or file code.

#![forbid(unsafe_code)]

pub mod angle;
pub mod bowditch;
pub mod chi_squared;
pub mod grid;
pub mod input;
pub mod least_squares;
pub mod report;

pub use report::{compute, compute_json};
