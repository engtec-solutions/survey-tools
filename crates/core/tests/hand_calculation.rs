//! Results compared with calculations that were done by hand.

use std::f64::consts::SQRT_2;

use traverse_core::{bowditch, input, least_squares};

fn close(what: &str, got: f64, want: f64, tolerance: f64) {
    assert!(
        (got - want).abs() <= tolerance,
        "{what}: got {got}, expected {want}"
    );
}

/// A right-angled traverse with small known errors.
///
/// True positions: A (1000, 1000), B (1100, 1000), C (1100, 1100).
/// Reference R1 is due north of A. Reference R2 is due east of C.
/// Every angle is observed 10" too large. A-B is 10 mm too long and B-C is 20 mm too long.
///
/// ```text
/// Bearing A-R1 (known)                       0 00 00
/// + angle at A     90 00 10   bearing A-B   90 00 10   back bearing B-A  270 00 10
/// + angle at B     90 00 10   bearing B-C    0 00 20   back bearing C-B  180 00 20
/// + angle at C    270 00 10   bearing C-R2  90 00 30
/// Bearing C-R2 (known)                      90 00 00
/// Angular misclosure = +30", so each of the 3 angles is corrected by -10".
/// Corrected angles 90, 90, 270. Corrected bearings A-B 90, B-C 0.
///
/// Leg    L         dE = L sin b   dN = L cos b
/// A-B    100.010   100.010          0.000
/// B-C    100.020     0.000        100.020
/// Sum    200.030   100.010        100.020
///
/// Misclosure E = 1000 + 100.010 - 1100 = +0.010
/// Misclosure N = 1000 + 100.020 - 1100 = +0.020
/// Linear misclosure = sqrt(0.0001 + 0.0004) = sqrt(0.0005) = 0.0223607
/// Accuracy = 200.030 / 0.0223607 = 8945.6, so 1 in 8946
///
/// Bowditch corrections (share of A-B = 100.010 / 200.030 = 0.49997500)
/// A-B    dE -0.010 x 0.499975 = -0.00499975    dN -0.020 x 0.499975 = -0.00999950
/// B-C    dE -0.010 x 0.500025 = -0.00500025    dN -0.020 x 0.500025 = -0.01000050
///
/// B: E = 1000 + 100.010 - 0.00499975 = 1100.00500025
///    N = 1000 +   0.000 - 0.00999950 =  999.99000050
/// C: E = 1100.00500025 + 0 - 0.00500025 = 1100.000
///    N = 999.99000050 + 100.020 - 0.01000050 = 1100.000
/// ```
#[test]
fn bowditch_right_angle() {
    let t = input::parse(
        r#"{
        "name": "Right angle",
        "start": {"id": "A", "e": 1000, "n": 1000}, "start_ref": {"id": "R1", "e": 1000, "n": 1100},
        "end": {"id": "C", "e": 1100, "n": 1100}, "end_ref": {"id": "R2", "e": 1200, "n": 1100},
        "angles": [{"at": "A", "dms": [90, 0, 10]}, {"at": "B", "dms": [90, 0, 10]},
                   {"at": "C", "dms": [270, 0, 10]}],
        "legs": [{"from": "A", "to": "B", "dist": 100.010}, {"from": "B", "to": "C", "dist": 100.020}],
        "station_ids": ["A", "B", "C"]}"#,
        None,
    )
    .unwrap();
    let b = bowditch::adjust(&t);

    close("angular misclosure", b.angular_misclosure_sec, 30.0, 1e-8);
    close("angle correction", b.angle_correction_sec, -10.0, 1e-8);
    close("first bearing", b.legs[0].bearing_deg, 90.0, 1e-10);
    assert_eq!(b.legs[1].bearing_dms, "0°00'00.0\"");
    close("misclosure E", b.misclosure_e_m, 0.010, 1e-9);
    close("misclosure N", b.misclosure_n_m, 0.020, 1e-9);
    close("linear", b.linear_misclosure_m, 0.0223607, 1e-7);
    close("ratio", b.accuracy_ratio.unwrap(), 8945.6, 0.1);
    close("dE A-B", b.legs[0].correction_e_m, -0.00499975, 1e-9);
    close("dN A-B", b.legs[0].correction_n_m, -0.00999950, 1e-9);
    close("dE B-C", b.legs[1].correction_e_m, -0.00500025, 1e-9);
    close("dN B-C", b.legs[1].correction_n_m, -0.01000050, 1e-9);
    close("B east", b.legs[0].e_m, 1100.00500025, 1e-8);
    close("B north", b.legs[0].n_m, 999.99000050, 1e-8);
    close("C east", b.legs[1].e_m, 1100.0, 1e-9);
    close("C north", b.legs[1].n_m, 1100.0, 1e-9);
    // Allowable misclosure = 10" x sqrt(3) = 17.32", so 30" is outside it.
    close("limit", b.allowable.limit_sec, 17.3205, 1e-4);
    assert!(!b.allowable.within_limit);
}

