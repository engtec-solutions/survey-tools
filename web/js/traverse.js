// The traverse as it is typed: the one data model that every traverse tool shares.
//
// Every value is kept as text, so that a half-typed or wrong value is never lost. A cell has a
// path, such as "start.e", "rows.2.angle" or "settings.k". The first and last rows of the
// observations are the start and end points, so their names are the names of those points.

import { formatAngle, formatMetres, parseAngle, parseNumber } from "./parse.js";

export const POINTS = ["start", "start_ref", "end", "end_ref"];
export const POINT_NAMES = { start: "Start", start_ref: "Start reference", end: "End", end_ref: "End reference" };
export const COLUMNS = ["name", "angle", "dist"];
export const POINT_COLUMNS = ["id", "e", "n"];
const DEFAULTS = { angle_sec: "5", dist_mm: "2", dist_ppm: "2", k: "10", min_ratio: "10000", chi_squared_percent: "5", residual_limit: "4" };
// Additions to the file format, with their names in the file. The others are in "sigma".
const OPTIONAL = { k: "misclosure_k", min_ratio: "min_ratio", chi_squared_percent: "chi_squared_percent", residual_limit: "residual_limit" };

const blankRow = () => ({ name: "", angle: "", dist: "" });
const blankPoint = () => ({ id: "", e: "", n: "" });

export function blank() {
  return {
    name: "",
    kind: "link",
    ...Object.fromEntries(POINTS.map((p) => [p, blankPoint()])),
    rows: Array.from({ length: 5 }, blankRow),
    settings: { ...DEFAULTS },
  };
}

/** True when there is nothing to lose: no points and no observations. */
export function isBlank(state) {
  return POINTS.every((p) => Object.values(state[p]).every((v) => !v.trim()))
    && state.rows.every((row) => Object.values(row).every((v) => !v.trim()));
}

/** Adds the settings that an earlier version of the site did not have. */
export const complete = (value) =>
  (value?.settings ? { ...value, settings: { ...DEFAULTS, ...value.settings } } : value);

/** True when the value has the shape of a traverse, for example when it comes from storage. */
export function isTraverse(value) {
  const texts = (object, keys) => object && keys.every((k) => typeof object[k] === "string");
  return Boolean(value) && typeof value.name === "string" && ["link", "loop"].includes(value.kind)
    && POINTS.every((p) => texts(value[p], POINT_COLUMNS))
    && Array.isArray(value.rows) && value.rows.length >= 2 && value.rows.every((r) => texts(r, COLUMNS))
    && texts(value.settings, Object.keys(DEFAULTS));
}

// ---------------------------------------------------------------- Cells

/** The names in the first and last rows belong to the control points. */
function resolve(state, path) {
  const [group, index, column] = path.split(".");
  if (group !== "rows") return path.split(".");
  if (column === "name" && Number(index) === 0) return ["start", "id"];
  if (column === "name" && Number(index) === state.rows.length - 1) {
    return [state.kind === "loop" ? "start" : "end", "id"];
  }
  return [group, index, column];
}

export function get(state, path) {
  return resolve(state, path).reduce((value, key) => value[key], state);
}

export function set(state, path, text) {
  const next = structuredClone(state);
  const keys = resolve(state, path);
  const last = keys.pop();
  keys.reduce((value, key) => value[key], next)[last] = text;
  return next;
}

/** The text in its usual form, for when the user leaves the cell. Wrong text is not changed. */
export function tidy(path, text) {
  const key = path.split(".").at(-1);
  if (key === "angle") {
    const { dms } = parseAngle(text);
    return dms ? formatAngle(dms) : text.trim();
  }
  if (["e", "n", "dist"].includes(key)) {
    const { value } = parseNumber(text);
    return value === null || value === undefined ? text.trim() : formatMetres(value);
  }
  return text.trim();
}

// ---------------------------------------------------------------- Rows

/** Adds an empty station after the given row. The last row is always the end point. */
export function insertRow(state, after) {
  const next = structuredClone(state);
  const at = Math.max(1, Math.min(after + 1, next.rows.length - 1));
  next.rows.splice(at, 0, blankRow());
  return { state: next, row: at };
}

/** Removes a station. The start and end points stay. */
export function removeRow(state, index) {
  if (index <= 0 || index >= state.rows.length - 1) return state;
  const next = structuredClone(state);
  next.rows.splice(index, 1);
  return next;
}

