// Shows the result, with a short explanation of each part.

import { fixed, grouped, h } from "../../js/dom.js";
import { drawPlan } from "./plan.js";

// The range that holds 95% of variance factors when the standard errors are right.
// It comes from the chi-squared distribution with 3 degrees of freedom: 0.216 / 3 and 9.348 / 3.
const FACTOR_RANGE = [0.07, 3.1];

const metres = (v) => fixed(v, 3);
const seconds = (v) => fixed(v, 1);
const mm = (v) => fixed(v, 1);

export function show(section, traverse, result) {
  const { bowditch, least_squares: ls } = result;
  const done = ls.status === "ok";
  section.replaceChildren(
    reportHeader(traverse, result),
    h("div", { class: "print-only" }, inputTables(traverse, bowditch)),
    h("h2", { id: "h-results", tabindex: "-1" }, "Results"),
    h("p", { id: "stale", class: "notice warn", hidden: true }, "The input has changed. These results are not for the current input. Select Calculate again."),
    h("div", { class: "buttons screen-only" },
      h("button", { type: "button", id: "csv" }, "Export results as CSV"),
      h("button", { type: "button", id: "print" }, "Print report")),
    summary(bowditch, ls),
    plan(traverse, result),
    bowditchTables(traverse, bowditch),
    done
      ? h("div", {}, leastSquaresTable(ls), residualTable(ls), comparisonTable(result.comparison))
      : h("div", {}, h("h3", {}, "Least squares"), h("p", { class: "notice warn" }, ls.message)));
  section.hidden = false;
}

// ---------------------------------------------------------------- Tables

/** Columns are [title, "text" or "number"]. A row can be marked as a total. */
function table(title, columns, rows, foot) {
  const cells = (row, tag) => row.map((cell, i) =>
    h(i === 0 ? "th" : tag, { scope: i === 0 ? "row" : null, class: columns[i][1] }, cell));
  return h("div", { class: "scroll", tabindex: "0", role: "region", "aria-label": title },
    h("table", { class: columns.length > 4 ? "data wide" : "data" },
      h("caption", {}, title),
      h("thead", {}, h("tr", {}, columns.map(([name, kind]) => h("th", { scope: "col", class: kind }, name)))),
      h("tbody", {}, rows.map((row) => h("tr", {}, cells(row, "td")))),
      foot ? h("tfoot", {}, h("tr", {}, cells(foot, "td"))) : null));
}

function meaning(...text) {
  return h("p", { class: "meaning" }, h("strong", {}, "What this means: "), ...text);
}

function reportHeader(traverse, result) {
  const date = new Date().toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" });
  return h("div", { class: "print-only report-header" },
    h("img", { src: "../img/engtec-logo-navy.svg", alt: "Engtec Solutions Ltd", width: 190, height: 38 }),
    h("h1", {}, "Traverse adjustment report"),
    h("p", {}, h("strong", {}, traverse.name || "Traverse without a name"),
      ` (${result.kind} traverse). Calculated on ${date}.`));
}

function inputTables(t, bowditch) {
  const rows = [["Start point", t.start], ["Start reference", t.start_ref], ["End point", t.end], ["End reference", t.end_ref]];
  const k = bowditch.allowable.k_sec;
  return [
    h("h2", {}, "Input"),
    table("Control points", [["Point", "text"], ["Name", "text"], ["E (m)", "number"], ["N (m)", "number"]],
      rows.map(([title, p]) => [title, p.id, metres(p.e), metres(p.n)])),
    table("Observations", [["Station", "text"], ["Angle from", "text"], ["Angle to", "text"], ["Observed angle", "number"], ["Distance to the next station (m)", "number"]],
      bowditch.angles.map((a, i) => [a.at, a.back, a.forward, a.observed_dms, t.legs[i] ? metres(t.legs[i].dist) : "–"])),
    h("p", {}, `Standard errors: angle ${t.sigma.angle_sec}″, distance ${t.sigma.dist_mm} mm and ${t.sigma.dist_ppm} ppm. Allowable misclosure factor K: ${k}″.`),
  ];
}

// ---------------------------------------------------------------- Summary

