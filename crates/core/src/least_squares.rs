//! Least squares by variation of coordinates.
//!
//! The observations are the angles and distances as measured. The unknowns are the coordinates of
//! the stations between the two known points. Each observation is divided by its standard error,
//! which is the same as a diagonal weight matrix with weights 1 / sigma^2.
//!
//! Sign: residual = adjusted - observed.

use nalgebra::{DMatrix, DVector};
use serde::Serialize;

use crate::angle::{format_dms, norm_circle, norm_half, Point, SEC_PER_RAD};
use crate::chi_squared::critical_value;
use crate::input::Traverse;

const MAX_ITERATIONS: usize = 50;
/// The solution has converged when no coordinate moves by this much, in metres (0.01 mm).
const CONVERGED: f64 = 1e-5;
/// With less redundancy than this, an observation has no check and no standardised residual.
const NO_REDUNDANCY: f64 = 1e-6;

#[derive(Debug, Clone, Serialize)]
pub struct LeastSquares {
    pub iterations: usize,
    /// Largest coordinate change in the last iteration.
    pub last_shift_mm: f64,
    pub degrees_of_freedom: usize,
    /// Sum of (residual / standard error) squared.
    pub weighted_sum_of_squares: f64,
    pub variance_factor: f64,
    /// Square root of the variance factor.
    pub sigma0: f64,
    pub chi_squared_test: ChiSquaredTest,
    /// A standardised residual larger than this is flagged.
    pub residual_limit: f64,
    pub stations: Vec<StationResult>,
    pub angles: Vec<AngleResidual>,
    pub distances: Vec<DistanceResidual>,
    /// The observation with the largest standardised residual, if there is one above the limit.
    pub most_likely_error: Option<ObservationRef>,
    pub covariance: Covariance,
}

/// One-sided test of the variance factor. It shows if the standard errors are too small for the
/// observations, or if there is a mistake. It does not show if they are too large.
#[derive(Debug, Clone, Copy, Serialize)]
pub struct ChiSquaredTest {
    /// Probability that good observations do not pass, in per cent.
    pub probability_percent: f64,
    /// Limit of the weighted sum of squares.
    pub critical_value: f64,
    pub variance_factor_limit: f64,
    pub sigma0_limit: f64,
    pub within_limit: bool,
}

