//! Transformation between two plane grids, for example a national grid and a site grid.
//!
//! The form is that of Schofield and Breach, Engineering Surveying, 6th edition, section 12.5 and
//! equations 13.6: with the rotation t, the scale K and the shifts E0 and N0,
//!
//! ```text
//! E' = E0 + K (E cos t - N sin t)
//! N' = N0 + K (N cos t + E sin t)
//! ```
//!
//! The parameters are the least squares fit to the points that are known in both grids.

use serde::{Deserialize, Serialize};

use crate::angle::{format_dms, Point};
use crate::input::{in_range, InputError, Problems, MAX_COORDINATE};

pub const DEFAULT_TOLERANCE_MM: f64 = 10.0;
/// Two points that are nearer than this, in metres, are the same position.
const SAME_POSITION: f64 = 0.001;

#[derive(Debug, Clone, Copy, Default, Deserialize)]
#[serde(default)]
struct RawPosition {
    e: Option<f64>,
    n: Option<f64>,
}

#[derive(Debug, Clone, Deserialize)]
struct RawCommonPoint {
    #[serde(default)]
    id: String,
    a: RawPosition,
    b: RawPosition,
    #[serde(rename = "use", default = "yes")]
    used: bool,
}

fn yes() -> bool {
    true
}

/// How the scale of the transformation is found.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum ScaleMode {
    /// From the common points.
    #[default]
    Computed,
    /// The scale is 1.
    One,
    /// The user gives the scale, from A to B.
    Entered,
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
struct RawScale {
    mode: ScaleMode,
    value: Option<f64>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Default, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Direction {
    #[default]
    AToB,
    BToA,
}

#[derive(Debug, Clone, Deserialize)]
struct RawListPoint {
    #[serde(default)]
    id: String,
    e: f64,
    n: f64,
}

#[derive(Debug, Clone, Deserialize)]
struct RawTransformation {
    #[serde(default)]
    name: String,
    #[serde(default)]
    systems: Vec<String>,
    common_points: Vec<RawCommonPoint>,
    #[serde(default)]
    scale: RawScale,
    tolerance_mm: Option<f64>,
    #[serde(default)]
    direction: Direction,
    #[serde(default)]
    points: Vec<RawListPoint>,
}

#[derive(Debug, Clone)]
pub struct CommonPoint {
    pub id: String,
    pub a: Point,
    pub b: Point,
    /// A point that is not used has a residual, but it has no effect on the parameters.
    pub used: bool,
}

/// Checked input.
#[derive(Debug, Clone)]
pub struct Transformation {
    pub name: String,
    pub systems: [String; 2],
    pub common_points: Vec<CommonPoint>,
    pub scale_mode: ScaleMode,
    /// The scale when it is not computed.
    pub scale: f64,
    pub tolerance_mm: f64,
    pub direction: Direction,
    pub points: Vec<(String, Point)>,
}

/// The parameters of one direction.
#[derive(Debug, Clone, Copy, Serialize)]
pub struct Parameters {
    /// The angle t of the formula, from -180 to +180 degrees. It turns coordinates anticlockwise.
    pub rotation_deg: f64,
    pub scale: f64,
    /// (scale - 1) x 1 000 000
    pub scale_ppm: f64,
    /// K cos t
    pub a: f64,
    /// K sin t
    pub b: f64,
    pub shift_e_m: f64,
    pub shift_n_m: f64,
}

impl Parameters {
    /// The rotation and scale, with the shifts that take the point `from` to the point `to`.
    fn new(rotation: f64, scale: f64, from: Point, to: Point) -> Self {
        let (a, b) = (scale * rotation.cos(), scale * rotation.sin());
        Self {
            rotation_deg: rotation.to_degrees(),
            scale,
            scale_ppm: (scale - 1.0) * 1e6,
            a,
            b,
            shift_e_m: to.e - (a * from.e - b * from.n),
            shift_n_m: to.n - (a * from.n + b * from.e),
        }
    }