/** The rows that are in use: an empty row between the two ends is ignored. */
export function usedRows(state) {
  const last = state.rows.length - 1;
  return state.rows.map((_, i) => i).filter((i) =>
    i === 0 || i === last || Object.values(state.rows[i]).some((v) => v.trim()));
}

/** The names of the stations that the angle in a row is measured from and to. */
export function neighbours(state, index) {
  const used = usedRows(state);
  const at = used.indexOf(index);
  if (at < 0) return null;
  const name = (i) => get(state, `rows.${i}.name`).trim();
  return {
    back: at === 0 ? state.start_ref.id.trim() : name(used[at - 1]),
    forward: at === used.length - 1 ? state[state.kind === "loop" ? "start_ref" : "end_ref"].id.trim() : name(used[at + 1]),
  };
}

/** The same names in one text, such as "CP3, T1". */
export function between(state, index) {
  const near = neighbours(state, index);
  return near && (near.back || near.forward) ? `${near.back || "?"}, ${near.forward || "?"}` : "";
}

/** Where a cell is, in words. `settings` is the list of settings of the tool. */
export function place(state, path, settings) {
  const [group, index, column] = path.split(".");
  if (group === "rows") {
    const station = get(state, `rows.${index}.name`).trim() || `station ${Number(index) + 1}`;
    return { name: `Name of station ${Number(index) + 1}`, angle: `Angle at ${station}`, dist: `Distance from ${station}` }[column];
  }
  if (group === "settings") return settings.find((s) => s.key === index)?.label ?? "Settings";
  return `${POINT_NAMES[group]} ${{ id: "name", e: "Easting", n: "Northing" }[index]}`;
}

// ---------------------------------------------------------------- Files

const sameplace = (a, b) => a && b && a.id === b.id && a.e === b.e && a.n === b.n;

/** From the traverse file format. Missing values become empty cells. */
export function fromFile(file) {
  const state = blank();
  const metres = (v) => (v === null || v === undefined ? "" : formatMetres(v));
  state.name = file.name ?? "";
  state.kind = sameplace(file.start, file.end) && sameplace(file.start_ref, file.end_ref) ? "loop" : "link";
  for (const p of POINTS) {
    if (state.kind === "loop" && p.startsWith("end")) continue;
    state[p] = { id: file[p]?.id ?? "", e: metres(file[p]?.e), n: metres(file[p]?.n) };
  }
  const last = file.station_ids.length - 1;
  state.rows = file.station_ids.map((id, i) => {
    const dms = file.angles[i]?.dms ?? [];
    const complete = dms.length === 3 && dms.every((v) => v !== null);
    const partial = dms.some((v) => v !== null);
    return {
      name: i === 0 || i === last ? "" : id ?? "",
      angle: complete ? formatAngle(dms) : partial ? dms.map((v) => v ?? "?").join(" ") : "",
      dist: metres(file.legs[i]?.dist),
    };
  });
  for (const key of ["angle_sec", "dist_mm", "dist_ppm"]) {
    state.settings[key] = String(file.sigma?.[key] ?? DEFAULTS[key]);
  }
  for (const [key, member] of Object.entries(OPTIONAL)) state.settings[key] = String(file[member] ?? DEFAULTS[key]);
  return state;
}

/**
 * To the traverse file format. Also gives the row that each station came from, and a problem for
 * each cell that cannot be read. `shown` lists the settings that the user can see. A setting that
 * is not shown and is wrong gets its default, because the user could not correct it.
 */
