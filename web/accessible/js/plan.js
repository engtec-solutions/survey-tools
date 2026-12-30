// The plan of the traverse, drawn to scale, with enlarged error ellipses.

import { fixed, grouped, svg } from "../../js/dom.js";

const WIDE = { width: 760, margin: 90, ellipse: 30, reference: 48 };
const NARROW = { width: 380, margin: 62, ellipse: 18, reference: 30 };

/** The largest of 1, 2, 5, 10, 20, 50 ... that is not more than the value. */
export function roundDown(value) {
  const power = 10 ** Math.floor(Math.log10(value));
  const step = [5, 2, 1].find((s) => s * power <= value * (1 + 1e-9)) ?? 1;
  return step * power;
}

/** Gives the drawing and a caption that explains it. A narrow drawing is for a phone. */
export function drawPlan(traverse, result, narrow) {
  const { width, margin, ellipse, reference } = narrow ? NARROW : WIDE;
  const ls = result.least_squares.status === "ok" ? result.least_squares : null;
  const points = [{ id: traverse.start.id, e: traverse.start.e, n: traverse.start.n, known: true }];
  result.bowditch.legs.forEach((leg, i) => {
    const s = ls?.stations[i];
    points.push(s ? { id: s.id, e: s.e_m, n: s.n_m, ellipse: s } : { id: leg.to, e: leg.e_m, n: leg.n_m });
  });
  Object.assign(points.at(-1), { e: traverse.end.e, n: traverse.end.n, known: true });

  const range = (key) => {
    const all = points.map((p) => p[key]);
    return [Math.min(...all), Math.max(...all)];
  };
  const [[minE, maxE], [minN, maxN]] = [range("e"), range("n")];
  const [spanE, spanN] = [maxE - minE, maxN - minN];
  const inner = width - 2 * margin;
  const height = Math.min(620, Math.max(width * 0.42, (spanN / Math.max(spanE, 1e-9)) * inner + 2 * margin));
  const scale = Math.min(inner / Math.max(spanE, 1e-9), (height - 2 * margin) / Math.max(spanN, 1e-9));
  const place = (p) => [
    width / 2 + (p.e - (minE + maxE) / 2) * scale,
    height / 2 - (p.n - (minN + maxN) / 2) * scale,
  ];
  for (const p of points) [p.x, p.y] = place(p);

  const drawing = svg("svg", {
    viewBox: `0 0 ${width} ${Math.round(height)}`, class: "plan", role: "img",
    "aria-label": `Plan of the traverse through stations ${points.map((p) => p.id).join(", ")}. North is at the top.`,
  });
  const loop = result.kind === "loop";

  // Lines to the reference points show the direction only.
  const references = [[points[0], traverse.start_ref]];
  const [a, b] = [traverse.start_ref, traverse.end_ref];
  if (!loop || a.e !== b.e || a.n !== b.n) references.push([points.at(-1), traverse.end_ref]);
  for (const [from, to] of references) {
    const length = Math.hypot(to.e - from.e, to.n - from.n);
    const [ux, uy] = [(to.e - from.e) / length, (from.n - to.n) / length];
    from.away = [ux, uy];
    const [x, y] = [from.x + ux * reference, from.y + uy * reference];
    drawing.append(
      svg("line", { x1: from.x, y1: from.y, x2: x, y2: y, class: "reference" }),
      label(`to ${to.id}`, x + ux * 8, y + uy * 12, ux, "reference-label", width));
  }
  drawing.append(svg("polyline", { points: points.map((p) => `${p.x},${p.y}`).join(" "), class: "legs" }));

  const largest = ls ? Math.max(0, ...ls.stations.map((s) => s.scaled.semi_major_mm)) / 1000 : 0;
  const enlarge = largest > 1e-6 ? roundDown(ellipse / (largest * scale)) : 0;
  if (enlarge > 0) {
    for (const p of points.filter((q) => q.ellipse)) {
      const size = (mm) => (mm / 1000) * scale * enlarge;
      drawing.append(svg("ellipse", {
        cx: p.x, cy: p.y, class: "ellipse",
        rx: size(p.ellipse.scaled.semi_minor_mm), ry: size(p.ellipse.scaled.semi_major_mm),
        transform: `rotate(${p.ellipse.ellipse_bearing_deg} ${p.x} ${p.y})`,
      }));
    }
  }

  const drawn = loop ? points.slice(0, -1) : points;
  drawn.forEach((p, i) => {
    drawing.append(p.known
      ? svg("path", { d: `M${p.x} ${p.y - 9}l8.5 14.5h-17z`, class: "known-point" })
      : svg("circle", { cx: p.x, cy: p.y, r: 4.5, class: "station-point" }));
    // The label goes on the side that is away from the lines at the station.
    const near = [points[i + 1], i > 0 ? points[i - 1] : loop ? points.at(-2) : null].filter(Boolean);
    const directions = near.map((q) => {
      const d = Math.hypot(q.x - p.x, q.y - p.y) || 1;
      return [(q.x - p.x) / d, (q.y - p.y) / d];
    });
    if (p.away) directions.push(p.away);
    let [x, y] = directions.reduce(([sx, sy], [dx, dy]) => [sx - dx, sy - dy], [0, 0]);
    if (Math.hypot(x, y) < 0.2) [x, y] = [directions[0][1], -directions[0][0]];
    const d = Math.hypot(x, y);
    const gap = p.ellipse && enlarge > 0
      ? 10 + (p.ellipse.scaled.semi_major_mm / 1000) * scale * enlarge : 18;
    drawing.append(label(p.id, p.x + (x / d) * gap, p.y + (y / d) * gap, x / d, "station-label", width));
  });

  drawing.append(northArrow(width), scaleBar((width / 5) / scale, scale, height));
  return { drawing, caption: caption(ls, enlarge) };
}

function label(text, x, y, side, name, width) {
  const anchor = side > 0.35 ? "start" : side < -0.35 ? "end" : "middle";
  // Keep the text on the drawing. The length of the text is an estimate.
  const length = text.length * 9;
  const before = { start: 0, middle: length / 2, end: length }[anchor];
  x = Math.max(before + 4, Math.min(width - 4 - (length - before), x));
  return svg("text", { x, y: y + 5, "text-anchor": anchor, class: name }, text);
}

function northArrow(width) {
  return svg("g", { transform: `translate(${width - 24} 16)`, class: "north" },
    svg("path", { d: "M0 0L7 24L0 18L-7 24Z" }),
    svg("text", { x: 0, y: 42, "text-anchor": "middle" }, "N"));
}

function scaleBar(longest, scale, height) {
  const metres = roundDown(longest);
  const length = metres * scale;
  return svg("g", { transform: `translate(24 ${height - 22})`, class: "scale-bar" },
    svg("path", { d: `M0 -6V0H${length}V-6` }),
    svg("text", { x: length + 8, y: 2 }, `${metres >= 1 ? grouped(metres) : fixed(metres, 3)} m`));
}

function caption(ls, enlarge) {
  const symbols = "Triangles are known points. Circles are the stations that were adjusted. Dashed lines show the direction to the reference points, not the distance.";
  if (!ls) return `${symbols} The positions are from the Bowditch method.`;
  const positions = `${symbols} The positions are from least squares.`;
  if (enlarge === 0) return `${positions} The error ellipses are too small to draw.`;
  if (enlarge < 1) return `${positions} The error ellipses are drawn at ${enlarge} of their true size.`;
  return `${positions} The error ellipses are drawn ${grouped(enlarge)} times larger than the scale of the plan.`;
}