function summary(b, ls) {
  const { within_limit: pass, limit_sec: limit, k_sec: k } = b.allowable;
  const card = (title, value, verdict, text, bad) =>
    h("div", { class: bad ? "card bad" : "card" },
      h("h3", {}, title),
      h("p", { class: "value" }, value),
      verdict ? h("p", { class: "verdict" }, verdict) : null,
      h("p", {}, text));
  const cards = [
    card("Angular misclosure", `${seconds(b.angular_misclosure_sec)}″`,
      pass ? "Pass: within the limit" : "Fail: outside the limit",
      `The limit is ${seconds(limit)}″ (${k}″ × √${b.angles.length}). The limit comes from the job specification. Make sure that K is the value for your job.`
        + (pass ? "" : " Look for a mistake in the angles or the control points before you use these results."),
      !pass),
    card("Linear misclosure", `${metres(b.linear_misclosure_m)} m`, null,
      "This is the distance between the calculated end point and the known end point, after the angles are corrected."),
    card("Accuracy ratio", b.accuracy_ratio === null ? "No misclosure" : `1 in ${grouped(b.accuracy_ratio)}`, null, ratioText(b)),
  ];
  if (ls.status === "ok") {
    const { variance_factor: factor } = ls;
    cards.push(
      card("Variance factor", fixed(factor, 2), `σ₀ = ${fixed(ls.sigma0, 2)}`, factorText(factor), factor > FACTOR_RANGE[1]),
      card("Degrees of freedom", String(ls.degrees_of_freedom), null,
        "This is the number of extra observations. They are the only check on the work. A single traverse always has 3."));
  }
  return h("div", { class: "cards" }, cards);
}

function ratioText(b) {
  if (b.accuracy_ratio === null) return "The traverse closes exactly on the known end point.";
  const length = b.accuracy_ratio / 1000;
  return `The misclosure is 1 mm for each ${length >= 10 ? grouped(length) : fixed(length, 1)} m of traverse. A larger number is better. Compare it with the minimum ratio in the job specification.`;
}

function factorText(factor) {
  const [low, high] = FACTOR_RANGE;
  if (factor > high) {
    return `This is much larger than 1. The observations do not agree with each other as well as the standard errors say they should. There may be a mistake in an observation, or the standard errors may be too small. With 3 degrees of freedom, a normal value is from about ${low} to ${high}.`;
  }
  if (factor < low) {
    return `This is much smaller than 1. The observations agree better than the standard errors predict. The standard errors may be too large, or the errors may have cancelled by chance. With 3 degrees of freedom, a normal value is from about ${low} to ${high}.`;
  }
  return `The expected value is 1. With 3 degrees of freedom, a normal value is from about ${low} to ${high}. This value is in that range, so the observations agree with the standard errors.`;
}

// ---------------------------------------------------------------- Plan

function plan(traverse, result) {
  const { drawing, caption } = drawPlan(traverse, result, window.innerWidth < 560);
  return h("figure", {}, h("h3", {}, "Plan"), drawing, h("figcaption", {}, caption));
}

// ---------------------------------------------------------------- Bowditch

function bowditchTables(t, b) {
  const leg = (l) => `${l.from} to ${l.to}`;
  const total = (key) => b.legs.reduce((sum, l) => sum + l[key], 0);
  return h("div", {},
    h("h3", {}, "Bowditch adjustment"),
    table("Angles and bearings",
      [["Station", "text"], ["Angle from and to", "text"], ["Observed angle", "number"], ["Correction (″)", "number"], ["Corrected angle", "number"], ["Bearing to the forward station", "number"]],
      b.angles.map((a) => [a.at, `${a.back} to ${a.forward}`, a.observed_dms, seconds(a.correction_sec), a.corrected_dms, a.forward_bearing_dms])),
    h("p", {}, `The bearing from ${t.start.id} to ${t.start_ref.id} is ${b.start_reference_bearing_dms}. With the observed angles, the final bearing from ${t.end.id} to ${t.end_ref.id} is ${b.computed_final_bearing_dms}. From the coordinates it is ${b.known_final_bearing_dms}. The angular misclosure is the difference: ${seconds(b.angular_misclosure_sec)}″.`),
    table("Coordinate differences and corrections",
      [["Leg", "text"], ["Bearing", "number"], ["Distance (m)", "number"], ["ΔE (m)", "number"], ["ΔN (m)", "number"], ["δE (m)", "number"], ["δN (m)", "number"], ["Adjusted ΔE (m)", "number"], ["Adjusted ΔN (m)", "number"]],
      b.legs.map((l) => [leg(l), l.bearing_dms, metres(l.distance_m), metres(l.delta_e_m), metres(l.delta_n_m), metres(l.correction_e_m), metres(l.correction_n_m), metres(l.adjusted_delta_e_m), metres(l.adjusted_delta_n_m)]),
      ["Total", "", metres(b.total_length_m), metres(b.sum_delta_e_m), metres(b.sum_delta_n_m), ...["correction_e_m", "correction_n_m", "adjusted_delta_e_m", "adjusted_delta_n_m"].map((k) => metres(total(k)))]),
    h("p", {}, `Misclosure in E: ${metres(b.misclosure_e_m)} m. Misclosure in N: ${metres(b.misclosure_n_m)} m.`),
    table("Bowditch coordinates",
      [["Station", "text"], ["E (m)", "number"], ["N (m)", "number"], ["Type", "text"]],
      [[t.start.id, metres(t.start.e), metres(t.start.n), "Known"],
        ...b.legs.map((l, i) => [l.to, metres(l.e_m), metres(l.n_m), i === b.legs.length - 1 ? "Known" : "Adjusted"])]),
    meaning("Each leg takes a share of the misclosure. A longer leg takes a larger share. The last line agrees with the known end point, so the adjustment is complete. The method makes the traverse fit. It does not show which observation is wrong."));
}

