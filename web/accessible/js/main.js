// Connects the form, the calculator (WebAssembly) and the results.

import init, { adjust_traverse as adjustTraverse } from "../../pkg/traverse_wasm.js";
import * as csv from "../../js/csv.js";
import { download, fileName } from "../../js/dom.js";
import { versionText } from "../../js/problem.js";
import * as form from "./form.js";
import { show } from "./results.js";

const $ = (id) => document.getElementById(id);
const results = $("results");
$("version").textContent = versionText();
const calculate = (traverse) => JSON.parse(adjustTraverse(traverse));

function say(text) {
  $("status").textContent = text;
}

function resultsCsv(traverse, result) {
  const { bowditch, least_squares: ls } = result;
  return csv.toCsv([
    ...csv.inputLines(traverse, result), ...csv.standardErrorLines(traverse),
    ...csv.misclosureLines(bowditch), ...csv.varianceLines(ls),
    ...csv.bowditchLines(bowditch), ...csv.leastSquaresLines(ls), ...csv.comparisonLines(result.comparison),
  ]);
}

/** Marks the results as old, so that nobody uses them with the new input. */
function inputChanged() {
  if (results.hidden) return;
  results.classList.add("stale");
  $("stale").hidden = false;
  $("csv").disabled = true;
  $("print").disabled = true;
}

function hideResults() {
  results.hidden = true;
  results.classList.remove("stale");
}

function submit(event) {
  event.preventDefault();
  say("");
  const { traverse, errors } = form.read();
  const result = calculate(JSON.stringify(traverse));
  if (errors.length > 0 || !result.ok) {
    hideResults();
    // Messages about text that is not a number come first: they replace "enter a value" messages.
    form.showErrors([...errors, ...(result.errors ?? [])]);
    return;
  }
  form.showErrors([]);
  results.classList.remove("stale");
  show(results, traverse, result);
  $("csv").addEventListener("click", () =>
    download(`${fileName(traverse.name)}-results.csv`, "text/csv;charset=utf-8", resultsCsv(traverse, result)));
  $("print").addEventListener("click", () => window.print());
  $("h-results").focus();
}

/** Puts the text of a file in the form. A file with missing values opens, so it can be completed. */
function open(text, name) {
  const { errors = [] } = calculate(text);
  const problem = errors.find((e) => e.kind !== "value");
  if (problem) {
    say(`${name} was not opened. ${problem.message}`);
    return;
  }
  form.write(JSON.parse(text));
  hideResults();
  say(`${name} is open. Select Calculate to see the results.`);
}

function save() {
  const { traverse, errors } = form.read();
  form.showErrors(errors);
  if (errors.length > 0) return;
  download(`${fileName(traverse.name)}.json`, "application/json", `${JSON.stringify(traverse, null, 2)}\n`);
  say("The traverse is saved in your downloads folder.");
}

async function start() {
  form.setUp(inputChanged);
  try {
    await init();
  } catch {
    say("The calculator did not load. Check your connection. Then load this page again.");
    $("calculate").disabled = true;
    return;
  }
  $("form").addEventListener("submit", submit);
  $("save").addEventListener("click", save);
  $("clear").addEventListener("click", () => {
    form.clear();
    hideResults();
    say("The form is clear.");
  });
  $("open").addEventListener("click", () => $("file").click());
  $("file").addEventListener("change", async (event) => {
    const [file] = event.target.files;
    if (file) open(await file.text(), file.name);
    event.target.value = ""; // so that the same file can be opened again
  });
  for (const button of document.querySelectorAll("[data-example]")) {
    button.addEventListener("click", async () => {
      const response = await fetch(`../examples/${button.dataset.example}.json`);
      if (response.ok) open(await response.text(), "The example");
      else say("The example did not load. Check your connection.");
    });
  }
  document.documentElement.dataset.ready = "true";
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("../sw.js").catch(() => {});
}

start();
