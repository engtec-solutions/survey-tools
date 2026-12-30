// The screen of the grid transformation: the common points and the list on the left, the plan and
// the results on the right.

import { convertPoints, fitGrid, ready } from "../calculator.js";
import { download, fileName, grouped, h } from "../dom.js";
import { mm } from "../format.js";
import { focusCell, spreadsheet } from "../grid.js";
import { history } from "../history.js";
import { planPane } from "../plan.js";
import { record } from "../problem.js";
import { reportData } from "../problem-dialog.js";
import { dataTable, resultsPane } from "../results-pane.js";
import { asset, menu, say } from "../shell.js";
import { splitter } from "../splitter.js";
import { keepLayout, loadLayout } from "../store.js";
import {
  addPoint, columnCount, coordinates, count, decode, exportList, hasTitles, isInOtherGrid, ORDERS, readList, removePoint, titles,
} from "./list.js";
import { ART, model, sideChoice } from "./plan.js";
import { report } from "./report.js";
import { convertedTab, longTable, results, route } from "./results.js";
import {
  blank, clearBlock, copyBlock, evaluate, fromFile, get, insertRow, isBlank, NAMES, pasteBlock, removeRow, set, systemName, tidy, toFile,
} from "./state.js";
import * as store from "./store.js";

const FIELDS = { id: "Name", ea: "Easting", na: "Northing", eb: "Easting", nb: "Northing" };

