//! Runs the user stories in `features/calculation/`. Each step works on the JSON input and the JSON result,
//! which is what the web page and the command line tool use.

use std::path::{Path, PathBuf};

use cucumber::{gherkin::Step, given, then, when, World};
use serde_json::{json, Value};
use traverse_core::angle::{dms_to_deg, format_dms, Point};

#[derive(Debug, Default, World)]
struct Calculator {
    input: Value,
    /// Used in place of `input` when it is set.
    text: Option<String>,
    k: Option<f64>,
    truth: Vec<Point>,
    result: Value,
    degrees: f64,
    shown: String,
}

fn root() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}

fn close(got: f64, want: f64, tolerance: f64) {
    assert!(
        (got - want).abs() <= tolerance,
        "the result is {got} and not {want}"
    );
}

fn numbers(dms: &str) -> Vec<f64> {
    dms.split_whitespace()
        .map(|part| part.parse().expect("a number"))
        .collect()
}

fn degrees(dms: &str) -> f64 {
    let n = numbers(dms);
    dms_to_deg(n[0], n[1], n[2])
}

fn point(id: &str, at: Point) -> Value {
    json!({"id": id, "e": at.e, "n": at.n})
}

impl Calculator {
    fn number(&self, pointer: &str) -> f64 {
        self.value(pointer)
            .as_f64()
            .unwrap_or_else(|| panic!("{pointer} is not a number"))
    }

    fn text(&self, pointer: &str) -> &str {
        self.value(pointer).as_str().expect("text")
    }

    fn value(&self, pointer: &str) -> &Value {
        self.result
            .pointer(pointer)
            .unwrap_or_else(|| panic!("{pointer} is not in {}", self.result))
    }

    fn rows(&self, pointer: &str) -> &[Value] {
        self.value(pointer).as_array().expect("a list")
    }

    /// The one row of a list in which every given member has the given text.
    fn row(&self, pointer: &str, members: &[(&str, &str)]) -> (usize, &Value) {
        self.rows(pointer)
            .iter()
            .enumerate()
            .find(|(_, row)| members.iter().all(|(key, text)| row[key] == *text))
            .unwrap_or_else(|| panic!("no {members:?} in {pointer}"))
    }

    fn set_observations(&mut self, ids: &[String], angles: &[Vec<f64>], distances: &[f64]) {
        self.input["station_ids"] = json!(ids);
        self.input["angles"] = ids
            .iter()
            .zip(angles)
            .map(|(at, dms)| json!({"at": at, "dms": dms}))
            .collect();
        self.input["legs"] = ids
            .windows(2)
            .zip(distances)
            .map(|(s, dist)| json!({"from": s[0], "to": s[1], "dist": dist}))
            .collect();
    }

    fn set_control(&mut self, which: &str, id: &str, at: Point, reference: &str, to: Point) {
        self.input[which] = point(id, at);
        self.input[format!("{which}_ref")] = point(reference, to);
    }
}

// ---------------------------------------------------------------- Given

#[given(
    expr = "the {word} point {string} at E {float} N {float} with reference {string} at E {float} N {float}"
)]
#[allow(clippy::too_many_arguments)]
fn control(
    w: &mut Calculator,
    which: String,
    id: String,
    e: f64,
    n: f64,
    reference: String,
    ref_e: f64,
    ref_n: f64,
) {
    let (at, to) = (Point::new(e, n), Point::new(ref_e, ref_n));
    w.set_control(&which, &id, at, &reference, to);
}

#[given("these observations:")]
fn observations(w: &mut Calculator, step: &Step) {
    let rows = &step.table.as_ref().expect("a table").rows[1..];
    let ids: Vec<String> = rows.iter().map(|r| r[0].clone()).collect();
    let angles: Vec<Vec<f64>> = rows.iter().map(|r| numbers(&r[1])).collect();
    let distances: Vec<f64> = rows.iter().flat_map(|r| r[2].parse()).collect();
    w.set_observations(&ids, &angles, &distances);
}