// ---------------------------------------------------------------- Least squares

function leastSquaresTable(ls) {
  return h("div", {},
    h("h3", {}, "Least squares adjustment"),
    table("Least squares coordinates and standard errors",
      [["Station", "text"], ["E (m)", "number"], ["N (m)", "number"], ["Standard error E (mm)", "number"], ["Standard error N (mm)", "number"], ["Ellipse long half-axis (mm)", "number"], ["Ellipse short half-axis (mm)", "number"], ["Bearing of the long axis (°)", "number"]],
      ls.stations.map((s) => [s.id, metres(s.e_m), metres(s.n_m), mm(s.scaled.se_e_mm), mm(s.scaled.se_n_mm), mm(s.scaled.semi_major_mm), mm(s.scaled.semi_minor_mm), fixed(s.ellipse_bearing_deg, 0)])),
    meaning("A standard error shows how uncertain a coordinate is. The ellipse shows the uncertainty in every direction. It is widest along its long axis. The true position is inside the standard ellipse about 39 times in 100, so the ellipse is not a limit. These values are scaled by σ₀. With only 3 degrees of freedom, σ₀ is itself uncertain. The known points are treated as having no error."));
}

const angleName = (a) => `Angle at ${a.at} (${a.back} to ${a.forward})`;
const distanceName = (d) => `Distance ${d.from} to ${d.to}`;

function residualTable(ls) {
  const last = (row) => [
    fixed(row.redundancy, 2),
    row.standardised_residual === null ? "–" : fixed(row.standardised_residual, 2),
    row.standardised_residual === null ? "No check" : row.flagged ? h("strong", { class: "flag" }, "⚑ Check") : "OK",
  ];
  const rows = [
    ...ls.angles.map((a) => [angleName(a), a.observed_dms, a.adjusted_dms, `${seconds(a.residual_sec)}″`, `${fixed(a.sigma_sec, 1)}″`, ...last(a)]),
    ...ls.distances.map((d) => [distanceName(d), `${metres(d.observed_m)} m`, `${metres(d.adjusted_m)} m`, `${mm(d.residual_mm)} mm`, `${mm(d.sigma_mm)} mm`, ...last(d)]),
  ];
  const likely = ls.most_likely_error;
  const name = likely && (likely.kind === "angle"
    ? angleName(ls.angles[likely.index]) : distanceName(ls.distances[likely.index]));
  return h("div", {},
    table("Residuals",
      [["Observation", "text"], ["Observed", "number"], ["Adjusted", "number"], ["Residual", "number"], ["Standard error", "number"], ["Redundancy", "number"], ["Standardised residual", "number"], ["Result", "text"]],
      rows),
    likely ? h("p", { class: "notice bad" }, h("strong", {}, "Possible mistake. "), `The largest standardised residual is: ${name}. Check your notes and measure this observation again first. One mistake can make several residuals large, so the other flagged observations may be correct.`) : null,
    meaning("The residual is the change that least squares made to the observation. A standardised residual of more than 3 is flagged, because random error rarely gives a value that large. Redundancy is from 0 to 1. It shows how well the other observations check this one. When it is near 0, a mistake in that observation can stay hidden."
      + (likely ? "" : " No observation is flagged. A traverse has only 3 extra observations, so a small mistake is still possible.")));
}

function comparisonTable(rows) {
  const largest = Math.max(...rows.map((r) => r.distance_mm));
  return h("div", {},
    h("h3", {}, "Comparison of the two methods"),
    table("Bowditch and least squares coordinates",
      [["Station", "text"], ["Bowditch E (m)", "number"], ["Bowditch N (m)", "number"], ["Least squares E (m)", "number"], ["Least squares N (m)", "number"], ["Difference in E (mm)", "number"], ["Difference in N (mm)", "number"]],
      rows.map((r) => [r.id, metres(r.bowditch_e_m), metres(r.bowditch_n_m), metres(r.least_squares_e_m), metres(r.least_squares_n_m), mm(r.difference_e_mm), mm(r.difference_n_mm)])),
    meaning(`The difference is least squares minus Bowditch. The two positions of a station differ by ${mm(largest)} mm or less. Bowditch shares the errors by a simple rule. Least squares uses the standard error of each observation, and it also shows the quality of the result. When the observations are good, the two methods give similar coordinates.`));
}
