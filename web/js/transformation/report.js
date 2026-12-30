// The printed report of a grid transformation. It is built just before printing.

import { h } from "../dom.js";
import { metres } from "../format.js";
import { stillPlan } from "../plan.js";
import { reportHead } from "../report.js";
import { checksTable, dataTable, factsList, formulaBox } from "../results-pane.js";
import { ART } from "./plan.js";
import { convertedTab } from "./results.js";

/** The most points on paper. More than this is a file and not a report. */
const MOST_ROWS = 2000;
const SCALES = { computed: "computed from the common points", one: "fixed at 1", entered: "entered" };

export function report({ state, outcome, view, plan, converted, logo }) {
  const { file, result } = outcome;
  const drawing = stillPlan(plan, 1000, 520, 64, ART);
  const text = ART.legend(plan, drawing.enlarge);
  const list = convertedTab(state, converted, MOST_ROWS);
  return [
    reportHead("Grid transformation", file.name || "Transformation", `, ${view.title}`, logo),
    checksTable(view.checks),
    ...view.notes.map((n) => h("p", {}, n)),
    factsList(view.facts),
    h("p", {}, `Scale: ${SCALES[file.scale.mode]}. Common points used: ${result.points_used}. The parameters are for ${view.title}.`),
    formulaBox(view.formula),
    h("figure", {}, drawing.element,
      h("figcaption", {}, `Drawn in ${plan.system}.${drawing.enlarge > 0 ? ` ${text.size}. Residuals drawn ${text.times} times larger than the plan.` : ""}`)),
    dataTable({
      title: "Common points",
      columns: [["Point", "text"], ...file.systems.flatMap((s) => [[`${s} E`, "number"], [`${s} N`, "number"]]), ["Used", "text"]],
      rows: file.common_points.map((c) => ({ cells: [c.id, metres(c.a.e), metres(c.a.n), metres(c.b.e), metres(c.b.n), c.use ? "Yes" : "No"] })),
    }),
    ...view.tabs.flatMap((t) => t.tables.map((table) => dataTable(table))),
    ...(state.list ? [...list.tables.map((table) => dataTable(table)), list.note ? h("p", {}, list.note) : null].filter(Boolean) : []),
  ];
}
