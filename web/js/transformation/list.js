// A list of points to convert, from a file or from a spreadsheet, in the form that it has.
//
// Every row and column is kept as text, so the export gives them back unchanged. A list never
// changes: each change gives a new one. Its members are:
// - rows: every row, with the lines above the titles too;
// - first: the index of the first row with a point. The row above it has the titles;
// - id, e, n: the columns of the name, the Easting and the Northing. id is -1 if there is none;
// - name, delimiter and end: the file name, the separator and the line ending.

import { fixed } from "../dom.js";
import { parseNumber } from "../parse.js";

const DELIMITERS = ["\t", ";", ",", "|"];

/** The usual orders of columns. P is the point, D the description. */
export const ORDERS = [["P, E, N", 0, 1, 2], ["P, N, E", 0, 2, 1], ["E, N", -1, 0, 1], ["N, E", -1, 1, 0]];

/** The cells of a file. Quotes can go round a cell, and then it can have the delimiter in it. */
function split(text, delimiter) {
  if (delimiter === " ") return text.split(/\r\n?|\n/).map((line) => line.trim().split(/\s+/));
  const rows = [[]];
  let cell = "";
  let quoted = false;
  const next = () => { rows.at(-1).push(cell); cell = ""; };
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i += 1; } else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === delimiter) next();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i += 1;
      next();
      rows.push([]);
    } else cell += c;
  }
  next();
  return rows;
}

/** The most usual number of cells in a row, and the part of the rows that have it. */
function width(rows) {
  const counts = new Map();
  const used = rows.filter((r) => r.some((c) => c.trim()));
  for (const r of used) counts.set(r.length, (counts.get(r.length) ?? 0) + 1);
  const [cells, times] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [0, 0];
  return { cells, part: times / used.length };
}

function delimiterOf(text) {
  const start = text.split(/\r\n?|\n/, 60).join("\n");
  return DELIMITERS.find((d) => {
    const { cells, part } = width(split(start, d));
    return cells > 1 && part >= 0.6;
  }) ?? " ";
}

/** Reads a number of the list. In a file with semicolons, 4512,386 has a decimal comma. */
function numberOf(cell, delimiter) {
  const text = delimiter === ";" ? String(cell ?? "").trim().replace(/^([+-]?\d+),(\d+)$/, "$1.$2") : cell;
  const { value } = parseNumber(text);
  return value === null || value === undefined ? NaN : value;
}

const words = (title) => title.toLowerCase().split(/[^a-z]+/).filter(Boolean);
const TITLES = {
  e: /^(e|x|east|easting|eastings|(e|x)(ast)?(coord|coordinate|m)?)$/,
  n: /^(n|y|north|northing|northings|(n|y)(orth)?(coord|coordinate|m)?)$/,
};
const POINT_TITLES = ["point", "pt", "pointid", "ptid", "pointname", "name", "id", "station", "stn", "mark", "ref", "no", "number", "label"];

/** Finds the columns, from the titles or else from the values. `near` is where the points should be. */
function columnsOf(rows, first, delimiter, near) {
  const titles = (rows[first - 1] ?? []).map(words);
  const titled = (pattern) => titles.findIndex((list) => list.some((w) => pattern.test(w)));
  const [e, n] = [titled(TITLES.e), titled(TITLES.n)];
  if (e >= 0 && n >= 0 && e !== n) {
    const points = POINT_TITLES.map((word) => titles.findIndex((list, i) => i !== e && i !== n && list.includes(word)));
    return { id: points.find((i) => i >= 0) ?? -1, e, n };
  }
  const sample = rows.slice(first, first + 50);
  const isNumber = (column) => sample.filter((r) => Number.isFinite(numberOf(r[column], delimiter))).length >= sample.length * 0.6;
  // Two numbers after the first column are its coordinates. Two numbers at the start have no name.
  const id = isNumber(1) && isNumber(2) ? 0 : -1;
  const [p, q] = id === 0 ? [1, 2] : isNumber(0) && isNumber(1) ? [0, 1]
    : [...Array(rows[first].length).keys()].filter(isNumber);
  const plain = { id: id === 0 || p > 0 ? 0 : -1, e: p, n: q };
  if (!near) return plain;
  const away = (east, north) => Math.hypot(numberOf(rows[first][east], delimiter) - near.e, numberOf(rows[first][north], delimiter) - near.n);
  return away(q, p) * 3 < away(p, q) ? { ...plain, e: q, n: p } : plain;
}

/** Reads a file or a block of cells. Gives null if there are no coordinates in it. */
export function readList(text, name = null, near = null) {
  const clean = text.replace(/^\ufeff/, "");
  const delimiter = delimiterOf(clean);
  const rows = split(clean, delimiter);
  while (rows.length > 0 && rows.at(-1).every((c) => !c.trim())) rows.pop();
  const { cells } = width(rows.slice(0, 1000));
  const first = rows.findIndex((r) => r.length >= cells - 1 && r.filter((c) => Number.isFinite(numberOf(c, delimiter))).length >= 2);
  if (first < 0) return null;
  return { name, delimiter, end: /\r\n/.test(clean) ? "\r\n" : "\n", rows, first, ...columnsOf(rows, first, delimiter, near) };
}

