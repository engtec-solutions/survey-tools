//! Results compared with worked examples in the textbook "Engineering Surveying", 6th edition
//! (2007), chapter 6. The book rounds to 0.01 m at each step, so the tolerances allow for that.

use serde_json::{json, Value};
use traverse_core::bowditch::{adjust, Bowditch};
use traverse_core::input;

fn close(what: &str, got: f64, want: f64, tolerance: f64) {
    assert!(
        (got - want).abs() <= tolerance,
        "{what}: got {got}, the book gives {want}"
    );
}

fn calculate(
    ids: &[&str],
    controls: [(&str, f64, f64); 4],
    angles: &[[f64; 3]],
    distances: &[f64],
) -> Bowditch {
    let point = |(id, e, n): (&str, f64, f64)| json!({"id": id, "e": e, "n": n});
    let angles: Vec<Value> = (ids.iter().zip(angles))
        .map(|(at, dms)| json!({"at": at, "dms": dms}))
        .collect();
    let legs: Vec<Value> = (ids.windows(2).zip(distances))
        .map(|(s, dist)| json!({"from": s[0], "to": s[1], "dist": dist}))
        .collect();
    let file = json!({
        "name": "Textbook",
        "start": point(controls[0]), "start_ref": point(controls[1]),
        "end": point(controls[2]), "end_ref": point(controls[3]),
        "angles": angles, "legs": legs, "station_ids": ids,
    });
    adjust(&input::parse(&file.to_string(), None).unwrap())
}

/// Table 6.1, a closed polygon. The book fixes the bearing of A-B as zero, so the reference
/// point is placed due north of A. The book divides the angular misclosure by 5 angles because
/// it has no angle to a reference. The corrected angles are used here so that the rest of the
/// calculation can be compared.
#[test]
fn table_6_1_polygon() {
    let a = ("A", 1000.0, 2000.0);
    let north = ("R", 1000.0, 3000.0);
    let b = calculate(
        &["A", "B", "C", "D", "E", "A"],
        [a, north, a, north],
        &[
            [0.0, 0.0, 0.0],
            [120.0, 26.0, 0.0],
            [149.0, 34.0, 0.0],
            [95.0, 42.0, 0.0],
            [93.0, 6.0, 0.0],
            [81.0, 12.0, 0.0],
        ],
        &[155.0, 200.0, 249.0, 190.0, 445.0],
    );
    close("angular misclosure", b.angular_misclosure_sec, 0.0, 1e-6);
    for (leg, bearing) in b.legs.iter().zip([
        "0°00'00.0\"",
        "300°26'00.0\"",
        "270°00'00.0\"",
        "185°42'00.0\"",
        "98°48'00.0\"",
    ]) {
        assert_eq!(leg.bearing_dms, bearing);
    }
    close("misclosure E", b.misclosure_e_m, -0.55, 0.01);
    close("misclosure N", b.misclosure_n_m, -0.83, 0.01);
    close("linear misclosure", b.linear_misclosure_m, 0.99, 0.01);
    let book = [
        (1000.07, 2155.10),
        (827.72, 2256.54),
        (578.83, 2256.71),
        (560.04, 2067.78),
        (1000.00, 2000.00),
    ];
    for (leg, (e, n)) in b.legs.iter().zip(book) {
        close(&leg.to, leg.e_m, e, 0.011);
        close(&leg.to, leg.n_m, n, 0.011);
    }
}

/// Table 6.2, a link traverse. The printed Easting of C does not follow from the printed distance
/// and bearing of the last leg, so the final Easting and the misclosure in E are not compared.
#[test]
fn table_6_2_link() {
    let (b_e, b_n, c_e, c_n) = (3854.28, 9372.98, 7575.56, 8503.21);
    let bearing_ab = (151.0_f64 + 27.0 / 60.0 + 38.0 / 3600.0).to_radians();
    let bearing_cd = (347.0_f64 + 37.0 / 60.0 + 41.0 / 3600.0).to_radians();
    let a = (
        b_e - 1000.0 * bearing_ab.sin(),
        b_n - 1000.0 * bearing_ab.cos(),
    );
    let d = (
        c_e + 1000.0 * bearing_cd.sin(),
        c_n + 1000.0 * bearing_cd.cos(),
    );
    let r = calculate(
        &["B", "E1", "E2", "E3", "E4", "C"],
        [
            ("B", b_e, b_n),
            ("A", a.0, a.1),
            ("C", c_e, c_n),
            ("D", d.0, d.1),
        ],
        &[
            [143.0, 54.0, 47.0],
            [149.0, 8.0, 11.0],
            [224.0, 7.0, 32.0],
            [157.0, 21.0, 53.0],
            [167.0, 5.0, 15.0],
            [74.0, 32.0, 48.0],
        ],
        &[651.16, 870.92, 522.08, 1107.36, 794.35],
    );
    assert_eq!(r.computed_final_bearing_dms, "347°38'04.0\"");
    assert_eq!(r.known_final_bearing_dms, "347°37'41.0\"");
    close("angular misclosure", r.angular_misclosure_sec, 23.0, 1e-5);
    let bearings = [
        "115°22'25.0\"",
        "84°30'36.0\"",
        "128°38'08.0\"",
        "106°00'01.0\"",
        "93°05'16.0\"",
    ];
    for (row, bearing) in r.angles.iter().zip(bearings) {
        assert_eq!(row.observed_forward_bearing_dms, bearing);
    }
    close("total length", r.total_length_m, 3945.87, 1e-9);
    close("misclosure N", r.misclosure_n_m, 0.28, 0.01);

    // Unadjusted coordinates of E1, E2, E3 and E4.
    let (mut e, mut n) = (b_e, b_n);
    let book = [
        (4442.63, 9093.96),
        (5309.55, 9177.31),
        (5717.38, 8851.36),
        (6781.87, 8546.23),
    ];
    for (leg, (book_e, book_n)) in r.legs.iter().zip(book) {
        e += leg.delta_e_m;
        n += leg.delta_n_m;
        close(&leg.to, e, book_e, 0.02);
        close(&leg.to, n, book_n, 0.02);
    }
}
