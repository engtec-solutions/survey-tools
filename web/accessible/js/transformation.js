// The pages of the grid transformation. The transformation is the one that the full version keeps,
// with the same cells: see js/transformation/state.js.

import { convertPoints, fitGrid } from "../../js/calculator.js";
import { download, fileName, grouped, h } from "../../js/dom.js";
import { METHOD } from "../../js/tools/grid-transformation.js";
import {
  addPoint, convertedRow, coordinates, count, decode, hasTitles, isInOtherGrid, readList, removePoint, titles, unread,
} from "../../js/transformation/list.js";
import { ART, model } from "../../js/transformation/plan.js";
import { describe, exportFile, results, route } from "../../js/transformation/results.js";
import {
  blank, evaluate, fromFile, get, isBlank, isBlankRow, NAMES, near, pasteBlock, place, readFile, removeRow, set, systemName, tidy, toFile,
} from "../../js/transformation/state.js";
import { keep, load, onOtherWindow } from "../../js/transformation/store.js";
import { asset } from "../../js/versions.js";
import { fileForm, fileParts, methodParts, openExample, signs, tasks } from "./common.js";
import { actions, button, card, checkbox, details, field, form, link, list, next, radios, select, summary, table, tag } from "./parts.js";
import { resultParts, resultsTitle, todoParts } from "./results.js";

const HOME = "#/";
const LIST_FILES = ".csv,.txt,.tsv,.asc,.xyz,.pts,text/csv,text/plain";
const PART = 20; // The points on one page of a long list.
const plural = (n, word = "point") => `${grouped(n)} ${n === 1 ? word : `${word}s`}`;

