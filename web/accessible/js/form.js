// The input form. It turns the fields into a traverse file and shows messages next to the fields.

import { h } from "../../js/dom.js";

const POINTS = [
  ["start", "Start point"],
  ["start_ref", "Start reference"],
  ["end", "End point"],
  ["end_ref", "End reference"],
];
const DEFAULTS = { angle_sec: 5, dist_mm: 2, dist_ppm: 2, k: 10, chi_squared_percent: 5, residual_limit: 4 };
const BLANK_ROW = { name: "", dms: ["", "", ""], dist: "" };

const $ = (id) => document.getElementById(id);
const field = (path) => document.querySelector(`[data-path="${path}"]`);
const loop = () => $("loop").checked;

// ---------------------------------------------------------------- Building the fields

export function setUp(onChange) {
  for (const [key, title] of POINTS) {
    $("control").append(
      h("fieldset", { id: `point-${key}` },
        h("legend", {}, title),
        pointField(key, "id", "Name", "text"),
        pointField(key, "e", "Easting (m)", "decimal"),
        pointField(key, "n", "Northing (m)", "decimal")));
  }
  $("form").addEventListener("input", () => {
    updateNames();
    onChange();
  });
  $("loop").addEventListener("change", showEnd);
  $("add").addEventListener("click", () => {
    const rows = readRows();
    rows.splice(rows.length - 1, 0, { ...BLANK_ROW });
    showRows(rows);
    onChange();
    field(`station_ids[${rows.length - 2}]`).focus();
  });
  clear();
}

function pointField(key, part, label, mode) {
  const id = `${key}-${part}`;
  return h("div", { class: "field" },
    h("label", { for: id }, label),
    h("input", { id, "data-path": `${key}.${part}`, type: "text", inputmode: mode, maxlength: 40 }));
}

function showEnd() {
  $("point-end").hidden = loop();
  $("point-end_ref").hidden = loop();
  updateNames();
}

function showRows(rows) {
  const last = rows.length - 1;
  $("rows").replaceChildren(...rows.map((row, i) => {
    const middle = i > 0 && i < last;
    const angle = (part, label, size) => [
      h("input", {
        id: `angle-${i}-${part}`, "data-path": part === 0 ? `angles[${i}].dms` : null,
        "data-angle": i, type: "text", inputmode: "decimal", size, maxlength: 20,
        "aria-label": `Angle ${i + 1}, ${label}`, value: row.dms[part],
      }),
      h("span", { "aria-hidden": "true" }, ["°", "′", "″"][part]),
    ];
    return h("tr", { role: "row" },
      h("td", { role: "cell", "data-label": "Station" },
        middle
          ? h("input", {
              id: `station-${i}`, "data-path": `station_ids[${i}]`, type: "text", maxlength: 40,
              "aria-label": `Name of station ${i + 1}`, value: row.name,
            })
          : h("output", { "data-station": i, class: "known" })),
      h("td", { role: "cell", "data-label": "Observed angle" },
        h("div", { class: "dms" }, angle(0, "degrees", 3), angle(1, "minutes", 2), angle(2, "seconds", 4)),
        h("p", { class: "help", "data-turn": i })),
      h("td", { role: "cell", "data-label": "Distance to the next station (m)" },
        i < last
          ? h("input", {
              id: `dist-${i}`, "data-path": `legs[${i}].dist`, type: "text", inputmode: "decimal",
              maxlength: 40, "aria-label": `Distance ${i + 1}, in metres`, value: row.dist,
            })
          : h("span", { class: "help" }, "End of the traverse")),
      h("td", { role: "cell" }, middle ? removeButton(i) : null));
  }));
  updateNames();
}

function removeButton(i) {
  const button = h("button", { type: "button", class: "small", "aria-label": `Remove station ${i + 1}` }, "Remove");
  button.addEventListener("click", () => {
    const rows = readRows();
    rows.splice(i, 1);
    showRows(rows);
    $("form").dispatchEvent(new Event("input"));
    $("add").focus();
  });
  return button;
}