#[given(expr = "the standard errors are {float} seconds, {float} mm and {float} ppm")]
fn standard_errors(w: &mut Calculator, angle_sec: f64, dist_mm: f64, dist_ppm: f64) {
    w.input["sigma"] = json!({"angle_sec": angle_sec, "dist_mm": dist_mm, "dist_ppm": dist_ppm});
}

#[given(expr = "the probability of error of the chi-squared test is {float}%")]
fn chi_squared_percent(w: &mut Calculator, percent: f64) {
    w.input["chi_squared_percent"] = json!(percent);
}

#[given(expr = "the residual limit is {float}")]
fn residual_limit(w: &mut Calculator, limit: f64) {
    w.input["residual_limit"] = json!(limit);
}

#[given(expr = "the allowable misclosure factor is {float} seconds")]
fn allowable_factor(w: &mut Calculator, k: f64) {
    w.k = Some(k);
}

#[given(expr = "the example file {string}")]
fn example(w: &mut Calculator, file: String) {
    let text = std::fs::read_to_string(root().join("examples").join(file)).expect("the file");
    w.input = serde_json::from_str(&text).expect("JSON");
}

/// Makes the observations from exact positions, with no rounding.
#[given(expr = "a {word} traverse with {int} legs and no errors")]
fn error_free(w: &mut Calculator, kind: String, legs: usize) {
    let closed = kind == "loop";
    let mut truth: Vec<Point> = (0..=legs)
        .map(|i| {
            let i = i as f64;
            if closed {
                // Corners of a stretched regular polygon.
                let (s, c) = (i / legs as f64 * std::f64::consts::TAU).sin_cos();
                Point::new(5000.0 + 180.0 * s, 3000.0 + 120.0 * c)
            } else {
                // A line that changes direction at each station.
                Point::new(
                    5000.0 + 140.0 * i,
                    3000.0 + 45.0 * (2.3 * i).sin() + 20.0 * i,
                )
            }
        })
        .collect();
    if closed {
        truth[legs] = truth[0];
    }
    let mut ids: Vec<String> = (0..=legs).map(|i| format!("S{i}")).collect();
    if closed {
        ids[legs] = ids[0].clone();
    }
    let start_ref = Point::new(4700.0, 3400.0);
    let end_ref = if closed {
        start_ref
    } else {
        Point::new(6100.0, 2800.0)
    };

    let angles: Vec<Vec<f64>> = (0..=legs)
        .map(|i| {
            let back = if i == 0 { start_ref } else { truth[i - 1] };
            let forward = if i == legs { end_ref } else { truth[i + 1] };
            let angle = truth[i].bearing_to(forward) - truth[i].bearing_to(back);
            let seconds = angle.to_degrees().rem_euclid(360.0) * 3600.0;
            let minutes = (seconds / 60.0).floor();
            vec![
                (minutes / 60.0).floor(),
                minutes % 60.0,
                seconds - minutes * 60.0,
            ]
        })
        .collect();
    let distances: Vec<f64> = truth.windows(2).map(|p| p[0].distance_to(p[1])).collect();

    w.input = json!({"name": "No errors"});
    w.set_control("start", &ids[0], truth[0], "R1", start_ref);
    w.set_control(
        "end",
        &ids[legs],
        truth[legs],
        if closed { "R1" } else { "R2" },
        end_ref,
    );
    w.set_observations(&ids, &angles, &distances);
    w.truth = truth;
}

#[given(expr = "the angle at {string} is increased by {float} seconds")]
fn wrong_angle(w: &mut Calculator, at: String, seconds: f64) {
    let angles = w.input["angles"].as_array_mut().unwrap();
    let dms = &mut angles.iter_mut().find(|a| a["at"] == at.as_str()).unwrap()["dms"];
    let total = dms[0].as_f64().unwrap() * 3600.0
        + dms[1].as_f64().unwrap() * 60.0
        + dms[2].as_f64().unwrap()
        + seconds;
    let minutes = (total / 60.0).floor();
    *dms = json!([
        (minutes / 60.0).floor(),
        minutes % 60.0,
        total - minutes * 60.0
    ]);
}

