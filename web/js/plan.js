// Draws the plan. The model comes from plan-model.js. One pixel is one unit of the drawing.

import { decimals } from "./format.js";
import { fixed, grouped, h, svg } from "./dom.js";
import { enlargement, legend, nextStep, roundDown } from "./plan-model.js";

/** The view that shows every station, and the reference points if they are not far away. */
export function fitView(plan, width, height, pad = 64) {
  const points = [...plan.stations, ...(plan.others ?? [])];
  if (points.length === 0) return { e: 0, n: 0, scale: 1 };
  const box = (list) => {
    const [e, n] = [list.map((p) => p.e), list.map((p) => p.n)];
    return [Math.min(...e), Math.max(...e), Math.min(...n), Math.max(...n)];
  };
  const size = ([a, b, c, d]) => Math.max((b - a) / (width - 2 * pad), (d - c) / (height - 2 * pad), 1e-6);
  let bounds = box(points);
  const all = box([...points, ...plan.references]);
  if (points.length === 1 || size(all) < size(bounds) * 1.45) bounds = all;
  const across = points.length === 1 && plan.references.length === 0 ? 0.1 : size(bounds);
  return { e: (bounds[0] + bounds[1]) / 2, n: (bounds[2] + bounds[3]) / 2, scale: Math.min(1 / across, 1e5) };
}

export function draw(plan, view, { width, height, enlarge, misclosure = true, ellipses = true, active = null }) {
  const x = (e) => width / 2 + (e - view.e) * view.scale;
  const y = (n) => height / 2 - (n - view.n) * view.scale;
  const parts = [sheet(view, width, height, x, y)];
  const points = plan.stations.map((s) => ({ ...s, x: x(s.e), y: y(s.n) }));
  const others = (plan.others ?? []).map((s) => ({ ...s, x: x(s.e), y: y(s.n) }));

  const taken = [];
  const aways = new Map();
  for (const r of plan.references) {
    const from = [...points, ...others].find((p) => p.row === r.from.row);
    const d = Math.hypot(r.e - r.from.e, r.n - r.from.n);
    if (!from || !(d > 0)) continue;
    const [ux, uy] = [(r.e - r.from.e) / d, (r.from.n - r.n) / d];
    aways.set(from.row, [ux, uy]);
    // A far point is drawn as a direction, so that the drawing has no huge numbers in it.
    const length = Math.min(d * view.scale, 2 * (width + height));
    const [tx, ty] = [from.x + ux * length, from.y + uy * length];
    const inside = tx > 12 && tx < width - 12 && ty > 24 && ty < height - 12;
    parts.push(svg("line", { x1: from.x, y1: from.y, x2: tx, y2: ty, class: "p-reference" }));
    if (inside) {
      parts.push(svg("path", { d: triangle(tx, ty), class: "p-reference-point" }));
      taken.push({ text: r.id, x: tx + ux * 18, y: ty + uy * 18, side: ux, name: "p-quiet" });
    } else {
      const reach = Math.min(74, length * 0.5);
      taken.push({ text: `to ${r.id}`, x: from.x + ux * reach + uy * 6, y: from.y + uy * reach - 8, side: ux || 1, name: "p-quiet" });
    }
  }

  const raw = points.map((p) => (p.off ? [p.x + p.off.e * enlarge * view.scale, p.y - p.off.n * enlarge * view.scale] : null));
  const showRaw = misclosure && plan.adjusted && enlarge > 0;
  if (showRaw) parts.push(svg("polyline", { points: raw.join(" "), class: "p-raw" }));
  parts.push(svg("polyline", { points: points.map((p) => `${p.x},${p.y}`).join(" "), class: plan.adjusted ? "p-legs" : "p-legs p-entry" }));
  if (plan.flaggedLeg !== null) {
    const [from, to] = points.slice(plan.flaggedLeg);
    parts.push(svg("line", { x1: from.x, y1: from.y, x2: to.x, y2: to.y, class: "p-flagged" }));
  }

  if (ellipses && enlarge > 0) {
    for (const p of points.filter((q) => q.ellipse)) {
      const size = (m) => m * enlarge * view.scale;
      parts.push(svg("ellipse", {
        cx: p.x, cy: p.y, rx: size(p.ellipse.b), ry: size(p.ellipse.a), class: "p-ellipse",
        transform: `rotate(${p.ellipse.bearing} ${p.x} ${p.y})`,
      }));
    }
  }

  const drawn = plan.loop && plan.adjusted ? points.slice(0, -1) : points;
  [...drawn, ...others].forEach((p, i) => {
    const group = svg("g", { class: `p-station${p.row === active ? " p-active" : ""}${p.flagged ? " p-flag" : ""}`, "data-row": p.row },
      svg("circle", { cx: p.x, cy: p.y, r: 13, class: "p-halo" }),
      p.known ? svg("path", { d: triangle(p.x, p.y), class: "p-known" }) : svg("circle", { cx: p.x, cy: p.y, r: 4.5, class: "p-new" }));
    parts.push(group);
    // The label goes in the widest space between the lines at the station.
    const near = i >= drawn.length ? [] : [points[i + 1], i > 0 ? points[i - 1] : plan.loop && plan.adjusted ? points.at(-2) : null];
    const directions = near.filter(Boolean).map((q) => {
      const d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      return [(q.x - p.x) / d, (q.y - p.y) / d];
    });
    if (aways.has(p.row)) directions.push(aways.get(p.row));
    const end = showRaw && i < drawn.length ? raw[i === 0 && plan.loop ? raw.length - 1 : i] : null;
    const away = end ? Math.hypot(end[0] - p.x, end[1] - p.y) : 0;
    if (away > 8) directions.push([(end[0] - p.x) / away, (end[1] - p.y) / away]);
    const [dx, dy] = widestGap(directions);
    const gap = p.ellipse && ellipses ? Math.max(17, p.ellipse.a * enlarge * view.scale + 11) : 19;
    taken.push({ text: p.id, x: p.x + dx * gap, y: p.y + dy * gap, side: dx, name: "p-label", row: p.row, known: p.known });
  });

  if (showRaw && plan.misclosure > 0) {
    const [end, [rx, ry]] = [points.at(-1), raw.at(-1)];
    parts.push(
      svg("line", { x1: end.x, y1: end.y, x2: rx, y2: ry, class: "p-misclosure" }),
      svg("circle", { cx: rx, cy: ry, r: 3.5, class: "p-misclosure-end" }));
  }
  parts.push(...labels(taken, (l) => (l.row === active ? 0 : l.known ? 1 : 2)));
  parts.push(north(width), scaleBar(view.scale, height));
  return parts;
}

