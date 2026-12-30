// The scenarios in features/app. They use the modules of the page and the built calculator, and
// need no browser. Run ./build.sh first.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { run } from "./gherkin.js";

const root = new URL("../", import.meta.url);
const text = (path) => readFileSync(new URL(path, root), "utf8");

// In the site, pkg/ is beside js/. In the repository, the build puts it in dist/.
registerHooks({
  resolve: (name, context, next) => next(name.endsWith("/pkg/traverse_wasm.js") ? new URL("dist/pkg/traverse_wasm.js", root).href : name, context),
});
const { calculate, ready } = await import("../web/js/calculator.js");
await ready({ module_or_path: readFileSync(new URL("dist/pkg/traverse_wasm_bg.wasm", root)) });
const t = await import("../web/js/traverse.js");
const { toCsv } = await import("../web/js/csv.js");
const { history } = await import("../web/js/history.js");
const { clearBlock, copyBlock, pasteBlock, pasteControl, pasteObservations, readBlock } = await import("../web/js/paste.js");
const { fromEntry, fromResult } = await import("../web/js/plan-model.js");
const { fromText, toText } = await import("../web/js/store.js");
const { SITE, TOOLS } = await import("../web/js/tools.js");
const modules = new Map(await Promise.all(TOOLS.map(async (tool) => [tool.id, (await tool.load()).tool])));
const g = await import("../web/js/transformation/state.js");
const problem = await import("../web/js/problem.js");
const lists = await import("../web/js/transformation/list.js");
const { convertedTab, formula, results: gridResults, route } = await import("../web/js/transformation/results.js");
const { convertPoints, fitGrid } = await import("../web/js/calculator.js");

const example = (name) => JSON.parse(text(`examples/${name}.json`));
const block = (lines) => readBlock(lines.replaceAll("|", "\t"));

const sheet = (table) => (table === "observations" ? table : "control");
const range = (places) => {
  const [top, left, bottom, right] = places.map(Number);
  return { top, left, bottom, right };
};