export async function mount(entry, site) {
  let state = load() ?? blank();
  let warned = false;
  const back = [HOME, `Back to ${entry.title}`];
  const toPoints = ["#/points", "Back to the points to convert"];
  const method = methodParts(METHOD);

  const outcome = () => evaluate(state, fitGrid);
  const convert = (done) => (done.status === "done" && state.list ? convertPoints(done.file, coordinates(state.list)) : null);

  function change(value) {
    state = value;
    if (keep(state) || warned) return;
    warned = true;
    site.say("This browser cannot keep all of your points. Save them as a file before you close the page.");
  }
  const type = (path) => (value) => change(set(state, path, value));
  /** A change that can be undone. */
  function replace(value, address, text) {
    const old = state;
    change(value);
    site.go(address, text, ["Undo", () => {
      change(old);
      site.go(address, "The last change is undone.");
    }]);
  }

  // ---------------------------------------------------------------- Cells

  /** The page and the box of a cell. */
  function address(path) {
    const [group, index, column] = (path ?? "").split(".");
    if (group === "common") return `#/common/${index}/${column}`;
    return { systems: "#/grids/b", scale: "#/settings/scale", tolerance: "#/settings/tolerance" }[group] ?? "#/common";
  }

  /** The errors of the fields of one page. `cells` is a list of [field, path, words for no value]. */
  function check(cells) {
    for (const [f, path] of cells) if (f) change(set(state, path, tidy(path, get(state, path))));
    const { problems } = outcome();
    return cells.flatMap(([f, path, words]) => {
      const problem = problems.find((p) => p.path === path);
      if (!problem && (get(state, path).trim() || !words)) return [];
      return [{ field: f, message: problem?.message ?? words }];
    });
  }

  // ---------------------------------------------------------------- Pages

  function home() {
    const done = outcome();
    const used = state.common.filter((r) => !isBlankRow(r)).length;
    const wrong = (test) => done.problems.some((p) => !p.missing && test(p.path ?? "common"));
    const bad = tag("Has an error", "fail");
    const view = done.status === "done" ? results(done, state) : null;
    const [from, to] = route(state);
    return {
      title: entry.title, back: [asset("accessible/"), "Back to all survey tools"],
      body: [
        h("p", { class: "lead" }, entry.summary),
        h("h2", {}, "Your transformation"),
        tasks([
          ["Names of the grids", "#/grids", `${systemName(state, 0)}, ${systemName(state, 1)}`, wrong((p) => p.startsWith("systems")) ? bad : state.systems.every((s, i) => s === NAMES[i]) ? "Usual names" : "Changed"],
          ["Common points", "#/common", used > 0 ? plural(used) : "Points that you know in both grids", wrong((p) => p.startsWith("common")) ? bad : used === 0 ? tag("Not started", "todo") : done.problems.some((p) => p.missing && (p.path ?? "common").startsWith("common")) ? tag("Incomplete", "todo") : "Completed"],
          ["Scale and limit", "#/settings", null, wrong((p) => /^(scale|tolerance)/.test(p)) ? bad : state.mode === "computed" && state.tolerance === "10" ? "Usual values" : state.mode === "entered" && !state.scale.trim() ? tag("Incomplete", "todo") : "Changed"],
          ["Transformation", "#/results", "Rotation, scale, shifts and residuals", view ? tag(...{ true: ["Pass", "pass"], false: ["Fail", "fail"], null: ["No check", "todo"] }[view.pass]) : tag("Not ready", "todo")],
          ["Points to convert", "#/points", state.list ? `${plural(count(state.list))}${state.list.name ? `, ${state.list.name}` : ""}` : "From a CSV file, or typed", state.list ? "Completed" : tag("Not started", "todo")],
          ["Converted points", "#/converted", `${from} to ${to}`, view && state.list ? "Ready" : tag("Not ready", "todo")],
        ]),
        h("h2", {}, "More"),
        list([link("Open, save or start again", "#/files"), link("Method", "#/method")]),
      ],
    };
  }

  function gridsPage(key) {
    const make = (id, label, path, hint = null) => field({ id, label, hint, value: get(state, path), input: type(path) });
    const fields = { name: make("name", "Name of the transformation (optional)", "name"), a: make("a", "Name of the first grid", "systems.0", `Usually ${NAMES[0]}.`), b: make("b", "Name of the second grid", "systems.1", `Usually ${NAMES[1]}.`) };
    return {
      title: "Names of the grids", back, focus: fields[key],
      body: [form({
        fields: Object.values(fields),
        check: () => {
          // The names are also compared while there are no points yet.
          if (systemName(state, 0) === systemName(state, 1)) return [{ field: fields.b, message: "The two grids must have different names." }];
          return check([[fields.b, "systems.1", null]]);
        },
        submits: [["Save and continue", () => site.go("#/common")]],
      })],
    };
  }

  const nameOf = (i) => state.common[i].id.trim() || `Point ${i + 1}`;
  const free = () => state.common.findLastIndex((r) => !isBlankRow(r)) + 1;

  function commonPage(index, column) {
    if (index !== undefined) return pointPage(Number(index), column);
    const done = outcome();
    const rows = state.common.map((_, i) => i).filter((i) => !isBlankRow(state.common[i]));
    const text = field({ id: "paste", kind: "area", label: "Common points", hint: "Copy five columns from the spreadsheet: the name, and the Easting and the Northing in each grid." });
    const pasted = () => pasteBlock(state, { r: free(), c: 0 }, text.input.value);
    const paste = form({
      fields: [text],
      check: () => (pasted() ? [] : [{ field: text, message: "Paste at least one row with five columns." }]),
      submits: [["Paste the common points", () => { const { state: value, rows: n } = pasted(); replace(value, "#/common", `${plural(n, "row")} ${n === 1 ? "is" : "are"} pasted.`); }]],
    });
    const general = done.problems.filter((p) => !p.path && !p.missing);
    const position = (row, e, n) => (row[e].trim() || row[n].trim() ? `${row[e].trim() || "Not entered"} E, ${row[n].trim() || "not entered"} N` : "Not entered");
    return {
      title: "Common points", back,
      body: [
        h("p", {}, "Enter at least two points that you know in both grids. A third point shows a mistake."),
        general.map((p) => h("p", { class: "inset" }, p.message)),
        rows.map((i) => {
          const row = state.common[i];
          const problem = done.problems.find((p) => p.path?.startsWith(`common.${i}.`) && !p.missing);
          const point = done.result?.common_points[done.rows.indexOf(i)];
          return card({
            title: nameOf(i), id: `point-${i}`, tag: problem ? tag("Error", "fail") : point && row.use && !point.within_tolerance ? tag("Flagged", "fail") : row.use ? null : tag("Not used", "todo"),
            rows: [[systemName(state, 0), position(row, "ea", "na")], [systemName(state, 1), position(row, "eb", "nb")], ...(problem ? [["Error", problem.message]] : [])],
            links: [link("Change", `#/common/${i}`, { hidden: nameOf(i), class: "button second" }), button("Remove", () => replace(removeRow(state, i), "#/common", `${nameOf(i)} is removed.`), { hidden: nameOf(i) })],
          });
        }),
        h("div", { class: "buttons" }, h("a", { class: "button second", href: `#/common/${free()}` }, "Add a common point"), next("See the transformation", "#/results")),
        { ...paste, element: details("Paste common points from a spreadsheet", paste.element) },
      ],
    };
  }

  function pointPage(i, column) {
    if (!Number.isInteger(i) || i < 0 || i > free()) return null;
    const row = state.common[i];
    const path = (c) => `common.${i}.${c}`;
    const systems = [systemName(state, 0), systemName(state, 1)];
    const make = (c, label) => [c, field({ id: c, label, kind: c === "id" ? "text" : "number", size: "medium", value: row[c], input: type(path(c)) })];
    const names = [["id", "Name"], ["ea", `Easting in ${systems[0]}`], ["na", `Northing in ${systems[0]}`], ["eb", `Easting in ${systems[1]}`], ["nb", `Northing in ${systems[1]}`]];
    const fields = Object.fromEntries(names.map(([c, label]) => make(c, label)));
    const use = checkbox({ id: "use", label: "Use this point for the transformation", checked: row.use, input: type(path("use")) });
    const words = Object.fromEntries(names.map(([c, label]) => [c, c === "id" ? "Enter a name for the point." : `Enter the ${label}, in metres.`]));
    return {
      title: isBlankRow(row) ? "New common point" : `Common point ${nameOf(i)}`, back: ["#/common", "Back to the common points"], focus: fields[column],
      body: [h("p", {}, "All coordinates are in metres."), form({
        fields: [...Object.values(fields), use],
        after: [signs(names.slice(1).map(([c, label]) => [label, fields[c]]))],
        // A point that is not used can be unfinished.
        check: () => check(names.map(([c]) => [fields[c], path(c), use.input.checked ? words[c] : null])),
        submits: [["Save and continue", () => site.go("#/common")], ["Save and add another point", () => site.go(`#/common/${free()}`)]],
      })],
    };
  }

  function settingsPage(key) {
    const scale = field({ id: "scale", label: "Scale factor", hint: "A distance in the second grid divided by the same distance in the first grid.", kind: "number", size: "medium", value: state.scale, input: type("scale") });
    const mode = radios({
      id: "mode", legend: "Scale", value: state.mode, input: type("mode"),
      choices: [["computed", "Compute the scale", "From the common points."], ["one", "Keep the scale at 1", "The distances do not change."], ["entered", "Enter the scale", null, scale.element]],
    });
    const tolerance = field({ id: "tolerance", label: "Limit for the residuals (millimetres)", hint: "A point with a larger residual is flagged. Take the value from the job specification. The usual value is 10.", kind: "number", size: "short", value: state.tolerance, input: type("tolerance") });
    const range = (path, low, high, words) => { // Without points there is no calculation yet.
      const value = Number(state[path]);
      return isBlank(state) && state[path].trim() && !(value >= low && value <= high) ? words : null;
    };
    const page = form({
      fields: [mode, tolerance],
      inside: [scale],
      check: () => {
        if (!state.tolerance.trim()) { type("tolerance")("10"); tolerance.input.value = "10"; }
        const errors = check([...(state.mode === "entered" ? [[scale, "scale", "Enter the scale factor."]] : []), [tolerance, "tolerance", null]])
          .map((e) => (e.field === scale && !state.scale.trim() ? { ...e, message: "Enter the scale factor." } : e));
        const early = [[scale, state.mode === "entered" && range("scale", 0.001, 1000, "The scale factor must be a number from 0.001 to 1000.")], [tolerance, range("tolerance", 0.1, 100000, "The limit must be a number from 0.1 to 100000.")]];
        return [...errors, ...early.filter(([, message]) => message).map(([f, message]) => ({ field: f, message }))];
      },
      submits: [["Save and continue", () => site.go(HOME)]],
    });
    return { title: "Scale and limit", back, focus: { scale, tolerance }[key], body: [page] };
  }

  function resultsPage() {
    const done = outcome();
    const view = done.status === "done" ? results(done, state) : null;
    const title = resultsTitle("Transformation", view);
    if (!view) {
      return { title, back, body: done.status === "blank" ? [h("p", {}, "Nothing is entered yet."), next("Enter the common points", "#/common")] : todoParts({ problems: done.problems, address, place: (path) => place(state, path) }) };
    }
    return {
      title, back,
      body: [
        h("p", { class: "job" }, `${state.name.trim() || "Transformation"}, ${view.title}`),
        resultParts({ view, address, plan: model(state, done, convert(done), "a"), art: ART, close: [details("Method", method)] }),
        h("h2", {}, "Next"),
        actions(() => next(state.list ? "See the converted points" : "Add points to convert", state.list ? "#/converted" : "#/points"), () => button("Print the results", () => window.print()), save),
      ],
    };
  }

  // ---------------------------------------------------------------- The points to convert

  /** Uses a new list, and says how many points it has. */
  const useList = (value, from) => replace({ ...state, list: value }, "#/points", `${plural(count(value))} from ${from}.`);

  function pointsPage() {
    const { list: points } = state;
    const done = outcome();
    const [from, to] = route(state);
    const known = done.result?.common_points;
    const [here, there] = state.direction === "a_to_b" ? ["a", "b"] : ["b", "a"];
    const other = Boolean(points && known) && isInOtherGrid(points, known.map((p) => p[here]), known.map((p) => p[there]));
    const turn = () => replace({ ...state, direction: state.direction === "a_to_b" ? "b_to_a" : "a_to_b" }, "#/points", `The points are now converted from ${to} to ${from}.`);
    const file = fileForm({
      label: "CSV file or text file", hint: "The program finds the columns. Every other column stays in the converted file.", accept: LIST_FILES, nothing: "Choose a file with points.",
      open: async (chosen) => {
        const value = readList(decode(await chosen.arrayBuffer()), chosen.name, near(state));
        return value ? { done: () => useList(value, chosen.name) } : { message: `${chosen.name} has no coordinates that can be read.` };
      },
    });
    const text = field({ id: "paste", kind: "area", label: "Points", hint: "Copy the columns from the spreadsheet." });
    const read = () => readList(text.input.value, null, near(state));
    const paste = form({ fields: [text], check: () => (read() ? [] : [{ field: text, message: "The text has no coordinates that can be read." }]), submits: [["Paste the points", () => useList(read(), "the spreadsheet")]] });
    const names = points && titles(points);
    return {
      title: "Points to convert", back,
      body: [
        other ? h("div", { class: "inset" }, h("p", {}, `These points look like ${to} coordinates.`), button(`Convert from ${to} to ${from}`, turn)) : null,
        summary([["Direction", h("span", {}, `${from} to ${to}. `, link("Change", "#/direction", { hidden: "the direction" }))],
          ...(points ? [
            ["Points", h("span", {}, `${plural(count(points))}${points.name ? `, ${points.name}` : ""}. `, link("See the list", "#/list"))],
            ["Columns", h("span", {}, `Point: ${points.id < 0 ? "none" : names[points.id]}. Easting: ${names[points.e]}. Northing: ${names[points.n]}. `, link("Change", "#/columns", { hidden: "the columns" }))],
          ] : [["Points", "None"]])]),
        points ? h("div", { class: "buttons" }, next("See the converted points", "#/converted"), button("Remove all the points", () => replace({ ...state, list: null }, "#/points", "All the points are removed."))) : null,
        h("h2", {}, points ? "Use another file" : "Open a file"), file,
        h("h2", {}, "Type a point"), h("p", {}, link("Add one point", "#/add")),
        { ...paste, element: details("Paste points from a spreadsheet", paste.element) },
      ],
    };
  }

  function directionPage() {
    let chosen = state.direction;
    const names = [systemName(state, 0), systemName(state, 1)];
    return { title: "Direction", back: toPoints, body: [form({
      fields: [radios({ id: "direction", legend: "How do you want to convert the points?", value: chosen, input: (value) => { chosen = value; }, choices: [["a_to_b", `From ${names[0]} to ${names[1]}`], ["b_to_a", `From ${names[1]} to ${names[0]}`]] })],
      submits: [["Save and continue", () => { change({ ...state, direction: chosen }); site.go("#/points"); }]],
    })] };
  }

  function columnsPage() {
    const { list: points } = state;
    if (!points) return pointsPage();
    const names = titles(points).map((t, i) => [i, hasTitles(points) ? t : `Column ${i + 1}`]);
    const id = select({ id: "id", label: "Column with the name of the point", value: points.id, choices: [[-1, "None"], ...names] });
    const e = select({ id: "e", label: "Column with the Easting", value: points.e, choices: names });
    const n = select({ id: "n", label: "Column with the Northing", value: points.n, choices: names });
    const first = field({ id: "first", label: "Row of the first point", hint: "The row above it has the titles. The first row of the file is row 1.", kind: "number", size: "short", value: String(points.first + 1) });
    const sample = points.rows.slice(points.first, points.first + 3);
    return { title: "Columns", back: toPoints, body: [
      form({
        fields: [id, e, n, first],
        check: () => {
          const row = Number(first.input.value);
          return [
            ...(e.input.value === n.input.value ? [{ field: e, message: "Choose different columns for the Easting and the Northing." }] : []),
            ...(Number.isInteger(row) && row >= 1 && row <= points.rows.length ? [] : [{ field: first, message: `Enter a row from 1 to ${points.rows.length}.` }]),
          ];
        },
        submits: [["Save and continue", () => {
          change({ ...state, list: { ...points, id: Number(id.input.value), e: Number(e.input.value), n: Number(n.input.value), first: Number(first.input.value) - 1 } });
          site.go("#/points");
        }]],
      }),
      h("h2", {}, "The first points of the file"),
      table({ title: "The first points of the file", columns: names.map(([, t]) => [t, "text"]), rows: sample.map((r) => ({ cells: names.map((_, i) => r[i] ?? "") })) }),
    ] };
  }

  function addPage() {
    const typed = { id: "", e: "", n: "" };
    const make = (key, label, kind) => field({ id: key, label, kind, size: "medium", input: (text) => { typed[key] = text; } });
    const fields = { id: make("id", "Name", "text"), e: make("e", "Easting", "number"), n: make("n", "Northing", "number") };
    const value = (key) => tidy("common.0.ea", typed[key]);
    const [from] = route(state);
    return { title: "Add one point", back: toPoints, body: [h("p", {}, `The coordinates are in ${from}, in metres.`), form({
      fields: Object.values(fields),
      after: [signs([["Easting", fields.e], ["Northing", fields.n]])],
      check: () => [["e", "Easting"], ["n", "Northing"]].flatMap(([key, name]) => (value(key) !== "" && Number.isFinite(Number(value(key))) ? [] : [{ field: fields[key], message: `Enter the ${name} as a number in metres.` }])),
      submits: [["Add the point", () => replace({ ...state, list: addPoint(state.list, { id: typed.id.trim(), e: value("e"), n: value("n") }) }, "#/points", `${typed.id.trim() || "The point"} is added.`)]],
    })] };
  }

  /** One part of a long list, and the links to the parts beside it. */
  function parts(name, number) {
    const total = count(state.list);
    const last = Math.max(1, Math.ceil(total / PART));
    const at = Math.min(last, Math.max(1, Number.parseInt(number ?? 1, 10) || 1));
    const start = (at - 1) * PART;
    const rows = Array.from({ length: Math.min(PART, total - start) }, (_, i) => start + i);
    const go = (to, text) => h("a", { class: "button second", href: `#/${name}/${to}` }, text);
    return {
      rows, at,
      words: last > 1 ? h("p", {}, `Points ${grouped(start + 1)} to ${grouped(start + rows.length)} of ${grouped(total)}.`) : null,
      links: last > 1 ? h("nav", { class: "buttons", "aria-label": "Parts of the list" }, at > 1 ? go(at - 1, "Previous page") : null, at < last ? go(at + 1, "Next page") : null) : null,
    };
  }
  const cellsOf = (i) => {
    const row = state.list.rows[state.list.first + i];
    return [row[state.list.id]?.trim() || `Point ${i + 1}`, row[state.list.e]?.trim() ?? "", row[state.list.n]?.trim() ?? ""];
  };

  function listPage(number) {
    if (!state.list) return pointsPage();
    const [from] = route(state);
    const { rows, words, links, at } = parts("list", number);
    return { title: "List of points", back: toPoints, body: [words, table({
      title: `Points in ${from}`, columns: [["Point", "text"], ["Easting", "number"], ["Northing", "number"], ["Action", "text"]],
      rows: rows.map((i) => { const cells = cellsOf(i); return { cells: [...cells, button("Remove", () => replace({ ...state, list: removePoint(state.list, i) }, `#/list/${at}`, `${cells[0]} is removed.`), { hidden: cells[0] })] }; }),
    }), links] };
  }

  function convertedPage(number) {
    const converted = convert(outcome());
    const [from, to] = route(state);
    if (!converted) {
      return { title: "Converted points: not ready", back, body: [
        ...(outcome().status === "done" ? [] : [h("p", {}, "The transformation is not ready."), h("p", {}, link("Enter the common points", "#/common"))]),
        ...(state.list ? [] : [h("p", {}, "There are no points to convert."), h("p", {}, link("Add points to convert", "#/points"))])] };
    }
    const { rows, words, links } = parts("converted", number);
    const none = unread(state.list);
    return { title: "Converted points", back, body: [
      h("p", {}, `${from} to ${to}. `, link("Change", "#/direction", { hidden: "the direction" })),
      none > 0 ? h("p", { class: "inset" }, `${plural(none)} without coordinates. ${none === 1 ? "Its row is" : "Their rows are"} kept in the CSV file.`) : null,
      words,
      table({
        title: `Converted points: ${to}`,
        columns: [["Point", "text"], [`${from} E`, "number"], [`${from} N`, "number"], [`${to} E`, "number new"], [`${to} N`, "number new"]],
        rows: rows.map((i) => ({ cells: [...cellsOf(i), ...convertedRow(state.list, converted, i, { decimals: Number(state.decimals), output: "add" }).slice(-2)] })),
      }),
      links,
      h("h2", {}, "Take the points away"),
      h("p", {}, `The CSV file has every point and every column. The new coordinates are ${state.output === "add" ? "in new columns" : "in place of the old ones"}, with ${plural(Number(state.decimals), "decimal")}. `, link("Change", "#/export", { hidden: "the CSV file" })),
      actions(
        (say) => button("Save the points as CSV", () => {
          const { name, text } = exportFile(state, converted);
          download(name, "text/csv;charset=utf-8", text);
          say("The CSV file is in your downloads folder.");
        }, { kind: "first" }),
        () => button("Print this page", () => window.print())),
    ] };
  }

  function exportPage() {
    let { output } = state;
    const mode = radios({ id: "output", legend: "New coordinates", value: output, input: (value) => { output = value; }, choices: [["add", "In new columns"], ["replace", "In place of the old ones"]] });
    const decimals = select({ id: "decimals", label: "Decimals", value: state.decimals, choices: ["0", "1", "2", "3", "4", "5"].map((d) => [d, d]) });
    return { title: "CSV file", back: ["#/converted", "Back to the converted points"], body: [form({
      fields: [mode, decimals],
      submits: [["Save and continue", () => { change({ ...state, output, decimals: decimals.input.value }); site.go("#/converted"); }]],
    })] };
  }

  // ---------------------------------------------------------------- Files

  function save(say) {
    return button("Save as a file", () => {
      const { file, problems } = toFile(state);
      if (problems.length > 0) return say("Correct the values with an error before you save the file.");
      download(`${fileName(file.name, "grid-transformation")}.json`, "application/json", `${JSON.stringify(file, null, 2)}\n`);
      return say("The transformation file is in your downloads folder.");
    });
  }
  const filesPage = () => ({
    title: "Open, save or start again", back,
    body: fileParts({
      label: "Transformation file", accept: ".json,application/json", nothing: "Choose a transformation file.", save,
      open: async (file) => {
        const { state: value, message } = readFile(await file.text(), fitGrid, state.list);
        return message ? { message: `${file.name} was not opened. ${message}` } : { done: () => replace(value, HOME, `${file.name} is open.`) };
      },
      examples: [["Example: site grid", async () => {
        const value = await example();
        if (value) replace(value, HOME, "The example is open.");
        else site.go("#/files", "The example did not load. Check your connection.");
      }]],
      fresh: ["Start a new transformation", () => replace(blank(), HOME, "New transformation. Undo brings the last one back.")],
    }),
  });
  async function example() {
    const [json, csv] = await Promise.all(["grid/site-grid.json", "grid/site-points.csv"].map(openExample));
    return json && csv ? { ...fromFile(JSON.parse(json)), list: readList(csv, "site-points.csv") } : null;
  }

  // ---------------------------------------------------------------- Start

  onOtherWindow((value) => {
    state = value;
    if (!document.activeElement?.matches("input, textarea, select")) site.render();
  });
  if (new URLSearchParams(location.search).get("example")) {
    history.replaceState(null, "", location.pathname + location.hash);
    const value = await example();
    if (value) change(value);
  }
  return {
    describe: () => describe(state),
    pages: {
      "": home, grids: gridsPage, common: commonPage, settings: settingsPage, results: resultsPage, points: pointsPage, direction: directionPage,
      columns: columnsPage, add: addPage, list: listPage, converted: convertedPage, export: exportPage, files: filesPage,
      method: () => ({ title: "Method", back, body: method }),
    },
  };
}
