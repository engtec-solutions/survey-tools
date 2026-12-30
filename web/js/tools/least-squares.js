// The least squares traverse adjustment, by variation of coordinates.

import * as csv from "../csv.js";
import { angle, decimals, metres, mm, seconds } from "../format.js";
import { explain as explainTool, mountTraverse } from "../workspace.js";

// The range that holds 95% of variance factors when the standard errors are right.
// It comes from the chi-squared distribution with 3 degrees of freedom: 0.216 / 3 and 9.348 / 3.
const FACTOR_RANGE = [0.07, 3.1];
const RESIDUAL_LIMIT = 3;

export const tool = {
  id: "least-squares",
  other: "bowditch",
  method: "least_squares",
  report: "Least squares traverse adjustment",
  settings: [
    { key: "angle_sec", value: (f) => f.sigma.angle_sec, label: "Angle", before: "±", after: "″", hint: "Standard error of one observed angle, in seconds." },
    { key: "dist_mm", value: (f) => f.sigma.dist_mm, label: "Distance", before: "±", after: "mm", hint: "Fixed part of the standard error of a distance." },
    { key: "dist_ppm", value: (f) => f.sigma.dist_ppm, label: "Distance, by length", bare: true, before: "+", after: "ppm", hint: "Part of the standard error that grows with the distance: 1 ppm is 1 mm in each kilometre." },
  ],
  settingsTitle: "Standard errors",
  tabs: [["coordinates", "Coordinates"], ["residuals", "Residuals"]],
  results,
  explain: [
    ["Adjustment", [
      "Variation of coordinates, with the observed angles and distances.",
      "Weight of an observation = 1 ÷ (standard error)².",
      "Standard error of a distance = √(fixed part² + length part²).",
      "The calculation repeats until no coordinate changes by 0.01 mm or more.",
    ]],
    ["Quality", [
      "Variance factor σ₀² = sum of (residual ÷ standard error)² ÷ degrees of freedom. The expected value is 1.",
      "Standard errors and ellipses of the coordinates are multiplied by σ₀. An ellipse holds the true position about 39 times in 100.",
      "Standardised residual = residual ÷ (standard error × √redundancy). It is not divided by σ₀. A value above 3 is flagged.",
      "Redundancy is from 0 to 1. Near 0, the other observations do not check this one.",
    ]],
  ],
};

function results({ file, rows, result }) {
  const ls = result.least_squares;
  if (ls.status !== "ok") return { unsolved: ls.message };
  const observations = [
    ...ls.angles.map((a, i) => ({
      ...a, name: `Angle at ${a.at}`, path: `rows.${rows[i]}.angle`,
      cells: [`Angle at ${a.at}`, angle(a.observed_dms), angle(a.adjusted_dms), seconds(a.residual_sec), seconds(a.sigma_sec)],
    })),
    ...ls.distances.map((d, i) => ({
      ...d, name: `Distance ${d.from} to ${d.to}`, path: `rows.${rows[i]}.dist`,
      cells: [`${d.from} to ${d.to}`, `${metres(d.observed_m)} m`, `${decimals(d.adjusted_m, 4)} m`, `${mm(d.residual_mm)} mm`, `${mm(d.sigma_mm)} mm`],
    })),
  ];
  const size = (o) => Math.abs(o.standardised_residual ?? 0);
  const largest = observations.reduce((a, b) => (size(b) > size(a) ? b : a));
  const flagged = observations.filter((o) => o.flagged);
  const likely = ls.most_likely_error;
  const first = likely && observations[likely.index + (likely.kind === "angle" ? 0 : ls.angles.length)];
  const [low, high] = FACTOR_RANGE;
  const factor = ls.variance_factor;
  const widest = ls.stations.reduce((a, b) => (b.scaled.semi_major_mm > a.scaled.semi_major_mm ? b : a));

  return {
    pass: factor <= high && flagged.length === 0,
    checkFirst: first ? { name: first.name, path: first.path } : null,
    checks: [
      { name: "Variance factor", value: decimals(factor, 2), limit: `${low} to ${high}`, pass: factor <= high,
        note: factor > high ? "The observations do not fit the standard errors."
          : factor < low ? "Lower than expected. The standard errors may be too large." : null },
      { name: "Largest standardised residual", value: decimals(size(largest), 2), limit: `${RESIDUAL_LIMIT} or less`, pass: flagged.length === 0,
        note: flagged.length > 0 ? `${flagged.length} ${flagged.length === 1 ? "observation" : "observations"} flagged.` : `${largest.name}.` },
    ],
    facts: [
      ["σ₀", decimals(ls.sigma0, 3)],
      ["Degrees of freedom", String(ls.degrees_of_freedom)],
      ["Weighted sum of squares", decimals(ls.weighted_sum_of_squares, 3)],
      ["Iterations", String(ls.iterations)],
      ["Least certain station", widest.id],
      ["Its error ellipse", `${mm(widest.scaled.semi_major_mm)} × ${mm(widest.scaled.semi_minor_mm)} mm`],
    ],
    tabs: [
      {
        id: "coordinates",
        tables: [{
          title: "Adjusted coordinates, standard errors and error ellipses",
          columns: [["Station", "text"], ["Easting (m)", "number"], ["Northing (m)", "number"], ["SE of E (mm)", "number"], ["SE of N (mm)", "number"], ["Ellipse, long half (mm)", "number"], ["Ellipse, short half (mm)", "number"], ["Long axis bearing", "number"]],
          rows: [
            { cells: [file.start.id, metres(file.start.e), metres(file.start.n), "Known", "", "", "", ""], path: `rows.${rows[0]}.name` },
            ...ls.stations.map((s, i) => ({
              cells: [s.id, metres(s.e_m), metres(s.n_m), mm(s.scaled.se_e_mm), mm(s.scaled.se_n_mm), mm(s.scaled.semi_major_mm), mm(s.scaled.semi_minor_mm), `${decimals(s.ellipse_bearing_deg, 0)}°`],
              path: `rows.${rows[i + 1]}.name`,
            })),
            { cells: [file.end.id, metres(file.end.e), metres(file.end.n), "Known", "", "", "", ""], path: `rows.${rows.at(-1)}.name` },
          ],
        }],
      },
      {
        id: "residuals",
        tables: [{
          title: "Residuals: adjusted value minus observed value",
          columns: [["Observation", "text"], ["Observed", "number"], ["Adjusted", "number"], ["Residual", "number"], ["Standard error", "number"], ["Redundancy", "number"], ["Standardised", "number"], ["", "text"]],
          rows: observations.map((o) => ({
            path: o.path, flagged: o.flagged,
            cells: [...o.cells, decimals(o.redundancy, 2),
              o.standardised_residual === null ? "–" : decimals(o.standardised_residual, 2),
              o.standardised_residual === null ? "No check" : o === first ? "Check first" : o.flagged ? "Flagged" : "OK"],
          })),
        }],
      },
    ],
    csv: [
      ...csv.inputLines(file, result), ...csv.observationLines(file, result), ...csv.standardErrorLines(file),
      ["Summary"], ...csv.varianceLines(ls), ["Observations flagged", flagged.length], ...csv.leastSquaresLines(ls),
    ],
  };
}

export const mount = (container) => mountTraverse(container, tool);
export const explain = () => explainTool(tool);
