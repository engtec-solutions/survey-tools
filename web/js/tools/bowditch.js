// The Bowditch traverse adjustment.

import * as csv from "../csv.js";
import { angle, decimals, fine, metres, ratio, seconds } from "../format.js";
import { explain as explainTool, mountTraverse } from "../workspace.js";

export const tool = {
  id: "bowditch",
  other: "least-squares",
  method: "bowditch",
  report: "Bowditch traverse adjustment",
  settings: [
    { group: "Limits", key: "k", value: (f) => f.misclosure_k ?? 10, label: "Angle", before: "±", after: "″ × √n", hint: "Allowable angular misclosure for n angles. Take the value from the job specification." },
    { group: "Limits", key: "min_ratio", value: (f) => f.min_ratio ?? 10000, label: "Accuracy", before: "1 in", after: "", hint: "Smallest accuracy ratio that the job specification accepts.", wide: true },
  ],
  tabs: [["coordinates", "Coordinates"], ["angles", "Angles"], ["corrections", "Corrections"]],
  results,
  explain: [
    ["Angles", [
      "Carry the bearings through the traverse with the observed angles.",
      "Angular misclosure = computed final bearing − known final bearing.",
      "Correction to each angle = −misclosure ÷ number of angles.",
    ]],
    ["Coordinates", [
      "With the corrected bearings, ΔE = L sin(bearing) and ΔN = L cos(bearing).",
      "Misclosure = computed end point − known end point, in E and in N.",
      "Accuracy ratio = total length ÷ linear misclosure.",
      "Correction to each leg = −misclosure × leg length ÷ total length.",
    ]],
  ],
};

function results({ file, rows, result }) {
  const b = result.bowditch;
  const { within_limit: angular, limit_sec: limit } = b.allowable;
  const required = file.min_ratio ?? 10000;
  const linear = b.accuracy_ratio === null || b.accuracy_ratio >= required;
  const row = (i, column) => `rows.${rows[i]}.${column}`;
  const total = (key) => fine(b.legs.reduce((sum, l) => sum + l[key], 0));
  const last = b.legs.length - 1;

  return {
    pass: angular && linear,
    checks: [
      { name: "Angular misclosure", value: seconds(b.angular_misclosure_sec), limit: `±${seconds(limit)}`, pass: angular,
        note: angular ? null : "Check the angles and the control points." },
      { name: "Accuracy ratio", value: ratio(b.accuracy_ratio), limit: `${ratio(required)}`, pass: linear,
        note: linear ? null : "Check the distances and the control points." },
    ],
    facts: [
      ["Misclosure in E", `${fine(b.misclosure_e_m)} m`],
      ["Misclosure in N", `${fine(b.misclosure_n_m)} m`],
      ["Linear misclosure", `${fine(b.linear_misclosure_m)} m`],
      ["Total length", `${metres(b.total_length_m)} m`],
      ["Correction to each angle", `${decimals(b.angle_correction_sec, 2)}″`],
      ["Final bearing, computed", angle(b.computed_final_bearing_dms)],
      ["Final bearing, known", angle(b.known_final_bearing_dms)],
    ],
    tabs: [
      {
        id: "coordinates",
        tables: [{
          title: "Adjusted coordinates",
          columns: [["Station", "text"], ["Easting (m)", "number"], ["Northing (m)", "number"], ["", "text"]],
          rows: [
            { cells: [file.start.id, metres(file.start.e), metres(file.start.n), "Known"], path: row(0, "name") },
            ...b.legs.map((l, i) => ({
              cells: [l.to, metres(l.e_m), metres(l.n_m), i === last ? "Known" : "Adjusted"], path: row(i + 1, "name"),
            })),
          ],
        }],
      },
      {
        id: "angles",
        tables: [{
          title: "Angles and bearings",
          columns: [["Station", "text"], ["From", "text"], ["To", "text"], ["Observed angle", "number"], ["Correction", "number"], ["Corrected angle", "number"], ["Forward bearing", "number"]],
          rows: b.angles.map((a, i) => ({
            cells: [a.at, a.back, a.forward, angle(a.observed_dms), `${decimals(a.correction_sec, 2)}″`, angle(a.corrected_dms), angle(a.forward_bearing_dms)],
            path: row(i, "angle"),
          })),
        }],
      },
      {
        id: "corrections",
        tables: [{
          title: "Coordinate differences and corrections, in metres",
          columns: [["From", "text"], ["To", "text"], ["Bearing", "number"], ["Distance", "number"], ["ΔE", "number"], ["ΔN", "number"], ["Corr. E", "number"], ["Corr. N", "number"], ["Adjusted ΔE", "number"], ["Adjusted ΔN", "number"]],
          rows: b.legs.map((l, i) => ({
            cells: [l.from, l.to, angle(l.bearing_dms), metres(l.distance_m), fine(l.delta_e_m), fine(l.delta_n_m), fine(l.correction_e_m), fine(l.correction_n_m), fine(l.adjusted_delta_e_m), fine(l.adjusted_delta_n_m)],
            path: row(i, "dist"),
          })),
          foot: ["Total", "", "", metres(b.total_length_m), fine(b.sum_delta_e_m), fine(b.sum_delta_n_m), total("correction_e_m"), total("correction_n_m"), total("adjusted_delta_e_m"), total("adjusted_delta_n_m")],
        }],
      },
    ],
    csv: [
      ...csv.inputLines(file, result), ...csv.observationLines(file, result), ...csv.misclosureLines(b),
      ["Required accuracy ratio, 1 in", required], ["Accuracy ratio accepted", linear ? "yes" : "no"],
      ...csv.bowditchLines(b),
    ],
  };
}

export const mount = (container) => mountTraverse(container, tool);
export const explain = () => explainTool(tool);