/** A label that would cover another one is left out. It appears when there is space, after a zoom. */
export function labels(list, order) {
  const parts = [];
  const boxes = [];
  for (const t of list.filter((l) => l.text).sort((a, b) => order(a) - order(b))) {
    const anchor = t.side > 0.35 ? "start" : t.side < -0.35 ? "end" : "middle";
    const wide = t.text.length * 8; // An estimate is enough.
    const left = t.x - { start: 0, middle: wide / 2, end: wide }[anchor];
    if (boxes.some((b) => left < b.left + b.wide && b.left < left + wide && Math.abs(t.y - b.y) < 13)) continue;
    boxes.push({ left, wide, y: t.y });
    parts.push(svg("text", { x: t.x, y: t.y + 4.5, "text-anchor": anchor, class: t.name }, t.text));
  }
  return parts;
}

/** The direction in the middle of the widest space between these directions. */
export function widestGap(directions) {
  if (directions.length === 0) return [0, -1];
  const angles = directions.map(([x, y]) => Math.atan2(y, x)).sort((a, b) => a - b);
  const gaps = angles.map((a, i) => (angles[i + 1] ?? angles[0] + 2 * Math.PI) - a);
  const widest = gaps.indexOf(Math.max(...gaps));
  const middle = angles[widest] + gaps[widest] / 2;
  return [Math.cos(middle), Math.sin(middle)];
}

export const triangle = (x, y) => `M${x} ${y - 9}l8.5 14.5h-17z`;

/** The coordinate grid of a survey drawing: a cross at each intersection, with values at the edge. */
export function sheet(view, width, height, x, y) {
  let step = roundDown(110 / view.scale);
  if (step * view.scale < 80) step = nextStep(step, true);
  const places = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const values = (middle, half) => {
    const list = [];
    for (let k = Math.ceil((middle - half) / step); k * step <= middle + half; k += 1) list.push(k * step);
    return list;
  };
  const eastings = values(view.e, width / 2 / view.scale);
  const northings = values(view.n, height / 2 / view.scale);
  let crosses = "";
  for (const e of eastings) for (const n of northings) if (y(n) > 28 && (x(e) > 74 || width < 300)) crosses += `M${x(e) - 4} ${y(n)}h8M${x(e)} ${y(n) - 4}v8`;
  return svg("g", { class: "p-sheet" },
    svg("path", { d: crosses }),
    svg("path", { d: eastings.map((e) => `M${x(e)} 0v6`).join("") + northings.filter((n) => y(n) > 28).map((n) => `M0 ${y(n)}h6`).join("") }),
    eastings.filter((e) => x(e) > 70 && x(e) < width - 60).map((e) =>
      svg("text", { x: x(e), y: 18, "text-anchor": "middle" }, `${decimals(e, places)} E`)),
    northings.filter((n) => y(n) > 34 && y(n) < height - 48).map((n) =>
      svg("text", { x: 10, y: y(n) + 4 }, `${decimals(n, places)} N`)));
}

