// The screen of a traverse tool: observations on the left, the plan and the results on the right.
//
// The tools differ only in their settings and in how they present the result, so each one is a
// small module in tools/ that calls mountTraverse.

import { calculate, calculateText, ready } from "./calculator.js";
import * as csv from "./csv.js";
import { download, fileName, h } from "./dom.js";
import { focusCell, spreadsheet } from "./grid.js";
import { history } from "./history.js";
import { clearBlock, copyBlock, pasteBlock } from "./paste.js";
import { planPane } from "./plan.js";
import { fromEntry, fromResult } from "./plan-model.js";
import { report } from "./report.js";
import { resultsPane } from "./results-pane.js";
import { asset, dialog, menu, say } from "./shell.js";
import * as store from "./store.js";
import { TOOLS } from "./tools.js";
import {
  between, blank, COLUMNS, evaluate, fromFile, get, insertRow, isBlank, POINT_COLUMNS, POINTS, removeRow, set, tidy, toFile,
} from "./traverse.js";

const POINT_NAMES = { start: "Start", start_ref: "Start reference", end: "End", end_ref: "End reference" };
const EXAMPLES = [["link-traverse", "Link traverse"], ["loop-traverse", "Closed loop"]];

export async function mountTraverse(container, tool) {
  const other = TOOLS.find((t) => t.id === tool.other);
  const shown = tool.settings.map((s) => s.key);
  const states = history(store.load() ?? blank());
  let outcome = null; // What evaluate() gave for the present state.
  let view = null; // The results of the tool, when there are any.
  let plan = null;
  let editing = null; // The path of the cell that is being typed in.

  // ---------------------------------------------------------------- The parts of the screen

  const button = (text, action, attributes = {}) => {
    const b = h("button", { type: "button", ...attributes }, text);
    b.addEventListener("click", action);
    return b;
  };
  const examples = () => EXAMPLES.map(([file, title]) => button(`Example: ${title.toLowerCase()}`, () => openExample(file)));

  const name = h("input", { type: "text", id: "name", "data-path": "name", maxlength: 80, placeholder: "Untitled traverse", "aria-label": "Name of the traverse", autocomplete: "off" });
  const file = h("input", { type: "file", accept: ".json,application/json", hidden: true, "aria-label": "Traverse file" });
  const undo = button("Undo", () => { states.undo(); changed(); }, { title: "Undo (Ctrl+Z)" });
  const redo = button("Redo", () => { states.redo(); changed(); }, { title: "Redo (Ctrl+Y)" });
  const exportCsv = button("Export CSV", () =>
    download(`${fileName(outcome.file.name)}-${tool.id}.csv`, "text/csv;charset=utf-8", csv.toCsv(view.csv)));
  const print = button("Print report", () => window.print(), { title: "Print, or save as PDF" });
  const toolbar = h("div", { class: "toolbar", role: "toolbar", "aria-label": "Traverse" },
    name,
    h("div", { class: "group" }, button("New", newTraverse), button("Open", () => file.click()), button("Save", save, { title: "Save as a traverse file (Ctrl+S)" }),
      menu("Examples", EXAMPLES.map(([id, title]) => [title, () => openExample(id)]))),
    h("div", { class: "group" }, undo, redo),
    h("div", { class: "group" }, exportCsv, print),
    h("a", { class: "button switch-tool", href: asset(`${other.id}/`) }, `Open in ${other.title.replace(" traverse", "")}`),
    file);

  const kinds = h("div", { class: "segments", role: "radiogroup", "aria-label": "Type of traverse" },
    [["link", "Link"], ["loop", "Closed loop"]].map(([value, text]) =>
      h("label", {}, h("input", { type: "radio", name: "kind", value }), h("span", {}, text))));
  const control = h("table", { class: "sheet control" },
    h("thead", {}, h("tr", {}, ["Point", "Name", "Easting (m)", "Northing (m)"].map((t, i) =>
      h("th", { scope: "col", class: i > 1 ? "number" : null, "data-pick": i ? "col" : "all", "data-pick-col": i ? i - 1 : null }, t)))),
    h("tbody", {}, POINTS.map((p, r) => h("tr", { "data-point": p },
      h("th", { scope: "row", "data-pick": "row", "data-pick-row": r }, POINT_NAMES[p]),
      POINT_COLUMNS.map((column, c) => h("td", { "data-r": r, "data-c": c }, cell(`${p}.${column}`, column === "id" ? "text" : "decimal",
        `${POINT_NAMES[p]}, ${{ id: "name", e: "Easting", n: "Northing" }[column]}`)))))));

  const rows = h("tbody");
  const sheet = h("table", { class: "sheet observations" },
    h("thead", {}, h("tr", {},
      h("th", { scope: "col", class: "index", "data-pick": "all", title: "Select all (Ctrl+A)" }, ""),
      [["Station", null], ["From, to", "turn"], ["Observed angle", "number"], ["Dist. to next (m)", "number"]].map(([text, kind], c) =>
        h("th", { scope: "col", class: kind, "data-pick": "col", "data-pick-col": c }, text)), h("th", { scope: "col", class: "tail" }, ""))),
    rows);
  const settingInput = (s) => {
    const id = `set-${s.key}`;
    const path = `settings.${s.key}`;
    if (s.choices) return h("select", { id, "data-path": path }, s.choices.map((c) => h("option", { value: c }, c + s.unit)));
    return h("input", { id, "data-path": path, type: "text", inputmode: "decimal", maxlength: 12, class: s.wide ? "wide" : null, autocomplete: "off" });
  };
  const settings = [...Map.groupBy(tool.settings, (s) => s.group)].map(([title, list]) => h("div", { class: "settings" },
    h("h2", {}, title),
    list.map((s) => h("div", { class: s.bare ? "setting joined" : "setting", title: s.hint },
      h("label", { for: `set-${s.key}`, class: s.bare ? "hidden" : null }, s.label),
      s.before ? h("span", { class: "unit" }, s.before) : null,
      settingInput(s),
      s.after ? h("span", { class: "unit" }, s.after) : null,
      h("small", { class: "cell-error" })))));
  const entry = h("section", { class: "entry", "aria-label": "Traverse data" },
    h("div", { class: "entry-head" }, h("h2", {}, "Control"), kinds),
    control,
    h("div", { class: "entry-head" }, h("h2", {}, "Observations"),
      h("p", {}, "Clockwise angles, horizontal distances"),
      button("Add station", () => addAfter(currentRow() ?? states.value.rows.length - 2), { title: "Add a station below this one (Ctrl+Enter)" })),
    h("div", { class: "sheet-scroll" }, sheet),
    settings);

  const drawing = planPane({ logo: asset("img/engtec-logo-navy.svg"), select: (row) => select(`rows.${row}.angle`, true) });
  const results = resultsPane({ tool, select, examples });
  const right = h("div", { class: "right" }, drawing.element, splitter("results", "Size of the results"), results.element);
  const work = h("div", { class: "work", "data-view": "entry" }, entry, splitter("entry", "Size of the observations"), right);
  const views = h("div", { class: "views", role: "group", "aria-label": "Part of the screen" },
    [["entry", "Data"], ["plan", "Plan"], ["results", "Results"]].map(([id, text]) => button(text, (event) => {
      work.dataset.view = id;
      for (const b of views.children) b.setAttribute("aria-pressed", b === event.currentTarget);
    }, { "aria-pressed": id === "entry" })));
  const printed = h("div", { id: "report" });
  container.append(toolbar, work, views, printed);

  function cell(path, mode, label) {
    return [
      h("input", { type: "text", "data-path": path, inputmode: mode, maxlength: 60, "aria-label": label, autocomplete: "off", spellcheck: "false", class: mode === "text" ? null : "number" }),
      h("small", { class: "cell-error" }),
    ];
  }

  function buildRows(count) {
    rows.replaceChildren(...Array.from({ length: count }, (_, i) => {
      const end = i === 0 || i === count - 1;
      const remove = end ? null : button("×", () => removeAt(i), { class: "remove", tabindex: "-1", "aria-label": `Remove station ${i + 1}`, title: "Remove this station (Ctrl+Delete)" });
      return h("tr", { "data-row": i, class: end ? "end" : null },
        h("td", { class: "index", "data-pick": "row", "data-pick-row": i }, String(i + 1)),
        COLUMNS.flatMap((column) => {
          const label = `${{ name: "Name of station", angle: "Angle at station", dist: "Distance from station" }[column]} ${i + 1}`;
          const none = column === "dist" && i === count - 1;
          const c = { name: 0, angle: 2, dist: 3 }[column];
          const td = h("td", { class: none ? "none" : null, "data-r": i, "data-c": c, tabindex: none ? "-1" : null }, none ? null : cell(`rows.${i}.${column}`, column === "name" ? "text" : "decimal", label));
          return column === "name" ? [td, h("td", { class: "turn", "data-r": i, "data-c": 1, tabindex: "-1" })] : [td];
        }),
        h("td", { class: "tail" }, remove));
    }));
  }

  /** A line between two panes that can be dragged, or moved with the arrow keys. */
  function splitter(key, label) {
    const layout = store.loadLayout();
    const vertical = key === "entry";
    const apply = (value) => {
      const percent = Math.round(Math.min(75, Math.max(20, value)) * 10) / 10;
      document.documentElement.style.setProperty(`--${key}-size`, `${percent}%`);
      bar.setAttribute("aria-valuenow", percent);
      store.keepLayout({ ...store.loadLayout(), [key]: percent });
    };
    const bar = h("div", { class: `splitter ${vertical ? "across" : "down"}`, role: "separator", tabindex: "0", "aria-label": label, "aria-orientation": vertical ? "vertical" : "horizontal", "aria-valuemin": 20, "aria-valuemax": 75 });
    const size = () => {
      const [pane, whole] = [vertical ? entry : results.element, bar.parentElement];
      return vertical ? (100 * pane.offsetWidth) / whole.offsetWidth : (100 * pane.offsetHeight) / whole.offsetHeight;
    };
    bar.addEventListener("pointerdown", (event) => { event.preventDefault(); bar.setPointerCapture(event.pointerId); });
    bar.addEventListener("pointermove", (event) => {
      if (!bar.hasPointerCapture(event.pointerId)) return;
      const box = bar.parentElement.getBoundingClientRect();
      apply(vertical ? (100 * (event.clientX - box.left)) / box.width : (100 * (box.bottom - event.clientY)) / box.height);
    });
    bar.addEventListener("dblclick", () => {
      document.documentElement.style.removeProperty(`--${key}-size`);
      store.keepLayout({ ...store.loadLayout(), [key]: undefined });
    });
    bar.addEventListener("keydown", (event) => {
      const by = (vertical ? { ArrowLeft: -2, ArrowRight: 2 } : { ArrowUp: 2, ArrowDown: -2 })[event.key];
      if (!by) return;
      event.preventDefault();
      apply(size() + by);
    });
    if (layout[key]) document.documentElement.style.setProperty(`--${key}-size`, `${layout[key]}%`);
    return bar;
  }

  // ---------------------------------------------------------------- Showing the state

  /** Recalculates and shows everything. `keep` leaves the cell that is being typed in alone. */
  function changed({ keep = false, stored = true, whole = false } = {}) {
    const state = states.value;
    if (stored && !store.keep(state) && !changed.warned) {
      changed.warned = true;
      say("This browser does not let the site keep your traverse. Save it as a file before you close the page.");
    }
    outcome = evaluate(state, calculate, shown);
    for (const p of outcome.problems) p.place = p.path ? place(p.path) : "";
    view = outcome.status === "done" ? tool.results(outcome) : null;
    plan = view && !view.unsolved ? fromResult(outcome, tool.method) : fromEntry(state);
    if (whole) drawing.reset();
    drawing.update(plan);
    results.show({ ...outcome, view });
    showCells(keep);
    undo.disabled = !states.canUndo;
    redo.disabled = !states.canRedo;
    exportCsv.disabled = print.disabled = !view || Boolean(view.unsolved);
  }

  function showCells(keep) {
    const state = states.value;
    if (rows.children.length !== state.rows.length) buildRows(state.rows.length);
    container.querySelector(`input[name="kind"][value="${state.kind}"]`).checked = true;
    for (const p of ["end", "end_ref"]) control.querySelector(`[data-point="${p}"]`).hidden = state.kind === "loop";

    const problems = new Map(outcome.problems.filter((p) => p.path).map((p) => [p.path, p]));
    const last = state.rows.length - 1;
    // The names in the first and last rows are also in the control table.
    for (const [path, twin] of [["start.id", "rows.0.name"], ["end.id", `rows.${last}.name`]]) {
      const problem = problems.get(path) ?? problems.get(twin);
      if (problem) [path, twin].forEach((p) => problems.set(p, problem));
    }
    for (const input of container.querySelectorAll("[data-path]")) {
      const { path } = input.dataset;
      const text = get(state, path);
      const typing = keep && input === document.activeElement;
      // A file can have a value that is not one of the usual choices.
      if (input.matches("select") && ![...input.options].some((o) => o.value === text)) {
        input.append(h("option", { value: text }, `${text}${tool.settings.find((s) => path.endsWith(s.key)).unit}`));
      }
      if (!typing && input.value !== text) input.value = text;
      if (input === name) continue;
      const problem = problems.get(path);
      const old = input.getAttribute("aria-invalid") === "true";
      // Half of an angle is not a mistake. The cell is checked when the user leaves it.
      const bad = Boolean(problem) && !problem.missing && (path !== editing || old);
      input.toggleAttribute("data-missing", Boolean(problem?.missing));
      if (bad) input.setAttribute("aria-invalid", "true");
      else input.removeAttribute("aria-invalid");
      const message = input.closest("td, .setting").querySelector(".cell-error");
      message.textContent = bad ? problem.message : "";
      input.title = bad ? problem.message : "";
    }
    const blankSheet = isBlank(state);
    for (const row of rows.children) {
      const i = Number(row.dataset.row);
      row.querySelector(".turn").textContent = between(state, i);
      const [station, observed] = row.querySelectorAll("input");
      station.readOnly = i === last && state.kind === "loop";
      station.placeholder = i === 0 ? "Start" : i === last ? "End" : "";
      observed.placeholder = blankSheet && i === 0 ? "89 57 41" : "";
    }
  }

  /** Where a cell is, in words. */
  function place(path) {
    const [group, index, column] = path.split(".");
    if (group === "rows") {
      const station = get(states.value, `rows.${index}.name`).trim() || `station ${Number(index) + 1}`;
      return { name: `Name of station ${Number(index) + 1}`, angle: `Angle at ${station}`, dist: `Distance from ${station}` }[column];
    }
    if (group === "settings") return tool.settings.find((s) => s.key === index)?.label ?? "Settings";
    return `${POINT_NAMES[group]} ${{ id: "name", e: "Easting", n: "Northing" }[index]}`;
  }

  /** Marks the cell and its station. With `focus`, the cursor goes there too. */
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

  const currentRow = () => {
    const row = document.activeElement?.closest?.("[data-row]") ?? rows.querySelector(".active");
    return row && rows.contains(row) ? Number(row.dataset.row) : null;
  };
  function replace(state, message) {
    states.change(state);
    states.settle();
    changed({ whole: true });
    if (message) say(message);
  }
  function addAfter(row) {
    const { state, row: at } = insertRow(states.value, row);
    replace(state);
    focusCell(rows.querySelector(`[data-path="rows.${at}.name"]`));
  }
  function removeAt(row) {
    const next = removeRow(states.value, row);
    if (next === states.value) return say("The start and end stations cannot be removed.");
    replace(next);
    focusCell(rows.querySelector(`[data-path="rows.${Math.min(row, next.rows.length - 1)}.name"]`));
    return undefined;
  }
  function newTraverse() {
    if (!isBlank(states.value)) replace(blank(), "New traverse. Undo brings the last one back.");
    else replace(blank());
    focusCell(control.querySelector("input"));
  }
  function save() {
    leave();
    const { file: data, problems } = toFile(states.value);
    if (problems.length > 0) return say("Correct the marked cells before you save the file.");
    download(`${fileName(data.name)}.json`, "application/json", `${JSON.stringify(data, null, 2)}\n`);
    return say("The traverse file is in your downloads folder.");
  }
  /** Shows the text of a file. A file with missing values opens, so that it can be completed. */
  function openText(text, title) {
    const problem = (calculateText(text).errors ?? []).find((e) => e.kind !== "value");
    if (problem) return say(`${title} was not opened. ${problem.message}`);
    return replace(fromFile(JSON.parse(text)), title === "The example" ? null : `${title} is open.`);
  }
  async function openExample(id) {
    try {
      const response = await fetch(asset(`examples/${id}.json`));
      if (!response.ok) throw new Error(response.status);
      openText(await response.text(), "The example");
    } catch {
      say("The example did not load. Check your connection.");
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
    editing = path;
    states.change(set(states.value, path, event.target.value), path);
    changed({ keep: true });
  });
  container.addEventListener("focusout", (event) => { if (event.target.dataset?.path) leave(); });
  container.addEventListener("focusin", (event) => {
    const row = event.target.closest("[data-row]");
    if (row && rows.contains(row)) highlight(Number(row.dataset.row));
  });
  kinds.addEventListener("change", (event) => replace({ ...states.value, kind: event.target.value }));
  file.addEventListener("change", async () => {
    const [chosen] = file.files;
    if (chosen) openText(await chosen.text(), chosen.name);
    file.value = ""; // so that the same file can be opened again
  });
  container.addEventListener("dragover", (event) => { if (event.dataTransfer.types.includes("Files")) event.preventDefault(); });
  container.addEventListener("drop", async (event) => {
    const [dropped] = event.dataTransfer.files;
    if (!dropped) return;
    event.preventDefault();
    openText(await dropped.text(), dropped.name);
  });

  let copied = null; // The last block that was copied from the tables.
  const rowsOf = (count) => `${count} ${count === 1 ? "row" : "rows"}`;
  const clipboard = (id) => ({
    commit: leave,
    copy(range) {
      copied = copyBlock(states.value, id, range);
      say(`Copied ${rowsOf(copied.block.length)}.`);
      return copied.text;
    },
    clear(range) {
      const next = clearBlock(states.value, id, range);
      if (next === states.value) return;
      states.change(next);
      states.settle();
      changed();
    },
    paste(text, at, single) {
      leave();
      const pasted = pasteBlock(states.value, id, at, text, { last: copied, single });
      if (!pasted) return false;
      if (pasted.rows > 0) replace(pasted.state, `Pasted ${rowsOf(pasted.rows)}.`);
      return true;
    },
  });
  spreadsheet(sheet, { ...clipboard("observations"), insert: addAfter, remove: removeAt });
  spreadsheet(control, clipboard("control"));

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
    printed.replaceChildren(...(view && !view.unsolved
      ? report({ tool, done: outcome, view, plan, logo: asset("img/engtec-logo-navy.svg") }) : []));
  });

  // ---------------------------------------------------------------- Start

  try {
    await ready();
  } catch {
    container.replaceChildren(h("div", { class: "invite broken" },
      h("h2", {}, "The calculator did not load"), h("p", {}, "Check your connection. Then load this page again.")));
    return;
  }
  changed({ stored: false, whole: true });
  const query = new URLSearchParams(location.search).get("example");
  if (query) {
    window.history.replaceState(null, "", location.pathname);
    if (EXAMPLES.some(([id]) => id === query)) await openExample(query);
  } else if (matchMedia("(min-width: 60rem)").matches) {
    focusCell(isBlank(states.value) ? control.querySelector("input") : rows.querySelector("input"));
  }
}

/** The method and conventions of a tool, for its menu. */
export function explain(tool) {
  const part = ([title, lines]) => [h("h3", {}, title), h("ul", {}, lines.map((l) => h("li", {}, l)))];
  dialog(tool.report, [
    ...part(["Conventions", [
      "Angles are clockwise from the back station to the forward station. The first is from the start reference. The last is to the end reference.",
      "Bearings are whole circle bearings, clockwise from grid north. Distances are horizontal.",
      "Misclosure = computed − known. Corrections are added. Residual = adjusted − observed.",
      "Nothing is rounded during the calculation.",
    ]]),
    ...tool.explain.flatMap(part),
  ]);
}
