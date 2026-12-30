// The scenarios in features/app. They use the modules of the page and the built calculator, and
// need no browser. Run ./build.sh first.

import assert from "node:assert/strict";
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
const { history } = await import("../web/js/history.js");
const { pasteControl, pasteObservations, readBlock } = await import("../web/js/paste.js");

const example = (name) => JSON.parse(text(`examples/${name}.json`));
const block = (lines) => readBlock(lines.replaceAll("|", "\t"));

class World {
  states = history(t.blank());
  get state() { return this.states.value; }
  set state(value) { this.states.change(value); }
  get outcome() { return t.evaluate(this.state, calculate); }
  problem(path) { return this.outcome.problems.find((p) => p.path === path); }
}

const steps = [
  // Entering
  [/^a new traverse$/, (w) => { w.states = history(t.blank()); }],
  [/^the example "(.*)"$/, (w, name) => { w.states = history(t.fromFile(example(name))); w.file = example(name); }],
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
  // Files
  [/^saving gives the same traverse as the file$/, (w) => assert.deepEqual(t.toFile(w.state).file, w.file)],
  [/^the saved file has no "(.*)"$/, (w, key) => assert.ok(!(key in t.toFile(w.state).file))],
  [/^the saved file has "(.*)" (\d+)$/, (w, key, value) => assert.equal(t.toFile(w.state).file[key], Number(value))],
];

run(fileURLToPath(new URL("features/app", root)), steps, { createWorld: () => new World() });
