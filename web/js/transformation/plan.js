// The plan of a grid transformation: the common points, their residuals, the converted points and
// the lines of the other grid. It is drawn in either grid.

import { grouped, h, svg } from "../dom.js";
import { decimals, mm } from "../format.js";
import { parseNumber } from "../parse.js";
import { fitView, labels, north, scaleBar, sheet, triangle, widestGap } from "../plan.js";
import { roundDown } from "../plan-model.js";
import { coordinates, count, isInOtherGrid } from "./list.js";
import { systemName } from "./state.js";

const MOST_DOTS = 5000;
const MOST_NAMES = 60;

/** What is drawn in the grid `side`, which is "a" or "b". `converted` can be null. */
export function model(state, outcome, converted, side) {
  const { list } = state;
  const from = state.direction === "a_to_b" ? "a" : "b";
  const done = outcome.status === "done" ? outcome : null;
  const value = (text) => parseNumber(text).value ?? NaN;
  const computed = (i) => done?.result.common_points[done.rows.indexOf(i)];
  const stations = state.common.map((row, i) => ({ row: i, id: row.id.trim(), e: value(row[`e${side}`]), n: value(row[`n${side}`]), used: row.use }))
    .filter((p) => Number.isFinite(p.e) && Number.isFinite(p.n))
    .map((p) => {
      const c = computed(p.row);
      // The residual has the same direction on the ground in both drawings.
      const off = !c ? null : side === "b" ? { e: c.computed_b.e - c.b.e, n: c.computed_b.n - c.b.n } : { e: c.a.e - c.computed_a.e, n: c.a.n - c.computed_a.n };
      return { ...p, off, flagged: Boolean(c?.use && !c.within_tolerance) };
    });
  const positions = !list ? null : side === from ? coordinates(list) : converted;
  const result = done?.result;
  const other = side === "a" ? "b" : "a";
  const points = result?.common_points;
  return {
    stations, positions,
    names: list && list.id >= 0 ? (i) => list.rows[list.first + i][list.id]?.trim() ?? "" : () => "",
    // Points in the wrong grid are far away. The drawing stays at the common points then.
    far: Boolean(result && list && isInOtherGrid(list, points.map((p) => p[from]), points.map((p) => p[from === "a" ? "b" : "a"]))),
    system: systemName(state, side === "a" ? 0 : 1),
    other: result ? { name: systemName(state, side === "a" ? 1 : 0), to: result[side === "a" ? "a_to_b" : "b_to_a"], from: result[`${other}_to_${side}`] } : null,
    largest: result ? result.largest.residual_mm : null,
    count: count(list),
  };
}

const apply = (p, e, n) => [p.shift_e_m + p.a * e - p.b * n, p.shift_n_m + p.a * n + p.b * e];

function bounds(plan, width, height, pad) {
  const corners = [];
  if (plan.positions && !(plan.far && plan.stations.length > 0)) {
    let [w, e, s, n] = [Infinity, -Infinity, Infinity, -Infinity];
    for (let i = 0; i < plan.positions.length; i += 2) {
      const [x, y] = [plan.positions[i], plan.positions[i + 1]];
      if (Number.isNaN(x)) continue;
      [w, e, s, n] = [Math.min(w, x), Math.max(e, x), Math.min(s, y), Math.max(n, y)];
    }
    if (w <= e) corners.push({ e: w, n: s }, { e, n });
  }
  return fitView({ stations: [...plan.stations, ...corners], references: [] }, width, height, pad);
}

function enlargement(plan, pixelsPerMetre) {
  const largest = Math.max(0, ...plan.stations.filter((s) => s.used && s.off).map((s) => Math.hypot(s.off.e, s.off.n))) * pixelsPerMetre;
  return largest > 1e-6 * pixelsPerMetre ? roundDown(45 / largest) : 0;
}