#[given(expr = "the distance from {string} to {string} is increased by {float} m")]
fn wrong_distance(w: &mut Calculator, from: String, to: String, metres: f64) {
    let legs = w.input["legs"].as_array_mut().unwrap();
    let leg = legs
        .iter_mut()
        .find(|l| l["from"] == from.as_str() && l["to"] == to.as_str())
        .unwrap();
    leg["dist"] = json!(leg["dist"].as_f64().unwrap() + metres);
}

#[given("only the first station is kept")]
fn one_station(w: &mut Calculator) {
    w.input["station_ids"].as_array_mut().unwrap().truncate(1);
    w.input["angles"].as_array_mut().unwrap().truncate(1);
    w.input["legs"] = json!([]);
}

#[given(expr = "distance {int} is missing")]
fn no_distance(w: &mut Calculator, number: usize) {
    w.input["legs"][number - 1]
        .as_object_mut()
        .unwrap()
        .remove("dist");
}

#[given(expr = "distance {int} is {float} m")]
fn set_distance(w: &mut Calculator, number: usize, metres: f64) {
    w.input["legs"][number - 1]["dist"] = json!(metres);
}

#[given(expr = "angle {int} is {string}")]
fn set_angle(w: &mut Calculator, number: usize, dms: String) {
    w.input["angles"][number - 1]["dms"] = json!(numbers(&dms));
}

#[given("the start reference point is moved onto the start point")]
fn reference_on_start(w: &mut Calculator) {
    for axis in ["e", "n"] {
        w.input["start_ref"][axis] = w.input["start"][axis].clone();
    }
}

#[given(expr = "the text {string} in place of a traverse file")]
fn other_text(w: &mut Calculator, text: String) {
    w.text = Some(text);
}

// ---------------------------------------------------------------- When

#[when("the traverse is calculated")]
fn calculate(w: &mut Calculator) {
    let text = w.text.clone().unwrap_or_else(|| w.input.to_string());
    let (_, json) = traverse_core::compute_json(&text, w.k);
    w.result = serde_json::from_str(&json).expect("JSON");
}

#[when(expr = "the angle {string} is read")]
fn read_angle(w: &mut Calculator, dms: String) {
    w.degrees = degrees(&dms);
}

#[when(expr = "the angle {string} is shown")]
fn show_angle(w: &mut Calculator, dms: String) {
    w.shown = format_dms(degrees(&dms), 1);
}

// ---------------------------------------------------------------- Then: angles as text

#[then(expr = "it is {float} decimal degrees")]
fn decimal_degrees(w: &mut Calculator, want: f64) {
    close(w.degrees, want, 1e-9);
}

#[then(regex = r"^the text is (\S+)$")]
fn shown_text(w: &mut Calculator, want: String) {
    assert_eq!(w.shown, want);
}

// ---------------------------------------------------------------- Then: Bowditch

#[then(regex = r"^the (computed|known) final bearing is (\S+)$")]
fn final_bearing(w: &mut Calculator, which: String, want: String) {
    assert_eq!(
        w.text(&format!("/bowditch/{which}_final_bearing_dms")),
        want
    );
}

#[then(expr = "the angular misclosure is {float} seconds")]
fn angular_misclosure(w: &mut Calculator, want: f64) {
    close(w.number("/bowditch/angular_misclosure_sec"), want, 1e-4);
}

#[then(expr = "the correction to every angle is {float} seconds")]
fn angle_corrections(w: &mut Calculator, want: f64) {
    for row in w.rows("/bowditch/angles") {
        close(row["correction_sec"].as_f64().unwrap(), want, 1e-6);
    }
}

#[then(regex = r#"^the corrected angle at "(.+)" is (\S+)$"#)]
fn corrected_angle(w: &mut Calculator, at: String, want: String) {
    let (_, row) = w.row("/bowditch/angles", &[("at", &at)]);
    assert_eq!(row["corrected_dms"], want);
}

#[then(regex = r#"^the bearing from "(.+)" to "(.+)" is (\S+)$"#)]
fn leg_bearing(w: &mut Calculator, from: String, to: String, want: String) {
    let (_, row) = w.row("/bowditch/legs", &[("from", &from), ("to", &to)]);
    assert_eq!(row["bearing_dms"], want);
}

