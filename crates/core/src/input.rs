//! Reads the traverse file and checks it.
//!
//! Every problem is collected, not only the first, and each one names the field it belongs to.

use serde::{Deserialize, Serialize};

use crate::angle::{dms_to_deg, Point};

pub const DEFAULT_K: f64 = 10.0;
/// Probability of error of the chi-squared test, in per cent.
pub const DEFAULT_CHI_SQUARED_PERCENT: f64 = 5.0;
/// Largest residual that is accepted, as a multiple of its own standard error.
pub const DEFAULT_RESIDUAL_LIMIT: f64 = 4.0;

/// A larger coordinate or distance than this, in metres, is certainly a mistake.
pub(crate) const MAX_COORDINATE: f64 = 100_000_000.0;
const MAX_DISTANCE: f64 = 100_000.0;

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct RawPoint {
    id: String,
    e: Option<f64>,
    n: Option<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct RawAngle {
    at: String,
    dms: Vec<Option<f64>>,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct RawLeg {
    from: String,
    to: String,
    dist: Option<f64>,
}

#[derive(Debug, Clone, Default, Deserialize)]
struct RawSigma {
    angle_sec: Option<f64>,
    dist_mm: Option<f64>,
    dist_ppm: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
struct RawTraverse {
    #[serde(default)]
    name: String,
    start: RawPoint,
    start_ref: RawPoint,
    end: RawPoint,
    end_ref: RawPoint,
    angles: Vec<RawAngle>,
    legs: Vec<RawLeg>,
    station_ids: Vec<String>,
    sigma: Option<RawSigma>,
    misclosure_k: Option<f64>,
    chi_squared_percent: Option<f64>,
    residual_limit: Option<f64>,
}

/// One reason why the input was refused.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct InputError {
    /// The path of the field in the file, for example `legs[1].dist`.
    pub field: String,
    /// `file` (cannot be read), `structure` (the parts do not fit together) or `value`.
    pub kind: &'static str,
    pub message: String,
}

/// Standard errors of the observations.
#[derive(Debug, Clone, Copy, PartialEq, Serialize)]
pub struct Sigma {
    pub angle_sec: f64,
    pub dist_mm: f64,
    pub dist_ppm: f64,
}

impl Default for Sigma {
    fn default() -> Self {
        Self {
            angle_sec: 5.0,
            dist_mm: 2.0,
            dist_ppm: 2.0,
        }
    }
}

impl Sigma {
    /// Standard error, in millimetres, of a distance given in metres.
    pub fn distance_mm(&self, length_m: f64) -> f64 {
        self.dist_mm.hypot(self.dist_ppm * length_m / 1000.0)
    }
}

/// A known control point.
#[derive(Debug, Clone, PartialEq)]
pub struct Control {
    pub id: String,
    pub at: Point,
}

/// A traverse that has passed every check.
///
/// There are n + 1 stations, n + 1 angles and n distances. Station 0 and station n are known.
#[derive(Debug, Clone)]
pub struct Traverse {
    pub name: String,
    pub start: Control,
    pub start_ref: Control,
    pub end: Control,
    pub end_ref: Control,
    pub station_ids: Vec<String>,
    /// Clockwise angle from the back station to the forward station, in radians.
    pub angles: Vec<f64>,
    /// Horizontal distances in metres.
    pub distances: Vec<f64>,
    pub sigma: Sigma,
    /// Factor K, in seconds, of the allowable misclosure K x sqrt(number of angles).
    pub misclosure_k: f64,
    /// Probability of error of the chi-squared test of the variance factor, in per cent.
    pub chi_squared_percent: f64,
    /// An observation is flagged when its residual, divided by its own standard error, is larger.
    pub residual_limit: f64,
}

impl Traverse {
    pub fn is_loop(&self) -> bool {
        self.start.at == self.end.at
    }

    /// Name of the station behind station i.
    pub fn back_id(&self, i: usize) -> &str {
        if i == 0 {
            &self.start_ref.id
        } else {
            &self.station_ids[i - 1]
        }
    }

    /// Name of the station in front of station i.
    pub fn forward_id(&self, i: usize) -> &str {
        self.station_ids.get(i + 1).unwrap_or(&self.end_ref.id)
    }
}

#[derive(Default)]
pub(crate) struct Problems(pub(crate) Vec<InputError>);

impl Problems {
    pub(crate) fn value(&mut self, field: impl Into<String>, message: impl Into<String>) {
        self.add("value", field.into(), message.into());
    }

    pub(crate) fn structure(&mut self, field: impl Into<String>, message: impl Into<String>) {
        self.add("structure", field.into(), message.into());
    }

    fn add(&mut self, kind: &'static str, field: String, message: String) {
        self.0.push(InputError {
            field,
            kind,
            message,
        });
    }
}

/// Reads a traverse from JSON text. `k` replaces the allowable misclosure factor in the file.
pub fn parse(json: &str, k: Option<f64>) -> Result<Traverse, Vec<InputError>> {
    let mut raw: RawTraverse = serde_json::from_str(json).map_err(|e| {
        vec![InputError {
            field: "file".into(),
            kind: "file",
            message: format!("This is not a traverse file. Detail: {e}."),
        }]
    })?;
    raw.misclosure_k = k.or(raw.misclosure_k);
    check(raw)
}

fn check(raw: RawTraverse) -> Result<Traverse, Vec<InputError>> {
    let mut p = Problems::default();

    let start = control(&mut p, "start", "start point", &raw.start);
    let start_ref = control(&mut p, "start_ref", "start reference point", &raw.start_ref);
    let end = control(&mut p, "end", "end point", &raw.end);
    let end_ref = control(&mut p, "end_ref", "end reference point", &raw.end_ref);
    check_reference(&mut p, "start_ref.e", "start", &start, &start_ref);
    check_reference(&mut p, "end_ref.e", "end", &end, &end_ref);

    let station_ids: Vec<String> = raw
        .station_ids
        .iter()
        .map(|s| s.trim().to_string())
        .collect();
    check_stations(&mut p, &station_ids, &start, &end);
    check_order(&mut p, &raw, &station_ids);

    let angles = raw
        .angles
        .iter()
        .enumerate()
        .map(|(i, a)| angle(&mut p, &format!("angles[{i}].dms"), &a.dms))
        .collect();
    let distances = raw
        .legs
        .iter()
        .enumerate()
        .map(|(i, l)| distance(&mut p, &format!("legs[{i}].dist"), l.dist))
        .collect();
    let sigma = sigma(&mut p, raw.sigma.unwrap_or_default());
    let misclosure_k = in_range(
        &mut p,
        "misclosure_k",
        "The factor K",
        raw.misclosure_k.unwrap_or(DEFAULT_K),
        (0.1, 3600.0),
    );
    let chi_squared_percent = in_range(
        &mut p,
        "chi_squared_percent",
        "The probability of error",
        raw.chi_squared_percent
            .unwrap_or(DEFAULT_CHI_SQUARED_PERCENT),
        (0.1, 50.0),
    );
    let residual_limit = in_range(
        &mut p,
        "residual_limit",
        "The residual limit",
        raw.residual_limit.unwrap_or(DEFAULT_RESIDUAL_LIMIT),
        (1.0, 10.0),
    );

    if !p.0.is_empty() {
        return Err(p.0);
    }
    Ok(Traverse {
        name: raw.name.trim().to_string(),
        start,
        start_ref,
        end,
        end_ref,
        station_ids,
        angles,
        distances,
        sigma,
        misclosure_k,
        chi_squared_percent,
        residual_limit,
    })
}

fn control(p: &mut Problems, field: &str, what: &str, raw: &RawPoint) -> Control {
    let id = raw.id.trim().to_string();
    if id.is_empty() {
        p.value(
            format!("{field}.id"),
            format!("Enter a name for the {what}."),
        );
    }
    let mut coordinate = |axis: &str, word: &str, v: Option<f64>| match v {
        Some(v) if v.abs() <= MAX_COORDINATE => v,
        Some(_) => {
            let message = format!("The {word} of the {what} is too large. Check the number.");
            p.value(format!("{field}.{axis}"), message);
            f64::NAN
        }
        None => {
            let message = format!("Enter the {word} of the {what} in metres.");
            p.value(format!("{field}.{axis}"), message);
            f64::NAN
        }
    };
    let e = coordinate("e", "Easting", raw.e);
    let n = coordinate("n", "Northing", raw.n);
    Control {
        id,
        at: Point::new(e, n),
    }
}

fn check_reference(p: &mut Problems, field: &str, which: &str, at: &Control, reference: &Control) {
    if at.at.distance_to(reference.at) < 0.001 {
        p.value(
            field,
            format!(
                "The {which} reference point has the same position as the {which} point. \
                 A bearing cannot be calculated."
            ),
        );
    }
}

fn check_stations(p: &mut Problems, ids: &[String], start: &Control, end: &Control) {
    if ids.len() < 2 {
        p.structure(
            "station_ids",
            "A traverse needs at least two stations: a start point and an end point.",
        );
        return;
    }
    let last = ids.len() - 1;
    if ids[0] != start.id {
        p.structure(
            "station_ids[0]",
            "The first station must have the same name as the start point.",
        );
    }
    if ids[last] != end.id {
        p.structure(
            format!("station_ids[{last}]"),
            "The last station must have the same name as the end point.",
        );
    }
    for (i, id) in ids.iter().enumerate() {
        if id.is_empty() && i != 0 && i != last {
            p.value(format!("station_ids[{i}]"), "Enter a name for the station.");
        }
        // Only the two ends of a loop may share a name.
        let first_use = ids[..i].iter().position(|other| other == id);
        if !id.is_empty() && first_use.is_some_and(|j| (j, i) != (0, last)) {
            p.value(
                format!("station_ids[{i}]"),
                format!("The station name {id} is used more than once."),
            );
        }
    }
    let same_place = start.at == end.at;
    if !start.id.is_empty() && start.id == end.id && !same_place && end.at.e.is_finite() {
        p.value(
            "end.e",
            "The start point and the end point have the same name but different coordinates.",
        );
    }
    if same_place && ids.len() < 4 {
        p.structure(
            "station_ids",
            "A closed loop needs at least three legs. Add more stations.",
        );
    }
}

/// Checks that the angles and legs match the list of stations.
fn check_order(p: &mut Problems, raw: &RawTraverse, ids: &[String]) {
    if ids.len() < 2 {
        return;
    }
    if raw.angles.len() == ids.len() {
        for (i, (a, id)) in raw.angles.iter().zip(ids).enumerate() {
            if a.at.trim() != id {
                p.structure(
                    format!("angles[{i}].at"),
                    format!("Angle {} must be the angle at station {id}.", i + 1),
                );
            }
        }
    } else {
        p.structure(
            "angles",
            format!(
                "There are {} stations, so there must be {} angles. There are {}.",
                ids.len(),
                ids.len(),
                raw.angles.len()
            ),
        );
    }
    if raw.legs.len() + 1 == ids.len() {
        for (i, (l, pair)) in raw.legs.iter().zip(ids.windows(2)).enumerate() {
            if l.from.trim() != pair[0] || l.to.trim() != pair[1] {
                p.structure(
                    format!("legs[{i}].from"),
                    format!(
                        "Leg {} must be from station {} to station {}.",
                        i + 1,
                        pair[0],
                        pair[1]
                    ),
                );
            }
        }
    } else {
        p.structure(
            "legs",
            format!(
                "There are {} stations, so there must be {} distances. There are {}.",
                ids.len(),
                ids.len() - 1,
                raw.legs.len()
            ),
        );
    }
}

fn angle(p: &mut Problems, field: &str, dms: &[Option<f64>]) -> f64 {
    let [Some(d), Some(m), Some(s)] = *dms else {
        p.value(field, "Enter the angle as degrees, minutes and seconds.");
        return f64::NAN;
    };
    let problem = if d >= 360.0 {
        "The angle must be less than 360 degrees."
    } else if d < 0.0 || d.fract() != 0.0 {
        "Degrees must be a whole number from 0 to 359."
    } else if !(0.0..60.0).contains(&m) || m.fract() != 0.0 {
        "Minutes must be a whole number from 0 to 59."
    } else if !(0.0..60.0).contains(&s) {
        "Seconds must be 0 or more and less than 60."
    } else {
        return dms_to_deg(d, m, s).to_radians();
    };
    p.value(field, problem);
    f64::NAN
}

fn distance(p: &mut Problems, field: &str, dist: Option<f64>) -> f64 {
    let problem = match dist {
        None => "Enter the distance to the next station in metres.",
        Some(d) if d <= 0.0 => "The distance must be more than 0.",
        Some(d) if d > MAX_DISTANCE => "The distance is too large. Enter it in metres.",
        Some(d) => return d,
    };
    p.value(field, problem);
    f64::NAN
}

fn sigma(p: &mut Problems, raw: RawSigma) -> Sigma {
    let default = Sigma::default();
    let mut read = |field: &str, what: &str, v: Option<f64>, default: f64, range| {
        in_range(p, field, what, v.unwrap_or(default), range)
    };
    Sigma {
        angle_sec: read(
            "sigma.angle_sec",
            "The standard error of an angle",
            raw.angle_sec,
            default.angle_sec,
            (0.01, 3600.0),
        ),
        dist_mm: read(
            "sigma.dist_mm",
            "The fixed part of the distance standard error",
            raw.dist_mm,
            default.dist_mm,
            (0.01, 1000.0),
        ),
        dist_ppm: read(
            "sigma.dist_ppm",
            "The ppm part of the distance standard error",
            raw.dist_ppm,
            default.dist_ppm,
            (0.0, 1000.0),
        ),
    }
}

pub(crate) fn in_range(
    p: &mut Problems,
    field: &str,
    what: &str,
    v: f64,
    (min, max): (f64, f64),
) -> f64 {
    if !(min..=max).contains(&v) {
        p.value(field, format!("{what} must be from {min} to {max}."));
    }
    v
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::{json, Value};

    fn valid() -> Value {
        json!({
            "name": " Test ",
            "start": {"id": "A", "e": 0.0, "n": 0.0},
            "start_ref": {"id": "R1", "e": 0.0, "n": 100.0},
            "end": {"id": "C", "e": 200.0, "n": 0.0},
            "end_ref": {"id": "R2", "e": 200.0, "n": 100.0},
            "angles": [
                {"at": "A", "dms": [90, 0, 0]},
                {"at": "B", "dms": [180, 0, 0.5]},
                {"at": "C", "dms": [90, 0, 0]}
            ],
            "legs": [
                {"from": "A", "to": "B", "dist": 100.0},
                {"from": "B", "to": "C", "dist": 100.0}
            ],
            "station_ids": ["A", "B", "C"]
        })
    }

    fn read(v: &Value) -> Result<Traverse, Vec<InputError>> {
        parse(&v.to_string(), None)
    }

    /// Changes one part of the valid file and returns the fields that are refused.
    fn refused(pointer: &str, new: Value) -> Vec<String> {
        let mut v = valid();
        match v.pointer_mut(pointer) {
            Some(place) => *place = new,
            None => v[&pointer[1..]] = new, // an optional member that the file does not have
        }
        match read(&v) {
            Ok(_) => vec![],
            Err(e) => e.into_iter().map(|e| e.field).collect(),
        }
    }

    #[test]
    fn a_valid_file_is_read_with_the_default_settings() {
        let t = read(&valid()).unwrap();
        assert_eq!(t.name, "Test");
        assert_eq!(t.sigma, Sigma::default());
        assert_eq!(t.misclosure_k, 10.0);
        assert_eq!((t.chi_squared_percent, t.residual_limit), (5.0, 4.0));
        assert!(!t.is_loop());
        assert_eq!((t.back_id(0), t.forward_id(0)), ("R1", "B"));
        assert_eq!((t.back_id(1), t.forward_id(1)), ("A", "C"));
        assert_eq!((t.back_id(2), t.forward_id(2)), ("B", "R2"));
        assert!((t.angles[1].to_degrees() - (180.0 + 0.5 / 3600.0)).abs() < 1e-12);
    }

    #[test]
    fn settings_in_the_file_are_used_and_k_can_be_replaced() {
        let mut v = valid();
        v["sigma"] = json!({"angle_sec": 3});
        v["misclosure_k"] = json!(20);
        let t = read(&v).unwrap();
        assert_eq!((t.sigma.angle_sec, t.sigma.dist_mm), (3.0, 2.0));
        assert_eq!(t.misclosure_k, 20.0);
        assert_eq!(parse(&v.to_string(), Some(5.0)).unwrap().misclosure_k, 5.0);
    }

    #[test]
    fn distance_standard_error_combines_both_parts() {
        let s = Sigma {
            angle_sec: 5.0,
            dist_mm: 3.0,
            dist_ppm: 2.0,
        };
        assert!((s.distance_mm(2000.0) - 5.0).abs() < 1e-12);
    }

    #[test]
    fn text_that_is_not_a_traverse_is_refused() {
        for text in ["", "hello", "[]", "{}", "{\"start\": 3}"] {
            assert_eq!(parse(text, None).unwrap_err()[0].kind, "file", "{text}");
        }
    }

    #[test]
    fn missing_values_are_refused_at_their_field() {
        assert_eq!(refused("/start/e", Value::Null), ["start.e"]);
        assert_eq!(refused("/end/n", Value::Null), ["end.n"]);
        assert_eq!(refused("/end_ref/id", json!(" ")), ["end_ref.id"]);
        assert_eq!(refused("/legs/1/dist", Value::Null), ["legs[1].dist"]);
        assert_eq!(refused("/angles/0/dms", json!([1, 2])), ["angles[0].dms"]);
        assert_eq!(refused("/angles/0/dms/2", Value::Null), ["angles[0].dms"]);
    }

    #[test]
    fn values_out_of_range_are_refused() {
        for dms in [
            json!([360, 0, 0]),
            json!([-1, 0, 0]),
            json!([10.5, 0, 0]),
            json!([10, 60, 0]),
            json!([10, 1.5, 0]),
            json!([10, 0, 60]),
            json!([10, 0, -1]),
        ] {
            assert_eq!(
                refused("/angles/2/dms", dms.clone()),
                ["angles[2].dms"],
                "{dms}"
            );
        }
        for dist in [json!(0), json!(-1), json!(1e9)] {
            assert_eq!(refused("/legs/0/dist", dist), ["legs[0].dist"]);
        }
        assert_eq!(refused("/start/e", json!(1e30)), ["start.e"]);
        assert_eq!(
            refused("/sigma", json!({"angle_sec": 0})),
            ["sigma.angle_sec"]
        );
        assert_eq!(refused("/sigma", json!({"dist_mm": 0})), ["sigma.dist_mm"]);
        assert_eq!(
            refused("/sigma", json!({"dist_ppm": -1})),
            ["sigma.dist_ppm"]
        );
        assert_eq!(refused("/misclosure_k", json!(0)), ["misclosure_k"]);
        for percent in [json!(0), json!(95)] {
            assert_eq!(
                refused("/chi_squared_percent", percent),
                ["chi_squared_percent"]
            );
        }
        assert_eq!(refused("/residual_limit", json!(0)), ["residual_limit"]);
    }

    #[test]
    fn parts_that_do_not_match_are_refused() {
        assert_eq!(refused("/angles/1/at", json!("X")), ["angles[1].at"]);
        assert_eq!(refused("/legs/1/from", json!("X")), ["legs[1].from"]);
        assert_eq!(refused("/legs", json!([])), ["legs"]);
        assert_eq!(refused("/angles", json!([])), ["angles"]);
        assert_eq!(refused("/station_ids", json!(["A"])), ["station_ids"]);
        assert_eq!(refused("/start/id", json!("Z")), ["station_ids[0]"]);
        assert_eq!(refused("/end/id", json!("Z")), ["station_ids[2]"]);
    }

    #[test]
    fn a_station_name_cannot_be_used_twice() {
        let mut v = valid();
        v["station_ids"][1] = json!("A");
        v["angles"][1]["at"] = json!("A");
        v["legs"][0]["to"] = json!("A");
        v["legs"][1]["from"] = json!("A");
        assert_eq!(read(&v).unwrap_err()[0].field, "station_ids[1]");
    }

    #[test]
    fn a_reference_on_its_station_is_refused() {
        assert_eq!(refused("/start_ref/n", json!(0)), ["start_ref.e"]);
        assert_eq!(refused("/end_ref/n", json!(0)), ["end_ref.e"]);
    }

    #[test]
    fn a_loop_needs_three_legs_and_one_position() {
        let mut v = valid();
        v["end"] = json!({"id": "A", "e": 0.0, "n": 0.0});
        v["station_ids"][2] = json!("A");
        v["angles"][2]["at"] = json!("A");
        v["legs"][1]["to"] = json!("A");
        assert_eq!(read(&v).unwrap_err()[0].field, "station_ids");
        v["end"]["e"] = json!(1.0);
        assert_eq!(read(&v).unwrap_err()[0].field, "end.e");
    }
}