impl ChiSquaredTest {
    fn new(probability_percent: f64, degrees_of_freedom: usize, sum_of_squares: f64) -> Self {
        let critical_value = critical_value(probability_percent / 100.0, degrees_of_freedom);
        let variance_factor_limit = critical_value / degrees_of_freedom as f64;
        Self {
            probability_percent,
            critical_value,
            variance_factor_limit,
            sigma0_limit: variance_factor_limit.sqrt(),
            within_limit: sum_of_squares <= critical_value,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct StationResult {
    pub id: String,
    pub e_m: f64,
    pub n_m: f64,
    /// Scaled by sigma0.
    pub scaled: Precision,
    /// From the input standard errors only, before scaling by sigma0.
    pub unscaled: Precision,
    /// Bearing of the long axis of the ellipse, 0 to 180.
    pub ellipse_bearing_deg: f64,
}

/// Standard errors and the axes of the standard error ellipse, in millimetres.
#[derive(Debug, Clone, Copy, Serialize)]
pub struct Precision {
    pub se_e_mm: f64,
    pub se_n_mm: f64,
    pub semi_major_mm: f64,
    pub semi_minor_mm: f64,
}

#[derive(Debug, Clone, Serialize)]
pub struct AngleResidual {
    pub at: String,
    pub back: String,
    pub forward: String,
    pub observed_deg: f64,
    pub observed_dms: String,
    pub adjusted_deg: f64,
    pub adjusted_dms: String,
    pub residual_sec: f64,
    pub sigma_sec: f64,
    #[serde(flatten)]
    pub test: Test,
}

#[derive(Debug, Clone, Serialize)]
pub struct DistanceResidual {
    pub from: String,
    pub to: String,
    pub observed_m: f64,
    pub adjusted_m: f64,
    pub residual_mm: f64,
    pub sigma_mm: f64,
    #[serde(flatten)]
    pub test: Test,
}

#[derive(Debug, Clone, Copy, Serialize)]
pub struct Test {
    /// Share of an error in this observation that shows in its own residual, 0 to 1.
    pub redundancy: f64,
    /// Residual / (standard error x sqrt(redundancy)). Not scaled by sigma0.
    pub standardised_residual: Option<f64>,
    pub flagged: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct ObservationRef {
    /// `angle` or `distance`.
    pub kind: &'static str,
    /// Position in the list of angles or distances, from 0.
    pub index: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct Covariance {
    /// Order of the rows and columns, for example `B.E`, `B.N`, `C.E`.
    pub order: Vec<String>,
    /// Scaled by the variance factor, in square millimetres.
    pub matrix_mm2: Vec<Vec<f64>>,
}

/// The linearised observation equations, each divided by its standard error.
struct Equations {
    design: DMatrix<f64>,
    /// (observed - computed) / standard error.
    misfit: DVector<f64>,
    /// Observed - computed, in radians or metres.
    difference: Vec<f64>,
}

/// The points in order: start reference, every station, end reference.
/// An unknown station k (from 1) has unknowns 2(k - 1) and 2(k - 1) + 1.
struct Network<'a> {
    t: &'a Traverse,
    sigma_angle: f64,
    sigma_distance: Vec<f64>,
}

impl Network<'_> {
    fn unknowns(&self) -> usize {
        2 * (self.t.station_ids.len() - 2)
    }

    /// Column of the Easting of station i, or nothing if the station is known.
    fn column(&self, i: usize) -> Option<usize> {
        (1..self.t.station_ids.len() - 1)
            .contains(&i)
            .then(|| 2 * (i - 1))
    }

    fn equations(&self, at: &[Point]) -> Equations {
        let t = self.t;
        let angle_count = t.angles.len();
        let count = angle_count + t.distances.len();
        let mut design = DMatrix::zeros(count, self.unknowns());
        let mut difference = Vec::with_capacity(count);

        for (i, observed) in t.angles.iter().enumerate() {
            let back = if i == 0 { t.start_ref.at } else { at[i - 1] };
            let forward = at.get(i + 1).copied().unwrap_or(t.end_ref.at);
            // angle = bearing to the forward station - bearing to the back station
            let computed = at[i].bearing_to(forward) - at[i].bearing_to(back);
            difference.push(norm_half(observed - computed));

            let mut add = |station: Option<usize>, rate: Point| {
                if let Some(c) = station.and_then(|s| self.column(s)) {
                    design[(i, c)] += rate.e / self.sigma_angle;
                    design[(i, c + 1)] += rate.n / self.sigma_angle;
                }
            };
            let to_forward = bearing_rate(at[i], forward);
            let to_back = bearing_rate(at[i], back);
            add(Some(i + 1), to_forward);
            add(i.checked_sub(1), Point::new(-to_back.e, -to_back.n));
            // Moving the instrument has the opposite effect on both bearings.
            add(
                Some(i),
                Point::new(to_back.e - to_forward.e, to_back.n - to_forward.n),
            );
        }

        for (i, observed) in t.distances.iter().enumerate() {
            let (from, to) = (at[i], at[i + 1]);
            let computed = from.distance_to(to);
            difference.push(observed - computed);
            let row = angle_count + i;
            let sigma = self.sigma_distance[i];
            let rate = Point::new((to.e - from.e) / computed, (to.n - from.n) / computed);
            for (station, sign) in [(i, -1.0), (i + 1, 1.0)] {
                if let Some(c) = self.column(station) {
                    design[(row, c)] = sign * rate.e / sigma;
                    design[(row, c + 1)] = sign * rate.n / sigma;
                }
            }
        }

        let misfit = DVector::from_iterator(
            count,
            difference
                .iter()
                .enumerate()
                .map(|(row, d)| d / self.sigma(row)),
        );
        Equations {
            design,
            misfit,
            difference,
        }
    }

    fn sigma(&self, row: usize) -> f64 {
        match row.checked_sub(self.t.angles.len()) {
            None => self.sigma_angle,
            Some(leg) => self.sigma_distance[leg],
        }
    }
}

/// Change of the bearing from one point to another when the far point moves, in radians per metre.
fn bearing_rate(from: Point, to: Point) -> Point {
    let (de, dn) = (to.e - from.e, to.n - from.n);
    let squared = de * de + dn * dn;
    Point::new(dn / squared, -de / squared)
}

/// Adjusts the traverse. `start_values` are approximate positions of every station.
pub fn adjust(t: &Traverse, start_values: &[Point]) -> Result<LeastSquares, String> {
    if t.station_ids.len() < 3 {
        return Err(
            "Least squares needs at least one unknown station between the start point and the \
             end point. This traverse has none."
                .into(),
        );
    }
    let net = Network {
        t,
        sigma_angle: t.sigma.angle_sec / SEC_PER_RAD,
        sigma_distance: t
            .distances
            .iter()
            .map(|l| t.sigma.distance_mm(*l) / 1000.0)
            .collect(),
    };

    let mut at = start_values.to_vec();
    let mut iterations = 0;
    let last_shift = loop {
        iterations += 1;
        let eq = net.equations(&at);
        let normal = eq.design.tr_mul(&eq.design);
        let shift = normal
            .cholesky()
            .map(|c| c.solve(&eq.design.tr_mul(&eq.misfit)))
            .filter(|x| x.iter().all(|v| v.is_finite()))
            .ok_or_else(no_solution)?;
        for (k, p) in at.iter_mut().enumerate() {
            if let Some(c) = net.column(k) {
                p.e += shift[c];
                p.n += shift[c + 1];
            }
        }
        let largest = shift.amax();
        if largest < CONVERGED {
            break largest;
        }
        if iterations == MAX_ITERATIONS {
            return Err(no_solution());
        }
    };

    // Everything below is calculated again at the final positions.
    let eq = net.equations(&at);
    let cofactor = eq
        .design
        .tr_mul(&eq.design)
        .cholesky()
        .ok_or_else(no_solution)?
        .inverse();
    let weighted_sum_of_squares = eq.misfit.norm_squared();
    let degrees_of_freedom = eq.design.nrows() - eq.design.ncols();
    let variance_factor = weighted_sum_of_squares / degrees_of_freedom as f64;
    let sigma0 = variance_factor.sqrt();

    let tests: Vec<Test> = (0..eq.design.nrows())
        .map(|row| {
            let a = eq.design.row(row);
            let redundancy = (1.0 - (a * &cofactor).dot(&a)).clamp(0.0, 1.0);
            let standardised_residual =
                (redundancy > NO_REDUNDANCY).then(|| 0.0 - eq.misfit[row] / redundancy.sqrt());
            Test {
                redundancy,
                standardised_residual,
                flagged: standardised_residual.is_some_and(|w| w.abs() > t.residual_limit),
            }
        })
        .collect();

    let angle_count = t.angles.len();
    let angles = (0..angle_count)
        .map(|i| {
            let residual = 0.0 - eq.difference[i];
            let adjusted = norm_circle(t.angles[i] + residual).to_degrees();
            AngleResidual {
                at: t.station_ids[i].clone(),
                back: t.back_id(i).to_string(),
                forward: t.forward_id(i).to_string(),
                observed_deg: t.angles[i].to_degrees(),
                observed_dms: format_dms(t.angles[i].to_degrees(), 1),
                adjusted_deg: adjusted,
                adjusted_dms: format_dms(adjusted, 1),
                residual_sec: residual * SEC_PER_RAD,
                sigma_sec: t.sigma.angle_sec,
                test: tests[i],
            }
        })
        .collect();
    let distances = (0..t.distances.len())
        .map(|i| {
            let residual = 0.0 - eq.difference[angle_count + i];
            DistanceResidual {
                from: t.station_ids[i].clone(),
                to: t.station_ids[i + 1].clone(),
                observed_m: t.distances[i],
                adjusted_m: t.distances[i] + residual,
                residual_mm: residual * 1000.0,
                sigma_mm: net.sigma_distance[i] * 1000.0,
                test: tests[angle_count + i],
            }
        })
        .collect();

    let stations = (1..t.station_ids.len() - 1)
        .map(|k| {
            let c = 2 * (k - 1);
            let (unscaled, bearing) = ellipse(
                cofactor[(c, c)],
                cofactor[(c + 1, c + 1)],
                cofactor[(c, c + 1)],
            );
            StationResult {
                id: t.station_ids[k].clone(),
                e_m: at[k].e,
                n_m: at[k].n,
                scaled: unscaled.times(sigma0),
                unscaled,
                ellipse_bearing_deg: bearing,
            }
        })
        .collect();

    let covariance = Covariance {
        order: t.station_ids[1..t.station_ids.len() - 1]
            .iter()
            .flat_map(|id| [format!("{id}.E"), format!("{id}.N")])
            .collect(),
        matrix_mm2: cofactor
            .row_iter()
            .map(|r| r.iter().map(|q| q * variance_factor * 1e6).collect())
            .collect(),
    };

    Ok(LeastSquares {
        iterations,
        last_shift_mm: last_shift * 1000.0,
        degrees_of_freedom,
        weighted_sum_of_squares,
        variance_factor,
        sigma0,
        chi_squared_test: ChiSquaredTest::new(
            t.chi_squared_percent,
            degrees_of_freedom,
            weighted_sum_of_squares,
        ),
        residual_limit: t.residual_limit,
        stations,
        angles,
        distances,
        most_likely_error: most_likely_error(&tests, angle_count),
        covariance,
    })
}

fn no_solution() -> String {
    "The least squares calculation did not reach a solution. Check the observations and the \
     control points for a large mistake."
        .into()
}

fn most_likely_error(tests: &[Test], angle_count: usize) -> Option<ObservationRef> {
    let size = |t: &Test| t.standardised_residual.unwrap_or(0.0).abs();
    let (row, _) = tests
        .iter()
        .enumerate()
        .filter(|(_, t)| t.flagged)
        .max_by(|a, b| size(a.1).total_cmp(&size(b.1)))?;
    Some(match row.checked_sub(angle_count) {
        None => ObservationRef {
            kind: "angle",
            index: row,
        },
        Some(index) => ObservationRef {
            kind: "distance",
            index,
        },
    })
}

impl Precision {
    fn times(self, factor: f64) -> Self {
        Self {
            se_e_mm: self.se_e_mm * factor,
            se_n_mm: self.se_n_mm * factor,
            semi_major_mm: self.semi_major_mm * factor,
            semi_minor_mm: self.semi_minor_mm * factor,
        }
    }
}

/// Standard errors, ellipse axes (mm) and the bearing of the long axis (degrees, 0 to 180),
/// from variances and covariance in square metres.
fn ellipse(ee: f64, nn: f64, en: f64) -> (Precision, f64) {
    let mean = (ee + nn) / 2.0;
    let radius = ((nn - ee) / 2.0).hypot(en);
    let mm = |variance: f64| variance.max(0.0).sqrt() * 1000.0;
    let bearing = (0.5 * (2.0 * en).atan2(nn - ee)).to_degrees();
    (
        Precision {
            se_e_mm: mm(ee),
            se_n_mm: mm(nn),
            semi_major_mm: mm(mean + radius),
            semi_minor_mm: mm(mean - radius),
        },
        if bearing < 0.0 {
            bearing + 180.0
        } else {
            bearing
        },
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn close(a: f64, b: f64, tolerance: f64) {
        assert!((a - b).abs() <= tolerance, "{a} is not {b}");
    }

    #[test]
    fn ellipse_along_the_axes() {
        let (p, bearing) = ellipse(4e-6, 1e-6, 0.0);
        close(p.semi_major_mm, 2.0, 1e-12);
        close(p.semi_minor_mm, 1.0, 1e-12);
        close(bearing, 90.0, 1e-12);
        close(ellipse(1e-6, 4e-6, 0.0).1, 0.0, 1e-12);
    }

    #[test]
    fn ellipse_turned_to_a_bearing() {
        // Long axis 5 mm on the given bearing, short axis 2 mm at right angles to it.
        for bearing in [10.0_f64, 45.0, 80.0, 100.0, 135.0, 179.0] {
            let (s, c) = bearing.to_radians().sin_cos();
            let (p, got) = ellipse(
                25e-6 * s * s + 4e-6 * c * c,
                25e-6 * c * c + 4e-6 * s * s,
                (25e-6 - 4e-6) * s * c,
            );
            close(p.semi_major_mm, 5.0, 1e-9);
            close(p.semi_minor_mm, 2.0, 1e-9);
            close(got, bearing, 1e-9);
        }
    }

    #[test]
    fn bearing_rate_matches_a_small_movement() {
        let (from, to) = (Point::new(10.0, 20.0), Point::new(70.0, -40.0));
        let step = 1e-4;
        let moved = |e, n| {
            let shifted = Point::new(to.e + e, to.n + n);
            norm_half(from.bearing_to(shifted) - from.bearing_to(to)) / step
        };
        let rate = bearing_rate(from, to);
        close(moved(step, 0.0), rate.e, 1e-7);
        close(moved(0.0, step), rate.n, 1e-7);
    }

    #[test]
    fn only_the_largest_flagged_observation_is_named() {
        let test = |w: f64| Test {
            redundancy: 0.3,
            standardised_residual: Some(w),
            flagged: w.abs() > 4.0,
        };
        assert_eq!(most_likely_error(&[test(1.0), test(3.9)], 1), None);
        let tests = [test(4.5), test(1.0), test(-9.0), test(5.0)];
        let found = most_likely_error(&tests, 2).unwrap();
        assert_eq!((found.kind, found.index), ("distance", 0));
    }
}