export async function mountTransformation(container, tool) {
  const states = history(store.load() ?? blank());
  let outcome = null;
  let view = null;
  let converted = null; // The coordinates of the list in the other grid.
  let plan = null;
  let editing = null; // The path of the cell that is being typed in.
  let side = loadLayout().gridSide === "b" ? "b" : "a"; // The grid that the plan is drawn in.

  // ---------------------------------------------------------------- The parts of the screen

  const button = (text, action, attributes = {}) => {
    const b = h("button", { type: "button", ...attributes }, text);
    b.addEventListener("click", action);
    return b;
  };
  const chooser = (accept, label) => {
    const file = h("input", { type: "file", accept, hidden: true, "aria-label": label });
    file.addEventListener("change", async () => {
      const [chosen] = file.files;
      if (chosen) await openFile(chosen);
      file.value = ""; // so that the same file can be opened again
    });
    return file;
  };
  const file = chooser(".json,application/json", "Transformation file");
  const listFile = chooser(".csv,.txt,.tsv,.asc,.xyz,.pts,text/csv,text/plain", "File with points");
  const name = h("input", { type: "text", id: "name", "data-path": "name", maxlength: 80, placeholder: "Untitled transformation", "aria-label": "Name of the transformation", autocomplete: "off" });
  const undo = button("Undo", () => { states.undo(); changed(); }, { title: "Undo (Ctrl+Z)" });
  const redo = button("Redo", () => { states.redo(); changed(); }, { title: "Redo (Ctrl+Y)" });
  const exportCsv = button("Export CSV", exportPoints, { title: "Save every converted point as a CSV file" });
  const print = button("Print report", () => window.print(), { title: "Print, or save as PDF" });
  const toolbar = h("div", { class: "toolbar", role: "toolbar", "aria-label": "Transformation" },
    name,
    h("div", { class: "group" }, button("New", newTransformation), button("Open", () => file.click(), { title: "Open a transformation file" }),
      button("Save", save, { title: "Save the common points and the settings as a file (Ctrl+S)" }), menu("Examples", [["Site grid", openExample]])),
    h("div", { class: "group" }, undo, redo),
    h("div", { class: "group" }, exportCsv, print),
    file, listFile);

  const message = () => h("small", { class: "cell-error" });
  const rows = h("tbody");
  const system = (i) => h("th", { colspan: 2, scope: "colgroup", class: "system" },
    h("input", { type: "text", "data-path": `systems.${i}`, maxlength: 40, placeholder: NAMES[i], "aria-label": `Name of the ${["first", "second"][i]} grid`, title: "Type the name of the grid", autocomplete: "off", spellcheck: "false" }), message());
  const heading = (text, kind, c, room) => h("th", { scope: "col", class: kind, "data-room": room, "data-pick": "col", "data-pick-col": c }, text);
  const sheet = h("table", { class: "sheet common" },
    h("colgroup", {}, ["index", "use", "id", "metres", "metres", "metres", "metres", "residual", "residual", "tail"].map((c) => h("col", { class: c }))),
    h("thead", {},
      h("tr", {}, h("th", { colspan: 3 }), system(0), system(1), h("th", { colspan: 2, class: "number" }, "Residual (mm)"), h("th")),
      h("tr", {}, h("th", { class: "index", "data-pick": "all", title: "Select all (Ctrl+A)" }), h("th", { class: "use" }, "Use"),
        heading("Point", null, 0, "STN12"), ...["E (m)", "N (m)", "E (m)", "N (m)", "dE", "dN"].map((t, i) => heading(t, "number", i + 1, i < 4 ? "463192.818" : "−123.4")), h("th"))),
    rows);
  const setting = (label, element, unit, attributes = {}) => {
    const id = `set-${element.dataset.path ?? element.name}`;
    element.id = id;
    return h("div", { class: "setting", ...attributes }, h("label", { for: id }, label), element, unit ? h("span", { class: "unit" }, unit) : null, message());
  };
  const choice = (path, options) => h("select", { "data-path": path }, options.map(([value, text]) => h("option", { value }, text)));
  const typed = (path, kind) => h("input", { "data-path": path, type: "text", inputmode: "decimal", maxlength: 16, class: kind, autocomplete: "off" });
  const factor = setting("Factor", typed("scale", "factor"), null, { title: "Distance in the second grid ÷ distance in the first grid" });
  const common = h("div", { class: "common-pane" },
    h("div", { class: "entry-head" }, h("h2", {}, "Common points"), h("p", {}, "Known in both grids")),
    h("div", { class: "sheet-scroll" }, sheet),
    h("div", { class: "settings" },
      setting("Scale", choice("mode", [["computed", "Computed"], ["one", "Fixed at 1"], ["entered", "Entered"]])), factor,
      setting("Flag residuals over", typed("tolerance"), "mm")));

  const directions = h("div", { class: "segments direction", role: "radiogroup", "aria-label": "Direction" },
    ["a_to_b", "b_to_a"].map((value) => h("label", {}, h("input", { type: "radio", name: "direction", value }), h("span", {}))));
  const listName = h("p", { class: "list-name" });
  const clearList = button("Clear", () => replace({ ...states.value, list: null }, "The list is empty. Undo brings it back."), { title: "Remove all the points to convert" });
  const picker = (key, label) => {
    const select = h("select", { name: key });
    select.addEventListener("change", () => replace({ ...states.value, list: { ...states.value.list, [key]: Number(select.value) } }));
    return [select, setting(label, select)];
  };
  const [pickId, idSetting] = picker("id", "Point");
  const [pickE, eSetting] = picker("e", "E");
  const [pickN, nSetting] = picker("n", "N");
  const order = h("select", { name: "order" }, ORDERS.map(([text], i) => h("option", { value: i }, `${text}, …`)), h("option", { value: "", hidden: true }, "Other"));
  order.addEventListener("change", () => {
    const [, id, e, n] = ORDERS[order.value];
    replace({ ...states.value, list: { ...states.value.list, id, e, n } });
  });
  const firstRow = h("input", { type: "text", name: "first", inputmode: "numeric", maxlength: 6, autocomplete: "off" });
  firstRow.addEventListener("change", () => {
    const { list } = states.value;
    const row = Number(firstRow.value);
    if (Number.isInteger(row) && row >= 1 && row <= list.rows.length) replace({ ...states.value, list: { ...list, first: row - 1 } });
    else firstRow.value = list.first + 1;
  });
  const columns = h("div", { class: "settings columns" }, h("h2", {}, "Columns"), setting("Order", order), idSetting, eSetting, nSetting, setting("First point in row", firstRow));
  const wrongWay = h("p", { class: "wrong-way", role: "status" });
  const source = h("div", { class: "source", tabindex: "-1" });
  const adding = ["id", "e", "n"].map((key) => h("input", { type: "text", "data-add": key, maxlength: 60, autocomplete: "off", spellcheck: "false",
    inputmode: key === "id" ? "text" : "decimal", placeholder: { id: "Point", e: "Easting", n: "Northing" }[key], "aria-label": `${{ id: "Name", e: "Easting", n: "Northing" }[key]} of a point to add` }));
  const adder = h("div", { class: "add-point" }, adding, button("Add point", add));
  const points = h("div", { class: "points-pane" },
    h("div", { class: "entry-head" }, h("h2", {}, "Points to convert"), listName,
      h("div", { class: "row" }, clearList, button("Paste", pasteList, { title: "Paste points from a spreadsheet (Ctrl+V)" }), button("Open CSV", () => listFile.click(), { class: "primary" }))),
    h("div", { class: "direction-bar" }, directions), wrongWay, columns, source, adder,
    h("div", { class: "settings" }, h("h2", {}, "Export"),
      setting("New coordinates", choice("output", [["add", "In new columns"], ["replace", "In place of the old ones"]])),
      setting("Decimals", choice("decimals", ["0", "1", "2", "3", "4", "5"].map((d) => [d, d])))));

  const entry = h("section", { class: "entry wide", "aria-label": "Points" }, common, splitter({ key: "common", label: "Size of the common points", pane: common, above: true }), points);
  const sides = sideChoice((chosen) => {
    side = chosen;
    keepLayout({ ...loadLayout(), gridSide: side });
    drawing.reset();
    draw();
  });
  const drawing = planPane({ logo: asset("img/engtec-logo-navy.svg"), select: (row) => select(`common.${row}.id`, true), art: ART, extra: sides.element });
  const pane = resultsPane({ tool, select, examples: () => [button("Example: site grid", openExample)] });
  const right = h("div", { class: "right" }, drawing.element, splitter({ key: "results", label: "Size of the results", pane: pane.element }), pane.element);
  const work = h("div", { class: "work", "data-view": "entry" }, entry, splitter({ key: "grid-entry", label: "Size of the tables", pane: entry, across: true }), right);
  const views = h("div", { class: "views", role: "group", "aria-label": "Part of the screen" },
    [["entry", "Data"], ["plan", "Plan"], ["results", "Results"]].map(([id, text]) => button(text, (event) => {
      work.dataset.view = id;
      for (const b of views.children) b.setAttribute("aria-pressed", b === event.currentTarget);
    }, { "aria-pressed": id === "entry" })));
  const printed = h("div", { id: "report" });
  container.append(toolbar, work, views, printed);

  function buildRows(total) {
    rows.replaceChildren(...Array.from({ length: total }, (_, i) => {
      const use = h("input", { type: "checkbox", "data-use": i, "aria-label": `Use point ${i + 1}`, title: "Use this point for the transformation" });
      return h("tr", { "data-row": i },
        h("td", { class: "index", "data-pick": "row", "data-pick-row": i }, String(i + 1)),
        h("td", { class: "use" }, use),
        Object.keys(FIELDS).map((column, c) => h("td", { "data-r": i, "data-c": c },
          h("input", { type: "text", "data-path": `common.${i}.${column}`, inputmode: c ? "decimal" : "text", maxlength: 60, "aria-label": `${FIELDS[column]} of point ${i + 1}${c ? `, ${["first", "second"][c > 2 ? 1 : 0]} grid` : ""}`, autocomplete: "off", spellcheck: "false", class: c ? "number" : null }), message())),
        [5, 6].map((c) => h("td", { class: "turn number", "data-r": i, "data-c": c, tabindex: "-1" })),
        h("td", { class: "tail" }, button("×", () => removeAt(i), { class: "remove", tabindex: "-1", "aria-label": `Remove point ${i + 1}`, title: "Remove this point (Ctrl+Delete)" })));
    }));
  }

  // ---------------------------------------------------------------- Showing the state

  /** Recalculates and shows everything. `keep` leaves the cell that is being typed in alone. */
  function changed({ keep = false, stored = true, whole = false } = {}) {
    const state = states.value;
    if (stored && !store.keep(state) && !changed.warned) {
      changed.warned = true;
      say("This browser cannot keep all of your points. Export them before you close the page.");
    }
    outcome = evaluate(state, fitGrid);
    for (const p of outcome.problems) p.place = p.path ? place(p.path) : "";
    converted = outcome.status === "done" && state.list ? convertPoints(outcome.file, coordinates(state.list)) : null;
    view = outcome.status === "done" ? results(outcome, state) : null;
    if (view) view.tabs.push(convertedTab(state, converted));
    if (whole) drawing.reset();
    draw();
    pane.show({ ...outcome, view });
    showCells(keep);
    showList();
    undo.disabled = !states.canUndo;
    redo.disabled = !states.canRedo;
    print.disabled = !view;
    exportCsv.disabled = !converted;
  }

  function draw() {
    plan = model(states.value, outcome, converted, side);
    sides.update(states.value, side);
    drawing.update(plan);
  }

  /** The residual of a row in the table, as text. */
  function residual(row, column) {
    const point = view && outcome.result.common_points[outcome.rows.indexOf(row)];
    return point ? mm(column === "de" ? point.residual_e_mm : point.residual_n_mm) : "";
  }

  function showCells(keep) {
    const state = states.value;
    if (rows.children.length !== state.common.length) buildRows(state.common.length);
    factor.hidden = state.mode !== "entered";
    const problems = new Map(outcome.problems.filter((p) => p.path).map((p) => [p.path, p]));
    for (const input of container.querySelectorAll("[data-path]")) {
      const { path } = input.dataset;
      const text = get(state, path);
      const typing = keep && input === document.activeElement;
      if (!typing && input.value !== text) input.value = text;
      if (input === name) continue;
      const problem = problems.get(path);
      const old = input.getAttribute("aria-invalid") === "true";
      const bad = Boolean(problem) && !problem.missing && (path !== editing || old);
      input.toggleAttribute("data-missing", Boolean(problem?.missing));
      if (bad) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
      input.closest("td, th, .setting").querySelector(".cell-error").textContent = bad ? problem.message : "";
      input.title = bad ? problem.message : path.startsWith("systems") ? "Type the name of the grid" : "";
    }
    [...rows.children].forEach((row, i) => {
      const { use } = state.common[i];
      const point = view && outcome.result.common_points[outcome.rows.indexOf(i)];
      row.querySelector("[data-use]").checked = use;
      row.classList.toggle("unused", !use);
      row.classList.toggle("over", Boolean(point && use && !point.within_tolerance));
      row.classList.toggle("worst", Boolean(point && !view.pass && view.pass !== null && outcome.result.largest.index === outcome.rows.indexOf(i)));
      const [e, n] = row.querySelectorAll(".turn");
      [e.textContent, n.textContent] = [residual(i, "de"), residual(i, "dn")];
      row.querySelector("input[data-path]").placeholder = isBlank(state) && i < 2 ? `Point ${i + 1}` : "";
    });
    const names = [systemName(state, 0), systemName(state, 1)];
    directions.querySelectorAll("label").forEach((label, i) => {
      const [from, to] = i ? [...names].reverse() : names;
      label.firstChild.checked = state.direction === label.firstChild.value;
      label.lastChild.textContent = `${from} → ${to}`;
      label.title = `Convert from ${from} to ${to}`;
    });
  }

  let shownList; // The list that is on the screen, because it can be long.
  function showList() {
    const state = states.value;
    const { list } = state;
    const [from, to] = route(state);
    const known = outcome.result?.common_points;
    const [here, there] = state.direction === "a_to_b" ? ["a", "b"] : ["b", "a"];
    const other = Boolean(list && known) && isInOtherGrid(list, known.map((p) => p[here]), known.map((p) => p[there]));
    wrongWay.hidden = !other;
    wrongWay.replaceChildren(...(other ? [`These points look like ${to} coordinates. `, button(`Convert ${to} → ${from}`, turn, { class: "link" })] : []));
    if (list === shownList) return;
    shownList = list;
    clearList.hidden = columns.hidden = !list;
    if (!list) {
      listName.textContent = "";
      source.replaceChildren(h("p", { class: "drop-hint" }, "Open or drop a CSV file, or paste from a spreadsheet. Extra columns stay in the export."));
      return;
    }
    const total = count(list);
    listName.textContent = `${grouped(total)} ${total === 1 ? "point" : "points"}${list.name ? `, ${list.name}` : ""}`;
    listName.title = listName.textContent;
    const headings = titles(list);
    const options = () => headings.map((t, i) => h("option", { value: i }, hasTitles(list) ? t : `Column ${i + 1}`));
    pickId.replaceChildren(h("option", { value: -1 }, "None"), ...options());
    pickE.replaceChildren(...options());
    pickN.replaceChildren(...options());
    [pickId.value, pickE.value, pickN.value] = [list.id, list.e, list.n];
    const at = ORDERS.findIndex(([, id, e, n]) => id === list.id && e === list.e && n === list.n);
    order.value = at < 0 ? "" : at;
    firstRow.value = list.first + 1;
    const used = { [list.id]: "used", [list.e]: "number used", [list.n]: "number used" };
    const table = longTable({
      title: "Points to convert", total,
      columns: headings.map((t, i) => [t, used[i] ?? "text"]),
      row: (i) => list.rows[list.first + i],
    });
    source.replaceChildren(dataTable({ ...table, remove: removeFromList }, () => {}),
      ...(total > table.rows.length ? [h("p", { class: "table-note" }, `The first ${table.rows.length} of ${grouped(total)} points.`)] : []));
    source.scrollTop = 0;
  }

  /** Where a cell is, in words. */
  function place(path) {
    const [group, index, column] = path.split(".");
    const state = states.value;
    if (group === "common") {
      const point = state.common[index].id.trim() || `point ${Number(index) + 1}`;
      if (column === "id") return `Name of point ${Number(index) + 1}`;
      return `${FIELDS[column]} of ${point}, ${systemName(state, column.endsWith("a") ? 0 : 1)}`;
    }
    return { systems: "Name of the second grid", scale: "Scale factor", tolerance: "Limit for the residuals" }[group];
  }

  /** Marks the cell and its row. With `focus`, the cursor goes there too. */
  function select(path, focus) {
    const input = container.querySelector(`[data-path="${path}"]`);
    if (!input) return;
    if (focus) {
      if (matchMedia("(max-width: 60rem)").matches) views.firstElementChild.click();
      focusCell(input);
    } else {
      input.scrollIntoView({ block: "nearest" });
      highlight(Number(path.split(".")[1]));
    }
  }
  function highlight(row) {
    for (const tr of rows.children) tr.classList.toggle("active", Number(tr.dataset.row) === row);
    drawing.highlight(row);
  }

  // ---------------------------------------------------------------- Changing the state

  function replace(state, text) {
    states.change(state);
    states.settle();
    changed({ whole: true });
    if (text) say(text);
  }
  const turn = () => replace({ ...states.value, direction: states.value.direction === "a_to_b" ? "b_to_a" : "a_to_b" });
  function addAfter(row) {
    replace(insertRow(states.value, row));
    focusCell(rows.querySelector(`[data-path="common.${row + 1}.id"]`));
  }
  function removeAt(row) {
    const next = removeRow(states.value, row);
    replace(next);
    focusCell(rows.querySelector(`[data-path="common.${Math.min(row, next.common.length - 1)}.id"]`));
  }
  function newTransformation() {
    if (isBlank(states.value)) replace(blank());
    else replace(blank(), "New transformation. Undo brings the last one back.");
    focusCell(rows.querySelector("input[data-path]"));
  }
  function save() {
    leave();
    const { file: data, problems } = toFile(states.value);
    if (problems.length > 0) return say("Correct the marked cells before you save the file.");
    download(`${fileName(data.name, "grid-transformation")}.json`, "application/json", `${JSON.stringify(data, null, 2)}\n`);
    return say("The transformation file is in your downloads folder.");
  }
  function exportPoints() {
    leave();
    if (!converted) return;
    const state = states.value;
    const [, to] = route(state);
    const text = exportList(state.list, converted, to, { decimals: Number(state.decimals), output: state.output });
    const base = state.list.name?.replace(/\.[^.]*$/, "") || state.name;
    download(`${fileName(base, "points")}-${fileName(to, "converted")}.csv`, "text/csv;charset=utf-8", text);
  }

  /** Where the list should be, so that its columns can be found. */
  function near() {
    const [e, n] = states.value.direction === "a_to_b" ? ["ea", "na"] : ["eb", "nb"];
    const row = states.value.common.map((r) => ({ e: Number(r[e]), n: Number(r[n]) })).find((p) => p.e && p.n);
    return row ?? null;
  }
  function openList(text, title) {
    const list = readList(text, title, near());
    if (!list) return say(`${title ?? "The text"} has no coordinates that can be read.`);
    replace({ ...states.value, list }, `${grouped(count(list))} ${count(list) === 1 ? "point" : "points"} from ${title ?? "the clipboard"}.`);
    if (view) pane.open("converted");
    return undefined;
  }
  /** Opens a transformation. The points to convert stay, so that it can be used for them. */
  function openTransformation(text, title) {
    let data = null;
    try {
      data = JSON.parse(text);
    } catch { /* The next test says so. */ }
    const problem = data ? (fitGrid(data).errors ?? []).find((e) => e.kind === "file") : { message: "It is not a transformation file." };
    if (problem) return say(`${title} was not opened. ${problem.message}`);
    return replace({ ...fromFile(data), list: states.value.list }, `${title} is open.`);
  }
  async function openFile(chosen) {
    const text = decode(await chosen.arrayBuffer());
    if (/^\ufeff?\s*[{[]/.test(text)) openTransformation(text, chosen.name);
    else openList(text, chosen.name);
  }
  async function openExample() {
    try {
      const [json, csv] = await Promise.all(["site-grid.json", "site-points.csv"].map(async (f) => {
        const response = await fetch(asset(`examples/grid/${f}`));
        if (!response.ok) throw new Error(response.status);
        return response.text();
      }));
      replace({ ...fromFile(JSON.parse(json)), list: readList(csv, "site-points.csv") });
    } catch {
      say("The example did not load. Check your connection.");
    }
  }
  function add() {
    const [id, e, n] = adding.map((i) => i.value.trim());
    const wrong = adding.slice(1).find((i) => !i.value.trim() || tidy("common.0.ea", i.value) === "" || !Number.isFinite(Number(tidy("common.0.ea", i.value))));
    if (wrong) {
      say(`Enter the ${wrong.placeholder} as a number in metres.`);
      return focusCell(wrong);
    }
    replace({ ...states.value, list: addPoint(states.value.list, { id, e: tidy("common.0.ea", e), n: tidy("common.0.na", n) }) });
    for (const input of adding) input.value = "";
    source.scrollTop = source.scrollHeight;
    return focusCell(adding[0]);
  }
  function removeFromList(row) {
    const list = removePoint(states.value.list, row);
    replace({ ...states.value, list }, "The point is removed. Undo brings it back.");
    source.querySelector(`[data-r="${Math.min(row, count(list) - 1)}"][data-c="0"]`)?.focus();
  }
  async function pasteList() {
    try {
      openList(await navigator.clipboard.readText(), null);
    } catch {
      source.focus();
      say("Press Ctrl+V to paste the points.");
    }
  }
  /** Puts the cell that was typed in into its usual form. */
  function leave() {
    if (!editing) return;
    const path = editing;
    editing = null;
    const text = get(states.value, path);
    const next = tidy(path, text);
    if (next !== text) states.replace(set(states.value, path, next));
    states.settle();
    changed();
  }

  container.addEventListener("input", (event) => {
    const { path } = event.target.dataset;
    if (!path) return;
    if (event.target.matches("select")) return replace(set(states.value, path, event.target.value));
    editing = path;
    states.change(set(states.value, path, event.target.value), path);
    return changed({ keep: true });
  });
  container.addEventListener("focusout", (event) => { if (event.target.dataset?.path) leave(); });
  container.addEventListener("focusin", (event) => {
    const row = event.target.closest("[data-row]");
    if (row && rows.contains(row)) highlight(Number(row.dataset.row));
  });
  // The first click on the name of a grid selects it, so that typing replaces it.
  sheet.addEventListener("mousedown", (event) => {
    if (!event.target.matches(".system input") || event.target === document.activeElement) return;
    event.preventDefault();
    focusCell(event.target);
  });
  rows.addEventListener("change", (event) => {
    const { use } = event.target.dataset;
    if (use === undefined) return;
    states.change(set(states.value, `common.${use}.use`, event.target.checked));
    states.settle();
    changed();
  });
  directions.addEventListener("change", (event) => replace({ ...states.value, direction: event.target.value }));
  adder.addEventListener("keydown", (event) => {
    if (event.key !== "Enter" || !event.target.matches("input")) return;
    event.preventDefault();
    const next = adding[adding.indexOf(event.target) + 1];
    if (next && !next.value) next.focus();
    else add();
  });
  container.addEventListener("dragover", (event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); });
  container.addEventListener("drop", async (event) => {
    const { files } = event.dataTransfer;
    if (files.length === 0) return;
    event.preventDefault();
    for (const dropped of files) await openFile(dropped);
  });

  const rowsOf = (total) => `${total} ${total === 1 ? "row" : "rows"}`;
  spreadsheet(sheet, {
    commit: leave, insert: addAfter, remove: removeAt,
    copy(range) {
      say(`Copied ${rowsOf(range.bottom - range.top + 1)}.`);
      return copyBlock(states.value, range, residual);
    },
    clear(range) {
      const next = clearBlock(states.value, range);
      if (next === states.value) return;
      states.change(next);
      states.settle();
      changed();
    },
    paste(text, at, single) {
      leave();
      const pasted = pasteBlock(states.value, at, text, single);
      if (!pasted) return false;
      replace(pasted.state, `Pasted ${rowsOf(pasted.rows)}.`);
      return true;
    },
  });
  // A paste that is not for a cell is a list of points.
  document.addEventListener("paste", (event) => {
    if (event.defaultPrevented || document.querySelector("dialog[open]")) return;
    const text = event.clipboardData.getData("text/plain");
    const { target } = event;
    if (target.matches?.("input, select") && !(target.dataset.add && /[\t\n]/.test(text.trim()))) return;
    event.preventDefault();
    if (text.trim()) openList(text, null);
  });
  document.addEventListener("keydown", (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey || document.querySelector("dialog[open]")) return;
    const key = event.key.toLowerCase();
    const action = key === "z" ? (event.shiftKey ? redo : undo) : key === "y" ? redo : key === "s" ? { click: save } : null;
    if (!action) return;
    event.preventDefault();
    editing = null;
    action.click();
    if (action === undo || action === redo) document.activeElement?.select?.();
  });
  store.onOtherWindow((state) => {
    editing = null;
    states.change(state);
    changed({ stored: false });
  });
  addEventListener("beforeprint", () => {
    printed.replaceChildren(...(view ? report({ state: states.value, outcome, view, plan, converted, logo: asset("img/engtec-logo-navy.svg") }) : []));
  });

  reportData(() => {
    const state = states.value;
    const { file: data, problems } = toFile(state);
    const { list } = state;
    // The form of the list, but not its rows.
    const facts = list ? [["Points to convert", `${count(list)}, columns ${list.id + 1}, ${list.e + 1}, ${list.n + 1} of ${columnCount(list)}, first in row ${list.first + 1}, separator ${JSON.stringify(list.delimiter)}, ${state.output === "add" ? "new columns" : "in place"}, ${state.decimals} decimals`]] : [];
    return { file: data, facts, unread: problems.filter((p) => !p.missing).map((p) => [p.path, get(state, p.path)]) };
  });

  // ---------------------------------------------------------------- Start

  try {
    await ready();
  } catch (error) {
    record(error);
    container.replaceChildren(h("div", { class: "invite broken" },
      h("h2", {}, "The calculator did not load"), h("p", {}, "Check your connection. Then load this page again.")));
    return;
  }
  changed({ stored: false, whole: true });
  if (new URLSearchParams(location.search).get("example")) {
    window.history.replaceState(null, "", location.pathname);
    await openExample();
  } else if (matchMedia("(min-width: 60rem)").matches) {
    focusCell(rows.querySelector("input[data-path]"));
  }
}
