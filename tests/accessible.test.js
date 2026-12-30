// The scenarios in features/accessible: the accessible version, and the version that a visitor gets.
// They use the built site in dist/ and an installed Chrome, as a phone or as a computer with a mouse.

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { after } from "node:test";
import { fileURLToPath } from "node:url";
import { run } from "./gherkin.js";
import { openSite } from "./site.js";
import { tour } from "./tour.js";

const { site, browser, stop } = await openSite();
after(stop);
const file = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const quote = JSON.stringify;

/** Finds things as a user does, by their words. It is added to each page. */
const FINDER = `window.find = {
  words: (e) => e.textContent.replace(/\\s+/g, " ").trim(),
  seen: (e) => e.checkVisibility() && !e.closest(".unseen"),
  /** The words without the part that is for a screen reader only. */
  short: (e) => { const c = e.cloneNode(true); c.querySelectorAll(".unseen").forEach((u) => u.remove()); return find.words(c); },
  named: (selector, name) => [...document.querySelectorAll(selector)].filter((e) => e.checkVisibility()).find((e) => find.words(e) === name || find.short(e) === name) ?? (() => { throw new Error("There is no " + selector + " with the words: " + name + ". There is: " + [...document.querySelectorAll(selector)].map(find.words).join(" | ")); })(),
  box: (label) => document.getElementById(find.named("label", label).htmlFor),
  error: (box) => (box.getAttribute("aria-describedby") ?? "").split(" ").concat((box.closest("fieldset")?.getAttribute("aria-describedby") ?? "").split(" ")).filter((id) => id.endsWith("-error")).map((id) => find.words(document.getElementById(id))).join(" "),
  page: () => find.words(document.querySelector("main")).replaceAll("\\u00a0", " "),
};
addEventListener("click", (e) => { const a = e.target.closest?.("a[target=_blank]"); if (a && !e.defaultPrevented) { e.preventDefault(); window.opened = a.href; } });
{ const make = URL.createObjectURL; URL.createObjectURL = (blob) => { window.saved = blob.text(); return make.call(URL, blob); }; }`;

const FONTS = {
  usual: "",
  // Each reader has other fonts, so the layout must also be right with wide letters.
  wide: `* { font-family: "DejaVu Sans", Verdana, sans-serif !important; letter-spacing: .1em !important; }`,
  // The spacing of WCAG 1.4.12, and letters of two times the size.
  spaced: "* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } p { margin-bottom: 2em !important; }",
  double: "html { font-size: 200% !important; }",
};

class World {
  constructor(page) { this.page = page; }
  size = [1920, 1080];
  touch = false;
  font = "usual";
  requests = [];
  evaluate(code) { return this.page.evaluate(code); }
  until(code, what) { return this.page.until(code, what); }