/** What the scenarios of the grid transformation need. */
class Grid {
  constructor(state) { this.state = state; }
  get outcome() { return g.evaluate(this.state, fitGrid); }
  get view() { return gridResults(this.outcome, this.state); }
  get converted() { return convertPoints(this.outcome.file, lists.coordinates(this.state.list)); }
  get export() {
    const options = { decimals: Number(this.state.decimals), output: this.state.output };
    return lists.exportList(this.state.list, this.converted, route(this.state)[1], options);
  }
  open(content) { this.state = { ...this.state, list: lists.readList(content, "test.csv", this.near) }; }
  get near() {
    const { result } = this.outcome;
    return result.common_points[0][this.state.direction === "a_to_b" ? "a" : "b"];
  }
}
const gridExample = () => g.fromFile(JSON.parse(text("examples/grid/site-grid.json")));
const lineBreaks = (value) => value.replace(/\\([nrt"])/g, (all, c) => ({ n: "\n", r: "\r", t: "\t", '"': '"' })[c]);

class World {
  states = history(t.blank());
  tool = null;
  get state() { return this.states.value; }
  set state(value) { this.states.change(value); }
  get outcome() { return t.evaluate(this.state, calculate, this.tool?.settings.map((s) => s.key)); }
  get view() {
    const { outcome } = this;
    assert.equal(outcome.status, "done", JSON.stringify(outcome.problems));
    return this.tool.results(outcome);
  }
  get plan() { return fromResult(this.outcome, this.tool.method); }
  problem(path) { return this.outcome.problems.find((p) => p.path === path); }
}

const steps = [
  // The command line
  [/^I calculate the file "(.*)" with "(.*)"$/, (w, file, program) => {
    w.file = JSON.parse(text(file));
    w.printed = JSON.parse(execFileSync("cargo", ["run", "--quiet", "--locked", "-p", "traverse-cli", "--bin", program, "--", file], { cwd: root, encoding: "utf8" }));
  }],
  // The two programs have different functions for sines and cosines, so the last bit of a number that
  // is not rounded can be different. Everything that the site shows must be the same.
  [/^the site shows the same digits for that file in every result$/, (w) => {
    assert.equal(w.printed.ok, true);
    const views = w.file.systems
      ? [[gridExample(), fitGrid, gridResults]]
      : [...modules].filter(([id]) => id !== "grid-transformation").map(([, tool]) => [t.fromFile(w.file), calculate, (outcome) => tool.results(outcome)]);
    for (const [state, solve, show] of views) {
      const outcome = (w.file.systems ? g : t).evaluate(state, solve);
      const words = (result) => JSON.stringify(show({ ...outcome, result }, state));
      assert.ok(words(outcome.result).length > 1000);
      assert.equal(words(outcome.result), words(w.printed));
    }
  }],
  // Entering
  [/^a new traverse$/, (w) => { w.states = history(t.blank()); }],
  [/^the example "(.*)"$/, (w, name) => { w.states = history(t.fromFile(example(name))); w.file = example(name); }],
  [/^a traverse with one leg between two known points$/, (w) => {
    const link = example("link-traverse");
    w.states = history(t.fromFile({ ...link, station_ids: ["CP1", "CP2"], angles: link.angles.slice(0, 2), legs: link.legs.slice(0, 1) }));
  }],
  [/^I type "(.*)" as an angle$/, (w, typed) => { w.shown = t.tidy("rows.0.angle", typed); }],
  [/^I type "(.*)" as a distance$/, (w, typed) => { w.shown = t.tidy("rows.0.dist", typed); }],
  [/^the (?:angle|distance) is shown as "(.*)"$/, (w, shown) => assert.equal(w.shown, shown)],
  [/^I enter "(.*)" in "(.*)"$/, (w, typed, path) => { w.state = t.set(w.state, path, t.tidy(path, typed)); }],
  [/^I type "(.*)", "(.*)" and "(.*)" one after the other in "(.*)"$/, (w, a, b, c, path) => {
    for (const typed of [a, b, c]) w.states.change(t.set(w.state, path, typed), path);
  }],
  [/^I add a station after row (\d+)$/, (w, row) => { w.state = t.insertRow(w.state, Number(row)).state; }],
  [/^I remove row (\d+)$/, (w, row) => { w.state = t.removeRow(w.state, Number(row)); }],
  [/^I choose a closed loop$/, (w) => { w.state = { ...w.state, kind: "loop" }; }],
  [/^I start a new traverse$/, (w) => { w.state = t.blank(); }],
  [/^I undo$/, (w) => w.states.undo()],
  [/^I redo$/, (w) => w.states.redo()],
  // Pasting
  [/^I paste this block at "(.*)" in row (\d+):$/, (w, column, row, lines) => { w.state = pasteObservations(w.state, Number(row), column, block(lines)); }],
  [/^I paste this block at "(.*)" of the control point "(.*)":$/, (w, column, point, lines) => { w.state = pasteControl(w.state, point, column, block(lines)); }],
  [/^"(.*)" is not a block$/, (w, value) => assert.equal(readBlock(value), null)],
  // Blocks. A place is a row and a column, both from 0.
  [/^I copy the (observations|control points) from (\d+),(\d+) to (\d+),(\d+)$/, (w, table, ...places) => {
    w.copied = copyBlock(w.state, sheet(table), range(places));
    w.clipboard = w.copied.text;
  }],
  [/^the clipboard has:$/, (w, lines) => assert.equal(w.clipboard, lines.replaceAll("|", "\t"))],
  [/^the block has been through a spreadsheet$/, (w) => {
    // Another program knows only the text. It reads the numbers as numbers and ends the lines its own way.
    w.copied = null;
    w.clipboard = w.clipboard.split("\n").map((l) => l.split("\t").map((c) => (/^\d+\.\d+$/.test(c) ? String(Number(c)) : c)).join("\t")).join("\r\n") + "\r\n";
  }],
  [/^I paste it in the (observations|control points) at (\d+),(\d+)$/, (w, table, r, c) => {
    w.before = w.state;
    w.state = pasteBlock(w.state, sheet(table), { r: Number(r), c: Number(c) }, w.clipboard, { last: w.copied, single: true }).state;
  }],
  [/^I clear the (observations|control points) from (\d+),(\d+) to (\d+),(\d+)$/, (w, table, ...places) => { w.state = clearBlock(w.state, sheet(table), range(places)); }],
  [/^the paste changed nothing$/, (w) => assert.deepEqual(w.state, w.before)],
  [/^"(.*)" is not empty$/, (w, path) => assert.notEqual(t.get(w.state, path), "")],
  [/^"(.*)" is empty$/, (w, path) => assert.equal(t.get(w.state, path), "")],
  // The state
  [/^the traverse is "(.*)"$/, (w, status) => assert.equal(w.outcome.status, status, JSON.stringify(w.outcome.problems))],
  [/^there are (\d+) rows$/, (w, count) => assert.equal(w.state.rows.length, Number(count))],
  [/^"(.*)" still holds "(.*)"$/, (w, path, value) => assert.equal(t.get(w.state, path), t.tidy(path, value))],
  [/^"(.*)" says "(.*)"$/, (w, path, message) => {
    assert.ok(w.problem(path)?.message.includes(message), JSON.stringify(w.outcome.problems));
    assert.equal(w.problem(path).missing, false);
  }],
  [/^"(.*)" is still needed$/, (w, path) => assert.equal(w.problem(path)?.missing, true)],
  [/^the angle in row (\d+) is from "(.*)" to "(.*)"$/, (w, row, back, forward) => assert.deepEqual(t.neighbours(w.state, Number(row)), { back, forward })],
  // Tools
  [/^the tools are:$/, (w, table) => assert.deepEqual(TOOLS.map((x) => [x.id, x.title]), table.slice(1))],
  [/^every tool has a page with its title$/, () => {
    for (const { id, title } of TOOLS) {
      const page = text(`web/${id}/index.html`);
      assert.ok(page.includes(`<title>${title} | ${SITE}</title>`) && page.includes(`data-tool="${id}"`), id);
    }
  }],
  [/^the built site has the version of the calculator and the commit$/, async () => {
    const { VERSION, COMMIT } = await import("../dist/js/build.js");
    assert.equal(text("Cargo.toml").match(/^version = "(.*)"$/m)[1], VERSION);
    assert.match(COMMIT, /^([0-9a-f]{7})?$/);
    assert.equal(problem.versionText(VERSION, COMMIT), `v${VERSION}${COMMIT ? ` · ${COMMIT}` : ""}`);
  }],
  [/^the site without a build says "(.*)"$/, (w, words) => assert.equal(problem.versionText(), words)],
  // Reporting a problem
  [/^a problem with the "(.*)" tool: "(.*)"$/, (w, tool, what) => {
    w.problem = { tool, what, expected: "", version: "v1.2.3 · abc1234", browser: "Test browser", size: "1366 × 768", errors: [], data: null };
  }],
  [/^the data is the example "(.*)"$/, (w, name) => { w.problem.data = { file: JSON.parse(text(`examples/${name}.json`)) }; }],
  [/^the data is a transformation with (\d+) common points$/, (w, points) => {
    const file = JSON.parse(text("examples/grid/site-grid.json"));
    w.problem.data = { file: { ...file, common_points: Array.from({ length: Number(points) }, (_, i) => ({ ...file.common_points[0], id: `P${i}` })) } };
  }],
  [/^the description is (\d+) characters long$/, (w, length) => { w.problem.what = "é ".repeat(length / 2); }],
  [/^the data has a name with backticks$/, (w) => { w.problem.data = { file: { name: "```` x" } }; }],
  [/^the program had the error "(.*)"$/, (w, message) => {
    const target = new EventTarget();
    problem.watch(target);
    target.dispatchEvent(Object.assign(new Event("unhandledrejection"), { reason: { message } }));
    w.problem.errors = problem.recorded();
  }],
  [/^the report fits in the address$/, (w) => assert.ok(problem.compose(w.problem).fits)],
  [/^the report does not fit in the address$/, (w) => assert.ok(!problem.compose(w.problem).fits)],
  [/^the address is not too long$/, (w) => assert.ok(encodeURIComponent(problem.compose(w.problem).url).length <= problem.LONGEST)],
  [/^the address fills in only boxes of the GitHub form$/, (w) => {
    const query = new URL(problem.compose(w.problem).url).searchParams;
    const form = text(`.github/ISSUE_TEMPLATE/${query.get("template")}`);
    assert.match(form, /^labels: \[bug\]$/m);
    const boxes = [...form.matchAll(/^ {4}id: (.*)$/gm)].map((m) => m[1]);
    for (const key of query.keys()) assert.ok(["template", "title", ...boxes].includes(key), key);
  }],
  [/^the title is "(.*)"$/, (w, title) => assert.equal(problem.compose(w.problem).title, title)],
  [/^the report has "(.*)"$/, (w, words) => assert.ok(problem.compose(w.problem).text.includes(words), problem.compose(w.problem).text)],
  [/^the data in the report is the whole file$/, (w) => {
    const [, , data] = problem.compose(w.problem).text.match(/^(`{3,})json\n([^]*)\n\1$/m);
    assert.deepEqual(JSON.parse(data), w.problem.data.file);
  }],
  [/^I use the "(.*)" tool$/, (w, id) => { w.tool = modules.get(id); }],
  [/^the result tabs are "(.*)"$/, (w, titles) => {
    assert.equal(["Summary", ...w.tool.tabs.map(([, title]) => title)].join(", "), titles);
    assert.deepEqual(w.view.tabs.map((tab) => tab.id), w.tool.tabs.map(([id]) => id));
  }],
  [/^the results do not mention "(.*)"$/, (w, words) => {
    const { csv, ...shown } = w.view;
    assert.doesNotMatch(JSON.stringify(shown), new RegExp(words, "i"));
  }],
  [/^the export does not mention "(.*)"$/, (w, words) => assert.doesNotMatch(toCsv(w.view.csv), new RegExp(words, "i"))],
  [/^the traverse is kept on the device and read again$/, (w) => { w.again = fromText(toText(w.state)); }],
  [/^the traverse was kept without "(.*)"$/, (w, key) => {
    const kept = structuredClone(w.state);
    delete kept.settings[key];
    w.again = fromText(toText(kept));
  }],
  [/^nothing in the traverse has changed$/, (w) => assert.deepEqual(w.again, w.state)],
  [/^the kept text is "(.*)"$/, (w, kept) => { w.again = fromText(kept); }],
  [/^no traverse is read$/, (w) => assert.equal(w.again, null)],
  // Results
  [/^the check "(.*)" shows "(.*)" and is a (pass|fail)$/, (w, name, value, verdict) => {
    const check = w.view.checks.find((c) => c.name === name);
    assert.equal(check.value.replaceAll("\u00a0", " "), value);
    assert.equal(check.pass, verdict === "pass");
  }],
  [/^the limit of "(.*)" is "([^"]*)"(?:, with σ₀ "(.*)")?$/, (w, name, limit, sigma0) => {
    const check = w.view.checks.find((c) => c.name === name);
    assert.equal(check.limit, limit);
    if (sigma0) assert.equal(check.also[1], sigma0);
  }],
  [/^"(.*)" is explained by "(.*)"$/, (w, name, words) => assert.equal(w.view.checks.find((c) => c.name === name).caption, words)],
  [/^"(.*)" has the note "(.*)"$/, (w, name, words) => assert.equal(w.view.checks.find((c) => c.name === name).note, words)],
  [/^the overall result is a (pass|fail)$/, (w, verdict) => assert.equal(w.view.pass, verdict === "pass")],
  [/^the observation to check first is in "(.*)"$/, (w, path) => assert.equal(w.view.checkFirst.path, path)],
  [/^the tool explains that there is no solution$/, (w) => assert.ok(w.view.unsolved.length > 10)],
  [/^the misclosure on the plan is (.*) m$/, (w, metres) => {
    assert.equal(w.plan.misclosure.toFixed(4), metres);
    assert.ok(Math.abs(w.plan.misclosure - w.outcome.result.bowditch.linear_misclosure_m) < 1e-9);
  }],
  [/^the plan has (no|\d+) error ellipses$/, (w, count) => assert.equal(w.plan.stations.filter((s) => s.ellipse).length, count === "no" ? 0 : Number(count))],
  [/^the unfinished plan reaches "(.*)"$/, (w, id) => assert.equal(fromEntry(w.state).stations.at(-1).id, id)],
  // Grid transformation: common points
  [/^a new grid transformation$/, (w) => { w.grid = new Grid(g.blank()); }],
  [/^the example transformation$/, (w) => { w.grid = new Grid(gridExample()); }],
  [/^I paste these common points at (\d+),(\d+):$/, (w, r, c, lines) => {
    w.grid.state = g.pasteBlock(w.grid.state, { r: Number(r), c: Number(c) }, lines.replaceAll("|", "\t")).state;
  }],
  [/^I set "(.*)" to "(.*)"$/, (w, path, value) => { w.grid.state = g.set(w.grid.state, path, g.tidy(path, value)); }],
  [/^I switch off point (\d+)$/, (w, row) => { w.grid.state = g.set(w.grid.state, `common.${row - 1}.use`, false); }],
  [/^the transformation is "(.*)"$/, (w, status) => assert.equal(w.grid.outcome.status, status, JSON.stringify(w.grid.outcome.problems))],
  [/^"(.*)" holds "(.*)"$/, (w, path, value) => assert.equal(g.get(w.grid.state, path), value)],
  [/^the scale is near (.*)$/, (w, scale) => assert.ok(Math.abs(w.grid.outcome.result.a_to_b.scale - scale) < 5e-5)],
  [/^there are (\d+) rows of common points$/, (w, rows) => assert.equal(w.grid.state.common.length, Number(rows))],
  [/^the problem is "(.*)"$/, (w, words) => assert.ok(w.grid.outcome.problems.some((p) => p.message.includes(words)))],
  [/^the cell "(.*)" has the problem "(.*)"$/, (w, path, words) => {
    assert.ok(w.grid.outcome.problems.find((p) => p.path === path)?.message.includes(words), JSON.stringify(w.grid.outcome.problems));
  }],
  [/^I copy the common points from (\d+),(\d+) to (\d+),(\d+)$/, (w, ...places) => { w.clipboard = g.copyBlock(w.grid.state, range(places), () => "0.0"); }],
  [/^the copied text is:$/, (w, lines) => assert.equal(w.clipboard, lines.replaceAll("|", "\t"))],
  [/^I clear the common points from (\d+),(\d+) to (\d+),(\d+)$/, (w, ...places) => { w.grid.state = g.clearBlock(w.grid.state, range(places)); }],
  [/^saving and opening gives the same transformation$/, (w) => assert.deepEqual(g.fromFile(JSON.parse(JSON.stringify(g.toFile(w.grid.state).file))), w.grid.state)],
  [/^the results mention "(.*)"$/, (w, words) => assert.ok(JSON.stringify(w.grid.view).includes(words))],
  [/^the results do not mention the grid "(.*)"$/, (w, words) => assert.ok(!JSON.stringify(w.grid.view).includes(words))],
  [/^the check "(.*)" is a (pass|fail)$/, (w, name, verdict) => assert.equal(w.grid.view.checks.find((c) => c.name === name).pass, verdict === "pass")],
  [/^the check "(.*)" has nothing to compare$/, (w, name) => {
    assert.equal(w.grid.view.checks.find((c) => c.name === name).pass, null);
    assert.equal(w.grid.view.pass, null);
  }],
  [/^the fact "(.*)" is "(.*)"$/, (w, name, value) => assert.equal(w.grid.view.facts.find(([n]) => n === name)[1], value)],
  [/^the point to check first is in row (\d+)$/, (w, row) => assert.equal(w.grid.view.checkFirst.path, `common.${row - 1}.id`)],
  [/^the worked example agrees with the calculation$/, (w) => {
    const { result } = w.grid.outcome;
    const [point] = result.common_points;
    const to = w.grid.state.direction === "a_to_b" ? point.computed_b : point.computed_a;
    formula(result, w.grid.state).example.forEach((line, i) => {
      // Works out the text with its own numbers, as a person with a calculator would.
      const [, sum, shown] = line.replaceAll("−", "-").match(/= (.*) = (.*)$/);
      const [shift, s1, a, x, s2, b, y] = sum.match(/^(\S+) ([+-]) (\S+) × (\S+) ([+-]) (\S+) × (\S+)$/).slice(1);
      const value = Number(shift) + Number(s1 + a) * x + Number(s2 + b) * y;
      assert.ok(Math.abs(value - [to.e, to.n][i]) < 0.0005, line);
      assert.equal(shown, [to.e, to.n][i].toFixed(3));
    });
  }],
  // Grid transformation: the list
  [/^I open the example list$/, (w) => w.grid.open(text("examples/grid/site-points.csv"))],
  [/^I open a list with the text "(.*)"$/, (w, content) => w.grid.open(lineBreaks(content))],
  [/^I open a list of (\d+) points$/, (w, points) => {
    w.started = performance.now();
    w.grid.open(["Point,Easting,Northing,Code", ...Array.from({ length: Number(points) }, (_, i) => `P${i},${463218.442 + (i % 500) / 10},318406.917,X`)].join("\n"));
  }],
  [/^the list has (\d+) points$/, (w, points) => assert.equal(lists.count(w.grid.state.list), Number(points))],
  [/^there is no list$/, (w) => assert.equal(w.grid.state.list, null)],
  [/^the columns are (-?\d+), (-?\d+) and (-?\d+)$/, (w, point, easting, northing) => {
    const { id, e, n } = w.grid.state.list;
    assert.deepEqual([id, e, n], [point, easting, northing].map(Number));
  }],
  [/^the first lines of the export are:$/, (w, lines) => assert.ok(w.grid.export.startsWith(`${lines}\n`), w.grid.export.slice(0, 300))],
  [/^the export has the line "(.*)"$/, (w, line) => assert.ok(w.grid.export.split(/\r?\n/).includes(lineBreaks(line)), w.grid.export.slice(0, 900))],
  [/^the export is "(.*)"$/, (w, content) => assert.equal(w.grid.export, lineBreaks(content))],
  [/^the last line of the export is converted$/, (w) => assert.match(w.grid.export.trimEnd().split("\n").at(-1), /^P49999,.*,X,\d+\.\d{3},\d+\.\d{3}$/)],
  [/^it takes less than (\d+) seconds$/, (w, seconds) => assert.ok(performance.now() - w.started < seconds * 1000)],
  [/^the table shows (\d+) of them, and copying the whole table copies all of them$/, (w, shown) => {
    const [table] = convertedTab(w.grid.state, w.grid.converted).tables;
    assert.equal(table.rows.length, Number(shown));
    const all = table.copy({ top: 0, left: 0, bottom: shown - 1, right: 5 });
    assert.equal(all.split("\n").length, lists.count(w.grid.state.list));
    assert.equal(table.copy({ top: 0, left: 0, bottom: 1, right: 0 }), "P0\nP1");
  }],
  [/^(\d+) rows have no position$/, (w, rows) => {
    assert.equal(lists.unread(w.grid.state.list), Number(rows));
    assert.match(convertedTab(w.grid.state, w.grid.converted).note, /without coordinates/);
  }],
  [/^the list is (not )?in the other grid$/, (w, not) => {
    const points = w.grid.outcome.result.common_points;
    const [here, there] = w.grid.state.direction === "a_to_b" ? ["a", "b"] : ["b", "a"];
    assert.equal(lists.isInOtherGrid(w.grid.state.list, points.map((p) => p[here]), points.map((p) => p[there])), !not);
  }],
  [/^I add the point "(.*)" at "(.*)", "(.*)"$/, (w, id, e, n) => { w.grid.state = { ...w.grid.state, list: lists.addPoint(w.grid.state.list, { id, e, n }) }; }],
  // Files
  [/^saving gives the same traverse as the file$/, (w) => assert.deepEqual(t.toFile(w.state).file, w.file)],
  [/^the saved file has no "(.*)"$/, (w, key) => assert.ok(!(key in t.toFile(w.state).file))],
  [/^the saved file has "(.*)" (\d+)$/, (w, key, value) => assert.equal(t.toFile(w.state).file[key], Number(value))],
];

run(fileURLToPath(new URL("features/app", root)), steps, { createWorld: () => new World() });
