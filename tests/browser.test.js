// The scenarios in features/browser. They use the built site in dist/ and an installed Chrome.

import assert from "node:assert/strict";
import { after } from "node:test";
import { fileURLToPath } from "node:url";
import { findChrome, launch, serve } from "./browser.js";
import { run } from "./gherkin.js";
import { TOOLS } from "../web/js/tools.js";

const path = (folder) => fileURLToPath(new URL(`../${folder}`, import.meta.url));
const chrome = findChrome();
// Without a browser the scenarios are skipped. In CI that would hide a problem, so it fails there.
if (!chrome && process.env.CI) throw new Error("Chrome was not found. Set CHROME to the program.");
const site = chrome && await serve(path("dist"));
const browser = chrome && await launch(chrome);
after(async () => {
  await browser?.stop();
  site?.stop();
});

const input = (name) => `[data-path="${name}"]`;
const quote = JSON.stringify;
const shows = (selector, words) => `document.querySelector(${quote(selector)})?.textContent.replaceAll("\\u00a0", " ").includes(${quote(words)})`;
const cursor = `document.activeElement.dataset.path`;
const spot = (r, c, table = ".observations") => `${table} [data-r="${r}"][data-c="${c}"]`;
const drawing = `document.querySelector(".plan-area .plan").innerHTML`;

const open = async (w, tool, example) => {
  await w.page.open(`${site.address}${tool}/${example ? `?example=${example}` : ""}`);
  if (example) await w.page.until(`document.querySelector(".overall").textContent`);
};

const visible = (part) => `(() => { const b = document.querySelector(${quote(part)}).getBoundingClientRect();
  return b.width > 0 && b.top >= 0 && b.left >= 0 && b.bottom <= innerHeight && b.right <= innerWidth; })()`;
/** Drops a file on the page. `text` is the source of an expression. */
const drop = (w, name, text) => w.page.evaluate(`(() => { const data = new DataTransfer(); data.items.add(new File([${text}], ${quote(name)}));
  document.querySelector(".work").dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: data })); })()`);

