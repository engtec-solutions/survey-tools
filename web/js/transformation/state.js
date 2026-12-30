// A grid transformation as it is typed. Every value is kept as text, as in traverse.js.
//
// A cell has a path, such as "common.2.ea" or "systems.1". "ea" is the Easting in grid A.

import { formatMetres, parseNumber } from "../parse.js";
import { readBlock, withoutTitles } from "../paste.js";
import { toTabs } from "../tabs.js";

/** The columns of the common points. The last two are computed. */
export const COLUMNS = ["id", "ea", "na", "eb", "nb", "de", "dn"];
const TYPED = COLUMNS.slice(0, 5);
export const NAMES = ["National grid", "Site grid"];
const OPTIONS = { mode: "computed", scale: "", tolerance: "10", direction: "a_to_b", decimals: "3", output: "add" };
const MODES = ["computed", "one", "entered"];
const LEAST_ROWS = 5;

const blankRow = () => ({ use: true, id: "", ea: "", na: "", eb: "", nb: "" });
export const isBlankRow = (row) => TYPED.every((c) => !row[c].trim());

export const blank = () => ({ name: "", systems: [...NAMES], common: complete([]), ...OPTIONS, list: null });

/** There is always an empty row at the end, for the next point. */
function complete(rows) {
  const next = [...rows];
  while (next.length < LEAST_ROWS || !isBlankRow(next.at(-1))) next.push(blankRow());
  return next;
}

export const isBlank = (state) => !state.list && state.common.every(isBlankRow);

/** True when the value has the shape of a transformation, for example when it comes from storage. */
export function isTransformation(value) {
  const texts = (object, keys) => object && keys.every((k) => typeof object[k] === "string");
  return Boolean(value) && texts(value, ["name", ...Object.keys(OPTIONS)]) && MODES.includes(value.mode)
    && Array.isArray(value.systems) && value.systems.length === 2 && value.systems.every((s) => typeof s === "string")
    && Array.isArray(value.common) && value.common.length > 0
    && value.common.every((r) => texts(r, TYPED) && typeof r.use === "boolean");
}

/** The name of a grid. An empty name gets the usual one. */
export const systemName = (state, i) => state.systems[i].trim() || NAMES[i];

// ---------------------------------------------------------------- Cells

export function get(state, path) {
  return path.split(".").reduce((value, key) => value[key], state);
}

export function set(state, path, value) {
  const [group, index, column] = path.split(".");
  if (group === "systems") return { ...state, systems: state.systems.with(Number(index), value) };
  if (group !== "common") return { ...state, [group]: value };
  const i = Number(index);
  const rows = [...state.common];
  while (rows.length <= i) rows.push(blankRow());
  rows[i] = { ...rows[i], [column]: value };
  return { ...state, common: complete(rows) };
}

/** The text in its usual form, for when the user leaves the cell. Wrong text is not changed. */
export function tidy(path, text) {
  if (!/^common\.\d+\.(ea|na|eb|nb)$/.test(path)) return text.trim();
  const { value } = parseNumber(text);
  return value === null || value === undefined ? text.trim() : formatMetres(value);
}

export function insertRow(state, after) {
  return { ...state, common: complete(state.common.toSpliced(after + 1, 0, blankRow())) };
}

export function removeRow(state, index) {
  return { ...state, common: complete(state.common.toSpliced(index, 1)) };
}

const FIELDS = { id: "Name", ea: "Easting", na: "Northing", eb: "Easting", nb: "Northing" };

/** Where a cell is, in words. */
export function place(state, path) {
  const [group, index, column] = path.split(".");
  if (group === "common") {
    const point = state.common[index].id.trim() || `point ${Number(index) + 1}`;
    if (column === "id") return `Name of point ${Number(index) + 1}`;
    return `${FIELDS[column]} of ${point}, ${systemName(state, column.endsWith("a") ? 0 : 1)}`;
  }
  return { systems: "Name of the second grid", scale: "Scale factor", tolerance: "Limit for the residuals" }[group];
}

/** Where the points to convert should be, so that their columns can be found. */
export function near(state) {
  const [e, n] = state.direction === "a_to_b" ? ["ea", "na"] : ["eb", "nb"];
  return state.common.map((r) => ({ e: Number(r[e]), n: Number(r[n]) })).find((p) => p.e && p.n) ?? null;
}

// ---------------------------------------------------------------- Blocks

/** The text of a block. `residual(row, column)` gives the text of a computed cell. */
export function copyBlock(state, { top, left, bottom, right }, residual) {
  return toTabs(state.common.slice(top, bottom + 1).map((row, i) =>
    COLUMNS.slice(left, right + 1).map((c) => (TYPED.includes(c) ? row[c].trim() : residual(top + i, c)))));
}

export function clearBlock(state, { top, left, bottom, right }) {
  const columns = COLUMNS.slice(left, right + 1).filter((c) => TYPED.includes(c));
  if (state.common.slice(top, bottom + 1).every((row) => columns.every((c) => row[c] === ""))) return state;
  const empty = Object.fromEntries(columns.map((c) => [c, ""]));
  return { ...state, common: complete(state.common.map((row, i) => (i >= top && i <= bottom ? { ...row, ...empty } : row))) };
}

