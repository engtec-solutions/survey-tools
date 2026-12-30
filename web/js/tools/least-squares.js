// The least squares traverse adjustment, by variation of coordinates.

import * as csv from "../csv.js";
import { angle, decimals, metres, mm, seconds } from "../format.js";
import { explain as explainTool, mountTraverse } from "../workspace.js";

// Below this, the standard errors that were entered may be too large. The value is for 3 degrees
// of freedom only: Schofield and Breach, Engineering Surveying, 6th edition, section 7.9.2.
const LOW_SIGMA0 = { 3: 0.6 };

export const tool = {
  id: "least-squares",
  other: "bowditch",
  method: "least_squares",
  report: "Least squares traverse adjustment",
  settings: [
    { group: "Standard errors", key: "angle_sec", value: (f) => f.sigma.angle_sec, label: "Angle", before: "±", after: "″", hint: "Standard error of one observed angle, in seconds." },
    { group: "Standard errors", key: "dist_mm", value: (f) => f.sigma.dist_mm, label: "Distance", before: "±", after: "mm", hint: "Fixed part of the standard error of a distance." },
    { group: "Standard errors", key: "dist_ppm", value: (f) => f.sigma.dist_ppm, label: "Distance, by length", bare: true, before: "+", after: "ppm", hint: "Part of the standard error that grows with the distance: 1 ppm is 1 mm in each kilometre." },
    { group: "Tests", key: "chi_squared_percent", value: (f) => f.chi_squared_percent ?? 5, label: "Chi-squared", before: "", after: "probability of error", choices: ["10", "5", "2", "1"], unit: "%", hint: "Probability that good observations do not pass the test of the variance factor." },
    { group: "Tests", key: "residual_limit", value: (f) => f.residual_limit ?? 4, label: "Residual", before: "≤", after: "", hint: "Largest residual that is accepted, divided by its own standard error." },
  ],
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
      "Standardised residual = residual ÷ its own standard error, which is the standard error entered × √redundancy.",
      "Redundancy is from 0 to 1. Near 0, the other observations do not check this one.",
    ]],
    ["Tests", [
      "Variance factor: one-sided chi-squared test. The sum of (residual ÷ standard error)² must not be more than the chi-squared value for the degrees of freedom and the probability of error. The usual probability is 5%.",
      "Residuals: each standardised residual must be within ±4, unless you choose another limit. If several are outside, examine only the largest. Correct it, and the others may pass.",
      "Reference: W. Schofield and M. Breach, Engineering Surveying, 6th edition (2007), sections 7.9.2 and 7.13.",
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
  const test = ls.chi_squared_test;
  const low = LOW_SIGMA0[ls.degrees_of_freedom];
  const lower = (name) => name.replace(/^./, (c) => c.toLowerCase());
  const widest = ls.stations.reduce((a, b) => (b.scaled.semi_major_mm > a.scaled.semi_major_mm ? b : a));

  return {
    pass: test.within_limit && flagged.length === 0,
    firstWords: ["The observation most likely to be wrong is ", ". Measure it again, or check it against the field book."],
    checkFirst: first ? { name: first.name, path: first.path } : null,
    checks: [
      { name: "Variance factor", value: decimals(ls.variance_factor, 2), limit: `≤ ${decimals(test.variance_factor_limit, 2)}`, pass: test.within_limit,
        also: [`σ₀ = ${decimals(ls.sigma0, 2)}`, `≤ ${decimals(test.sigma0_limit, 2)}`],
        caption: `Chi-squared test, ${test.probability_percent}%, ${ls.degrees_of_freedom} degrees of freedom`,
        note: !test.within_limit ? "Observations and standard errors disagree."
          : ls.sigma0 < low ? `σ₀ is below ${low}. The standard errors entered may be too large.` : null },
      { name: "Largest standardised residual", value: decimals(size(largest), 2), limit: `≤ ${ls.residual_limit}`, pass: flagged.length === 0,
        caption: `Residual ÷ its own standard error${first ? "" : `, ${lower(largest.name)}`}`,
        note: flagged.length > 0 ? `${flagged.length} ${flagged.length === 1 ? "observation" : "observations"} flagged.` : null },
    ],
    facts: [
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