#[then(expr = "the coordinate difference from {string} to {string} is E {float} N {float}")]
fn coordinate_difference(w: &mut Calculator, from: String, to: String, e: f64, n: f64) {
    let (_, row) = w.row("/bowditch/legs", &[("from", &from), ("to", &to)]);
    close(row["delta_e_m"].as_f64().unwrap(), e, 1e-6);
    close(row["delta_n_m"].as_f64().unwrap(), n, 1e-6);
}

#[then(expr = "the misclosure is E {float} N {float}")]
fn misclosure(w: &mut Calculator, e: f64, n: f64) {
    close(w.number("/bowditch/misclosure_e_m"), e, 1e-6);
    close(w.number("/bowditch/misclosure_n_m"), n, 1e-6);
}

#[then(expr = "the linear misclosure is {float} m")]
fn linear_misclosure(w: &mut Calculator, want: f64) {
    close(w.number("/bowditch/linear_misclosure_m"), want, 0.00005);
}

#[then(expr = "the accuracy ratio is 1 in {int}")]
fn accuracy_ratio(w: &mut Calculator, want: i64) {
    assert_eq!(w.number("/bowditch/accuracy_ratio").round() as i64, want);
}

#[then(expr = "the accuracy ratio is better than 1 in {int}")]
fn accuracy_ratio_better(w: &mut Calculator, limit: i64) {
    assert!(w.number("/bowditch/accuracy_ratio") > limit as f64);
}

#[then("every Bowditch correction divided by its leg length is the same")]
fn proportional(w: &mut Calculator) {
    let total = w.number("/bowditch/total_length_m");
    for axis in ["e", "n"] {
        let rate = -w.number(&format!("/bowditch/misclosure_{axis}_m")) / total;
        for leg in w.rows("/bowditch/legs") {
            let correction = leg[format!("correction_{axis}_m")].as_f64().unwrap();
            close(
                correction / leg["distance_m"].as_f64().unwrap(),
                rate,
                1e-15,
            );
        }
    }
}

#[then(expr = "the Bowditch corrections add up to E {float} N {float}")]
fn correction_sum(w: &mut Calculator, e: f64, n: f64) {
    for (key, want) in [("correction_e_m", e), ("correction_n_m", n)] {
        let legs = w.rows("/bowditch/legs").iter();
        close(legs.map(|l| l[key].as_f64().unwrap()).sum(), want, 1e-6);
    }
}

#[then(expr = "the Bowditch position of {string} is E {float} N {float}")]
fn bowditch_position(w: &mut Calculator, at: String, e: f64, n: f64) {
    let (_, row) = w.row("/bowditch/legs", &[("to", &at)]);
    close(row["e_m"].as_f64().unwrap(), e, 0.0005);
    close(row["n_m"].as_f64().unwrap(), n, 0.0005);
}

#[then("the last leg ends exactly on the known end point")]
fn closes(w: &mut Calculator) {
    let last = w.rows("/bowditch/legs").last().unwrap();
    // One thousandth of a micrometre: the rounding of the computer only.
    close(
        last["e_m"].as_f64().unwrap(),
        w.input["end"]["e"].as_f64().unwrap(),
        1e-9,
    );
    close(
        last["n_m"].as_f64().unwrap(),
        w.input["end"]["n"].as_f64().unwrap(),
        1e-9,
    );
}

#[then(expr = "the allowable misclosure is {float} seconds")]
fn allowable(w: &mut Calculator, want: f64) {
    close(w.number("/bowditch/allowable/limit_sec"), want, 0.005);
}

#[then(regex = r"^the angular misclosure is (within|outside) the limit$")]
fn within_limit(w: &mut Calculator, verdict: String) {
    assert_eq!(
        *w.value("/bowditch/allowable/within_limit"),
        verdict == "within"
    );
}

// ---------------------------------------------------------------- Then: least squares

#[then(expr = "the least squares solution converges in fewer than {int} iterations")]
fn converges(w: &mut Calculator, limit: usize) {
    assert_eq!(w.text("/least_squares/status"), "ok");
    assert!(w.number("/least_squares/iterations") < limit as f64);
}

