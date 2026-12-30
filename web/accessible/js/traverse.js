// The pages of the two traverse tools. The traverse is the one that the full version keeps, with
// the same cells: see js/traverse.js.

import { calculate, calculateText } from "../../js/calculator.js";
import { toCsv } from "../../js/csv.js";
import { download, fileName, h } from "../../js/dom.js";
import { pasteObservations, readBlock } from "../../js/paste.js";
import { fromResult } from "../../js/plan-model.js";
import { keep, load, onOtherWindow } from "../../js/store.js";
import { TOOLS } from "../../js/tools.js";
import {
  blank, describe, evaluate, get, insertRow, isBlank, neighbours, place, POINTS, readFile, removeRow, set, tidy, toFile, usedRows,
} from "../../js/traverse.js";
import { asset } from "../../js/versions.js";
import { CONVENTIONS } from "../../js/workspace.js";
import { angleFault, joinAngle, splitAngle } from "./angle.js";
import { actions, boxes, button, card, details, field, form, link, list, next, radios, tag } from "./parts.js";
import { resultParts, resultsTitle, todoParts } from "./results.js";
import { fileParts, methodParts, openExample, signs, tasks } from "./common.js";

const TITLES = { start: "Start point", start_ref: "Start reference point", end: "End point", end_ref: "End reference point" };
const HINTS = {
  start: "The known point where the traverse starts.",
  start_ref: "A known point that you can see from the start point. The first angle is measured from it.",
  end: "The known point where the traverse ends.",
  end_ref: "A known point that you can see from the end point. The last angle is measured to it.",
};
// The full version shows these settings as short labels with units.
const SETTINGS = {
  k: ["Limit for one angle (seconds)", "The limit for the traverse is this value × √(number of angles). Take the value from the job specification."],
  min_ratio: ["Smallest accuracy ratio, 1 in", "The smallest ratio that the job specification accepts, such as 10000."],
  angle_sec: ["Standard error of an angle (seconds)", "For one observed angle."],
  dist_mm: ["Standard error of a distance, fixed part (millimetres)", null],
  dist_ppm: ["Standard error of a distance, part that grows with the length (ppm)", "1 ppm is 1 mm in each kilometre."],
  chi_squared_percent: ["Chi-squared test, probability of error", "The probability that good observations do not pass the test of the variance factor."],
  residual_limit: ["Largest standardised residual", "A standardised residual is a residual divided by its own standard error."],
};
const EXAMPLES = [["link-traverse", "Example: link traverse"], ["loop-traverse", "Example: closed loop"]];
const HOME = "#/";