/** Text from a file. Older programs do not write UTF-8. */
export function decode(bytes) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

export const count = (list) => (list ? list.rows.length - list.first : 0);
export const columnCount = (list) => Math.max(...list.rows.slice(Math.max(0, list.first - 1), list.first + 1000).map((r) => r.length));
export const hasTitles = (list) => list.first > 0 && list.rows[list.first - 1].length > 1;
export const titles = (list) => Array.from({ length: columnCount(list) }, (_, i) =>
  (hasTitles(list) && list.rows[list.first - 1][i]?.trim()) || `Column ${i + 1}`);

const numbers = new WeakMap();
/** Easting, Northing, Easting, Northing and so on. A value that cannot be read is NaN. */
export function coordinates(list) {
  if (!numbers.has(list)) {
    const values = new Float64Array(2 * count(list));
    for (let i = 0; i < count(list); i += 1) {
      const row = list.rows[list.first + i];
      const [e, n] = [numberOf(row[list.e], list.delimiter), numberOf(row[list.n], list.delimiter)];
      // Half of a position is no position.
      [values[2 * i], values[2 * i + 1]] = Number.isFinite(e) && Number.isFinite(n) ? [e, n] : [NaN, NaN];
    }
    numbers.set(list, values);
  }
  return numbers.get(list);
}

/** The number of rows that have no position. */
export const unread = (list) => coordinates(list).filter((v) => Number.isNaN(v)).length / 2;

/** Adds one point. Without a list it starts a new one. */
export function addPoint(list, { id, e, n }) {
  const base = list ?? { name: null, delimiter: ",", end: "\r\n", rows: [["Point", "Easting", "Northing"]], first: 1, id: 0, e: 1, n: 2 };
  const row = Array(columnCount(base)).fill("");
  if (base.id >= 0) row[base.id] = id;
  [row[base.e], row[base.n]] = [e, n];
  return { ...base, rows: [...base.rows, row] };
}

/** Takes one point out. Without points there is no list. */
export const removePoint = (list, i) => (count(list) > 1 ? { ...list, rows: list.rows.toSpliced(list.first + i, 1) } : null);

/**
 * True when the points are where the common points are in the other grid, so the direction is
 * probably wrong. `here` and `there` are the lists of common positions in the two grids.
 */
export function isInOtherGrid(list, here, there) {
  const middle = (points) => ({ e: points.reduce((s, p) => s + p.e, 0) / points.length, n: points.reduce((s, p) => s + p.n, 0) / points.length });
  const values = coordinates(list);
  const points = [];
  for (let i = 0; i < values.length && points.length < 1000; i += 2) if (!Number.isNaN(values[i])) points.push({ e: values[i], n: values[i + 1] });
  if (points.length === 0) return false;
  const at = middle(points);
  const away = (to) => Math.hypot(at.e - to.e, at.n - to.n);
  return away(middle(there)) * 10 < away(middle(here));
}

/** A converted value as text, with the decimal comma of the file if it has one. */
function shown(list, value, decimals) {
  if (Number.isNaN(value)) return "";
  const text = fixed(value, decimals);
  const comma = list.delimiter === ";" && /^[+-]?\d+,\d+$/.test(list.rows[list.first][list.e]?.trim() ?? "");
  return comma ? text.replace(".", ",") : text;
}

/** One row of the export. */
export function convertedRow(list, converted, i, { decimals, output }) {
  const row = list.rows[list.first + i];
  const [e, n] = [0, 1].map((k) => shown(list, converted[2 * i + k], decimals));
  if (output === "replace") return row.map((c, j) => (j === list.e ? e || c : j === list.n ? n || c : c));
  return [...row, ...Array(Math.max(0, columnCount(list) - row.length)).fill(""), e, n];
}

/** The titles of the export. `system` is the name of the grid that the points are converted to. */
export function convertedTitles(list, system, output) {
  return output === "replace" ? titles(list) : [...titles(list), `${system} E`, `${system} N`];
}

/** The whole file with the new coordinates. */
export function exportList(list, converted, system, options) {
  const quote = (c) => (list.delimiter !== " " && (c.includes(list.delimiter) || /["\r\n]/.test(c)) ? `"${c.replaceAll('"', '""')}"` : c);
  const head = list.rows.slice(0, list.first);
  if (hasTitles(list) && options.output === "add") {
    const row = head.pop();
    head.push([...row, ...Array(columnCount(list) - row.length).fill(""), `${system} E`, `${system} N`]);
  }
  const body = Array.from({ length: count(list) }, (_, i) => convertedRow(list, converted, i, options));
  const text = [...head, ...body].map((row) => row.map(quote).join(list.delimiter)).join(list.end) + list.end;
  // Without the mark, a spreadsheet reads letters such as é wrongly. Survey programs may not expect it.
  return /[^\x00-\x7f]/.test(text) ? `\ufeff${text}` : text;
}
