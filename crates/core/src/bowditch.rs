//! The Bowditch adjustment, in the order that a traverse table shows it.
//!
//! Signs: misclosure = computed - known. A correction is added to the value that it corrects,
//! so corrections have the opposite sign to the misclosure.

use std::f64::consts::PI;

use serde::Serialize;

use crate::angle::{format_dms, norm_circle, norm_half, Point, SEC_PER_RAD};
use crate::input::Traverse;

/// Linear misclosures below this, in metres, are rounding in the computer and not survey error.
const NO_MISCLOSURE: f64 = 1e-6;

#[derive(Debug, Clone, Serialize)]
pub struct Bowditch {
    /// Bearing from the start point to the start reference point.
    pub start_reference_bearing_deg: f64,
    pub start_reference_bearing_dms: String,
    /// Bearing from the end point to the end reference point, from the coordinates.
    pub known_final_bearing_deg: f64,
    pub known_final_bearing_dms: String,
    /// The same bearing, carried through the traverse with the observed angles.
    pub computed_final_bearing_deg: f64,
    pub computed_final_bearing_dms: String,
    pub angular_misclosure_sec: f64,
    pub angle_correction_sec: f64,
    pub allowable: Allowable,
    pub angles: Vec<AngleRow>,
    pub legs: Vec<LegRow>,
    pub total_length_m: f64,
    pub sum_delta_e_m: f64,
    pub sum_delta_n_m: f64,
    pub misclosure_e_m: f64,
    pub misclosure_n_m: f64,
    pub linear_misclosure_m: f64,
    /// The N of "1 in N". There is no ratio when the misclosure is zero.
    pub accuracy_ratio: Option<f64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct Allowable {
    pub k_sec: f64,
    pub limit_sec: f64,
    pub within_limit: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct AngleRow {
    pub at: String,
    pub back: String,
    pub forward: String,
    pub observed_deg: f64,
    pub observed_dms: String,
    pub correction_sec: f64,
    pub corrected_deg: f64,
    pub corrected_dms: String,
    /// Bearing to the forward station, carried with the observed angles.
    pub observed_forward_bearing_deg: f64,
    pub observed_forward_bearing_dms: String,
    /// Bearing to the forward station, carried with the corrected angles.
    pub forward_bearing_deg: f64,
    pub forward_bearing_dms: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct LegRow {
    pub from: String,
    pub to: String,
    pub bearing_deg: f64,
    pub bearing_dms: String,
    pub distance_m: f64,
    pub delta_e_m: f64,
    pub delta_n_m: f64,
    pub correction_e_m: f64,
    pub correction_n_m: f64,
    pub adjusted_delta_e_m: f64,
    pub adjusted_delta_n_m: f64,
    /// Adjusted coordinates of the station at the end of the leg.
    pub e_m: f64,
    pub n_m: f64,
}

impl Bowditch {
    /// Adjusted positions of every station. The two known points keep their known coordinates.
    pub fn positions(&self, t: &Traverse) -> Vec<Point> {
        let mut all = vec![t.start.at];
        all.extend(self.legs.iter().map(|l| Point::new(l.e_m, l.n_m)));
        if let Some(last) = all.last_mut() {
            *last = t.end.at;
        }
        all
    }
}

/// Carries a bearing through the traverse. Gives the forward bearing at every station.
pub fn carry_bearings(start_reference_bearing: f64, angles: &[f64]) -> Vec<f64> {
    let mut back = start_reference_bearing;
    angles
        .iter()
        .map(|angle| {
            let forward = norm_circle(back + angle);
            back = norm_circle(forward + PI);
            forward
        })
        .collect()
}

pub fn adjust(t: &Traverse) -> Bowditch {
    // 1. Bearings from the observed angles.
    let start_bearing = t.start.at.bearing_to(t.start_ref.at);
    let known_final = t.end.at.bearing_to(t.end_ref.at);
    let observed_bearings = carry_bearings(start_bearing, &t.angles);
    let computed_final = *observed_bearings.last().expect("a traverse has angles");

    // 2. Angular misclosure, shared equally between the angles.
    let count = t.angles.len() as f64;
    let misclosure = norm_half(computed_final - known_final);
    let correction = 0.0 - misclosure / count;
    let limit_sec = t.misclosure_k * count.sqrt();

    // 3. Bearings from the corrected angles, then coordinate differences.
    let corrected: Vec<f64> = t.angles.iter().map(|a| a + correction).collect();
    let bearings = carry_bearings(start_bearing, &corrected);
    let deltas: Vec<Point> = t
        .distances
        .iter()
        .zip(&bearings)
        .map(|(l, b)| Point::new(l * b.sin(), l * b.cos()))
        .collect();

    // 4. Linear misclosure.
    let total: f64 = t.distances.iter().sum();
    let sum_e: f64 = deltas.iter().map(|d| d.e).sum();
    let sum_n: f64 = deltas.iter().map(|d| d.n).sum();
    let error_e = t.start.at.e + sum_e - t.end.at.e;
    let error_n = t.start.at.n + sum_n - t.end.at.n;
    let linear = error_e.hypot(error_n);

    // 5. Corrections in proportion to leg length, then adjusted coordinates.
    let mut at = t.start.at;
    let legs = deltas
        .iter()
        .enumerate()
        .map(|(i, d)| {
            let share = t.distances[i] / total;
            let fix = Point::new(0.0 - error_e * share, 0.0 - error_n * share);
            let adjusted = Point::new(d.e + fix.e, d.n + fix.n);
            at = Point::new(at.e + adjusted.e, at.n + adjusted.n);
            LegRow {
                from: t.station_ids[i].clone(),
                to: t.station_ids[i + 1].clone(),
                bearing_deg: bearings[i].to_degrees(),
                bearing_dms: dms(bearings[i]),
                distance_m: t.distances[i],
                delta_e_m: d.e,
                delta_n_m: d.n,
                correction_e_m: fix.e,
                correction_n_m: fix.n,
                adjusted_delta_e_m: adjusted.e,
                adjusted_delta_n_m: adjusted.n,
                e_m: at.e,
                n_m: at.n,
            }
        })
        .collect();

    let angles = (0..t.angles.len())
        .map(|i| {
            let corrected = norm_circle(corrected[i]);
            AngleRow {
                at: t.station_ids[i].clone(),
                back: t.back_id(i).to_string(),
                forward: t.forward_id(i).to_string(),
                observed_deg: t.angles[i].to_degrees(),
                observed_dms: dms(t.angles[i]),
                correction_sec: correction * SEC_PER_RAD,
                corrected_deg: corrected.to_degrees(),
                corrected_dms: dms(corrected),
                observed_forward_bearing_deg: observed_bearings[i].to_degrees(),
                observed_forward_bearing_dms: dms(observed_bearings[i]),
                forward_bearing_deg: bearings[i].to_degrees(),
                forward_bearing_dms: dms(bearings[i]),
            }
        })
        .collect();

    let misclosure_sec = misclosure * SEC_PER_RAD;
    Bowditch {
        start_reference_bearing_deg: start_bearing.to_degrees(),
        start_reference_bearing_dms: dms(start_bearing),
        known_final_bearing_deg: known_final.to_degrees(),
        known_final_bearing_dms: dms(known_final),
        computed_final_bearing_deg: computed_final.to_degrees(),
        computed_final_bearing_dms: dms(computed_final),
        angular_misclosure_sec: misclosure_sec,
        angle_correction_sec: correction * SEC_PER_RAD,
        allowable: Allowable {
            k_sec: t.misclosure_k,
            limit_sec,
            // The margin stops computer rounding from failing a misclosure equal to the limit.
            within_limit: misclosure_sec.abs() <= limit_sec + 1e-6,
        },
        angles,
        legs,
        total_length_m: total,
        sum_delta_e_m: sum_e,
        sum_delta_n_m: sum_n,
        misclosure_e_m: error_e,
        misclosure_n_m: error_n,
        linear_misclosure_m: linear,
        accuracy_ratio: (linear > NO_MISCLOSURE).then(|| total / linear),
    }
}

fn dms(radians: f64) -> String {
    format_dms(radians.to_degrees(), 1)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bearings_are_carried_through_the_back_bearing() {
        // The reference is north. Turn 90 to face east, then 90 to face north (back is 270),
        // then 270 to face east... each forward bearing is back bearing + angle.
        let angles = [90.0_f64, 90.0, 270.0].map(f64::to_radians);
        let b = carry_bearings(0.0, &angles);
        for (got, want) in b.iter().zip([90.0, 0.0, 90.0]) {
            assert!(norm_half(got - f64::to_radians(want)).abs() < 1e-12);
        }
    }
}
