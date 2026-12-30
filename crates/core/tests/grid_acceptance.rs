//! Runs the user stories in `features/grid/`. Each step works on the JSON input and the JSON result.

use std::path::Path;

use cucumber::{gherkin::Step, given, then, when, World};
use serde_json::{json, Value};

#[derive(Debug, Default, World)]
struct Grids {
    input: Value,
    text: Option<String>,
    result: Value,
}

fn close(got: f64, want: f64, tolerance: f64) {
    assert!(
        (got - want).abs() <= tolerance,
        "the result is {got} and not {want}"
    );
}

impl Grids {
    fn number(&self, pointer: &str) -> f64 {
        self.result
            .pointer(pointer)
            .and_then(Value::as_f64)
            .unwrap_or_else(|| panic!("{pointer} is not a number in {}", self.result))
    }

    fn point(&self, id: &str) -> &Value {
        self.result["common_points"]
            .as_array()
            .and_then(|list| list.iter().find(|p| p["id"] == id))
            .unwrap_or_else(|| panic!("no point {id} in {}", self.result))
    }

    fn largest(&self) -> &Value {
        let index = self.result["largest"]["index"].as_u64().unwrap() as usize;
        &self.result["common_points"][index]["id"]
    }
}

#[given("these common points:")]
fn common_points(w: &mut Grids, step: &Step) {
    let rows = &step.table.as_ref().expect("a table").rows;
    let number = |text: &str| text.parse::<f64>().ok();
    w.input["common_points"] = rows
        .iter()
        .map(|r| {
            json!({"id": r[0], "a": {"e": number(&r[1]), "n": number(&r[2])},
                   "b": {"e": number(&r[3]), "n": number(&r[4])}})
        })
        .collect();
}

#[given("the scale is fixed at 1")]
fn scale_one(w: &mut Grids) {
    w.input["scale"] = json!({"mode": "one"});
}

#[given(expr = "the scale is entered as {float}")]
fn scale_entered(w: &mut Grids, value: f64) {
    w.input["scale"] = json!({"mode": "entered", "value": value});
}

#[given(expr = "the tolerance is {float} mm")]
fn tolerance(w: &mut Grids, mm: f64) {
    w.input["tolerance_mm"] = json!(mm);
}

#[given(expr = "the point {string} is switched off")]
fn switched_off(w: &mut Grids, id: String) {
    let points = w.input["common_points"].as_array_mut().unwrap();
    points.iter_mut().find(|p| p["id"] == id.as_str()).unwrap()["use"] = json!(false);
}

#[given("the direction is from B to A")]
fn direction(w: &mut Grids) {
    w.input["direction"] = json!("b_to_a");
}

#[given(expr = "the point {string} at {float}, {float} is to be converted")]
fn to_convert(w: &mut Grids, id: String, e: f64, n: f64) {
    w.input["points"] = json!([{"id": id, "e": e, "n": n}]);
}

#[given(expr = "the text is {string}")]
fn input_text(w: &mut Grids, content: String) {
    w.text = Some(content);
}

#[when("the transformation is calculated")]
fn calculated(w: &mut Grids) {
    let text = w.text.clone().unwrap_or_else(|| w.input.to_string());
    let (ok, result) = traverse_core::grid::compute_json(&text);
    w.result = serde_json::from_str(&result).unwrap();
    assert_eq!(w.result["ok"], ok);
}

#[then(expr = "the rotation from A to B is {float} degrees")]
fn rotation(w: &mut Grids, degrees: f64) {
    close(w.number("/a_to_b/rotation_deg"), degrees, 1e-6);
    close(w.number("/b_to_a/rotation_deg"), -degrees, 1e-6);
}

#[then(expr = "the scale from A to B is {float}")]
fn scale_factor(w: &mut Grids, scale: f64) {
    close(w.number("/a_to_b/scale"), scale, 1e-9);
    close(w.number("/b_to_a/scale"), 1.0 / scale, 1e-9);
}