  /** Waits for a page that is drawn: not the one that opens the other version. */
  async arrive() {
    await this.until(`!window.left && !document.documentElement.hidden && document.documentElement.dataset.ready === "true"`, "a page that is ready");
    await this.useFont();
  }
  async go(address) {
    await this.page.send("Page.navigate", { url: site.address + address });
    await this.arrive();
  }
  useFont() {
    return this.evaluate(`(async () => { const s = new CSSStyleSheet(); s.replaceSync(${quote(FONTS[this.font])}); document.adoptedStyleSheets = [s];
      for (let i = 0; i < 4; i += 1) await new Promise((done) => requestAnimationFrame(done)); })()`);
  }
  /** Presses the element that the code gives, with a finger or with the mouse. */
  async press(code) {
    const [x, y] = await this.evaluate(`(() => { const e = ${code}; e.scrollIntoView({ block: "center" }); const b = e.getClientRects()[0]; return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
    if (this.touch) await this.page.tap(x, y);
    else for (const type of ["mousePressed", "mouseReleased"]) await this.page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    await this.settle();
  }
  /** Lets the page finish what a press started. */
  settle() {
    return this.evaluate(`new Promise((done) => setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(done)), 60))`).catch(() => {});
  }
  async show(page) {
    await this.evaluate(`new Promise((done) => { const to = "#/" + ${quote(page)}; if (location.hash === to) return done(); addEventListener("hashchange", () => done(), { once: true }); location.hash = to; })`);
    await this.settle();
  }
  async write(label, text) {
    await this.evaluate(`(() => { const box = find.box(${quote(label)}); box.scrollIntoView({ block: "center" }); box.focus(); box.select(); })()`);
    if (text) await this.page.type(text);
    else await this.page.press("Delete");
  }
  /** Goes on with Tab until the element with the focus has these words, and no further than the end. */
  async tabTo(name) {
    const wanted = `(() => { const e = document.activeElement; if (!e || e === document.body) return false; return [find.words(e), find.short(e), ...[...(e.labels ?? [])].map(find.words)].includes(${quote(name)}); })()`;
    for (let i = 0; i < 90; i += 1) {
      if (await this.evaluate(wanted)) return;
      await this.page.press("Tab");
    }
    throw new Error(`Tab does not reach "${name}" on the page "${await this.evaluate("document.title")}"`);
  }
  async keyWrite(name, text) {
    await this.tabTo(name);
    await this.page.press("Ctrl+a");
    await this.page.type(text);
  }
  async keyPress(name, key = "Enter") {
    await this.tabTo(name);
    await this.page.press(key);
    await this.settle();
  }
  /** The text of the CSV file that the button gives. */
  async csv() {
    await this.press(`[...document.querySelectorAll("main button")].find((b) => / as CSV$/.test(find.words(b)))`);
    return this.evaluate("window.saved");
  }
}

const words = (code) => `find.words(${code})`;
const heading = `document.querySelector("h1")`;
const has = (text) => `find.page().includes(${quote(text)})`;
/** Compares with a wait, because some parts of a page come a moment later. */
async function same(w, code, value) {
  await w.until(`(${code}) === ${quote(value)}`, `${code} to be ${value}`).catch(async () => assert.equal(await w.evaluate(code), value));
}

/** The results as text, from each version. */
const FULL_RESULTS = `(async () => {
  const text = (e) => e?.textContent ?? "";
  const checks = [...document.querySelectorAll(".checks tbody tr")].map((r) => ({ name: r.querySelector("th").firstChild.textContent, value: text(r.querySelector(".value")), limit: text(r.querySelector(".limit")), verdict: text(r.querySelector(".verdict")) }));
  const facts = [...document.querySelectorAll(".facts div")].map((d) => [text(d.children[0]), text(d.children[1])]);
  const tables = [];
  for (const tab of [...document.querySelectorAll(".tabs button")].slice(1)) { tab.click();
    for (const t of document.querySelectorAll(".results-body .data")) tables.push([text(t.caption), [...t.tBodies[0].rows, ...(t.tFoot?.rows ?? [])].slice(0, 20).map((r) => [...r.cells].map(text))]); }
  return { checks, facts, tables: tables.filter(([title]) => !title.startsWith("Converted")), converted: tables.find(([title]) => title.startsWith("Converted"))?.[1].map((r) => [r[0], ...r.slice(-2)]) };
})()`;
const OWN_RESULTS = `(() => {
  const checks = [...document.querySelectorAll(".check")].map((c) => { const [value, limit] = c.querySelectorAll("dd"); return { name: c.querySelector("h3").textContent, value: value.querySelector("strong").textContent, limit: limit.textContent, verdict: value.querySelector(".tag").textContent }; });
  const facts = [...document.querySelectorAll("[data-facts] > div")].map((d) => [d.children[0].textContent, d.children[1].textContent]);
  const tables = [...document.querySelectorAll("main table")].map((t) => [t.caption.textContent, [...t.tBodies[0].rows, ...(t.tFoot?.rows ?? [])].map((r) => [...r.cells].map((c) => c.querySelector(".value").textContent))]);
  return { checks, facts, tables };
})()`;

async function fullVersion(tool, example) {
  const page = await browser.page();
  await page.before(FINDER);
  await page.open(`${site.address}${tool}/?example=${example}`);
  await page.until(`document.querySelector(".overall").textContent`);
  const results = await page.evaluate(FULL_RESULTS);
  await page.evaluate(`[...document.querySelectorAll(".toolbar button")].find((b) => b.textContent === "Export CSV").click()`);
  const csv = await page.evaluate("window.saved");
  await page.close();
  return { results, csv };
}

// ---------------------------------------------------------------- Checks of a whole page

/** The names of the violations of WCAG 2.2 AA, with the element of each one. */
async function audit(w) {
  if (!await w.evaluate("Boolean(window.axe)")) await w.evaluate(`${axe}; true`);
  return w.evaluate(`axe.run(document, { resultTypes: ["violations"], runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa", "best-practice"] }, rules: { "target-size": { enabled: true } } })
    .then((r) => { if (r.passes.length < 10) throw new Error("The checks did not run."); return r.violations.flatMap((v) => v.nodes.map((n) => v.id + ": " + n.target + " " + n.failureSummary)); })`);
}

/** What is outside the screen, or cut off. */
const outside = (width) => `(() => {
  const bad = [];
  if (document.documentElement.scrollWidth > ${width}) bad.push("The page is " + document.documentElement.scrollWidth + " wide");
  for (const e of document.querySelectorAll("body *")) {
    if (!e.checkVisibility() || e.closest(".unseen, svg, .skip, caption, .stacked thead")) continue;
    const name = e.tagName + "." + e.className + " " + String(e.matches("input") ? e.value : e.textContent).slice(0, 40);
    const b = e.getBoundingClientRect();
    if (b.width > 0 && (b.left < -0.5 || b.right > ${width} + 0.5)) bad.push(name + " is outside");
    if (e.matches("[inputmode=decimal]") && e.scrollWidth > e.clientWidth + 1) bad.push(name + " is cut off");
    if (e.matches("a, button, th, td, dd, dt, label, p, h1, h2, h3, li, summary, legend, pre") && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0) bad.push(name + " is wider than its place");
  }
  return bad;
})()`;

async function everyState(w, tool, look) {
  const problems = [];
  let states = 0;
  await tour(w, tool, async (state) => {
    states += 1;
    for (const p of await look()) problems.push(`${state}: ${p}`);
  });
  assert.ok(states >= (tool === "front page" ? 2 : 25), `${states} states`);
  assert.deepEqual(problems, []);
}

const steps = [
  // The device
  [/^a (touch|mouse) screen of (\d+) by (\d+)$/, async (w, device, ...size) => {
    w.size = size.map(Number);
    w.touch = device === "touch";
    await (w.touch ? w.page.touch(...w.size) : w.page.resize(...w.size));
  }],
  [/^the font is (usual|wide|spaced|double)$/, (w, font) => { w.font = font; }],
  [/^the browser does not keep data$/, (w) => w.page.before(`Object.defineProperty(window, "localStorage", { get() { throw new DOMException("No storage", "SecurityError"); } });`)],
  [/^JavaScript is off$/, (w) => w.page.send("Emulation.setScriptExecutionDisabled", { value: true })],
  [/^the user has forced colours$/, (w) => w.page.send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }] })],
  [/^the site is kept on the device$/, (w) => w.until(`navigator.serviceWorker.ready.then((r) => r.active.state === "activated" && Boolean(navigator.serviceWorker.controller))`)],
  [/^the connection is lost$/, (w) => w.page.offline(true)],
  // Going to pages
  [/^I go to "([^"]*)"$/, (w, address) => w.go(address)],
  [/^I go to "([^"]*)" without waiting$/, async (w, address) => {
    await w.page.send("Page.navigate", { url: site.address + address });
    await w.until(`document.readyState === "complete"`);
    w.address = address;
  }],
  [/^I go from this page to "(.*)"$/, async (w, address) => {
    await w.evaluate(`window.left = true; location.href = ${quote(site.address + address)}; 0`);
    await w.arrive();
  }],
  [/^I follow the link to the other version$/, async (w) => {
    await w.evaluate("window.left = true");
    await w.press(`document.querySelector("a[href*='version=']")`);
    await w.arrive();
  }],
  [/^I am at "(.*)"$/, async (w, address) => {
    await w.until(`location.href.split("#")[0] === ${quote(site.address + address)}`, address).catch(async () => assert.equal(await w.evaluate("location.href"), site.address + address));
    await w.arrive();
  }],
  [/^the full version was never drawn$/, async (w) => assert.equal(await w.evaluate(`sessionStorage.getItem("drawn")`), null)],
  [/^the page explains that it needs JavaScript$/, async (w) => {
    assert.match(await w.evaluate(`document.querySelector("noscript").textContent`), /need JavaScript/);
    assert.equal(await w.evaluate("location.href"), site.address + w.address);
  }],
  [/^there is a plain link to "(.*)"$/, async (w, address) => assert.equal(await w.evaluate(`document.querySelector("noscript a").href`), site.address + address)],
  [/^I open the page "(.*)"$/, (w, page) => w.show(page)],
  [/^I go back in the browser$/, async (w) => { await w.evaluate("history.back()"); await w.settle(); }],
  // Pressing and typing
  [/^I press the link "(.*)"$/, (w, name) => w.press(`find.named("a[href]", ${quote(name)})`)],
  [/^I press the button "(.*)"$/, (w, name) => w.press(`find.named("button", ${quote(name)})`)],
  [/^I press the error "(.*)"$/, (w, name) => w.press(`find.named(".errors a", ${quote(name)})`)],
  [/^I press the check box "(.*)"$/, (w, name) => w.press(`find.named("label", ${quote(name)})`)],
  [/^I choose "([^"]*)"$/, (w, name) => w.press(`find.named("label", ${quote(name)})`)],
  [/^I choose "(.*)" from the list "(.*)"$/, (w, text, label) => w.evaluate(`(() => { const s = find.box(${quote(label)}); s.value = [...s.options].find((o) => o.text === ${quote(text)}).value; s.dispatchEvent(new Event("change", { bubbles: true })); })()`)],
  [/^I open the details "(.*)"$/, (w, name) => w.press(`find.named("summary", ${quote(name)})`)],
  [/^I press the key "(.*)"$/, async (w, key) => { await w.page.press(key); await w.settle(); }],
  [/^I type "(.*)" in "(.*)"$/, (w, text, label) => w.write(label, text)],
  [/^I type this in "(.*)":$/, async (w, label, text) => { await w.write(label, text.replaceAll("|", "\t")); }],
  [/^I enter:$/, async (w, table) => { for (const [label, text] of table) await w.write(label, text); }],
  [/^I choose the file "(.*)" in "(.*)" with:$/, (w, name, label, text) => choose(w, name, label, quote(text))],
  [/^I choose the saved file in "(.*)"$/, async (w, label) => choose(w, "saved.json", label, quote(w.saved ?? await w.evaluate("window.saved")))],
  [/^I choose a file of (\d+) points in "(.*)"$/, (w, points, label) => choose(w, "long.csv", label, `["Point,Easting,Northing,Code", ...Array.from({ length: ${points} }, (_, i) => \`P\${i},\${463200 + (i % 300) / 2},\${318400 + Math.floor(i / 300) / 2},X\`)].join("\\n")`)],
  // What the page shows
  [/^the heading is "(.*)"$/, (w, text) => same(w, words(heading), text)],
  [/^the page says "(.*)"$/, (w, text) => w.until(has(text)).catch(async () => assert.fail(`"${text}" is not in: ${await w.evaluate("find.page()")}`))],
  [/^the page does not say "(.*)"$/, (w, text) => w.until(`!${has(text)}`)],
  [/^the title of the page starts with "(.*)"$/, async (w, text) => assert.ok((await w.evaluate("document.title")).startsWith(text), await w.evaluate("document.title"))],
  [/^the task "(.*)" is "(.*)"$/, (w, task, status) => same(w, words(`document.getElementById(find.named(".tasks a", ${quote(task)}).getAttribute("aria-describedby"))`), status)],
  [/^the message says "(.*)"$/, (w, text) => w.until(`document.querySelector("main .notice")?.textContent.includes(${quote(text)})`, text)],
  [/^the errors are:$/, async (w, table) => {
    await w.until(`document.querySelector(".errors")`, "a list of errors");
    assert.deepEqual(await w.evaluate(`[...document.querySelectorAll(".errors li")].map(find.words)`), table.map(([text]) => text));
  }],
  [/^"(.*)" has the error "(.*)"$/, async (w, label, text) => {
    await w.until(`document.querySelector("[aria-invalid]")`, "an error");
    const error = await w.evaluate(`find.box(${quote(label)}).getAttribute("aria-invalid") === "true" && find.error(find.box(${quote(label)}))`);
    assert.ok(error && error.startsWith("Error: ") && error.includes(text), String(error));
  }],
  [/^"([^"]*)" holds "(.*)"$/, async (w, label, text) => assert.equal(await w.evaluate(`find.box(${quote(label)}).value`), text)],
  [/^"(.*)" has a keyboard for "(.*)"$/, async (w, label, mode) => assert.equal(await w.evaluate(`find.box(${quote(label)}).inputMode`), mode)],
  // The focus
  [/^the focus is on the (heading|message|list of errors)$/, (w, what) => w.until(`document.activeElement.matches(${quote({ heading: "h1", message: ".notice", "list of errors": ".errors" }[what])})`, `the focus on the ${what}`)],
  [/^the focus is on the link "(.*)"$/, (w, name) => w.until(`document.activeElement === find.named("a", ${quote(name)})`)],
  [/^the focus is on "(.*)"$/, (w, label) => w.until(`document.activeElement === find.box(${quote(label)})`)],
  [/^the focus is in the main content$/, async (w) => assert.ok(await w.evaluate(`document.querySelector("main").contains(document.activeElement)`))],
  [/^the top of the page is in view$/, async (w) => assert.equal(await w.evaluate("scrollY"), 0)],
  [/^every control on the pages "(.*)" shows its focus$/, async (w, pages) => {
    for (const page of pages.split(", ")) {
      await w.show(page);
      await w.page.press("Tab");
      const without = await w.evaluate(`[...document.querySelectorAll("a[href], button, input, select, textarea, summary")].filter((e) => e.checkVisibility()).filter((e) => {
        e.focus(); const s = getComputedStyle(e); const b = e.getBoundingClientRect();
        return document.activeElement !== e || s.outlineStyle === "none" || parseFloat(s.outlineWidth) < 2 || b.bottom <= 0 || b.top >= innerHeight; }).map(find.words)`);
      assert.deepEqual(without, [], page);
    }
  }],
  // The data
  [/^the traverse holds "(.*)" in "(.*)"$/, async (w, value, path) => assert.equal(await w.evaluate(`${quote(path)}.split(".").reduce((v, k) => v[k], JSON.parse(localStorage.getItem("engtec.traverse.1")))`), value)],
  [/^the traverse has (\d+) rows$/, async (w, rows) => assert.equal(await w.evaluate(`JSON.parse(localStorage.getItem("engtec.traverse.1")).rows.length`), Number(rows))],
  [/^the transformation has the columns (\d+), (\d+) and (\d+)$/, async (w, ...columns) => assert.deepEqual(await w.evaluate(`(({ id, e, n }) => [id, e, n])(JSON.parse(localStorage.getItem("engtec.grid.1.list")))`), columns.slice(0, 3).map(Number))],
  [/^the cell "(.*)" of the full version holds "(.*)"$/, async (w, path, value) => assert.equal(await w.evaluate(`document.querySelector(${quote(`[data-path="${path}"]`)}).value`), value)],
  [/^the saved file is the example "(.*)"$/, async (w, example) => {
    w.saved = await w.evaluate("window.saved");
    assert.deepEqual(JSON.parse(w.saved), JSON.parse(file(`examples/${example}.json`)));
  }],
  // The same as the full version
  [/^the results are the same as in the full version of "(.*)" with "(.*)"$/, async (w, tool, example) => {
    w.full = await fullVersion(tool, example);
    const { converted, ...results } = w.full.results;
    assert.ok(results.checks.length > 0 && results.facts.length > 0 && results.tables.length > 0);
    assert.deepEqual(await w.evaluate(OWN_RESULTS), results);
  }],
  [/^the CSV file is the same as in the full version$/, async (w) => {
    assert.ok(w.full.csv.length > 200);
    assert.equal(await w.csv(), w.full.csv);
    const { converted } = w.full.results;
    if (converted) assert.deepEqual((await w.evaluate(OWN_RESULTS)).tables[0][1].map((r) => [r[0], ...r.slice(-2)]), converted);
  }],
  [/^the CSV file has the line "(.*)"$/, async (w, line) => {
    const csv = await w.csv();
    assert.ok(csv.split(/\r?\n/).includes(line), csv.slice(0, 400));
  }],
  // Reporting a problem. GitHub is never opened: the test keeps the address of the link.
  [/^GitHub is opened with "(.*)"$/, async (w, title) => {
    const url = new URL(await w.evaluate("window.opened"));
    assert.equal(url.origin + url.pathname, "https://github.com/engtec-solutions/survey-tools/issues/new");
    assert.equal(url.searchParams.get("title"), title);
  }],
  [/^the report (does not have|has) "(.*)"$/, async (w, not, text) => assert.equal((await w.evaluate(`document.querySelector("#report").textContent`)).includes(text), not === "has")],
  // Whole pages
  [/^every page of "(.*)" passes the checks in every state$/, (w, tool) => everyState(w, tool, () => audit(w))],
  [/^every page of "(.*)" fits the width in every state$/, (w, tool) => everyState(w, tool, () => w.evaluate(outside(w.size[0])))],
  [/^I print the page$/, async (w) => {
    await w.evaluate(`addEventListener("beforeprint", () => { window.shut = document.querySelectorAll("main details:not([open])").length; })`);
    const { data } = await w.page.send("Page.printToPDF", { preferCSSPageSize: true });
    assert.ok(data.length > 10000);
  }],
  [/^every table was open for the printer$/, async (w) => {
    assert.equal(await w.evaluate("window.shut"), 0);
    assert.ok(await w.evaluate(`document.querySelectorAll("main details:not([open])").length`) > 0);
  }],
  [/^every request was to this site$/, (w) => {
    assert.ok(w.requests.length > 10);
    assert.deepEqual(w.requests.filter((url) => !url.startsWith(site.address) && !/^(data|blob):/.test(url)), []);
  }],
  // The keyboard only
  [/^with the keyboard only I enter the traverse of the example "(.*)"$/, async (w, name) => {
    const data = JSON.parse(file(`examples/${name}.json`));
    const loop = data.start.id === data.end.id;
    await w.keyPress("Name and type");
    await w.keyWrite("Name of the traverse (optional)", "Keyboard");
    if (loop) {
      await w.tabTo("Link traverse");
      await w.page.press("ArrowDown");
    }
    await w.keyPress("Save and continue");
    for (const p of [data.start, data.start_ref, ...(loop ? [] : [data.end, data.end_ref])]) {
      await w.keyWrite("Name", p.id);
      await w.keyWrite("Easting (metres)", String(p.e));
      await w.keyWrite("Northing (metres)", String(p.n));
      await w.page.press("Enter"); // The usual button of the form.
      await w.settle();
    }
    await w.keyPress(`Change ${data.start.id} (start)`);
    const last = data.angles.length - 1;
    for (const [i, { at, dms }] of data.angles.entries()) {
      if (i === last) {
        await w.keyPress("Save and continue");
        await w.keyPress(`Change ${data.end.id} (end)`);
      } else if (i > 0) {
        await w.keyPress("Save and add a station after this one");
        await w.keyWrite("Name of the station", at);
      }
      for (const [k, label] of ["Degrees", "Minutes", "Seconds"].entries()) await w.keyWrite(label, String(dms[k]));
      if (i < last) await w.keyWrite("Distance to the next station (metres)", String(data.legs[i].dist));
    }
    await w.keyPress("Save and continue");
    await w.keyPress("See the results");
  }],
  [/^with the keyboard only I enter the common points of the example and convert "(.*)"$/, async (w, name) => {
    const data = JSON.parse(file("examples/grid/site-grid.json"));
    await w.keyPress("Common points");
    await w.keyPress("Add a common point");
    for (const [i, { id, a, b }] of data.common_points.entries()) {
      if (i > 0) await w.keyPress("Save and add another point");
      for (const [label, value] of [["Name", id], ["Easting in National grid", a.e], ["Northing in National grid", a.n], ["Easting in Site grid", b.e], ["Northing in Site grid", b.n]]) await w.keyWrite(label, String(value));
    }
    await w.keyPress("Save and continue");
    await w.keyPress("See the transformation");
    await w.keyPress("Add points to convert");
    await w.keyPress("Add one point");
    const [, e, n] = file("examples/grid/site-points.csv").split("\n").find((line) => line.startsWith(name)).split(",");
    for (const [label, value] of [["Name", name], ["Easting", e], ["Northing", n]]) await w.keyWrite(label, value);
    await w.keyPress("Add the point");
    await w.keyPress("See the converted points");
  }],
];

/** Puts a file in the field, as a user does with the window for files. `text` is an expression. */
const choose = (w, name, label, text) => w.evaluate(`(() => { const data = new DataTransfer(); data.items.add(new File([${text}], ${quote(name)}));
  const box = find.box(${quote(label)}); box.files = data.files; box.dispatchEvent(new Event("change", { bubbles: true })); })()`);

run(fileURLToPath(new URL("../features/accessible", import.meta.url)), steps, {
  skip: browser ? false : "Chrome was not found",
  createWorld: async () => {
    const w = new World(await browser.page());
    w.page.listen("Network.requestWillBeSent", ({ request }) => w.requests.push(request.url));
    await w.page.before(FINDER);
    // Says when a page of the full version is drawn, even for a moment.
    await w.page.before(`if (!location.pathname.includes("/accessible/") && location.protocol === "http:") new PerformanceObserver(() => sessionStorage.setItem("drawn", location.href)).observe({ type: "paint", buffered: true });`);
    return w;
  },
  endWorld: async ({ page }) => {
    const { errors } = page;
    await page.close();
    assert.deepEqual(errors, []);
  },
});
