//! The complete result for one traverse, and the JSON text form of it.

use serde::Serialize;

use crate::bowditch::{self, Bowditch};
use crate::input::{self, InputError, Sigma, Traverse};
use crate::least_squares::{self, LeastSquares};

#[derive(Debug, Clone, Serialize)]
pub struct Report {
    pub ok: bool,
    pub name: String,
    /// `loop` or `link`.
    pub kind: &'static str,
    pub station_ids: Vec<String>,
    pub sigma: Sigma,
    pub bowditch: Bowditch,
    pub least_squares: LeastSquaresOutcome,
    /// One row for each unknown station. Empty when there is no least squares result.
    pub comparison: Vec<Comparison>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "status", rename_all = "lowercase")]
pub enum LeastSquaresOutcome {
    Ok(Box<LeastSquares>),
    Error { message: String },
}

#[derive(Debug, Clone, Serialize)]
pub struct Comparison {
    pub id: String,
    pub bowditch_e_m: f64,
    pub bowditch_n_m: f64,
    pub least_squares_e_m: f64,
    pub least_squares_n_m: f64,
    /// Least squares - Bowditch.
    pub difference_e_mm: f64,
    pub difference_n_mm: f64,
    /// Straight-line distance between the two positions.
    pub distance_mm: f64,
}

#[derive(Debug, Serialize)]
struct Refusal {
    ok: bool,
    errors: Vec<InputError>,
}

/// Adjusts a traverse by both methods.
pub fn compute(t: &Traverse) -> Report {
    let bowditch = bowditch::adjust(t);
    let positions = bowditch.positions(t);
    let (least_squares, comparison) = match least_squares::adjust(t, &positions) {
        Ok(result) => {
            let comparison = result
                .stations
                .iter()
                .zip(&positions[1..])
                .map(|(l, b)| {
                    let de = (l.e_m - b.e) * 1000.0;
                    let dn = (l.n_m - b.n) * 1000.0;
                    Comparison {
                        id: l.id.clone(),
                        bowditch_e_m: b.e,
                        bowditch_n_m: b.n,
                        least_squares_e_m: l.e_m,
                        least_squares_n_m: l.n_m,
                        difference_e_mm: de,
                        difference_n_mm: dn,
                        distance_mm: de.hypot(dn),
                    }
                })
                .collect();
            (LeastSquaresOutcome::Ok(Box::new(result)), comparison)
        }
        Err(message) => (LeastSquaresOutcome::Error { message }, Vec::new()),
    };
    Report {
        ok: true,
        name: t.name.clone(),
        kind: if t.is_loop() { "loop" } else { "link" },
        station_ids: t.station_ids.clone(),
        sigma: t.sigma,
        bowditch,
        least_squares,
        comparison,
    }
}

/// Traverse JSON in, result JSON out. `k` replaces the allowable misclosure factor in the file.
/// The first value is false when the input was refused.
pub fn compute_json(input: &str, k: Option<f64>) -> (bool, String) {
    let (ok, text) = match input::parse(input, k) {
        Ok(t) => (true, serde_json::to_string_pretty(&compute(&t))),
        Err(errors) => (
            false,
            serde_json::to_string_pretty(&Refusal { ok: false, errors }),
        ),
    };
    (ok, text.expect("the result has text keys only"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::Value;

    #[test]
    fn refused_input_gives_the_reasons() {
        let (ok, text) = compute_json("{}", None);
        let v: Value = serde_json::from_str(&text).unwrap();
        assert!(!ok);
        assert_eq!(v["ok"], false);
        assert_eq!(v["errors"][0]["field"], "file");
    }

    #[test]
    fn the_result_is_the_same_every_time() {
        let file = r#"{
            "start": {"id": "A", "e": 0, "n": 0}, "start_ref": {"id": "R1", "e": 0, "n": 100},
            "end": {"id": "C", "e": 200, "n": 0}, "end_ref": {"id": "R2", "e": 200, "n": 100},
            "angles": [{"at": "A", "dms": [90, 0, 4]}, {"at": "B", "dms": [180, 0, 3]},
                       {"at": "C", "dms": [89, 59, 58]}],
            "legs": [{"from": "A", "to": "B", "dist": 99.997},
                     {"from": "B", "to": "C", "dist": 100.004}],
            "station_ids": ["A", "B", "C"]}"#;
        let (ok, text) = compute_json(file, None);
        assert!(ok);
        assert_eq!(text, compute_json(file, None).1);
        let v: Value = serde_json::from_str(&text).unwrap();
        assert_eq!(v["kind"], "link");
        assert_eq!(v["least_squares"]["status"], "ok");
        assert_eq!(v["comparison"][0]["id"], "B");
    }
}
