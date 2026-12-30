// What the grid transformation shows in its results. The data has no page elements in it.

import { fileName, grouped } from "../dom.js";
import { angle, decimals, fine, metres, mm } from "../format.js";
import { toTabs } from "../tabs.js";
import { columnCount, convertedRow, convertedTitles, count, exportList, unread } from "./list.js";
import { get, systemName, toFile } from "./state.js";

/** The most rows that a table on the screen has. The export has every row. */
export const MOST_ROWS = 500;
/** A computed scale that differs from 1 by more than this, in ppm, gets a note. */
const SCALE_NOTE_PPM = 1000;

/** The names of the grids that the points come from and go to. */
export function route(state, direction = state.direction) {
  const names = [systemName(state, 0), systemName(state, 1)];
  return direction === "a_to_b" ? names : names.reverse();
}

const term = (value, places) => `${value < 0 ? "−" : "+"} ${Math.abs(value).toFixed(places)}`;

/** The formulas with their numbers, and the first common point as an example. */
export function formula(result, state) {
  const p = result[state.direction];
  const [from, to] = route(state);
  const point = result.common_points[0];
  const at = state.direction === "a_to_b" ? point.a : point.b;
  const e = p.shift_e_m + p.a * at.e - p.b * at.n;
  const n = p.shift_n_m + p.a * at.n + p.b * at.e;
  const start = (shift) => decimals(shift, 4);
  return {
    title: `${from} to ${to}`,
    lines: [
      `a = K cos θ = ${decimals(p.a, 10)}`,
      `b = K sin θ = ${decimals(p.b, 10)}`,
      "E′ = E₀ + a × E − b × N",
      "N′ = N₀ + a × N + b × E",
    ],
    example: [
      `${point.id}: E′ = ${start(p.shift_e_m)} ${term(p.a, 10)} × ${at.e.toFixed(3)} ${term(-p.b, 10)} × ${at.n.toFixed(3)} = ${metres(e)}`,
      `${point.id}: N′ = ${start(p.shift_n_m)} ${term(p.a, 10)} × ${at.n.toFixed(3)} ${term(p.b, 10)} × ${at.e.toFixed(3)} = ${metres(n)}`,
    ],
  };
}

export function results({ file, rows, result }, state) {
  const p = result[state.direction];
  const [from, to] = route(state);
  const [a, b] = file.systems;
  const free = result.degrees_of_freedom > 0;
  const worst = result.common_points[result.largest.index];
  const path = (i, column) => `common.${rows[i]}.${column}`;
  const over = result.common_points.filter((c) => c.use && !c.within_tolerance).length;
  const notes = [];
  if (result.axes_may_be_exchanged) notes.push("The points fit when Easting and Northing are exchanged in one grid. Check the order of the columns.");
  if (!free) notes.push("Two points always fit exactly, so nothing checks them. A third common point shows a mistake.");
  if (file.scale.mode === "computed" && Math.abs(p.scale_ppm) > SCALE_NOTE_PPM) {
    notes.push(`The distances in the two grids differ by ${grouped(Math.abs(p.scale_ppm))} ppm. Check the coordinates and the units of the common points.`);
  }
  return {
    pass: free ? result.within_tolerance : null,
    checkFirst: over > 0 ? { path: path(result.largest.index, "id"), name: worst.id } : null,
    firstWords: ["The point that fits worst is ", ". Check its coordinates in both grids, or switch it off to see the effect."],
    notes,
    checks: [
      { name: "Largest residual", value: `${mm(result.largest.residual_mm)} mm`, limit: `≤ ${file.tolerance_mm} mm`, pass: free ? result.within_tolerance : null,
        caption: free ? `At ${worst.id}, of ${result.points_used} common points` : `${result.points_used} common points`,
        note: over > 0 ? `${over} ${over === 1 ? "point" : "points"} flagged.` : null },
    ],
    facts: [
      ["Rotation θ", angle(p.rotation_dms).replace("-", "−")],
      ["Scale K", decimals(p.scale, 9)],
      ["Scale − 1", `${decimals(p.scale_ppm, 1)} ppm`],
      ["Shift in E, E₀", `${fine(p.shift_e_m)} m`],
      ["Shift in N, N₀", `${fine(p.shift_n_m)} m`],
      ["RMS of the residuals", `${mm(result.rms_mm)} mm`],
      [`${b} north, in ${a}`, angle(result.north_of_b_in_a_dms)],
    ],
    formula: formula(result, state),
    title: `${from} to ${to}`,
    tabs: [{
      id: "common",
      tables: [{
        title: `Common points: known and computed positions in ${b}`,
        columns: [["Point", "text"], ["Known E", "number"], ["Known N", "number"], ["Computed E", "number"], ["Computed N", "number"], ["dE (mm)", "number"], ["dN (mm)", "number"], ["Residual (mm)", "number"], ["", "text"]],
        rows: result.common_points.map((c, i) => ({
          cells: [c.id, metres(c.b.e), metres(c.b.n), fine(c.computed_b.e), fine(c.computed_b.n), mm(c.residual_e_mm), mm(c.residual_n_mm), mm(c.residual_mm),
            !c.use ? "Not used" : !free ? "" : !c.within_tolerance ? "Flagged" : i === result.largest.index ? "Largest" : "OK"],
          path: path(i, "id"), flagged: c.use && !c.within_tolerance,
        })),
        foot: ["RMS", "", "", "", "", "", "", mm(result.rms_mm), ""],
      }],
    }],
  };
}

