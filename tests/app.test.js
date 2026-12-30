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
const { toCsv } = await import("../web/js/csv.js");
const { history } = await import("../web/js/history.js");
const { clearBlock, copyBlock, pasteBlock, pasteControl, pasteObservations, readBlock } = await import("../web/js/paste.js");
const { fromEntry, fromResult } = await import("../web/js/plan-model.js");
const { fromText, toText } = await import("../web/js/store.js");
const { SITE, TOOLS, VERSION } = await import("../web/js/tools.js");
const modules = new Map(await Promise.all(TOOLS.map(async (tool) => [tool.id, (await tool.load()).tool])));

const example = (name) => JSON.parse(text(`examples/${name}.json`));
const block = (lines) => readBlock(lines.replaceAll("|", "\t"));

const sheet = (table) => (table === "observations" ? table : "control");
const range = (places) => {
  const [top, left, bottom, right] = places.map(Number);
  return { top, left, bottom, right };
};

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
  [/^the version on the screen is the version of the calculator$/, () => assert.equal(text("Cargo.toml").match(/^version = "(.*)"$/m)[1], VERSION)],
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
  // Files
  [/^saving gives the same traverse as the file$/, (w) => assert.deepEqual(t.toFile(w.state).file, w.file)],
  [/^the saved file has no "(.*)"$/, (w, key) => assert.ok(!(key in t.toFile(w.state).file))],
  [/^the saved file has "(.*)" (\d+)$/, (w, key, value) => assert.equal(t.toFile(w.state).file[key], Number(value))],
];

run(fileURLToPath(new URL("features/app", root)), steps, { createWorld: () => new World() });