/** Shows which stations each angle is measured between. */
function updateNames() {
  const names = stationNames();
  for (const out of document.querySelectorAll("[data-station]")) {
    const first = out.dataset.station === "0";
    out.value = names[out.dataset.station] || (first ? "Start point" : "End point");
  }
  const start = field("start_ref.id").value.trim() || "the start reference";
  const end = (loop() ? start : field("end_ref.id").value.trim()) || "the end reference";
  for (const p of document.querySelectorAll("[data-turn]")) {
    const i = Number(p.dataset.turn);
    const name = (k) => names[k] || `station ${k + 1}`;
    const back = i === 0 ? start : name(i - 1);
    const forward = i === names.length - 1 ? end : name(i + 1);
    p.textContent = `From ${back} to ${forward}`;
  }
}

// ---------------------------------------------------------------- Reading the fields

function readRows() {
  return [...$("rows").children].map((_, i) => ({
    name: $(`station-${i}`)?.value ?? "",
    dms: [0, 1, 2].map((part) => $(`angle-${i}-${part}`).value),
    dist: $(`dist-${i}`)?.value ?? "",
  }));
}

function stationNames() {
  const names = readRows().map((r) => r.name.trim());
  names[0] = field("start.id").value.trim();
  names[names.length - 1] = field(loop() ? "start.id" : "end.id").value.trim();
  return names;
}

/** The form as a traverse file, and a message for each field that does not hold a number. */
export function read() {
  const errors = [];
  const number = (text, path) => {
    const clean = text.trim().replace("\u2212", "-");
    if (clean === "") return null;
    if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(clean)) return Number(clean);
    errors.push({ field: path, message: "Enter a number, for example 123.456. Do not use commas or letters." });
    return null;
  };
  const value = (path) => number(field(path).value, path);
  const point = (key) => ({ id: field(`${key}.id`).value.trim(), e: value(`${key}.e`), n: value(`${key}.n`) });

  const start = point("start");
  const startRef = point("start_ref");
  const ids = stationNames();
  const rows = readRows();
  const traverse = {
    name: $("name").value.trim(),
    start,
    start_ref: startRef,
    end: loop() ? start : point("end"),
    end_ref: loop() ? startRef : point("end_ref"),
    angles: rows.map((row, i) => ({
      at: ids[i],
      dms: row.dms.map((text) => number(text, `angles[${i}].dms`)),
    })),
    legs: rows.slice(0, -1).map((row, i) => ({
      from: ids[i], to: ids[i + 1], dist: number(row.dist, `legs[${i}].dist`),
    })),
    station_ids: ids,
    sigma: {
      angle_sec: value("sigma.angle_sec") ?? DEFAULTS.angle_sec,
      dist_mm: value("sigma.dist_mm") ?? DEFAULTS.dist_mm,
      dist_ppm: value("sigma.dist_ppm") ?? DEFAULTS.dist_ppm,
    },
  };
  // These members are additions to the file format, so they are written only when they are needed.
  for (const key of ["chi_squared_percent", "residual_limit"]) {
    const limit = value(key) ?? DEFAULTS[key];
    if (limit !== DEFAULTS[key]) traverse[key] = limit;
  }
  const k = value("misclosure_k") ?? DEFAULTS.k;
  if (k !== DEFAULTS.k) traverse.misclosure_k = k;
  return { traverse, errors };
}

// ---------------------------------------------------------------- Filling the fields

export function clear() {
  write({ station_ids: ["", "", ""], angles: [], legs: [] });
}

