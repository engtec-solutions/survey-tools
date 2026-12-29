//! Angles: degrees, minutes and seconds, bearings and normalisation.
//!
//! Angles are held in radians. Bearings are whole circle bearings, clockwise from grid north.

use std::f64::consts::{PI, TAU};

/// Seconds of arc in one radian.
pub const SEC_PER_RAD: f64 = 180.0 * 3600.0 / PI;

/// Degrees, minutes and seconds to decimal degrees.
pub fn dms_to_deg(d: f64, m: f64, s: f64) -> f64 {
    d + m / 60.0 + s / 3600.0
}

/// Normalises an angle in radians to 0 up to, but not including, a full circle.
pub fn norm_circle(a: f64) -> f64 {
    let r = a.rem_euclid(TAU);
    // rem_euclid rounds a very small negative number up to the full circle.
    if r >= TAU {
        0.0
    } else {
        r + 0.0 // turns -0.0 into 0.0
    }
}

/// Normalises an angle difference in radians to more than -180 and up to +180 degrees.
pub fn norm_half(a: f64) -> f64 {
    let r = norm_circle(a);
    if r > PI {
        r - TAU
    } else {
        r
    }
}

/// Decimal degrees, 0 to 360, as text such as `123°45'36.0"`.
///
/// The value is rounded first and split afterwards, so 60 seconds and 360 degrees never appear.
pub fn format_dms(deg: f64, decimals: usize) -> String {
    let scale = 10_i64.pow(decimals as u32);
    let circle = 360 * 3600 * scale;
    let units = ((deg * 3600.0 * scale as f64).round() as i64).rem_euclid(circle);
    let (whole, fraction) = (units / scale, units % scale);
    let (d, m, s) = (whole / 3600, whole / 60 % 60, whole % 60);
    if decimals == 0 {
        format!("{d}°{m:02}'{s:02}\"")
    } else {
        format!("{d}°{m:02}'{s:02}.{fraction:0decimals$}\"")
    }
}

/// A position: Easting and Northing in metres.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Point {
    pub e: f64,
    pub n: f64,
}

impl Point {
    pub fn new(e: f64, n: f64) -> Self {
        Self { e, n }
    }

    /// Whole circle bearing from this point to another, in radians.
    pub fn bearing_to(self, to: Point) -> f64 {
        norm_circle((to.e - self.e).atan2(to.n - self.n))
    }

    /// Horizontal distance to another point, in metres.
    pub fn distance_to(self, to: Point) -> f64 {
        (to.e - self.e).hypot(to.n - self.n)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn close(a: f64, b: f64) {
        assert!((a - b).abs() < 1e-12, "{a} is not {b}");
    }

    #[test]
    fn dms_to_decimal_degrees() {
        close(dms_to_deg(0.0, 0.0, 0.0), 0.0);
        close(dms_to_deg(123.0, 45.0, 36.0), 123.76);
        close(dms_to_deg(359.0, 59.0, 60.0), 360.0);
    }

    #[test]
    fn full_circle_normalisation() {
        close(norm_circle(-PI / 2.0), 1.5 * PI);
        close(norm_circle(TAU), 0.0);
        close(norm_circle(5.0 * PI), PI);
        assert_eq!(norm_circle(-1e-20), 0.0);
        assert!(norm_circle(-0.0).is_sign_positive());
    }

    #[test]
    fn half_circle_normalisation() {
        close(norm_half(1.5 * PI), -PI / 2.0);
        close(norm_half(-1.5 * PI), PI / 2.0);
        close(norm_half(PI), PI);
        close(norm_half(-PI), PI);
    }

    #[test]
    fn formatting_rounds_before_it_splits() {
        let nearly_360 = dms_to_deg(359.0, 59.0, 59.96);
        assert_eq!(format_dms(nearly_360, 1), "0°00'00.0\"");
        assert_eq!(format_dms(nearly_360, 2), "359°59'59.96\"");
        assert_eq!(format_dms(dms_to_deg(359.0, 59.0, 60.0), 1), "0°00'00.0\"");
        assert_eq!(format_dms(dms_to_deg(29.0, 59.0, 59.5), 0), "30°00'00\"");
        assert_eq!(format_dms(dms_to_deg(1.0, 2.0, 3.04), 1), "1°02'03.0\"");
    }

    #[test]
    fn bearings_in_all_quadrants() {
        let o = Point::new(100.0, 100.0);
        let deg = |e, n| o.bearing_to(Point::new(100.0 + e, 100.0 + n)).to_degrees();
        close(deg(0.0, 1.0), 0.0);
        close(deg(1.0, 1.0), 45.0);
        close(deg(1.0, 0.0), 90.0);
        close(deg(1.0, -1.0), 135.0);
        close(deg(0.0, -1.0), 180.0);
        close(deg(-1.0, -1.0), 225.0);
        close(deg(-1.0, 0.0), 270.0);
        close(deg(-1.0, 1.0), 315.0);
    }

    #[test]
    fn distance() {
        close(Point::new(1.0, 2.0).distance_to(Point::new(4.0, 6.0)), 5.0);
    }
}