/** The lines of the other grid, with a value where a line meets the edge. */
function otherGrid(plan, view, { width, height }, x, y) {
  const { to, from } = plan.other;
  const [halfE, halfN] = [width / 2 / view.scale, height / 2 / view.scale];
  const corners = [[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([i, j]) => apply(to, view.e + i * halfE, view.n + j * halfN));
  const range = (k) => [Math.min(...corners.map((c) => c[k])), Math.max(...corners.map((c) => c[k]))];
  const ranges = [range(0), range(1)];
  const step = roundDown((160 / view.scale) * to.scale);
  const places = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  let path = "";
  const values = [];
  for (const k of [0, 1]) {
    const [low, high] = ranges[k];
    for (let v = Math.ceil(low / step) * step; v <= high; v += step) {
      const ends = ranges[1 - k].map((u) => (k === 0 ? apply(from, v, u) : apply(from, u, v))).map(([e, n]) => [x(e), y(n)]);
      path += `M${ends[0].map((c) => c.toFixed(2))}L${ends[1].map((c) => c.toFixed(2))}`;
      const at = inside(ends, [100, 40, width - 34, height - 30]);
      // The corners have the north arrows, the scale bar and the zoom buttons.
      const corner = at && ((at[0] > width - 120 && at[1] < 70) || (at[1] > height - 66 && (at[0] > width - 150 || at[0] < 250)));
      if (at && !corner) values.push({ text: `${decimals(v, places)} ${k === 0 ? "E" : "N"}`, x: at[0], y: at[1], side: 0, name: "p-other", order: 3 });
    }
  }
  return { element: svg("path", { d: path, class: "p-other-grid" }), values };
}

/** Where a line, followed from its end, first is in the box. */
function inside([[x0, y0], [x1, y1]], [left, top, right, bottom]) {
  let [first, last] = [0, 1];
  for (const [start, delta, low, high] of [[x1, x0 - x1, left, right], [y1, y0 - y1, top, bottom]]) {
    if (Math.abs(delta) < 1e-9) {
      if (start < low || start > high) return null;
      continue;
    }
    const [p, q] = [(low - start) / delta, (high - start) / delta].sort((a, b) => a - b);
    [first, last] = [Math.max(first, p), Math.min(last, q)];
  }
  return first < last ? [x1 + (x0 - x1) * first, y1 + (y0 - y1) * first] : null;
}

/** Of many dots that cover each other, one for each small square of the drawing. */
function apart(dots) {
  if (dots.length <= MOST_DOTS) return dots;
  return [...new Map(dots.map((d) => [`${Math.round(d[0] / 4)},${Math.round(d[1] / 4)}`, d])).values()];
}

function draw(plan, view, { width, height, enlarge, residuals = true, other = true, points = true, active = null }) {
  const x = (e) => width / 2 + (e - view.e) * view.scale;
  const y = (n) => height / 2 - (n - view.n) * view.scale;
  const parts = [];
  const taken = [];
  if (other && plan.other) {
    const lines = otherGrid(plan, view, { width, height }, x, y);
    parts.push(lines.element);
    taken.push(...lines.values);
  }
  parts.push(sheet(view, width, height, x, y));

  if (points && plan.positions) {
    const seen = [];
    for (let i = 0; i < plan.positions.length; i += 2) {
      const [px, py] = [x(plan.positions[i]), y(plan.positions[i + 1])];
      if (px > -5 && px < width + 5 && py > -5 && py < height + 5) seen.push([px, py, i / 2]);
    }
    parts.push(svg("path", { d: apart(seen).map(([px, py]) => `M${px.toFixed(1)} ${py.toFixed(1)}h0`).join(""), class: "p-dots" }));
    if (seen.length <= MOST_NAMES) {
      for (const [px, py, i] of seen) taken.push({ text: plan.names(i), x: px + 7, y: py - 6, side: 1, name: "p-quiet", order: 2 });
    }
  }

  for (const s of plan.stations) {
    const [px, py] = [x(s.e), y(s.n)];
    parts.push(svg("g", { class: `p-station${s.row === active ? " p-active" : ""}${s.flagged ? " p-flag" : ""}${s.used ? "" : " p-unused"}`, "data-row": s.row },
      svg("circle", { cx: px, cy: py, r: 13, class: "p-halo" }), svg("path", { d: triangle(px, py), class: "p-known" })));
    const directions = [];
    if (residuals && enlarge > 0 && s.off && s.used) {
      const [dx, dy] = [s.off.e * enlarge * view.scale, -s.off.n * enlarge * view.scale];
      parts.push(svg("line", { x1: px, y1: py, x2: px + dx, y2: py + dy, class: "p-misclosure" }), svg("circle", { cx: px + dx, cy: py + dy, r: 3.5, class: "p-misclosure-end" }));
      const length = Math.hypot(dx, dy);
      if (length > 8) directions.push([dx / length, dy / length]);
    }
    const [dx, dy] = widestGap(directions);
    taken.push({ text: s.id, x: px + dx * 20, y: py + dy * 20, side: dx, name: "p-label", order: s.row === active ? 0 : 1 });
  }
  parts.push(...labels(taken, (l) => l.order), north(width), scaleBar(view.scale, height));
  if (other && plan.other) {
    // A line that runs north in the other grid has the bearing of the rotation in this one.
    parts.push(svg("g", { transform: `translate(${width - 66} 28) rotate(${plan.other.to.rotation_deg})`, class: "p-north p-other-north" },
      svg("path", { d: "M0 -14L7 10L0 4L-7 10Z" }), svg("text", { x: 0, y: 24, "text-anchor": "middle" }, "N")));
  }
  return parts;
}

/** How planPane draws a transformation. */
export const ART = {
  draw, enlargement, fitView: bounds,
  legend: (plan, enlarge) => (plan.largest === null ? null : {
    size: `Largest residual ${mm(plan.largest)} mm`, times: enlarge >= 1 ? grouped(enlarge) : String(enlarge),
  }),
  toggles: [
    { key: "residuals", text: "Residuals", shown: (plan, text) => Boolean(text) },
    { key: "other", text: "Other grid", shown: (plan) => Boolean(plan.other) },
    { key: "points", text: "Points", shown: (plan) => Boolean(plan.positions) },
  ],
  isEmpty: (plan) => plan.stations.length === 0 && !plan.positions,
  name: (plan) => `Plan in ${plan.system} with ${plan.stations.length} common points and ${plan.count} other points. North is at the top.`,
  hint: "The plan starts with the first common point.",
};

/** The choice of the grid that the plan is drawn in. */
export function sideChoice(changed) {
  const select = h("select", { "aria-label": "Grid of the plan" }, h("option", { value: "a" }), h("option", { value: "b" }));
  select.addEventListener("change", () => changed(select.value));
  return {
    element: h("label", { class: "side" }, h("span", {}, "Drawn in"), select),
    update(state, side) {
      [...select.options].forEach((o, i) => { o.textContent = systemName(state, i); });
      select.value = side;
    },
  };
}