#[then(expr = "the last coordinate change is less than {float} mm")]
fn last_change(w: &mut Calculator, limit: f64) {
    assert!(w.number("/least_squares/last_shift_mm") < limit);
}

#[then(expr = "the residual of the distance from {string} to {string} is {float} mm")]
fn distance_residual(w: &mut Calculator, from: String, to: String, want: f64) {
    let (_, row) = w.row("/least_squares/distances", &[("from", &from), ("to", &to)]);
    close(row["residual_mm"].as_f64().unwrap(), want, 1e-4);
}

#[then(expr = "the residual of the angle at {string} is {float} seconds")]
fn angle_residual(w: &mut Calculator, at: String, want: f64) {
    let (_, row) = w.row("/least_squares/angles", &[("at", &at)]);
    close(row["residual_sec"].as_f64().unwrap(), want, 1e-4);
}

#[then(expr = "there are {int} degrees of freedom")]
fn degrees_of_freedom(w: &mut Calculator, want: i64) {
    assert_eq!(*w.value("/least_squares/degrees_of_freedom"), want);
}

#[then(expr = "the variance factor is {float}")]
fn variance_factor(w: &mut Calculator, want: f64) {
    close(w.number("/least_squares/variance_factor"), want, 0.00005);
}

#[then(expr = "the limit of the variance factor is {float} and the limit of sigma0 is {float}")]
fn variance_factor_limits(w: &mut Calculator, factor: f64, sigma0: f64) {
    let test = "/least_squares/chi_squared_test";
    close(
        w.number(&format!("{test}/variance_factor_limit")),
        factor,
        0.0005,
    );
    close(w.number(&format!("{test}/sigma0_limit")), sigma0, 0.005);
}

#[then(regex = r"^the chi-squared test is (passed|failed)$")]
fn chi_squared_test(w: &mut Calculator, verdict: String) {
    assert_eq!(
        *w.value("/least_squares/chi_squared_test/within_limit"),
        verdict == "passed"
    );
}

fn standard_errors_of(w: &Calculator, which: &str, at: &str, e: f64, n: f64) {
    let (_, row) = w.row("/least_squares/stations", &[("id", at)]);
    close(row[which]["se_e_mm"].as_f64().unwrap(), e, 0.0005);
    close(row[which]["se_n_mm"].as_f64().unwrap(), n, 0.0005);
}

#[then(expr = "the standard errors of {string} are E {float} mm and N {float} mm")]
fn scaled_errors(w: &mut Calculator, at: String, e: f64, n: f64) {
    standard_errors_of(w, "scaled", &at, e, n);
}

#[then(expr = "the unscaled standard errors of {string} are E {float} mm and N {float} mm")]
fn unscaled_errors(w: &mut Calculator, at: String, e: f64, n: f64) {
    standard_errors_of(w, "unscaled", &at, e, n);
}

#[then(expr = "the error ellipse of {string} has axes of {float} mm and {float} mm")]
fn ellipse_axes(w: &mut Calculator, at: String, major: f64, minor: f64) {
    let (_, row) = w.row("/least_squares/stations", &[("id", &at)]);
    close(
        row["scaled"]["semi_major_mm"].as_f64().unwrap(),
        major,
        0.0005,
    );
    close(
        row["scaled"]["semi_minor_mm"].as_f64().unwrap(),
        minor,
        0.0005,
    );
}

#[then(expr = "the long axis of the error ellipse of {string} is on a bearing of {float} degrees")]
fn ellipse_bearing(w: &mut Calculator, at: String, want: f64) {
    let (_, row) = w.row("/least_squares/stations", &[("id", &at)]);
    close(row["ellipse_bearing_deg"].as_f64().unwrap(), want, 1e-4);
}

#[then(expr = "the two methods differ at {string} by E {float} mm and N {float} mm")]
fn difference(w: &mut Calculator, at: String, e: f64, n: f64) {
    let (_, row) = w.row("/comparison", &[("id", &at)]);
    close(row["difference_e_mm"].as_f64().unwrap(), e, 1e-4);
    close(row["difference_n_mm"].as_f64().unwrap(), n, 1e-4);
}

