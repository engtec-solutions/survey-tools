// Puts a block of cells from a spreadsheet into the tables.

import { COLUMNS, insertRow, POINT_COLUMNS, POINTS, set, tidy } from "./traverse.js";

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

/** Removes the titles, if the first row has text where the numbers should be. */
function withoutTitles(block, firstNumber) {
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
 * pasted row becomes the end point when there is nothing below it.
 */
export function pasteObservations(state, row, column, block) {
  const first = COLUMNS.indexOf(column);
  const cells = joinAngles(withoutTitles(block, column === "name" ? 1 : 0), column);
  let next = structuredClone(state);
  while (next.rows.length < row + cells.length) next = insertRow(next, next.rows.length).state;
  const below = next.rows.slice(row + cells.length);
  if (row === 0 && cells.length > 2 && below.every((r) => !r.angle.trim() && !r.dist.trim() && !r.name.trim())) {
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
export function pasteControl(state, point, column, block) {
  const points = state.kind === "loop" ? POINTS.slice(0, 2) : POINTS;
  const start = points.indexOf(point);
  const first = POINT_COLUMNS.indexOf(column);
  let next = state;
  withoutTitles(block, column === "id" ? 1 : 0).forEach((line, i) => {
    // Four columns are a description, a name, an Easting and a Northing.
    const cells = column === "id" && line.length > 3 ? line.slice(-3) : line;
    cells.forEach((text, j) => {
      const [p, key] = [points[start + i], POINT_COLUMNS[first + j]];
      if (p && key) next = set(next, `${p}.${key}`, tidy(`${p}.${key}`, text));
    });
  });
  return next;
}

