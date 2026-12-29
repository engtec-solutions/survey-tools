//! Results compared with calculations that were done by hand.

use traverse_core::{bowditch, input};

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