/** Pastes names and coordinates from a cell. Gives null for one value, which is an ordinary paste. */
export function pasteBlock(state, { r, c }, text, single = false) {
  let block = readBlock(text) ?? (single && text.trim() ? [[text.trim()]] : null);
  if (!block) return null;
  // There can be two rows of titles: the names of the grids, and the columns.
  for (let i = 0; i < 2; i += 1) block = withoutTitles(block, c === 0 ? 1 : 0);
  const rows = [...state.common];
  while (rows.length < r + block.length) rows.push(blankRow());
  block.forEach((line, i) => {
    const row = { ...rows[r + i] };
    line.forEach((value, j) => {
      const column = COLUMNS[c + j];
      if (TYPED.includes(column)) row[column] = tidy(`common.0.${column}`, value);
    });
    rows[r + i] = row;
  });
  return { rows: block.length, state: { ...state, common: complete(rows) } };
}

// ---------------------------------------------------------------- Files

/** From the file format of the calculation. */
export function fromFile(file) {
  const metres = (v) => (v === null || v === undefined ? "" : formatMetres(v));
  return {
    ...blank(),
    name: file.name ?? "",
    systems: NAMES.map((name, i) => file.systems?.[i] ?? name),
    common: complete(file.common_points.map((p) => ({
      use: p.use ?? true, id: p.id ?? "", ea: metres(p.a.e), na: metres(p.a.n), eb: metres(p.b.e), nb: metres(p.b.n),
    }))),
    mode: file.scale?.mode ?? OPTIONS.mode,
    scale: file.scale?.value === undefined ? "" : String(file.scale.value),
    tolerance: String(file.tolerance_mm ?? OPTIONS.tolerance),
    direction: file.direction ?? OPTIONS.direction,
  };
}

/**
 * Reads the text of a file. Gives { state }, or { message } if it is not a transformation file. The
 * points to convert stay, so that the transformation can be used for them. `fit` is the calculation.
 */
export function readFile(text, fit, list) {
  let data = null;
  try {
    data = JSON.parse(text);
  } catch { /* The next test says so. */ }
  const problem = data ? (fit(data).errors ?? []).find((e) => e.kind === "file") : { message: "It is not a transformation file." };
  return problem ? { message: problem.message } : { state: { ...fromFile(data), list } };
}

/** To the file format, with the row of each point and a problem for each cell that cannot be read. */
export function toFile(state) {
  const problems = [];
  const number = (path) => {
    const { value, error } = parseNumber(get(state, path));
    if (error) problems.push({ path, message: error, missing: false });
    return value ?? null;
  };
  const ready = (row) => TYPED.every((c) => row[c].trim()) && TYPED.slice(1).every((c) => !parseNumber(row[c]).error);
  // A point that is switched off can be unfinished.
  const rows = state.common.map((_, i) => i).filter((i) => !isBlankRow(state.common[i]) && (state.common[i].use || ready(state.common[i])));
  const file = {
    name: state.name.trim(),
    systems: [systemName(state, 0), systemName(state, 1)],
    common_points: rows.map((i) => ({
      id: state.common[i].id.trim(),
      a: { e: number(`common.${i}.ea`), n: number(`common.${i}.na`) },
      b: { e: number(`common.${i}.eb`), n: number(`common.${i}.nb`) },
      use: state.common[i].use,
    })),
    scale: { mode: state.mode, ...(state.mode === "entered" ? { value: number("scale") } : {}) },
    tolerance_mm: number("tolerance") ?? Number(OPTIONS.tolerance),
    direction: state.direction,
  };
  return { file, rows, problems };
}

// ---------------------------------------------------------------- Checking and calculating

/** The cell for a field name that the calculation gives, such as "common_points[1].a.e". */
function pathOf(field, rows) {
  const [, index, rest] = field.match(/^common_points\[(\d+)\]\.(.+)$/) ?? [];
  if (index) {
    const column = { id: "id", "a.e": "ea", "a.n": "na", "b.e": "eb", "b.n": "nb" }[rest];
    return `common.${rows[index]}.${column}`;
  }
  return { "scale.value": "scale", tolerance_mm: "tolerance", "systems[1]": "systems.1" }[field] ?? null;
}

/** As for a traverse: "blank", "incomplete", "wrong" or "done" with the result. */
export function evaluate(state, fit) {
  if (isBlank(state)) return { status: "blank", problems: [] };
  const { file, rows, problems } = toFile(state);
  const result = fit(file);
  const seen = new Set(problems.map((p) => p.path));
  const all = [...problems];
  for (const { field, message } of result.errors ?? []) {
    const path = pathOf(field, rows);
    if (path !== null && seen.has(path)) continue;
    const few = field === "common_points" && file.common_points.filter((p) => p.use).length < 2;
    all.push({ path, message, missing: path ? get(state, path).trim() === "" : few });
  }
  if (all.length === 0 && result.ok) return { status: "done", problems: [], file, rows, result };
  const wrong = all.filter((p) => !p.missing);
  return { status: wrong.length > 0 ? "wrong" : "incomplete", problems: wrong.concat(all.filter((p) => p.missing)) };
}
