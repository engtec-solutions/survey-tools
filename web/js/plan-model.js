// What the plan shows, in metres on the ground. The drawing itself is in plan.js.

import { grouped } from "./dom.js";
import { fine } from "./format.js";
import { parseAngle, parseNumber } from "./parse.js";
import { get, usedRows } from "./traverse.js";

const RAD = Math.PI / 180;

/** The largest of 1, 2, 5, 10, 20, 50 ... that is not more than the value. */
export function roundDown(value) {
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [5, 2, 1].find((s) => s * power <= value * (1 + 1e-9)) ?? 1;
  return step * power;
}

/** The next value up or down in the series 1, 2, 5, 10, 20, 50 ... */
export function nextStep(value, up) {
  return up ? roundDown(value * 2.5) : roundDown(value / 1.9);
}

/**
 * The adjusted traverse, and how far each station was from it before the adjustment.
 *
 * Bowditch adjusts the coordinates after the angles, so its misclosure uses the corrected
 * bearings. Least squares adjusts both together, so its misclosure uses the observed bearings.
 */
export function fromResult({ file, result, rows }, method) {
  const { bowditch: b, least_squares: ls } = result;
  const squares = method === "least_squares" && ls.status === "ok" ? ls : null;
  const likely = squares?.most_likely_error; // The other flags are usually caused by this one.
  const last = b.legs.length;
  const stations = [{ row: rows[0], id: file.start.id, e: file.start.e, n: file.start.n, known: true, off: { e: 0, n: 0 } }];
  let [e, n] = [file.start.e, file.start.n];
  b.legs.forEach((leg, i) => {
    const bearing = squares ? b.angles[i].observed_forward_bearing_deg : leg.bearing_deg;
    e += leg.distance_m * Math.sin(bearing * RAD);
    n += leg.distance_m * Math.cos(bearing * RAD);
    const known = i === last - 1;
    const s = known ? null : squares?.stations[i];
    const at = known ? { e: file.end.e, n: file.end.n } : s ? { e: s.e_m, n: s.n_m } : { e: leg.e_m, n: leg.n_m };
    stations.push({
      row: rows[i + 1], id: leg.to, ...at, known, off: { e: e - at.e, n: n - at.n },
      ellipse: s ? { a: s.scaled.semi_major_mm / 1000, b: s.scaled.semi_minor_mm / 1000, bearing: s.ellipse_bearing_deg } : null,
      flagged: likely?.kind === "angle" && likely.index === i + 1,
    });
  });
  stations[0].flagged = likely?.kind === "angle" && likely.index === 0;
  const loop = result.kind === "loop";
  const references = [{ from: stations[0], id: file.start_ref.id, e: file.start_ref.e, n: file.start_ref.n }];
  if (!loop || file.start_ref.e !== file.end_ref.e || file.start_ref.n !== file.end_ref.n) {
    references.push({ from: stations[last], id: file.end_ref.id, e: file.end_ref.e, n: file.end_ref.n });
  }
  return {
    adjusted: true, loop, stations, references,
    flaggedLeg: likely?.kind === "distance" ? likely.index : null,
    misclosure: Math.hypot(stations[last].off.e, stations[last].off.n),
  };
}

/** As much of the traverse as the values allow, while they are being entered. */
export function fromEntry(state) {
  const loop = state.kind === "loop";
  const point = (p) => {
    const [e, n] = [parseNumber(state[p].e).value, parseNumber(state[p].n).value];
    return Number.isFinite(e) && Number.isFinite(n) ? { id: state[p].id.trim(), e, n } : null;
  };
  const [start, startRef] = [point("start"), point("start_ref")];
  const [end, endRef] = loop ? [null, null] : [point("end"), point("end_ref")];
  const stations = [];
  const references = [];
  if (start) {
    stations.push({ row: 0, ...start, known: true });
    if (startRef) references.push({ from: stations[0], ...startRef });
  }
  if (start && startRef && Math.hypot(startRef.e - start.e, startRef.n - start.n) >= 0.001) {
    let bearing = Math.atan2(startRef.e - start.e, startRef.n - start.n) / RAD;
    let { e, n } = start;
    const used = usedRows(state);
    for (const [i, row] of used.slice(0, -1).entries()) {
      const { dms } = parseAngle(get(state, `rows.${row}.angle`));
      const { value: distance } = parseNumber(get(state, `rows.${row}.dist`));
      if (!dms || !(distance > 0 && distance <= 1e5)) break;
      bearing += dms[0] + dms[1] / 60 + dms[2] / 3600;
      e += distance * Math.sin(bearing * RAD);
      n += distance * Math.cos(bearing * RAD);
      bearing += 180;
      stations.push({ row: used[i + 1], id: get(state, `rows.${used[i + 1]}.name`).trim(), e, n, known: false });
    }
  }
  const others = end ? [{ row: state.rows.length - 1, ...end, known: true }] : [];
  if (end && endRef) references.push({ from: others[0], ...endRef });
  return { adjusted: false, loop, stations, others, references, flaggedLeg: null, misclosure: 0 };
}

/** The factor that draws the error ellipses, or the misclosure without them, at a useful size. */
export function enlargement(plan, pixelsPerMetre) {
  const largest = (sizes) => Math.max(0, ...sizes) * pixelsPerMetre;
  const ellipse = largest(plan.stations.map((s) => s.ellipse?.a ?? 0));
  const off = largest(plan.stations.map((s) => (s.off ? Math.hypot(s.off.e, s.off.n) : 0)));
  const smallest = 1e-6 * pixelsPerMetre;
  const factors = [];
  if (ellipse > smallest) factors.push(36 / ellipse);
  if (off > smallest) factors.push((ellipse > smallest ? 110 : 60) / off);
  return factors.length > 0 ? roundDown(Math.min(...factors)) : 0;
}

/** What the enlarged parts are, in words. */
export function legend(plan, enlarge) {
  if (!plan.adjusted) return null;
  const what = plan.stations.some((s) => s.ellipse) ? "Misclosure and ellipses" : "Misclosure";
  const size = plan.misclosure < 5e-7 ? "No misclosure" : `Misclosure ${fine(plan.misclosure)} m`;
  return { size, what, times: enlarge >= 1 ? grouped(enlarge) : String(enlarge) };
}
