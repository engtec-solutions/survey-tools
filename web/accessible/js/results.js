// The results of a tool as one page. The data comes from the module of the tool in js/tools/, so
// both versions show the same text.

import { h } from "../../js/dom.js";
import { stillPlan } from "../../js/plan.js";
import { details, link, list, summary, table, tag } from "./parts.js";

const VERDICTS = new Map([[true, ["pass", "Every check is within its limit."]], [false, ["fail", "At least one check is outside its limit."]], [null, ["no check", "There is nothing to compare."]]]);
export const verdict = (pass) => VERDICTS.get(pass)[0];
const verdictTag = (pass) => tag(verdict(pass).replace(/^./, (c) => c.toUpperCase()), verdict(pass).replace(" ", "-"));

/** `extra` is what the results are about, such as "pass" or "not ready". */
export const resultsTitle = (name, view) => `${name}: ${!view ? "not ready" : view.unsolved ? "no solution" : verdict(view.pass)}`;

/** `address` gives the page for a cell. */
export function resultParts({ view, address, plan, art, close = [] }) {
  if (view.unsolved) return [h("p", {}, view.unsolved)];
  const [first, ...others] = view.tabs.flatMap((t) => t.tables);
  const shown = h("div", { class: "drawing" });
  drawing(shown, plan, art);
  return [
    h("div", { class: `verdict ${verdict(view.pass).replace(" ", "-")}` }, h("p", {}, VERDICTS.get(view.pass)[1]),
      view.checkFirst ? h("p", {}, view.firstWords[0], link(view.checkFirst.name, address(view.checkFirst.path)), view.firstWords[1]) : null),
    (view.notes ?? []).map((n) => h("p", { class: "inset" }, n)),
    h("h2", {}, view.checks.length === 1 ? "Check" : "Checks"),
    view.checks.map((c) => h("div", { class: "check" }, h("h3", {}, c.name), summary([
      ["Result", h("span", {}, h("strong", {}, c.value), " ", verdictTag(c.pass))], ["Limit", c.limit],
      ...(c.also ? [["Also", `${c.also[0]}, limit ${c.also[1]}`]] : []),
      ...(c.caption ? [["Based on", c.caption]] : []), ...(c.note ? [["Note", c.note]] : [])]))),
    h("h2", {}, first.title),
    table({ ...first, title: first.title }),
    h("h2", {}, "Plan"), shown,
    h("h2", {}, "Details"),
    h("div", { class: "group" },
      details("Values of the calculation", summary(view.facts, { "data-facts": "" })),
      view.formula ? details(`Formulas: ${view.formula.title}`, h("div", { class: "formula" }, view.formula.lines.map((l) => h("p", {}, l)), h("h3", {}, "Example"), view.formula.example.map((l) => h("p", {}, l)))) : null,
      others.map((t) => details(t.title, table(t))), close),
  ];
}

/** The plan at the size of its place, so that its letters are never small. */
function drawing(place, plan, art) {
  let width = 0;
  const caption = h("p", { class: "hint" });
  new ResizeObserver(([{ contentRect }]) => {
    const now = Math.round(contentRect.width);
    if (now === width || now === 0) return;
    width = now;
    requestAnimationFrame(() => {
      const height = Math.round(Math.max(260, Math.min(480, width * 0.7)));
      const { element, enlarge } = stillPlan(plan, width, height, width < 500 ? 46 : 64, art);
      const text = art ? art.legend(plan, enlarge) : null;
      caption.textContent = text && enlarge > 0 ? `${text.size}. Drawn ${text.times} times larger than the plan.` : "";
      place.replaceChildren(element, caption);
    });
  }).observe(place);
}

/** What is still needed or wrong, with a link to each value. `place` gives the words for a cell. */
export function todoParts({ problems, address, place }) {
  const part = (title, items) => (items.length === 0 ? [] : [h("h2", {}, title), list(items.map((p) => {
    const text = p.path ? place(p.path) : p.message;
    return [link(text, address(p.path)), p.path && !p.missing ? `: ${p.message}` : ""];
  }))]);
  const wrong = problems.filter((p) => !p.missing);
  const missing = problems.filter((p) => p.missing);
  return [
    ...part(wrong.length === 1 ? "Correct this value" : "Correct these values", wrong),
    ...part(missing.length === 1 ? "One value is still needed" : `${missing.length} values are still needed`, missing),
  ];
}

/** Every part is open on paper. The parts that were closed are closed again after it. */
let opened = [];
addEventListener("beforeprint", () => {
  opened = [...document.querySelectorAll("main details:not([open])")];
  for (const d of opened) d.open = true;
});
addEventListener("afterprint", () => { for (const d of opened) d.open = false; });
