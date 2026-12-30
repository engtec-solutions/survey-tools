// Copies blocks of cells, and puts blocks from a spreadsheet into the tables.

import { toTabs } from "./tabs.js";
import { COLUMNS, between, get, insertRow, POINT_COLUMNS, POINTS, set, tidy } from "./traverse.js";

/** The rows and cells of pasted text. Gives null for one value, which is an ordinary paste. */
export function readBlock(text) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  while (lines.length > 0 && !lines.at(-1).trim()) lines.pop();
  if (lines.length === 0) return null;
  let split = "\t";
  if (!lines.some((line) => line.includes("\t"))) {
    if (lines.length === 1) return null;
    const commas = lines.map((line) => line.split(",").length);
    split = commas[0] > 1 && commas.every((c) => c === commas[0]) ? "," : null;
  }
  return lines.map((line) => (split ? line.split(split) : [line]).map(unquote));
}

/** A spreadsheet puts quotes round a cell that has a quote mark in it, such as 89°57'41". */
function unquote(cell) {
  const text = cell.trim();
  return /^".*"$/s.test(text) && text.length > 1 ? text.slice(1, -1).replaceAll('""', '"') : text;
}

/** Removes the column "From, to", which is worked out from the names. */
function withoutTurns(block, column) {
  const at = column === "name" ? 1 : 0;
  const cells = block.map((r) => r[at] ?? "");
  const width = Math.max(...block.map((r) => r.length));
  const turns = column !== "dist" && cells.every((c) => c === "" || c.includes(", "))
    && (cells.some(Boolean) || width >= at + 3 || block.some((r) => r[at + 1]?.includes("°")));
  return turns ? block.map((r) => r.toSpliced(at, 1)) : block;
}

/** Removes the titles, if the first row has text where the numbers should be. */
export function withoutTitles(block, firstNumber) {
  const cells = block[0].slice(firstNumber).filter(Boolean);
  return block.length > 1 && cells.length > 0 && cells.every((c) => !/\d/.test(c)) ? block.slice(1) : block;
}

/** Degrees, minutes and seconds in three columns become one angle. */
function joinAngles(block, column) {
  const width = Math.max(...block.map((r) => r.length));
  const at = column === "name" ? 1 : 0;
  const separate = column === "name" ? width >= 4 : column === "angle" && width >= 3;
  if (!separate) return block;
  return block.map((r) => [...r.slice(0, at), r.slice(at, at + 3).join(" ").trim(), ...r.slice(at + 3)]);
}

/**
 * Pastes into the observations from a cell. Stations are added as they are needed, and the last
 * pasted row becomes the end point when there is nothing below it. An `exact` block was copied
 * from the observations, so its cells are not interpreted.
 */
export function pasteObservations(state, row, column, block, exact = false) {
  const first = COLUMNS.indexOf(column);
  const cells = exact ? block : joinAngles(withoutTitles(withoutTurns(block, column), column === "name" ? 1 : 0), column);
  const empty = state.rows.every((r) => !r.angle.trim() && !r.dist.trim() && !r.name.trim());
  let next = structuredClone(state);
  while (next.rows.length < row + cells.length) next = insertRow(next, next.rows.length).state;
  const below = next.rows.slice(row + cells.length);
  if (row === 0 && cells.length > 2 && (!exact || empty) && below.every((r) => !r.angle.trim() && !r.dist.trim() && !r.name.trim())) {
    next.rows.length = cells.length;
  }
  const last = next.rows.length - 1;
  cells.forEach((line, i) => line.forEach((text, j) => {
    const key = COLUMNS[first + j];
    const index = row + i;
    if (!key || (index === last && (key === "dist" || (key === "name" && next.kind === "loop")))) return;
    const path = `rows.${index}.${key}`;
    next = set(next, path, tidy(path, text));
  }));
  return next;
}

