// The results as a CSV file for a spreadsheet. Each function gives the lines of one part.

import { fixed } from "./dom.js";

/** Quotes a value. Text that a spreadsheet would run as a formula gets an apostrophe in front. */
function quote(value) {
  let text = String(value ?? "");
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(value)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const num = (value, decimals) => (value === null ? null : Number(fixed(value, decimals)));

const m = (v) => num(v, 4);

export function inputLines(t, result) {
  return [
    ["Traverse adjustment", t.name],
    ["Type", result.kind],
    [],
    ["Input: control points"],
    ["Point", "Name", "E (m)", "N (m)"],
    ["Start", t.start.id, t.start.e, t.start.n],
    ["Start reference", t.start_ref.id, t.start_ref.e, t.start_ref.n],
    ["End", t.end.id, t.end.e, t.end.n],
    ["End reference", t.end_ref.id, t.end_ref.e, t.end_ref.n],
    [],
  ];
}

export function observationLines(t, result) {
  return [
    ["Input: observations"],
    ["Station", "From", "To", "Observed angle", "Distance to the next station (m)"],
    ...result.bowditch.angles.map((a, i) => [a.at, a.back, a.forward, a.observed_dms, t.legs[i]?.dist]),
    [],
  ];
}

export function standardErrorLines(t) {
  return [
    ["Input: standard errors"],
    ["Angle (sec)", "Distance (mm)", "Distance (ppm)"],
    [t.sigma.angle_sec, t.sigma.dist_mm, t.sigma.dist_ppm],
    [],
  ];
}

export function misclosureLines(b) {
  return [
    ["Summary"],
    ["Angular misclosure (sec)", num(b.angular_misclosure_sec, 1)],
    ["Allowable angular misclosure (sec)", num(b.allowable.limit_sec, 1)],
    ["Within the limit", b.allowable.within_limit ? "yes" : "no"],
    ["Misclosure E (m)", m(b.misclosure_e_m)],
    ["Misclosure N (m)", m(b.misclosure_n_m)],
    ["Linear misclosure (m)", m(b.linear_misclosure_m)],
    ["Total length (m)", m(b.total_length_m)],
    ["Accuracy ratio, 1 in", num(b.accuracy_ratio, 0) ?? "no misclosure"],
  ];
}

export function varianceLines(ls) {
  if (ls.status !== "ok") return [["Least squares", ls.message]];
  return [
    ["Degrees of freedom", ls.degrees_of_freedom],
    ["Variance factor", num(ls.variance_factor, 4)],
    ["Sigma0", num(ls.sigma0, 4)],
    ["Chi-squared test, probability of error (%)", ls.chi_squared_test.probability_percent],
    ["Limit of the variance factor", num(ls.chi_squared_test.variance_factor_limit, 4)],
    ["Limit of sigma0", num(ls.chi_squared_test.sigma0_limit, 4)],
    ["Chi-squared test passed", ls.chi_squared_test.within_limit ? "yes" : "no"],
    ["Limit of a standardised residual", ls.residual_limit],
  ];
}

export function bowditchLines(b) {
  return [
    [],
    ["Bowditch: angles"],
    ["Station", "From", "To", "Observed angle", "Correction (sec)", "Corrected angle", "Forward bearing"],
    ...b.angles.map((a) => [a.at, a.back, a.forward, a.observed_dms, num(a.correction_sec, 2), a.corrected_dms, a.forward_bearing_dms]),
    [],
    ["Bowditch: legs"],
    ["From", "To", "Bearing", "Distance (m)", "Delta E (m)", "Delta N (m)", "Correction E (m)", "Correction N (m)", "Adjusted delta E (m)", "Adjusted delta N (m)", "E (m)", "N (m)"],
    ...b.legs.map((l) => [l.from, l.to, l.bearing_dms, m(l.distance_m), m(l.delta_e_m), m(l.delta_n_m), m(l.correction_e_m), m(l.correction_n_m), m(l.adjusted_delta_e_m), m(l.adjusted_delta_n_m), m(l.e_m), m(l.n_m)]),
  ];
}

export function leastSquaresLines(ls) {
  if (ls.status !== "ok") return [];
  return [
    [],
    ["Least squares: stations"],
    ["Station", "E (m)", "N (m)", "Standard error E (mm)", "Standard error N (mm)", "Ellipse long half-axis (mm)", "Ellipse short half-axis (mm)", "Bearing of long axis (deg)", "Unscaled standard error E (mm)", "Unscaled standard error N (mm)"],
    ...ls.stations.map((s) => [s.id, m(s.e_m), m(s.n_m), num(s.scaled.se_e_mm, 2), num(s.scaled.se_n_mm, 2), num(s.scaled.semi_major_mm, 2), num(s.scaled.semi_minor_mm, 2), num(s.ellipse_bearing_deg, 1), num(s.unscaled.se_e_mm, 2), num(s.unscaled.se_n_mm, 2)]),
    [],
    ["Least squares: residuals (adjusted minus observed)"],
    ["Type", "At or from", "To", "Observed", "Adjusted", "Residual", "Standard error", "Unit of residual", "Redundancy", "Standardised residual", "Flagged"],
    ...ls.angles.map((a) => ["angle", a.at, `${a.back} to ${a.forward}`, a.observed_dms, a.adjusted_dms, num(a.residual_sec, 2), num(a.sigma_sec, 2), "sec", num(a.redundancy, 3), num(a.standardised_residual, 2), a.flagged ? "yes" : "no"]),
    ...ls.distances.map((d) => ["distance", d.from, d.to, m(d.observed_m), m(d.adjusted_m), num(d.residual_mm, 2), num(d.sigma_mm, 2), "mm", num(d.redundancy, 3), num(d.standardised_residual, 2), d.flagged ? "yes" : "no"]),
  ];
}

export function comparisonLines(rows) {
  if (rows.length === 0) return [];
  return [
    [],
    ["Comparison (least squares minus Bowditch)"],
    ["Station", "Bowditch E (m)", "Bowditch N (m)", "Least squares E (m)", "Least squares N (m)", "Difference E (mm)", "Difference N (mm)"],
    ...rows.map((c) => [c.id, m(c.bowditch_e_m), m(c.bowditch_n_m), m(c.least_squares_e_m), m(c.least_squares_n_m), num(c.difference_e_mm, 1), num(c.difference_n_mm, 1)]),
  ];
}

export function toCsv(lines) {
  // The mark at the start tells a spreadsheet that the text is UTF-8.
  return "\ufeff" + lines.map((line) => line.map(quote).join(",")).join("\r\n") + "\r\n";
}