#[then(expr = "least squares is refused with the message {string}")]
fn least_squares_refused(w: &mut Calculator, want: String) {
    assert_eq!(w.text("/least_squares/status"), "error");
    assert!(w.text("/least_squares/message").contains(&want));
}

// ---------------------------------------------------------------- Then: both methods

#[then(regex = r"^the traverse is a (link|loop)$")]
fn kind(w: &mut Calculator, want: String) {
    assert_eq!(w.text("/kind"), want);
}

#[then("every Bowditch correction is zero")]
fn no_corrections(w: &mut Calculator) {
    close(w.number("/bowditch/angle_correction_sec"), 0.0, 1e-6);
    assert!(w.value("/bowditch/accuracy_ratio").is_null());
    for leg in w.rows("/bowditch/legs") {
        close(leg["correction_e_m"].as_f64().unwrap(), 0.0, 1e-9);
        close(leg["correction_n_m"].as_f64().unwrap(), 0.0, 1e-9);
    }
}

#[then("every least squares residual is zero")]
fn no_residuals(w: &mut Calculator) {
    for row in w.rows("/least_squares/angles") {
        close(row["residual_sec"].as_f64().unwrap(), 0.0, 1e-6);
    }
    for row in w.rows("/least_squares/distances") {
        close(row["residual_mm"].as_f64().unwrap(), 0.0, 1e-6);
    }
    close(w.number("/least_squares/variance_factor"), 0.0, 1e-9);
}

#[then("both methods give the true positions")]
fn true_positions(w: &mut Calculator) {
    let rows = w.rows("/comparison");
    assert_eq!(rows.len(), w.truth.len() - 2);
    for (row, truth) in rows.iter().zip(&w.truth[1..]) {
        for method in ["bowditch", "least_squares"] {
            close(
                row[format!("{method}_e_m")].as_f64().unwrap(),
                truth.e,
                1e-8,
            );
            close(
                row[format!("{method}_n_m")].as_f64().unwrap(),
                truth.n,
                1e-8,
            );
        }
    }
}

// ---------------------------------------------------------------- Then: gross errors

#[then("no observation is flagged")]
fn none_flagged(w: &mut Calculator) {
    assert!(w.value("/least_squares/most_likely_error").is_null());
    for list in ["/least_squares/angles", "/least_squares/distances"] {
        assert!(w.rows(list).iter().all(|row| row["flagged"] == false));
    }
}

#[then(expr = "the angle at {string} is flagged")]
fn angle_flagged(w: &mut Calculator, at: String) {
    assert_eq!(
        w.row("/least_squares/angles", &[("at", &at)]).1["flagged"],
        true
    );
}

#[then(expr = "the distance from {string} to {string} is flagged")]
fn distance_flagged(w: &mut Calculator, from: String, to: String) {
    let (_, row) = w.row("/least_squares/distances", &[("from", &from), ("to", &to)]);
    assert_eq!(row["flagged"], true);
}

#[then(expr = "the most likely error is the angle at {string}")]
fn likely_angle(w: &mut Calculator, at: String) {
    let (index, _) = w.row("/least_squares/angles", &[("at", &at)]);
    let want = json!({"kind": "angle", "index": index});
    assert_eq!(*w.value("/least_squares/most_likely_error"), want);
}

#[then(expr = "the most likely error is the distance from {string} to {string}")]
fn likely_distance(w: &mut Calculator, from: String, to: String) {
    let (index, _) = w.row("/least_squares/distances", &[("from", &from), ("to", &to)]);
    let want = json!({"kind": "distance", "index": index});
    assert_eq!(*w.value("/least_squares/most_likely_error"), want);
}

// ---------------------------------------------------------------- Then: refused input

#[then(expr = "{string} is refused with the message {string}")]
fn refused(w: &mut Calculator, field: String, want: String) {
    assert_eq!(*w.value("/ok"), false);
    let (_, error) = w.row("/errors", &[("field", &field)]);
    let message = error["message"].as_str().unwrap();
    assert!(message.contains(&want), "the message is: {message}");
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    Calculator::cucumber()
        .fail_on_skipped()
        .run_and_exit(root().join("features/calculation"))
        .await;
}