export function write(t) {
  const same = (a, b) => a && b && a.id === b.id && a.e === b.e && a.n === b.n;
  $("name").value = t.name ?? "";
  $("loop").checked = Boolean(same(t.start, t.end) && same(t.start_ref, t.end_ref));
  for (const [key] of POINTS) {
    field(`${key}.id`).value = t[key]?.id ?? "";
    field(`${key}.e`).value = metres(t[key]?.e);
    field(`${key}.n`).value = metres(t[key]?.n);
  }
  field("sigma.angle_sec").value = t.sigma?.angle_sec ?? DEFAULTS.angle_sec;
  field("sigma.dist_mm").value = t.sigma?.dist_mm ?? DEFAULTS.dist_mm;
  field("sigma.dist_ppm").value = t.sigma?.dist_ppm ?? DEFAULTS.dist_ppm;
  for (const key of ["chi_squared_percent", "residual_limit"]) field(key).value = t[key] ?? DEFAULTS[key];
  field("misclosure_k").value = t.misclosure_k ?? DEFAULTS.k;
  showRows(t.station_ids.map((name, i) => ({
    name,
    dms: [0, 1, 2].map((part) => t.angles[i]?.dms?.[part] ?? ""),
    dist: metres(t.legs[i]?.dist),
  })));
  showEnd();
  showErrors([]);
}

/** Shows at least the millimetre, and never hides digits that the file has. */
function metres(value) {
  if (value === null || value === undefined) return "";
  const text = value.toFixed(3);
  return Number(text) === value ? text : String(value);
}

// ---------------------------------------------------------------- Messages

export function showErrors(errors) {
  for (const old of document.querySelectorAll(".field-error")) {
    if (old.dataset.errorFor) old.textContent = "";
    else old.remove();
  }
  for (const input of document.querySelectorAll("[aria-invalid]")) {
    input.removeAttribute("aria-invalid");
    input.setAttribute("aria-describedby", input.dataset.help ?? "");
    if (!input.dataset.help) input.removeAttribute("aria-describedby");
  }

  const items = [];
  const used = new Set();
  for (const { field: path, message } of errors) {
    // In a loop the end point is the start point, so its messages would only repeat.
    if ((loop() && path.startsWith("end")) || used.has(path)) continue;
    used.add(path);
    const input = field(path);
    if (input) {
      mark(path, input, message);
      items.push(h("li", {}, h("a", { href: `#${input.id}` }, `${place(path)}: ${message}`)));
    } else {
      const slot = document.querySelector(`[data-error-for="${path}"]`);
      if (slot) slot.textContent = message;
      items.push(h("li", {}, message));
    }
  }
  const box = $("errors");
  box.hidden = items.length === 0;
  box.replaceChildren(
    h("h2", {}, "The traverse cannot be calculated"),
    h("p", {}, "Correct these items. Then select Calculate again."),
    h("ul", {}, items));
  if (items.length > 0) box.focus();
}

function mark(path, input, message) {
  const id = `err-${input.id}`;
  const index = input.dataset.angle;
  const inputs = index === undefined ? [input] : document.querySelectorAll(`[data-angle="${index}"]`);
  for (const one of inputs) {
    if (one.hasAttribute("aria-describedby")) one.dataset.help = one.getAttribute("aria-describedby");
    one.setAttribute("aria-invalid", "true");
    one.setAttribute("aria-describedby", [one.dataset.help, id].filter(Boolean).join(" "));
  }
  input.closest("td, .field").append(h("p", { class: "field-error", id }, message));
}

/** Where a field is, in words. */
function place(path) {
  const point = POINTS.find(([key]) => path.startsWith(`${key}.`));
  if (point) {
    const part = { id: "name", e: "Easting", n: "Northing" }[path.split(".")[1]];
    return `${point[1]}, ${part}`;
  }
  const index = Number(path.match(/\[(\d+)\]/)?.[1]);
  if (path.startsWith("angles")) return `Angle ${index + 1}`;
  if (path.startsWith("legs")) return `Distance ${index + 1}`;
  if (path.startsWith("station_ids")) return `Station ${index + 1}`;
  return "Settings";
}