export function north(width) {
  return svg("g", { transform: `translate(${width - 26} 14)`, class: "p-north" },
    svg("path", { d: "M0 0L7 24L0 18L-7 24Z" }), svg("text", { x: 0, y: 38, "text-anchor": "middle" }, "N"));
}

export function scaleBar(scale, height) {
  const metres = roundDown(150 / scale);
  const length = metres * scale;
  return svg("g", { transform: `translate(14 ${height - 16})`, class: "p-scale" },
    svg("path", { d: `M0 -6V0H${length}V-6` }),
    svg("text", { x: length + 7, y: 1 }, `${metres >= 1 ? grouped(metres) : fixed(metres, Math.max(0, Math.ceil(-Math.log10(metres))))} m`));
}

// ---------------------------------------------------------------- The plan pane

/** How a traverse is drawn. Another kind of plan has the same members. */
const TRAVERSE = {
  draw, fitView, enlargement, legend,
  toggles: [
    { key: "misclosure", text: "Misclosure", shown: (plan, text) => Boolean(text) },
    { key: "ellipses", text: "Error ellipses", shown: (plan, text) => Boolean(text) && plan.stations.some((s) => s.ellipse) },
  ],
  isEmpty: (plan) => plan.stations.length === 0,
  name: (plan) => `Plan of the traverse through ${plan.stations.map((s) => s.id).join(", ")}. North is at the top.`,
  hint: "The plan starts with the start point and its reference.",
};

/**
 * A plan that the user can move and zoom. `select` gets the row of a point that is clicked. `art`
 * draws it, and `extra` is an element for the bar below it.
 */