const steps = [
  [/^a screen of (\d+) by (\d+)$/, (w, width, height) => w.page.resize(Number(width), Number(height))],
  [/^I open the "([^"]*)" tool$/, (w, tool) => open(w, tool)],
  [/^I open the "(.*)" tool with the example "(.*)"$/, open],
  [/^I open the front page$/, (w) => w.page.open(site.address)],
  [/^it links to every tool$/, async (w) => {
    const links = await w.page.evaluate(`[...document.querySelectorAll("a.tool")].map((a) => a.href)`);
    assert.deepEqual(links, TOOLS.map((t) => `${site.address}${t.id}/`));
    await w.page.until(`document.querySelectorAll(".picture .plan").length === ${TOOLS.length}`);
  }],
  [/^I open the simple version$/, (w) => w.page.open(`${site.address}accessible/`)],
  [/^its example can be calculated$/, async (w) => {
    await w.page.click(`[data-example="link-traverse"]`);
    await w.page.until(shows("#status", "is open"));
    await w.page.click("#calculate");
    await w.page.until(shows("#results", "1 in 56 825"));
  }],
  [/^it explains the chi-squared test$/, (w) => w.page.until(shows("#results", "The limit is 2.60, from a chi-squared test with a probability of error of 5%"))],
  [/^I choose "(.*)" for "(.*)"$/, (w, value, name) => w.page.evaluate(`(() => { const list = document.querySelector(${quote(`[data-path="${name}"]`)});
    list.focus(); list.value = ${quote(value)}; list.dispatchEvent(new Event("input", { bubbles: true })); })()`)],
  [/^the page does not scroll$/, async (w) => {
    const size = await w.page.evaluate(`(() => { const d = document.documentElement; return [d.scrollWidth - innerWidth, d.scrollHeight - innerHeight]; })()`);
    assert.deepEqual(size, [0, 0]);
  }],
  [/^the observations, the plan and the results are all visible$/, async (w) => {
    for (const part of [".observations tbody tr:last-child", ".settings:last-child", ".plan-area .plan", ".checks tbody tr:last-child .verdict"]) {
      assert.ok(await w.page.evaluate(visible(part)), part);
    }
  }],
  [/^I type this from the first cell of the control points, with Tab between the cells:$/, async (w, text) => {
    await w.page.click(input("start.id"));
    for (const word of text.split(" ")) {
      await w.page.type(word);
      await w.page.press("Tab");
    }
  }],
  [/^I paste this block in the first observation:$/, async (w, text) => {
    await w.page.click(input("rows.0.name"));
    await w.page.paste(text.replaceAll("|", "\t"));
  }],
  [/^I paste this block in the selected cell:$/, (w, text) => w.page.paste(text.replaceAll("|", "\t"))],
  [/^I select "(.*)"$/, (w, name) => w.page.click(input(name))],
  [/^I type "(.*)"$/, (w, text) => w.page.type(text)],
  [/^I press "(.*)"$/, (w, key) => w.page.press(key)],
  [/^I follow "(.*)"$/, async (w, text) => {
    assert.equal(await w.page.evaluate(`document.querySelector(".switch-tool").textContent`), text);
    await w.page.click(".switch-tool");
    await w.page.until(`location.pathname.includes("least-squares") && document.documentElement.dataset.ready`);
  }],
  // Each reader has other fonts, so the layout must also be right with wide letters.
  [/^the font is (usual|wide)$/, async (w, font) => {
    if (font === "wide") {
      await w.page.evaluate(`(() => { const s = new CSSStyleSheet(); s.replaceSync('* { font-family: "DejaVu Sans", Verdana, sans-serif !important; letter-spacing: .1em !important; }');
        document.adoptedStyleSheets = [s]; return new Promise((done) => setTimeout(done, 100)); })()`);
    }
  }],
  [/^no heading or value is cut off$/, async (w) => {
    assert.deepEqual(await w.page.evaluate(`[...document.querySelectorAll(".sheet th, .sheet input[type=text], .common .turn, .setting input, .tabs button, .plan-size")]
      .filter((i) => i.offsetWidth && i.scrollWidth > i.clientWidth + 1).map((i) => i.value || i.textContent)`), []);
  }],
  // The grid transformation
  [/^the common points, the list, the plan and the results are all visible$/, async (w) => {
    for (const part of [".common tbody tr:nth-child(4) .turn", ".common-pane .settings", ".source .data tbody tr:nth-child(3)", ".points-pane > .settings:last-child", ".plan-area .plan", ".checks .verdict"]) {
      assert.ok(await w.page.evaluate(visible(part)), part);
    }
  }],
  [/^I open the file "(.*)" with:$/, (w, name, text) => drop(w, name, quote(text))],
  [/^I open a file of (\d+) points$/, async (w, points) => {
    await drop(w, "long.csv", `["Point,Easting,Northing,Code", ...Array.from({ length: ${points} }, (_, i) => \`P\${i},\${463200 + (i % 300) / 2},\${318400 + Math.floor(i / 300) / 2},X\`)].join("\\n")`);
  }],
  [/^I paste this list:$/, async (w, text) => {
    await w.page.evaluate(`document.querySelector(".source").focus()`);
    await w.page.paste(text.replaceAll("|", "\t"));
  }],
  [/^the list says "(.*)"$/, (w, words) => w.page.until(shows(".list-name", words))],
  [/^a warning says "(.*)"$/, (w, words) => w.page.until(shows(".wrong-way", words))],
  [/^I follow the link in the warning$/, (w) => w.page.click(".wrong-way button")],
  [/^there is no warning$/, (w) => w.page.until(`document.querySelector(".wrong-way").hidden`)],
  [/^I switch point (\d+) on or off$/, (w, row) => w.page.click(`[data-use="${row - 1}"]`)],
  [/^the residual of point (\d+) in E is "(.*)"$/, (w, row, value) => w.page.until(`document.querySelector(${quote(spot(row - 1, 5, ".common"))}).textContent === ${quote(value)}`)],
  [/^point (\d+) is marked as the worst$/, async (w, row) => assert.equal(await w.page.evaluate(`document.querySelector(".common .worst").dataset.row`), String(row - 1))],
  [/^the plan is drawn in "(.*)"$/, (w, side) => w.page.evaluate(`(() => { const s = document.querySelector(".side select"); s.value = ${quote(side)}; s.dispatchEvent(new Event("change")); })()`)],
  [/^the plan has the value "(.*)"$/, (w, value) => w.page.until(`[...document.querySelectorAll(".plan-area text")].some((t) => t.textContent === ${quote(value)})`)],
  [/^the direction says "(.*)"$/, (w, words) => w.page.until(shows(".direction", words))],
  [/^I add the point "(.*)", "(.*)", "(.*)"$/, async (w, id, e, n) => {
    await w.page.click(`[data-add="id"]`);
    for (const value of [id, e, n]) {
      await w.page.type(value);
      await w.page.press("Enter");
    }
  }],
  [/^a changed value is shown in less than (\d+) ms$/, async (w, limit) => {
    const time = await w.page.evaluate(`(() => { const i = document.querySelector(${quote(input("common.0.ea"))}); const t = performance.now();
      i.focus(); i.value = "463192.819"; i.dispatchEvent(new Event("input", { bubbles: true })); document.body.offsetHeight; return performance.now() - t; })()`);
    assert.ok(time < Number(limit), `${time} ms`);
  }],
  [/^I load the page again$/, async (w) => {
    await w.page.open(`${site.address}grid-transformation/`);
    await w.page.until(`document.querySelector(".overall").textContent`);
  }],
  // Blocks of cells. A place is a row and a column, both from 0.
  [/^I drag from (\d+),(\d+) to (\d+),(\d+)$/, (w, a, b, c, d) => w.page.drag(spot(a, b), spot(c, d))],
  [/^I (Shift\+)?click (\d+),(\d+)$/, (w, shift, r, c) => w.page.click(spot(r, c), shift ? 8 : 0)],
  [/^I (Shift\+)?click the number of row (\d+)$/, (w, shift, r) => w.page.click(`.observations [data-pick-row="${r - 1}"]`, shift ? 8 : 0)],
  [/^I click the title "(.*)"$/, async (w, title) => {
    const at = await w.page.evaluate(`[...document.querySelectorAll(".observations thead th")].findIndex((t) => t.textContent === ${quote(title)})`);
    await w.page.click(`.observations thead th:nth-child(${at + 1})`);
  }],
  [/^I drag over the results from (\d+),(\d+) to (\d+),(\d+)$/, (w, a, b, c, d) => w.page.drag(spot(a, b, ".data"), spot(c, d, ".data"))],
  [/^I open the tab "(.*)"$/, async (w, title) => {
    const at = await w.page.evaluate(`[...document.querySelectorAll(".tabs button")].findIndex((t) => t.textContent === ${quote(title)})`);
    await w.page.click(`.tabs button:nth-child(${at + 1})`);
  }],
  [/^the selected block is (\d+) by (\d+)$/, async (w, rows, columns) => {
    const places = await w.page.evaluate(`[...document.querySelectorAll(".in-range")].map((c) => [c.dataset.r, c.dataset.c])`);
    const count = (i) => new Set(places.map((p) => p[i])).size;
    assert.deepEqual([count(0), count(1), places.length], [Number(rows), Number(columns), rows * columns]);
  }],
  [/^no block is selected$/, async (w) => assert.equal(await w.page.evaluate(`document.querySelectorAll(".in-range").length`), 0)],
  [/^the clipboard has:$/, async (w, text) => {
    assert.equal(await w.page.clipboard(), text.replaceAll("|", "\t"));
  }],
  [/^the cursor is in "(.*)"$/, async (w, name) => assert.equal(await w.page.evaluate(cursor), name)],
  [/^the table has (\d+) rows$/, async (w, count) => assert.equal(await w.page.evaluate(`document.querySelectorAll(".observations tbody tr").length`), Number(count))],
  [/^the cell "(.*)" says "(.*)"$/, (w, name, words) => w.page.until(`document.querySelector(${quote(input(name))}).closest("td").querySelector(".cell-error").textContent.includes(${quote(words)})`)],
  [/^the cell "(.*)" holds "(.*)"$/, async (w, name, value) => assert.equal(await w.page.evaluate(`document.querySelector(${quote(input(name))}).value`), value)],
  [/^the results (?:show|say) "(.*)"$/, (w, words) => w.page.until(shows(".results-body", words))],
  [/^the verdict is "(.*)"$/, (w, verdict) => w.page.until(`document.querySelector(".overall").textContent === ${quote(verdict)}`)],
  [/^the tool is "(.*)"$/, async (w, title) => assert.equal(await w.page.evaluate(`document.querySelector("nav [aria-current]").textContent`), title)],
  [/^the plan shows the station "(.*)"$/, (w, id) => w.page.until(`[...document.querySelectorAll(".plan-area .p-label")].some((l) => l.textContent === ${quote(id)})`)],
  [/^I turn the wheel on the plan$/, async (w) => {
    w.before = await w.page.evaluate(drawing);
    await w.page.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: 1200, y: 300, deltaX: 0, deltaY: -300 });
  }],
  [/^the plan has changed$/, (w) => w.page.until(`${drawing} !== ${quote(w.before)}`, "a changed plan")],
  [/^I press the plan button "Fit"$/, (w) => w.page.click(".zoom button:last-child")],
  [/^the plan is as it was$/, (w) => w.page.until(`${drawing} === ${quote(w.before)}`, "the first plan")],
  [/^I print the report$/, async (w) => {
    const { data } = await w.page.send("Page.printToPDF", { preferCSSPageSize: true });
    assert.ok(data.length > 10000);
  }],
  [/^the report shows "(.*)"$/, async (w, words) => assert.ok(await w.page.evaluate(shows("#report", words)), words)],
  [/^the site is kept on the device$/, (w) => w.page.until(`navigator.serviceWorker.ready.then((r) => r.active.state === "activated" && Boolean(navigator.serviceWorker.controller))`)],
  [/^the connection is lost$/, (w) => w.page.offline(true)],
];

run(path("features/browser"), steps, {
  skip: chrome ? false : "Chrome was not found",
  createWorld: async () => ({ page: await browser.page() }),
  endWorld: async ({ page }) => {
    const { errors } = page;
    await page.close();
    assert.deepEqual(errors, []);
  },
});