#[then(expr = "the scale from A to B is {float} ppm")]
fn scale_ppm(w: &mut Grids, ppm: f64) {
    close(w.number("/a_to_b/scale_ppm"), ppm, 0.001);
}

#[then(expr = "the shifts from A to B are {float} and {float}")]
fn shifts(w: &mut Grids, e: f64, n: f64) {
    close(w.number("/a_to_b/shift_e_m"), e, 1e-6);
    close(w.number("/a_to_b/shift_n_m"), n, 1e-6);
}

#[then(expr = "the north of B is at {word} in A")]
fn north(w: &mut Grids, dms: String) {
    let got = w.result["north_of_b_in_a_dms"].as_str().unwrap();
    assert_eq!(got.replace('\'', "′").replace('"', "″"), dms);
}

#[then(expr = "every residual is {float} mm")]
fn residuals(w: &mut Grids, mm: f64) {
    for p in w.result["common_points"].as_array().unwrap() {
        close(p["residual_mm"].as_f64().unwrap(), mm, 1e-6);
    }
}

#[then(expr = "the residual of {string} is {float} mm in E and {float} mm in N")]
fn residual(w: &mut Grids, id: String, e: f64, n: f64) {
    close(w.point(&id)["residual_e_mm"].as_f64().unwrap(), e, 1e-6);
    close(w.point(&id)["residual_n_mm"].as_f64().unwrap(), n, 1e-6);
}

#[then(expr = "the RMS is {float} mm")]
fn rms(w: &mut Grids, mm: f64) {
    close(w.number("/rms_mm"), mm, 0.0001);
}

#[then(expr = "there are {int} degrees of freedom")]
fn freedom(w: &mut Grids, count: usize) {
    assert_eq!(w.result["degrees_of_freedom"], count);
}

#[then(expr = "the largest residual is at {string}")]
fn largest(w: &mut Grids, id: String) {
    assert_eq!(*w.largest(), id.as_str());
}

#[then(expr = "the largest residual is not at {string}")]
fn not_largest(w: &mut Grids, id: String) {
    assert_ne!(*w.largest(), id.as_str());
}

#[then(regex = r"^the points are (not )?within the tolerance$")]
fn verdict(w: &mut Grids, not: String) {
    assert_eq!(w.result["within_tolerance"], not.is_empty());
}

#[then("the axes may be exchanged")]
fn exchanged(w: &mut Grids) {
    assert_eq!(w.result["axes_may_be_exchanged"], true);
}

#[then(expr = "{string} is converted to {float}, {float}")]
fn converted(w: &mut Grids, id: String, e: f64, n: f64) {
    assert_eq!(w.result["points"][0]["id"], id.as_str());
    close(w.number("/points/0/e"), e, 1e-9);
    close(w.number("/points/0/n"), n, 1e-9);
    // The function for long lists gives the same position.
    let p = &w.input["points"][0];
    let list = [p["e"].as_f64().unwrap(), p["n"].as_f64().unwrap()];
    let many = traverse_core::grid::convert(&w.input.to_string(), &list);
    assert_eq!(many, [w.number("/points/0/e"), w.number("/points/0/n")]);
}

#[then(expr = "{string} is refused with the message {string}")]
fn refused(w: &mut Grids, field: String, want: String) {
    assert_eq!(w.result["ok"], false);
    let errors = w.result["errors"].as_array().unwrap();
    let error = errors.iter().find(|e| e["field"] == field.as_str());
    let message = error.unwrap_or_else(|| panic!("{errors:?}"))["message"]
        .as_str()
        .unwrap();
    assert!(message.contains(&want), "the message is: {message}");
}

#[tokio::main(flavor = "current_thread")]
async fn main() {
    let features = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../features/grid");
    Grids::cucumber()
        .fail_on_skipped()
        .run_and_exit(features)
        .await;
}