const plural = (n) => `${grouped(n)} ${n === 1 ? "point" : "points"}`;

/** A table of rows that can be too long for the screen. Copying the whole table copies every row. */
export function longTable({ title, columns, total, row, most = MOST_ROWS }) {
  const shown = Math.min(total, most);
  const pick = (i, left, right) => { const cells = row(i); return columns.map((_, j) => cells[j] ?? "").slice(left, right + 1); };
  return {
    title, columns, rows: Array.from({ length: shown }, (_, i) => ({ cells: pick(i, 0, columns.length) })),
    copy: ({ top, left, bottom, right }) => {
      const end = top === 0 && bottom === shown - 1 ? total - 1 : bottom;
      return toTabs(Array.from({ length: end - top + 1 }, (_, i) => pick(top + i, left, right)));
    },
  };
}

/** The converted points, for the results and the report. */
export function convertedTab(state, converted, most) {
  const { list } = state;
  if (!list) return { id: "converted", tables: [], note: "Open a CSV file, paste points, or type one below the list." };
  const to = route(state)[1];
  const total = count(list);
  const names = convertedTitles(list, to, state.output);
  const added = names.length - 2;
  const isNew = (i) => (state.output === "replace" ? i === list.e || i === list.n : i >= added);
  const table = longTable({
    title: `Converted points: ${to}`, total, most,
    columns: names.map((name, i) => [name, isNew(i) ? "number new" : i === list.e || i === list.n ? "number" : "text"]),
    row: (i) => convertedRow(list, converted, i, { decimals: Number(state.decimals), output: state.output }),
  });
  const none = unread(list);
  const notes = [
    total > table.rows.length ? `The first ${grouped(table.rows.length)} of ${plural(total)}. Export CSV has every point.` : null,
    none > 0 ? `${plural(none)} without coordinates. ${none === 1 ? "Its row is" : "Their rows are"} kept in the export.` : null,
  ].filter(Boolean);
  return { id: "converted", tables: [table], note: notes.join(" ") || null };
}

/** The export: the name of the file and its text. */
export function exportFile(state, converted) {
  const [, to] = route(state);
  const base = state.list.name?.replace(/\.[^.]*$/, "") || state.name;
  return {
    name: `${fileName(base, "points")}-${fileName(to, "converted")}.csv`,
    text: exportList(state.list, converted, to, { decimals: Number(state.decimals), output: state.output }),
  };
}

/** What "Report a problem" says about the transformation: the form of the list, but not its rows. */
export function describe(state) {
  const { file, problems } = toFile(state);
  const { list } = state;
  const facts = list ? [["Points to convert", `${count(list)}, columns ${list.id + 1}, ${list.e + 1}, ${list.n + 1} of ${columnCount(list)}, first in row ${list.first + 1}, separator ${JSON.stringify(list.delimiter)}, ${state.output === "add" ? "new columns" : "in place"}, ${state.decimals} decimals`]] : [];
  return { file, facts, unread: problems.map((p) => [p.path, get(state, p.path)]) };
}