export function planPane({ logo, select, art = TRAVERSE, extra = null }) {
  const area = svg("svg", { class: "plan", role: "img", tabindex: "0", "aria-label": "Plan" });
  const hint = h("p", { class: "plan-hint" }, art.hint);
  const readout = h("output", { class: "readout", "aria-hidden": "true" });
  const size = h("span", { class: "plan-size" });
  const times = h("span", { class: "plan-times" });
  const button = (text, label, action, attributes) => {
    const b = h("button", { type: "button", "aria-label": label, title: label, ...attributes }, text);
    b.addEventListener("click", action);
    return b;
  };
  const toggle = (text, key) => {
    const b = button(text, `Show or hide: ${text.toLowerCase()}`, () => {
      options[key] = !options[key];
      b.setAttribute("aria-pressed", options[key]);
      render();
    }, { "aria-pressed": "true", class: `toggle ${key}` });
    return b;
  };
  const options = Object.fromEntries(art.toggles.map((t) => [t.key, true]));
  const toggles = art.toggles.map((t) => [t, toggle(t.text, t.key)]);
  const enlargeBar = h("span", { class: "enlarge" },
    button("−", "Draw them smaller", () => step(false)), times, button("+", "Draw them larger", () => step(true)));
  const footer = h("div", { class: "plan-foot" },
    h("img", { src: logo, alt: "Engtec", width: 80, height: 16 }), size, h("span", { class: "grow" }), extra, toggles.map(([, b]) => b), enlargeBar);
  const zoom = h("div", { class: "zoom" },
    button("+", "Zoom in", () => zoomAt(1.4)), button("−", "Zoom out", () => zoomAt(1 / 1.4)),
    button("Fit", "Show everything (F)", fit));
  const element = h("div", { class: "plan-pane" }, h("div", { class: "plan-area" }, area, hint, zoom, readout), footer);

  let plan = null;
  const isEmpty = () => !plan || art.isEmpty(plan);
  let [width, height] = [800, 500];
  let view = { e: 0, n: 0, scale: 1 };
  let moved = false; // The user chose the view, so new values do not change it.
  let factor = 0;
  let chosen = null; // The enlargement that the user chose.
  let active = null;

  function render() {
    area.setAttribute("viewBox", `0 0 ${width} ${height}`);
    const enlarge = chosen ?? factor;
    area.replaceChildren(...(plan && !(isEmpty() && !plan.others?.length)
      ? art.draw(plan, view, { width, height, enlarge, active, ...options }) : []));
    area.setAttribute("aria-label", isEmpty() ? "Plan: nothing to draw yet" : art.name(plan));
    const text = plan && art.legend(plan, enlarge);
    size.textContent = text ? text.size : "";
    times.textContent = text ? `drawn × ${text.times}` : "";
    enlargeBar.hidden = !text || enlarge === 0;
    for (const [t, b] of toggles) b.hidden = !plan || !t.shown(plan, text);
    hint.hidden = !isEmpty();
    zoom.hidden = isEmpty();
  }
  function fit() {
    moved = false;
    chosen = null;
    if (plan) {
      view = art.fitView(plan, width, height);
      factor = art.enlargement(plan, view.scale);
    }
    render();
  }
  function step(up) {
    chosen = nextStep(chosen ?? factor, up);
    render();
  }
  function zoomAt(by, px = width / 2, py = height / 2) {
    const scale = Math.min(1e5, Math.max(1e-5, view.scale * by));
    const [dx, dy] = [px - width / 2, height / 2 - py];
    // The ground under the pointer stays under the pointer.
    view = { e: view.e + dx / view.scale - dx / scale, n: view.n + dy / view.scale - dy / scale, scale };
    moved = true;
    render();
  }
  function pan(dx, dy) {
    view = { ...view, e: view.e - dx / view.scale, n: view.n + dy / view.scale };
    moved = true;
    render();
  }
  const local = (event) => {
    const box = area.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  };

  area.addEventListener("wheel", (event) => {
    if (isEmpty()) return;
    event.preventDefault();
    zoomAt(Math.exp(-Math.max(-200, Math.min(200, event.deltaY)) * 0.0016), ...local(event));
  }, { passive: false });
  const pointers = new Map();
  let travel = 0;
  area.addEventListener("pointerdown", (event) => {
    area.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId, local(event));
    if (pointers.size === 1) travel = 0;
  });
  area.addEventListener("pointermove", (event) => {
    const [px, py] = local(event);
    if (!isEmpty()) {
      readout.textContent = `${decimals(view.e + (px - width / 2) / view.scale, 2)} E   ${decimals(view.n - (py - height / 2) / view.scale, 2)} N`;
    }
    const before = pointers.get(event.pointerId);
    if (!before) return;
    const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
    pointers.set(event.pointerId, [px, py]);
    travel += Math.hypot(px - before[0], py - before[1]);
    if (other) {
      const ratio = Math.hypot(px - other[0], py - other[1]) / (Math.hypot(before[0] - other[0], before[1] - other[1]) || 1);
      zoomAt(ratio, ...other);
    } else if (travel > 3) {
      pan(px - before[0], py - before[1]);
    }
  });
  area.addEventListener("pointerup", (event) => {
    pointers.delete(event.pointerId);
    if (travel > 3) return;
    const at = document.elementsFromPoint(event.clientX, event.clientY).map((e) => e.closest(".p-station")).find(Boolean);
    if (at) select(Number(at.dataset.row));
  });
  area.addEventListener("pointercancel", (event) => pointers.delete(event.pointerId));
  area.addEventListener("pointerleave", () => { readout.textContent = ""; });
  area.addEventListener("dblclick", fit);
  area.addEventListener("keydown", (event) => {
    const action = {
      "+": () => zoomAt(1.4), "=": () => zoomAt(1.4), "-": () => zoomAt(1 / 1.4), f: fit, F: fit,
      ArrowLeft: () => pan(60, 0), ArrowRight: () => pan(-60, 0), ArrowUp: () => pan(0, 60), ArrowDown: () => pan(0, -60),
    }[event.key];
    if (!action || event.ctrlKey || event.metaKey || event.altKey) return;
    event.preventDefault();
    action();
  });
  new ResizeObserver(([entry]) => {
    const { width: w, height: t } = entry.contentRect;
    if (w < 1 || t < 1) return;
    [width, height] = [Math.round(w), Math.round(t)];
    if (moved) render();
    else fit();
  }).observe(area);

  return {
    element,
    update(next) {
      plan = next;
      if (moved && !isEmpty()) {
        factor = art.enlargement(plan, art.fitView(plan, width, height).scale);
        render();
      } else fit();
    },
    highlight(row) {
      if (row === active) return;
      active = row;
      for (const g of area.querySelectorAll(".p-station")) g.classList.toggle("p-active", Number(g.dataset.row) === row);
    },
    /** The next traverse is shown whole, for example when a file is opened. */
    reset() { [moved, chosen] = [false, null]; },
  };
}

/** A fixed drawing, for the printed report and the home page. */
export function stillPlan(plan, width, height, pad, art = TRAVERSE) {
  const view = art.fitView(plan, width, height, pad);
  const enlarge = art.enlargement(plan, view.scale);
  return {
    enlarge,
    element: svg("svg", { class: "plan", viewBox: `0 0 ${width} ${height}`, role: "img", "aria-label": art.name(plan) },
      art.draw(plan, view, { width, height, enlarge })),
  };
}