export function toFile(state, shown = Object.keys(DEFAULTS)) {
  const problems = [];
  const read = (path, parse) => {
    const result = parse(get(state, path));
    if (result.error) problems.push({ path, message: result.error });
    return result;
  };
  const number = (path) => read(path, parseNumber).value ?? null;
  const point = (p) => ({ id: state[p].id.trim(), e: number(`${p}.e`), n: number(`${p}.n`) });
  const setting = (key) => {
    const { value, error } = parseNumber(state.settings[key]);
    if (error && shown.includes(key)) problems.push({ path: `settings.${key}`, message: error });
    return value ?? Number(DEFAULTS[key]);
  };

  const loop = state.kind === "loop";
  const start = point("start");
  const startRef = point("start_ref");
  const rows = usedRows(state);
  const ids = rows.map((i) => get(state, `rows.${i}.name`).trim());
  const file = {
    name: state.name.trim(),
    start,
    start_ref: startRef,
    end: loop ? start : point("end"),
    end_ref: loop ? startRef : point("end_ref"),
    angles: rows.map((row, i) => ({
      at: ids[i], dms: read(`rows.${row}.angle`, parseAngle).dms ?? [null, null, null],
    })),
    legs: rows.slice(0, -1).map((row, i) => ({
      from: ids[i], to: ids[i + 1], dist: number(`rows.${row}.dist`),
    })),
    station_ids: ids,
    sigma: { angle_sec: setting("angle_sec"), dist_mm: setting("dist_mm"), dist_ppm: setting("dist_ppm") },
  };
  // The additions are written only when they are needed.
  for (const [key, member] of Object.entries(OPTIONAL)) {
    const value = setting(key);
    if (value !== Number(DEFAULTS[key])) file[member] = value;
  }
  const ratio = file.min_ratio ?? Number(DEFAULTS.min_ratio);
  if (!(ratio >= 1 && ratio <= 1e7) && shown.includes("min_ratio")) {
    problems.push({ path: "settings.min_ratio", message: "The ratio must be from 1 to 10000000." });
  }
  return { file, rows, problems };
}

/**
 * Reads the text of a file. Gives { state }, or { message } if it is not a traverse file. A file with
 * missing values opens, so that it can be completed. `calculateText` is the calculation.
 */
export function readFile(text, calculateText) {
  const problem = (calculateText(text).errors ?? []).find((e) => e.kind !== "value");
  return problem ? { message: problem.message } : { state: fromFile(JSON.parse(text)) };
}

/** What "Report a problem" says about the traverse. */
export function describe(state) {
  const { file, problems } = toFile(state);
  return { file, unread: problems.map((p) => [p.path, get(state, p.path)]) };
}

// ---------------------------------------------------------------- Checking and calculating

/** The cell for a field name that the calculation gives, such as "legs[1].dist". */
function pathOf(field, rows) {
  const match = field.match(/^(angles|legs|station_ids)\[(\d+)\]/);
  if (match) {
    const column = { angles: "angle", legs: "dist", station_ids: "name" }[match[1]];
    return `rows.${rows[match[2]]}.${column}`;
  }
  if (field.startsWith("sigma.")) return `settings.${field.slice(6)}`;
  const setting = Object.keys(OPTIONAL).find((key) => OPTIONAL[key] === field);
  if (setting) return `settings.${setting}`;
  return /^(start|end)(_ref)?\./.test(field) ? field : null;
}

/**
 * Calculates the traverse. The status is:
 * - "blank": nothing is entered;
 * - "incomplete": values are missing, and nothing is wrong;
 * - "wrong": at least one value is wrong;
 * - "done": there is a result.
 */
export function evaluate(state, calculate, shown) {
  if (isBlank(state)) return { status: "blank", problems: [] };
  const { file, rows, problems } = toFile(state, shown);
  const result = calculate(file);
  const seen = new Set();
  const all = [];
  const add = (path, message, missing) => {
    // In a loop the end point is the start point, so its messages would only repeat.
    if (state.kind === "loop" && path?.startsWith("end")) return;
    const key = path ? resolve(state, path).join(".") : message;
    if (seen.has(key)) return;
    seen.add(key);
    all.push({ path, message, missing });
  };
  for (const p of problems) add(p.path, p.message, false);
  for (const e of result.errors ?? []) {
    const path = pathOf(e.field, rows);
    if (path?.startsWith("settings.") && shown && !shown.includes(path.slice(9))) continue;
    add(path, e.message, path !== null && get(state, path).trim() === "");
  }
  if (all.length === 0 && result.ok) return { status: "done", problems: [], file, rows, result };
  // In the order that they have on the screen.
  const order = (p) => {
    const [group, index, column] = (p.path ?? "").split(".");
    if (group === "rows") return 100 + 10 * Number(index) + COLUMNS.indexOf(column);
    return group === "settings" ? 1e6 : 10 * POINTS.indexOf(group) + POINT_COLUMNS.indexOf(index);
  };
  all.sort((a, b) => order(a) - order(b));
  // "A loop needs three legs" is not a mistake while the traverse is still being entered.
  const missing = all.some((p) => p.missing);
  const wrong = all.filter((p) => !p.missing && !(p.path === null && missing));
  return { status: wrong.length > 0 ? "wrong" : "incomplete", problems: wrong.concat(all.filter((p) => p.missing)) };
}