    pub fn apply(&self, p: Point) -> Point {
        Point::new(
            self.shift_e_m + self.a * p.e - self.b * p.n,
            self.shift_n_m + self.a * p.n + self.b * p.e,
        )
    }
}

#[derive(Debug, Clone, Copy)]
pub struct Fit {
    pub a_to_b: Parameters,
    pub b_to_a: Parameters,
}

/// Fits the transformation to the points in use.
///
/// The sums are taken about the centroids, because the coordinates of a national grid are large
/// and the distances between the points are small.
pub fn fit(t: &Transformation) -> Result<Fit, String> {
    let used: Vec<&CommonPoint> = t.common_points.iter().filter(|p| p.used).collect();
    let count = used.len() as f64;
    let mean = |get: fn(&CommonPoint) -> Point| {
        let first = get(used[0]);
        let (e, n) = used.iter().fold((0.0, 0.0), |(e, n), p| {
            (e + get(p).e - first.e, n + get(p).n - first.n)
        });
        Point::new(first.e + e / count, first.n + n / count)
    };
    let (mean_a, mean_b) = (mean(|p| p.a), mean(|p| p.b));
    let (mut along, mut across, mut squares, mut squares_b) = (0.0, 0.0, 0.0, 0.0);
    for p in &used {
        let (ea, na) = (p.a.e - mean_a.e, p.a.n - mean_a.n);
        let (eb, nb) = (p.b.e - mean_b.e, p.b.n - mean_b.n);
        along += ea * eb + na * nb;
        across += ea * nb - na * eb;
        squares += ea * ea + na * na;
        squares_b += eb * eb + nb * nb;
    }
    let size = along.hypot(across);
    if size < 1e-6 * (squares * squares_b).sqrt() {
        return Err(
            "The common points do not have the same shape in the two grids. Check that Easting and Northing are in the correct columns."
                .into(),
        );
    }
    let rotation = across.atan2(along);
    let scale = match t.scale_mode {
        ScaleMode::Computed => size / squares,
        ScaleMode::One | ScaleMode::Entered => t.scale,
    };
    Ok(Fit {
        a_to_b: Parameters::new(rotation, scale, mean_a, mean_b),
        b_to_a: Parameters::new(-rotation, 1.0 / scale, mean_b, mean_a),
    })
}

// ---------------------------------------------------------------- The result

#[derive(Debug, Clone, Copy, Serialize)]
pub struct Position {
    pub e: f64,
    pub n: f64,
}

impl From<Point> for Position {
    fn from(p: Point) -> Self {
        Self { e: p.e, n: p.n }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct CommonPointResult {
    pub id: String,
    #[serde(rename = "use")]
    pub used: bool,
    pub a: Position,
    pub b: Position,
    /// The position in B that the transformation gives for the position in A.
    pub computed_b: Position,
    /// The position in A that the inverse gives for the position in B.
    pub computed_a: Position,
    /// Computed minus known, in grid B.
    pub residual_e_mm: f64,
    pub residual_n_mm: f64,
    /// Length of the residual.
    pub residual_mm: f64,
    pub within_tolerance: bool,
}

#[derive(Debug, Clone, Copy, Serialize)]
pub struct Largest {
    /// Index in `common_points`, from 0.
    pub index: usize,
    pub residual_mm: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct ParametersResult {
    #[serde(flatten)]
    pub values: Parameters,
    pub rotation_dms: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct ListPoint {
    pub id: String,
    pub e: f64,
    pub n: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct GridReport {
    pub ok: bool,
    pub name: String,
    pub systems: [String; 2],
    pub scale_mode: ScaleMode,
    pub a_to_b: ParametersResult,
    pub b_to_a: ParametersResult,
    /// The bearing in grid A of the north of grid B.
    pub north_of_b_in_a_deg: f64,
    pub north_of_b_in_a_dms: String,
    pub points_used: usize,
    /// Two for each point in use, minus the number of parameters. With 0, nothing is checked.
    pub degrees_of_freedom: usize,
    pub common_points: Vec<CommonPointResult>,
    /// Square root of the mean of the squared residual lengths of the points in use.
    pub rms_mm: f64,
    /// The point in use with the largest residual.
    pub largest: Largest,
    pub tolerance_mm: f64,
    /// True when every point in use is within the tolerance.
    pub within_tolerance: bool,
    /// The points fit much better when Easting and Northing are exchanged in one grid.
    pub axes_may_be_exchanged: bool,
    pub direction: Direction,
    /// The list of points in the other grid.
    pub points: Vec<ListPoint>,
}

fn signed_dms(degrees: f64) -> String {
    let text = format_dms(degrees.abs(), 2);
    if degrees < 0.0 && text != format_dms(0.0, 2) {
        format!("-{text}")
    } else {
        text
    }
}

fn result_of(values: Parameters) -> ParametersResult {
    ParametersResult {
        values,
        rotation_dms: signed_dms(values.rotation_deg),
    }
}

/// Root mean square of the residuals of the points in use, in millimetres.
fn rms(points: &[CommonPoint], fit: &Fit) -> f64 {
    let squares: Vec<f64> = points
        .iter()
        .filter(|p| p.used)
        .map(|p| fit.a_to_b.apply(p.a).distance_to(p.b).powi(2))
        .collect();
    (squares.iter().sum::<f64>() / squares.len() as f64).sqrt() * 1000.0
}

pub fn compute(t: &Transformation) -> Result<GridReport, String> {
    let fit = fit(t)?;
    let common_points: Vec<CommonPointResult> = t
        .common_points
        .iter()
        .map(|p| {
            let to = fit.a_to_b.apply(p.a);
            let residual = to.distance_to(p.b) * 1000.0;
            CommonPointResult {
                id: p.id.clone(),
                used: p.used,
                a: p.a.into(),
                b: p.b.into(),
                computed_b: to.into(),
                computed_a: fit.b_to_a.apply(p.b).into(),
                residual_e_mm: (to.e - p.b.e) * 1000.0,
                residual_n_mm: (to.n - p.b.n) * 1000.0,
                residual_mm: residual,
                within_tolerance: residual <= t.tolerance_mm,
            }
        })
        .collect();
    let used = || common_points.iter().enumerate().filter(|(_, p)| p.used);
    let largest = used()
        .map(|(index, p)| Largest {
            index,
            residual_mm: p.residual_mm,
        })
        .reduce(|a, b| if b.residual_mm > a.residual_mm { b } else { a })
        .expect("at least two points are in use");
    let points_used = used().count();
    let rms_mm = rms(&t.common_points, &fit);
    let within_tolerance = used().all(|(_, p)| p.within_tolerance);

    let mut exchanged = t.clone();
    for p in &mut exchanged.common_points {
        p.b = Point::new(p.b.n, p.b.e);
    }
    let axes_may_be_exchanged = points_used > 2
        && !within_tolerance
        && self::fit(&exchanged).is_ok_and(|f| rms(&exchanged.common_points, &f) < rms_mm / 10.0);

    let list = match t.direction {
        Direction::AToB => fit.a_to_b,
        Direction::BToA => fit.b_to_a,
    };
    // A line with the bearing 0 in B has the bearing t in A.
    let north = fit.a_to_b.rotation_deg.rem_euclid(360.0);
    Ok(GridReport {
        ok: true,
        name: t.name.clone(),
        systems: t.systems.clone(),
        scale_mode: t.scale_mode,
        a_to_b: result_of(fit.a_to_b),
        b_to_a: result_of(fit.b_to_a),
        north_of_b_in_a_deg: north,
        north_of_b_in_a_dms: format_dms(north, 2),
        points_used,
        degrees_of_freedom: 2 * points_used
            - if t.scale_mode == ScaleMode::Computed {
                4
            } else {
                3
            },
        common_points,
        rms_mm,
        largest,
        tolerance_mm: t.tolerance_mm,
        within_tolerance,
        axes_may_be_exchanged,
        direction: t.direction,
        points: t
            .points
            .iter()
            .map(|(id, p)| {
                let to = list.apply(*p);
                ListPoint {
                    id: id.clone(),
                    e: to.e,
                    n: to.n,
                }
            })
            .collect(),
    })
}

// ---------------------------------------------------------------- Reading and checking

/// Reads a transformation from JSON text.
pub fn parse(json: &str) -> Result<Transformation, Vec<InputError>> {
    let raw: RawTransformation = serde_json::from_str(json).map_err(|e| {
        vec![InputError {
            field: "file".into(),
            kind: "file",
            message: format!("This is not a grid transformation file. Detail: {e}."),
        }]
    })?;
    check(raw)
}

fn check(raw: RawTransformation) -> Result<Transformation, Vec<InputError>> {
    let mut p = Problems::default();
    let system = |i: usize, default: &str| match raw.systems.get(i).map(|s| s.trim()) {
        Some(name) if !name.is_empty() => name.to_string(),
        _ => default.to_string(),
    };
    let systems = [system(0, "National grid"), system(1, "Site grid")];
    if systems[0] == systems[1] {
        p.value("systems[1]", "The two grids must have different names.");
    }

    let common_points: Vec<CommonPoint> = raw
        .common_points
        .iter()
        .enumerate()
        .map(|(i, c)| common_point(&mut p, i, c, &systems))
        .collect();
    for (i, c) in common_points.iter().enumerate() {
        if !c.id.is_empty() && common_points[..i].iter().any(|o| o.id == c.id) {
            p.value(
                format!("common_points[{i}].id"),
                format!("The name {} is used more than once.", c.id),
            );
        }
        for (key, at) in [
            ("a", (|c| c.a) as fn(&CommonPoint) -> Point),
            ("b", |c| c.b),
        ] {
            let same = common_points[..i]
                .iter()
                .find(|o| o.used && c.used && at(o).distance_to(at(c)) < SAME_POSITION);
            if let Some(other) = same {
                let grid = &systems[usize::from(key == "b")];
                p.value(
                    format!("common_points[{i}].{key}.e"),
                    format!("This is the position of {} in {grid}. Two common points must be in different places.", other.id),
                );
            }
        }
    }
    if common_points.iter().filter(|c| c.used).count() < 2 {
        p.structure(
            "common_points",
            "Enter at least two points that are known in both grids, and switch them on.",
        );
    }

    let scale = match raw.scale.mode {
        ScaleMode::Entered => match raw.scale.value {
            Some(v) => in_range(&mut p, "scale.value", "The scale", v, (0.001, 1000.0)),
            None => {
                p.value("scale.value", "Enter the scale factor.");
                1.0
            }
        },
        ScaleMode::Computed | ScaleMode::One => 1.0,
    };
    let tolerance_mm = in_range(
        &mut p,
        "tolerance_mm",
        "The tolerance",
        raw.tolerance_mm.unwrap_or(DEFAULT_TOLERANCE_MM),
        (0.1, 100_000.0),
    );
    if !p.0.is_empty() {
        return Err(p.0);
    }
    Ok(Transformation {
        name: raw.name.trim().to_string(),
        systems,
        common_points,
        scale_mode: raw.scale.mode,
        scale,
        tolerance_mm,
        direction: raw.direction,
        points: raw
            .points
            .into_iter()
            .map(|q| (q.id, Point::new(q.e, q.n)))
            .collect(),
    })
}

fn common_point(
    p: &mut Problems,
    i: usize,
    raw: &RawCommonPoint,
    systems: &[String; 2],
) -> CommonPoint {
    let id = raw.id.trim().to_string();
    if id.is_empty() {
        p.value(
            format!("common_points[{i}].id"),
            "Enter a name for the point.",
        );
    }
    let mut position = |key: &str, grid: &str, at: RawPosition| {
        let mut read = |axis: &str, word: &str, v: Option<f64>| {
            let message = match v {
                Some(v) if v.abs() <= MAX_COORDINATE => return v,
                Some(_) => format!("The {word} in {grid} is too large. Check the number."),
                None => format!("Enter the {word} in {grid}, in metres."),
            };
            p.value(format!("common_points[{i}].{key}.{axis}"), message);
            f64::NAN
        };
        Point::new(read("e", "Easting", at.e), read("n", "Northing", at.n))
    };
    CommonPoint {
        id,
        a: position("a", &systems[0], raw.a),
        b: position("b", &systems[1], raw.b),
        used: raw.used,
    }
}

// ---------------------------------------------------------------- Text in, text out

#[derive(Serialize)]
struct Refusal {
    ok: bool,
    errors: Vec<InputError>,
}

/// Transformation JSON in, result JSON out. The first value is false when the input was refused.
pub fn compute_json(input: &str) -> (bool, String) {
    let result = parse(input).and_then(|t| {
        compute(&t).map_err(|message| {
            vec![InputError {
                field: "common_points".into(),
                kind: "value",
                message,
            }]
        })
    });
    let (ok, text) = match result {
        Ok(report) => (true, serde_json::to_string_pretty(&report)),
        Err(errors) => (
            false,
            serde_json::to_string_pretty(&Refusal { ok: false, errors }),
        ),
    };
    (ok, text.expect("the result has text keys only"))
}

/// Converts many positions, for a long list: Easting, Northing, Easting, Northing and so on. The
/// direction is that of the input. Gives nothing when the input is refused.
pub fn convert(input: &str, coordinates: &[f64]) -> Vec<f64> {
    let Some((t, fit)) = parse(input).ok().and_then(|t| fit(&t).ok().map(|f| (t, f))) else {
        return Vec::new();
    };
    let parameters = match t.direction {
        Direction::AToB => fit.a_to_b,
        Direction::BToA => fit.b_to_a,
    };
    coordinates
        .as_chunks::<2>()
        .0
        .iter()
        .flat_map(|&[e, n]| {
            let to = parameters.apply(Point::new(e, n));
            [to.e, to.n]
        })
        .collect()
}