/// A straight traverse with two equal legs, where least squares can be done by hand.
///
/// A (0, 0), B (100, 0), C (200, 0), references due north of A and C.
/// The angles have no error. Each distance is observed 2 mm too long, so the misclosure is 4 mm.
/// Standard errors: 5" for an angle and 2 mm for each distance (0 ppm).
///
/// ```text
/// Distances only move B east or west. The two legs have equal weight, so each takes half of the
/// 4 mm: residuals -2 mm and -2 mm, and B stays at E 100.000.
///   Sum of (v / sigma)^2 = 1 + 1 = 2.  Degrees of freedom = 5 observations - 2 unknowns = 3.
///   Variance factor = 2 / 3 = 0.6667.  sigma0 = 0.81650.
/// E of B is the mean of two values that each have a standard error of 2 mm:
///   2 / sqrt(2) = 1.41421 mm, scaled 1.15470 mm.
/// Angles only move B north or south. Moving B north by x turns the angles at A, B and C by
/// -x/L, +2x/L and -x/L, so the variance of x is (sigma_angle x L)^2 / (1 + 4 + 1):
///   5" x 100 m = 2.42407 mm, / sqrt(6) = 0.98962 mm, scaled 0.80802 mm.
/// Redundancy: 1/2 for each distance; 1 - 1/6, 1 - 4/6, 1 - 1/6 for the angles. The sum is 3.
/// Standardised residual of a distance = -1 / sqrt(0.5) = -1.41421.
/// ```
#[test]
fn least_squares_straight_line() {
    let t = input::parse(
        r#"{
        "name": "Straight line",
        "start": {"id": "A", "e": 0, "n": 0}, "start_ref": {"id": "R1", "e": 0, "n": 100},
        "end": {"id": "C", "e": 200, "n": 0}, "end_ref": {"id": "R2", "e": 200, "n": 100},
        "angles": [{"at": "A", "dms": [90, 0, 0]}, {"at": "B", "dms": [180, 0, 0]},
                   {"at": "C", "dms": [90, 0, 0]}],
        "legs": [{"from": "A", "to": "B", "dist": 100.002}, {"from": "B", "to": "C", "dist": 100.002}],
        "station_ids": ["A", "B", "C"],
        "sigma": {"angle_sec": 5, "dist_mm": 2, "dist_ppm": 0}}"#,
        None,
    )
    .unwrap();
    let start_values = bowditch::adjust(&t).positions(&t);
    let l = least_squares::adjust(&t, &start_values).unwrap();

    assert_eq!(l.degrees_of_freedom, 3);
    close("variance factor", l.variance_factor, 2.0 / 3.0, 1e-9);
    let b = &l.stations[0];
    close("E", b.e_m, 100.0, 1e-9);
    close("N", b.n_m, 0.0, 1e-9);
    close("unscaled E", b.unscaled.se_e_mm, SQRT_2, 1e-4);
    close("unscaled N", b.unscaled.se_n_mm, 0.98962, 1e-4);
    close("scaled E", b.scaled.se_e_mm, 1.15470, 1e-4);
    close("scaled N", b.scaled.se_n_mm, 0.80802, 1e-4);
    close("long axis", b.ellipse_bearing_deg, 90.0, 1e-6);
    close("covariance", l.covariance.matrix_mm2[0][0], 4.0 / 3.0, 1e-4);
    for d in &l.distances {
        close("distance residual", d.residual_mm, -2.0, 1e-6);
        close("redundancy", d.test.redundancy, 0.5, 1e-6);
        let w = d.test.standardised_residual.unwrap();
        close("standardised residual", w, -SQRT_2, 1e-4);
    }
    for (a, redundancy) in l.angles.iter().zip([5.0 / 6.0, 1.0 / 3.0, 5.0 / 6.0]) {
        close("angle residual", a.residual_sec, 0.0, 1e-6);
        close("redundancy", a.test.redundancy, redundancy, 1e-6);
    }
}