/** Pastes names, Eastings and Northings into the control points from a cell. */
export function pasteControl(state, point, column, block, exact = false) {
  const points = state.kind === "loop" ? POINTS.slice(0, 2) : POINTS;
  const start = points.indexOf(point);
  const first = POINT_COLUMNS.indexOf(column);
  let next = state;
  (exact ? block : withoutTitles(block, column === "id" ? 1 : 0)).forEach((line, i) => {
    // Four columns are a description, a name, an Easting and a Northing.
    const cells = !exact && column === "id" && line.length > 3 ? line.slice(-3) : line;
    cells.forEach((text, j) => {
      const [p, key] = [points[start + i], POINT_COLUMNS[first + j]];
      if (p && key) next = set(next, `${p}.${key}`, tidy(`${p}.${key}`, text));
    });
  });
  return next;
}


// ---------------------------------------------------------------- Blocks of the tables

/** The columns on the screen, and the cell in each place. "turn" only shows text. */
const SHEETS = {
  observations: { columns: ["name", "turn", "angle", "dist"], path: (r, column) => `rows.${r}.${column}` },
  control: { columns: POINT_COLUMNS, path: (r, column) => `${POINTS[r]}.${column}` },
};

/** Cells that show a value but cannot be changed: the last distance, and the end name of a loop. */
const fixedCell = (state, id, r, column) => column === "turn"
  || (id === "observations" && r === state.rows.length - 1 && (column === "dist" || (column === "name" && state.kind === "loop")));

const cellsOf = (id, { top, left, bottom, right }) => Array.from({ length: bottom - top + 1 }, (_, i) =>
  SHEETS[id].columns.slice(left, right + 1).map((column) => ({ r: top + i, column })));

/**
 * Copies a block of the table `id`. Gives the text for the clipboard, and what copied() needs to
 * put the same block back. An angle is copied as it is shown, such as 89°57′41″.
 */
export function copyBlock(state, id, range) {
  const rows = cellsOf(id, range).map((row) => row.map(({ r, column }) => ({
    column,
    text: column === "turn" ? between(state, r)
      : id === "observations" && column === "dist" && r === state.rows.length - 1 ? ""
        : get(state, SHEETS[id].path(r, column)).trim(),
  })));
  return {
    id,
    text: toTabs(rows.map((row) => row.map((c) => c.text))),
    block: rows.map((row) => row.filter((c) => c.column !== "turn").map((c) => c.text)),
    turnFirst: rows[0][0].column === "turn",
  };
}

/** Empties the cells of a block that can be changed. */
export function clearBlock(state, id, range) {
  let next = state;
  for (const { r, column } of cellsOf(id, range).flat()) {
    if (fixedCell(state, id, r, column)) continue;
    const path = SHEETS[id].path(r, column);
    if (get(next, path) !== "") next = set(next, path, "");
  }
  return next;
}

const lines = (text) => text.replace(/\r\n?/g, "\n").replace(/\n$/, "");

/**
 * Pastes text into the table `id` from a cell. `last` is the last block that was copied here. With
 * `single`, one value is a block too. Gives { state, rows }, or null for an ordinary paste.
 */
export function pasteBlock(state, id, { r, c }, text, { last = null, single = false } = {}) {
  const exact = last !== null && last.id === id && lines(last.text) === lines(text);
  let block = exact ? last.block : readBlock(text);
  if (!block && single) block = text.trim() ? [[text.trim()]] : [];
  if (!block) return null;
  const rows = block.length;
  let column = SHEETS[id].columns[c];
  if (column === "turn") {
    column = "angle";
    // What falls in the column "From, to" is left out.
    if (!(exact && last.turnFirst)) block = block.map((line) => line.slice(1));
  }
  if (!block.some((line) => line.length > 0)) return { state, rows: 0 };
  return {
    rows,
    state: id === "control" ? pasteControl(state, POINTS[r], column, block, exact) : pasteObservations(state, r, column, block, exact),
  };
}