export async function mount(entry, site) {
  const { tool } = await entry.load();
  const method = methodParts([CONVENTIONS, ...tool.explain]);
  const other = TOOLS.find((t) => t.id === tool.other);
  const shown = tool.settings.map((s) => s.key);
  let state = load() ?? blank();
  let warned = false;
  const back = [HOME, `Back to ${entry.title}`];
  const toStations = ["#/stations", "Back to the list of stations"];

  const outcome = () => evaluate(state, calculate, shown);
  const view = (done) => (done.status === "done" ? tool.results(done) : null);

  function change(value) {
    state = value;
    if (keep(state) || warned) return;
    warned = true;
    site.say("This browser does not let the site keep your traverse. Save it as a file before you close the page.");
  }
  const type = (path) => (text) => change(set(state, path, text));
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
    if (!path) return "#/stations";
    const [group, index, column] = path.split(".");
    if (group === "settings") return `#/limits/${index}`;
    if (group !== "rows") return `#/point/${group}/${index}`;
    const end = { 0: "start", [state.rows.length - 1]: state.kind === "loop" ? "start" : "end" }[index];
    return column === "name" && end ? `#/point/${end}/id` : `#/station/${index}/${column}`;
  }
  /** The name of the end point is also the name of the last station, and has its problems. */
  const problemAt = (problems, path) => problems.find((p) => p.path && (p.path === path || (address(p.path) === address(path))));

  /** The errors of the fields of one page. `cells` is a list of [field, path, words for no value]. */
  function check(cells) {
    for (const [, path] of cells) change(set(state, path, tidy(path, get(state, path))));
    const { problems } = outcome();
    return cells.flatMap(([f, path, words]) => {
      const problem = problemAt(problems, path);
      const text = get(state, path).trim();
      if (!problem && (text || !words)) return [];
      const message = problem?.message ?? words;
      return [f.inputs && text ? { field: f, ...angleFault(f.inputs.map((i) => i.value), message) } : { field: f, message }];
    });
  }

  // ---------------------------------------------------------------- Pages

  function home() {
    const done = outcome();
    const empty = isBlank(state);
    const status = (paths) => {
      const here = done.problems.filter((p) => p.path && paths.some((x) => address(p.path).startsWith(address(x).replace(/\/id$/, "/"))));
      const texts = paths.map((p) => get(state, p).trim());
      if (here.some((p) => !p.missing)) return tag("Has an error", "fail");
      if (texts.every((t) => !t)) return tag("Not started", "todo");
      return here.length > 0 ? tag("Incomplete", "todo") : "Completed";
    };
    const points = state.kind === "loop" ? POINTS.slice(0, 2) : POINTS;
    const used = usedRows(state);
    const observed = used.flatMap((i) => ["name", "angle", "dist"].filter((c) => (c === "name" ? i > 0 && i < state.rows.length - 1 : c === "angle" || i < state.rows.length - 1)).map((c) => `rows.${i}.${c}`));
    const few = used.length === 2 && observed.some((p) => get(state, p).trim()) || done.problems.some((p) => !p.path && !p.missing);
    const changed = tool.settings.some((s) => state.settings[s.key].trim() !== blank().settings[s.key]);
    const wrongSetting = done.problems.some((p) => p.path?.startsWith("settings."));
    const results = view(done);
    return {
      title: entry.title,
      back: [asset("accessible/"), "Back to all survey tools"],
      body: [
        h("p", { class: "lead" }, entry.summary),
        empty ? details("What you need", list([
          "The coordinates of the start point and the end point, and of a reference point at each end.",
          "The clockwise angle at each station, from the station before to the station after.",
          "The horizontal distance between the stations."])) : null,
        h("h2", {}, "Your traverse"),
        tasks([
          ["Name and type", "#/type", `${state.name.trim() ? `${state.name.trim()}, ` : ""}${state.kind === "loop" ? "closed loop" : "link traverse"}`.replace(/^./, (c) => c.toUpperCase()), empty && !state.name.trim() ? tag("Not started", "todo") : "Completed"],
          ...points.map((p) => [TITLES[p], `#/point/${p}`, state[p].id.trim(), status(["id", "e", "n"].map((c) => `${p}.${c}`))]),
          ["Stations and observations", "#/stations", used.length > 2 ? `${used.length} stations` : null, few && !results ? tag("Incomplete", "todo") : status(observed)],
          [tool.id === "bowditch" ? "Limits" : "Standard errors and tests", "#/limits", null, wrongSetting ? tag("Has an error", "fail") : changed ? "Changed" : "Usual values"],
          ["Results", "#/results", null, results ? (results.unsolved ? tag("No solution", "fail") : tag(...{ true: ["Pass", "pass"], false: ["Fail", "fail"] }[results.pass])) : tag("Not ready", "todo")],
        ]),
        h("h2", {}, "More"),
        list([link("Open, save or start again", "#/files"), link(`Use this traverse in ${other.title}`, asset(`accessible/${other.id}/`)), link("Method", "#/method")]),
      ],
    };
  }

  function typePage() {
    const name = field({ id: "name", label: "Name of the traverse (optional)", value: state.name, input: type("name") });
    const kind = radios({
      id: "kind", legend: "Type of traverse", value: state.kind, input: (value) => change({ ...state, kind: value }),
      choices: [["link", "Link traverse", "It starts at one known point and ends at another."], ["loop", "Closed loop", "It ends at the point where it starts."]],
    });
    return { title: "Name and type", back, body: [form({ fields: [name, kind], submits: [["Save and continue", () => site.go("#/point/start")]] })] };
  }

  function pointPage(point, column) {
    const points = state.kind === "loop" ? POINTS.slice(0, 2) : POINTS;
    const at = points.indexOf(point);
    if (at < 0) return null;
    const make = (c, label, kind) => field({ id: c, label, kind, size: kind === "number" ? "medium" : null, value: state[point][c], input: type(`${point}.${c}`) });
    const fields = { id: make("id", "Name", "text"), e: make("e", "Easting (metres)", "number"), n: make("n", "Northing (metres)", "number") };
    const words = TITLES[point].toLowerCase();
    return {
      title: TITLES[point], back, focus: fields[column],
      body: [h("p", {}, HINTS[point]), form({
        fields: Object.values(fields),
        after: [signs([["Easting", fields.e], ["Northing", fields.n]])],
        check: () => check([[fields.id, `${point}.id`, `Enter a name for the ${words}.`],
          [fields.e, `${point}.e`, `Enter the Easting of the ${words} in metres.`], [fields.n, `${point}.n`, `Enter the Northing of the ${words} in metres.`]]),
        submits: [["Save and continue", () => site.go(points[at + 1] ? `#/point/${points[at + 1]}` : "#/stations")]],
      })],
    };
  }

  const nameOf = (i) => {
    const name = get(state, `rows.${i}.name`).trim();
    return i === 0 ? `${name || "Start"} (start)` : i === state.rows.length - 1 ? `${name || "End"} (end)` : name || `Station ${i + 1}`;
  };
  /** Adds an empty station, or uses the empty one that is there. An empty station is not calculated. */
  function add(after) {
    const free = after + 1 < state.rows.length - 1 && !usedRows(state).includes(after + 1);
    const { state: value, row } = free ? { state, row: after + 1 } : insertRow(state, after);
    change(value);
    site.go(`#/station/${row}`);
  }

  function stationsPage() {
    const used = usedRows(state);
    const { problems } = outcome();
    const end = state.rows.length - 1;
    const text = field({ id: "paste", kind: "area", label: "Stations, angles and distances", hint: "Copy the three columns from the spreadsheet, with one row for each station. They replace the observations from the first station." });
    const paste = form({
      fields: [text],
      check: () => (readBlock(text.input.value) ? [] : [{ field: text, message: "Paste at least two rows." }]),
      submits: [["Paste the observations", () => {
        const block = readBlock(text.input.value);
        replace(pasteObservations(state, 0, "name", block), "#/stations", `${block.length} rows are pasted.`);
      }]],
    });
    return {
      title: "Stations and observations", back,
      body: [
        h("p", {}, "Each angle is clockwise, from the station before to the station after. Each distance is horizontal."),
        used.map((i) => {
          const near = neighbours(state, i);
          const show = (column) => {
            const value = get(state, `rows.${i}.${column}`).trim();
            const problem = problems.find((p) => p.path === `rows.${i}.${column}` && !p.missing);
            return problem ? h("span", {}, value, " ", tag("Error", "fail"), ` ${problem.message}`) : value ? (column === "dist" ? `${value}${/^[\d.]+$/.test(value) ? " m" : ""}` : value) : "Not entered";
          };
          return card({
            title: nameOf(i), id: `station-${i}`,
            rows: [[`Angle${near.back && near.forward ? ` from ${near.back} to ${near.forward}` : ""}`, show("angle")], ...(i < end ? [[`Distance${near.forward ? ` to ${near.forward}` : ""}`, show("dist")]] : [])],
            links: [link("Change", `#/station/${i}`, { hidden: nameOf(i), class: "button second" }),
              i > 0 && i < end ? button("Remove", () => replace(removeRow(state, i), "#/stations", `${nameOf(i)} is removed.`), { hidden: nameOf(i) }) : null].filter(Boolean),
          });
        }),
        h("div", { class: "buttons" }, button("Add a station", () => add(used.at(-2)), { hidden: "before the end" }), next("See the results", "#/results")),
        { ...paste, element: details("Paste observations from a spreadsheet", paste.element) },
      ],
    };
  }

  function stationPage(index, column) {
    const i = Number(index);
    const last = state.rows.length - 1;
    if (!Number.isInteger(i) || i < 0 || i > last) return null;
    const path = (c) => `rows.${i}.${c}`;
    const near = neighbours(state, i);
    const values = splitAngle(get(state, path("angle")));
    const middle = i > 0 && i < last;
    const fields = {
      ...(middle ? { name: field({ id: "name", label: "Name of the station", size: "medium", value: get(state, path("name")), input: type(path("name")) }) } : {}),
      angle: boxes({
        id: "angle", legend: "Observed angle",
        hint: "Such as 89 57 41. You can also type a whole angle or decimal degrees in the first box.",
        parts: ["Degrees", "Minutes", "Seconds"].map((label, k) => ({ key: label.toLowerCase(), label, size: ["degrees", "short", "short"][k], value: values[k] })),
        input: (parts) => type(path("angle"))(joinAngle(parts)),
      }),
      ...(i < last ? { dist: field({ id: "dist", kind: "number", size: "medium", label: "Distance to the next station (metres)", value: get(state, path("dist")), input: type(path("dist")) }) } : {}),
    };
    const missing = { name: "Enter a name for the station.", angle: "Enter the angle.", dist: "Enter the distance in metres." };
    /** The next station with a value to enter, but the list if only the end station is left. */
    const onward = () => {
      const { problems } = outcome();
      const row = usedRows(state).find((r) => r > i && r < last && problems.some((p) => p.path?.startsWith(`rows.${r}.`)));
      return site.go(row === undefined ? "#/stations" : `#/station/${row}`);
    };
    const known = near && near.back && near.forward;
    return {
      title: !near ? "New station" : middle ? `Station ${get(state, path("name")).trim() || i + 1}` : get(state, path("name")).trim() ? `Station ${nameOf(i)}` : i === 0 ? "Start station" : "End station",
      back: toStations, focus: fields[column],
      body: [
        h("p", { class: "inset" }, known ? `Measure the angle clockwise from ${near.back} to ${near.forward}.${i < last ? ` The next station is ${near.forward}.` : ""}` : "Measure the angle clockwise, from the station before to the station after."),
        form({
          fields: Object.values(fields),
          check: () => check(Object.entries(fields).map(([c, f]) => [f, path(c), missing[c]])),
          submits: [["Save and continue", onward], ...(i < last ? [["Save and add a station after this one", () => add(i)]] : [])],
        }),
      ],
    };
  }

  function limitsPage(key) {
    const usual = blank().settings;
    const fields = tool.settings.map((s) => {
      const [label, hint] = SETTINGS[s.key];
      const path = `settings.${s.key}`;
      const value = state.settings[s.key];
      if (!s.choices) return field({ id: s.key, label, hint: `${hint ?? ""} The usual value is ${usual[s.key]}.`.trim(), kind: "number", size: "short", value, input: type(path) });
      const choices = s.choices.includes(value.trim()) ? s.choices : [value, ...s.choices]; // A file can have another value.
      return radios({ id: s.key, legend: label, hint, value: choices.find((c) => c === value.trim()) ?? value, input: type(path), choices: choices.map((c) => [c, `${c}${s.unit}`]) });
    });
    return {
      title: tool.id === "bowditch" ? "Limits" : "Standard errors and tests", back, focus: fields[shown.indexOf(key)],
      body: [form({
        fields,
        check: () => {
          // An empty box gets the usual value.
          tool.settings.forEach((s, i) => {
            if (state.settings[s.key].trim()) return;
            type(`settings.${s.key}`)(usual[s.key]);
            fields[i].input.value = usual[s.key];
          });
          // With nothing else entered there is no calculation, so the settings are checked with a small traverse.
          const { problems } = evaluate(isBlank(state) ? { ...state, start: { ...state.start, id: "A" } } : state, calculate, shown);
          return tool.settings.flatMap((s, i) => {
            const problem = problems.find((p) => p.path === `settings.${s.key}`);
            return problem ? [{ field: fields[i], message: problem.message }] : [];
          });
        },
        submits: [["Save and continue", () => site.go(HOME)]],
      })],
    };
  }

  function resultsPage() {
    const done = outcome();
    const results = view(done);
    const title = resultsTitle("Results", results);
    if (!results) {
      return { title, back, body: done.status === "blank" ? [h("p", {}, "Nothing is entered yet."), next("Enter the traverse", "#/type")]
        : todoParts({ problems: done.problems, address, place: (path) => place(state, path, tool.settings) }) };
    }
    if (results.unsolved) return { title, back, body: resultParts({ view: results }) };
    return {
      title, back,
      body: [
        h("p", { class: "job" }, `${state.name.trim() || "Traverse"}, ${state.kind === "loop" ? "closed loop" : "link traverse"}`),
        resultParts({ view: results, address, plan: fromResult(done, tool.method), close: [details("Method", method)] }),
        h("h2", {}, "Take the results away"),
        actions(
          (say) => button("Save the results as CSV", () => {
            download(`${fileName(done.file.name)}-${tool.id}.csv`, "text/csv;charset=utf-8", toCsv(results.csv));
            say("The CSV file is in your downloads folder.");
          }),
          () => button("Print the results", () => window.print()),
          save),
      ],
    };
  }

  function save(say) {
    return button("Save as a file", () => {
      const { file, problems } = toFile(state);
      if (problems.length > 0) {
        say("Correct the values with an error before you save the file.");
        return;
      }
      download(`${fileName(file.name)}.json`, "application/json", `${JSON.stringify(file, null, 2)}\n`);
      say("The traverse file is in your downloads folder.");
    });
  }

  const filesPage = () => ({
    title: "Open, save or start again", back,
    body: fileParts({
      label: "Traverse file", accept: ".json,application/json", nothing: "Choose a traverse file.", save,
      open: async (file) => {
        const { state: value, message } = readFile(await file.text(), calculateText);
        return message ? { message: `${file.name} was not opened. ${message}` } : { done: () => replace(value, HOME, `${file.name} is open.`) };
      },
      examples: EXAMPLES.map(([id, title]) => [title, () => example(id)]),
      fresh: ["Start a new traverse", () => replace(blank(), HOME, "New traverse. Undo brings the last one back.")],
    }),
  });
  async function example(id) {
    const text = await openExample(`${id}.json`);
    if (!text) return site.go("#/files", "The example did not load. Check your connection.");
    return replace(readFile(text, calculateText).state, HOME, "The example is open.");
  }

  // ---------------------------------------------------------------- Start

  onOtherWindow((value) => {
    state = value;
    if (!document.activeElement?.matches("input, textarea, select")) site.render();
  });
  const asked = new URLSearchParams(location.search).get("example");
  if (asked) {
    history.replaceState(null, "", location.pathname + location.hash);
    const text = EXAMPLES.some(([id]) => id === asked) && await openExample(`${asked}.json`);
    if (text) change(readFile(text, calculateText).state);
  }
  return {
    describe: () => describe(state),
    pages: {
      "": home, type: typePage, point: pointPage, stations: stationsPage, station: stationPage, limits: limitsPage, results: resultsPage, files: filesPage,
      method: () => ({ title: "Method", back, body: method }),
    },
  };
}