/// A grid transformation with four common points, worked by hand.
///
/// ```text
///             A              B
/// P1       0,   0        100.000, 500.000
/// P2     200,   0        100.000, 700.040
/// P3     200, 100          0.000, 700.040
/// P4       0, 100          0.000, 500.000
///
/// Centroids: A (100, 50), B (50, 600.020). About the centroids:
///   A: (-100, -50) (100, -50) (100, 50) (-100, 50)     sum of squares 50 000
///   B: (50, -100.02) (50, 100.02) (-50, 100.02) (-50, -100.02)
///   sum (Ea Eb + Na Nb) = 0, because the terms are 1, -1, 1, -1 times 5000 - 5001 and so on:
///     P1 -5000 + 5001 = 1,  P2 5000 - 5001 = -1,  P3 1,  P4 -1
///   sum (Ea Nb - Na Eb): each term is 10 002 + 2500 = 12 502, so the sum is 50 008
///   rotation = atan2(50 008, 0) = 90 degrees,  scale = 50 008 / 50 000 = 1.00016 = 160 ppm
/// E' = 50 - 1.00016 (N - 50) = 100.008 - 1.00016 N
/// N' = 600.020 + 1.00016 (E - 100) = 500.004 + 1.00016 E
/// Residuals (computed - known), in mm:
///   P1 (8, 4)  P2 (8, -4)  P3 (-8, -4)  P4 (-8, 4)      each 8.944 long
/// ```
#[test]
fn a_grid_transformation_agrees_with_a_hand_calculation() {
    let input = r#"{"common_points": [
        {"id": "P1", "a": {"e": 0, "n": 0}, "b": {"e": 100, "n": 500}},
        {"id": "P2", "a": {"e": 200, "n": 0}, "b": {"e": 100, "n": 700.04}},
        {"id": "P3", "a": {"e": 200, "n": 100}, "b": {"e": 0, "n": 700.04}},
        {"id": "P4", "a": {"e": 0, "n": 100}, "b": {"e": 0, "n": 500}}]}"#;
    let t = traverse_core::grid::parse(input).unwrap();
    let r = traverse_core::grid::compute(&t).unwrap();
    let p = r.a_to_b.values;
    close("rotation", p.rotation_deg, 90.0, 1e-9);
    close("scale", p.scale_ppm, 160.0, 1e-6);
    close("shift in E", p.shift_e_m, 100.008, 1e-9);
    close("shift in N", p.shift_n_m, 500.004, 1e-9);
    for (point, (e, n)) in
        r.common_points
            .iter()
            .zip([(8.0, 4.0), (8.0, -4.0), (-8.0, -4.0), (-8.0, 4.0)])
    {
        close("residual in E", point.residual_e_mm, e, 1e-6);
        close("residual in N", point.residual_n_mm, n, 1e-6);
    }
    close("RMS", r.rms_mm, 80.0_f64.sqrt(), 1e-6);
}
