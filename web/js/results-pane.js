// The results: tabs, tables, and what to do when there is no result yet.

import { h } from "./dom.js";
import { spreadsheet } from "./grid.js";

/** A table of results. Tables are data, so that the screen and the printed report share them. */
export function dataTable({ title, columns, rows, foot, copy, remove }, select) {
  // The cells can be selected and copied on the screen. Tab goes to the first one.
  const spot = (r, c) => (select ? { "data-r": r, "data-c": c, tabindex: r + c === 0 ? "0" : "-1" } : {});
  const cells = (list, r) => list.map((text, i) =>
    h(i === 0 ? "th" : "td", { scope: i === 0 ? "row" : null, class: columns[i][1], ...spot(r, i) }, text));
  const table = h("table", { class: "data" },
    h("caption", {}, title),
    h("thead", {}, h("tr", {}, columns.map(([name, kind], c) =>
      h("th", { scope: "col", class: kind, "data-pick": select ? "col" : null, "data-pick-col": c }, name)))),
    h("tbody", {}, rows.map(({ cells: list, path, flagged }, r) => {
      const row = h("tr", { class: flagged ? "flagged" : null }, cells(list, r));
      if (select && path) row.addEventListener("click", () => select(path, false));
      return row;
    })),
    foot ? h("tfoot", {}, h("tr", {}, cells(foot, rows.length))) : null);
  if (select) spreadsheet(table, { copy, remove });
  return table;
}

/** A check can pass, fail, or have nothing to compare. */
const verdictOf = (pass) => (pass === null ? "No check" : pass ? "Pass" : "Fail");

export function checksTable(checks) {
  return h("table", { class: "checks" },
    h("thead", {}, h("tr", {}, ["Check", "Result", "Limit", ""].map((t) => h("th", { scope: "col" }, t)))),
    h("tbody", {}, checks.map((c) => h("tr", { class: verdictOf(c.pass).toLowerCase().replace(" ", "-") },
      h("th", { scope: "row" }, c.name, c.caption ? h("small", {}, c.caption) : null, c.note ? h("small", { class: "note" }, c.note) : null),
      h("td", {}, h("span", { class: "value" }, c.value), c.also ? h("small", {}, c.also[0]) : null),
      h("td", {}, h("span", { class: "limit" }, c.limit), c.also ? h("small", {}, c.also[1]) : null),
      h("td", {}, h("span", { class: "verdict" }, verdictOf(c.pass)))))));
}

export const factsList = (facts) =>
  h("dl", { class: "facts" }, facts.map(([name, value]) => h("div", {}, h("dt", {}, name), h("dd", {}, value))));

/** Formulas with their numbers, and an example. */
export const formulaBox = ({ title, lines, example }) => h("div", { class: "formula" },
  h("h3", {}, title), h("p", { class: "lines" }, lines.map((l) => h("span", {}, l))), example.map((l) => h("p", {}, l)));

export function resultsPane({ tool, select, examples }) {
  // The tabs are there before the first result.
  const titles = [["summary", tool.summary ?? "Summary"], ...tool.tabs];
  const verdict = h("span", { class: "overall", role: "status" });
  const body = h("div", { class: "results-body", id: "results-body", role: "tabpanel", tabindex: "0" });
  const tabs = titles.map(([id, title]) => {
    const tab = h("button", { type: "button", role: "tab", id: `tab-${id}`, "aria-controls": "results-body" }, title);
    tab.addEventListener("click", () => open(id));
    return [id, tab];
  });
  const list = h("div", { class: "tabs", role: "tablist", "aria-label": "Results" }, tabs.map(([, tab]) => tab));
  list.addEventListener("keydown", (event) => {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!move) return;
    const at = tabs.findIndex(([id]) => id === current);
    const [id, tab] = tabs[(at + move + tabs.length) % tabs.length];
    open(id);
    tab.focus();
  });
  let current = "summary";
  let shown = null;

  function open(id) {
    current = id;
    body.scrollTop = 0;
    render();
  }
  function render() {
    for (const [id, tab] of tabs) {
      tab.setAttribute("aria-selected", id === current);
      tab.tabIndex = id === current ? 0 : -1;
    }
    body.setAttribute("aria-labelledby", `tab-${current}`);
    body.replaceChildren(...content());
  }
  function content() {
    if (!shown) return [];
    if (shown.status === "blank") {
      return [h("div", { class: "invite" },
        h("h2", {}, tool.invite.title),
        h("p", {}, tool.invite.text),
        h("div", { class: "row" }, examples()))];
    }
    if (shown.status !== "done") return [todo(shown.problems)];
    const { view } = shown;
    if (view.unsolved) return [h("div", { class: "invite" }, h("h2", {}, "There is no solution"), h("p", {}, view.unsolved))];
    if (current !== "summary") {
      const tab = view.tabs.find((t) => t.id === current);
      return [...tab.tables.map((t) => dataTable(t, select)), tab.note ? h("p", { class: "table-note" }, tab.note) : null].filter(Boolean);
    }
    let first = null;
    if (view.checkFirst) {
      const [before, after] = view.firstWords;
      first = h("p", { class: "check-first" }, before,
        h("button", { type: "button", class: "link" }, view.checkFirst.name),
        after);
      first.querySelector("button").addEventListener("click", () => select(view.checkFirst.path, true));
    }
    return [h("div", { class: "summary" }, first, (view.notes ?? []).map((n) => h("p", { class: "note-line" }, n)), h("div", {}, checksTable(view.checks), view.formula ? formulaBox(view.formula) : null), factsList(view.facts))];
  }
  function todo(problems) {
    const wrong = problems.filter((p) => !p.missing);
    const missing = problems.filter((p) => p.missing);
    const item = (p, text) => {
      if (!p.path) return h("li", {}, p.message);
      const button = h("button", { type: "button", class: "link" }, text);
      button.addEventListener("click", () => select(p.path, true));
      return h("li", {}, button, p.missing ? null : `: ${p.message}`);
    };
    const part = (title, list, limit, kind) => list.length === 0 ? null : h("section", { class: kind },
      h("h2", {}, title),
      h("ul", {}, list.slice(0, limit).map((p) => item(p, p.place)),
        list.length > limit ? h("li", {}, `and ${list.length - limit} more`) : null));
    return h("div", { class: "todo" },
      part(wrong.length === 1 ? "Correct this value" : "Correct these values", wrong, 12, "wrong"),
      part(missing.length === 1 ? "One value is still needed" : `${missing.length} values are still needed`, missing, 9, "missing"));
  }

  return {
    open,
    element: h("section", { class: "results", "aria-label": "Results" }, h("div", { class: "results-head" }, list, verdict), body),
    show(next) {
      shown = next;
      const view = next.status === "done" ? next.view : null;
      const graded = view && !view.unsolved;
      const words = graded ? verdictOf(view.pass) : "";
      verdict.textContent = words;
      verdict.className = `overall ${words.toLowerCase().replace(" ", "-")}`;
      for (const [id, tab] of tabs) tab.disabled = id !== "summary" && !graded;
      const keep = body.scrollTop;
      render();
      body.scrollTop = keep;
    },
  };
}
