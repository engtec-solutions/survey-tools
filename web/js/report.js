// The printed report of a traverse tool. It is built just before printing.

import { h } from "./dom.js";
import { angle, metres } from "./format.js";
import { stillPlan } from "./plan.js";
import { legend } from "./plan-model.js";
import { checksTable, dataTable, factsList } from "./results-pane.js";

/** The title, the name of the job and the date. */
export function reportHead(title, name, kind, logo) {
  const date = new Date().toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" });
  return h("header", {},
    h("div", {}, h("h1", {}, title), h("p", {}, h("strong", {}, name), kind)),
    h("div", {}, h("img", { src: logo, alt: "Engtec Solutions Ltd", width: 150, height: 30 }), h("p", {}, date)));
}

export function report({ tool, done, view, plan, logo }) {
  const { file, result } = done;
  const drawing = stillPlan(plan, 1000, 520);
  const text = legend(plan, drawing.enlarge);
  const points = [["Start", file.start], ["Start reference", file.start_ref]];
  if (result.kind === "link") points.push(["End", file.end], ["End reference", file.end_ref]);
  const setting = (s) => `${s.label} ${s.before} ${s.value(file)}${s.unit ?? ""} ${s.after}`.replace(/\s+/g, " ").replace(" ″", "″").trim();
  return [
    reportHead(tool.report, file.name || "Traverse", result.kind === "loop" ? ", closed loop" : ", link traverse", logo),
    checksTable(view.checks),
    factsList(view.facts),
    h("figure", {}, drawing.element,
      drawing.enlarge > 0 ? h("figcaption", {}, `${text.size}. ${text.what} drawn ${text.times} times larger than the plan.`) : null),
    ...view.tabs.flatMap((t) => t.tables.map((table) => dataTable(table))),
    h("h2", {}, "Input"),
    dataTable({
      title: "Control points",
      columns: [["Point", "text"], ["Name", "text"], ["Easting (m)", "number"], ["Northing (m)", "number"]],
      rows: points.map(([title, p]) => ({ cells: [title, p.id, metres(p.e), metres(p.n)] })),
    }),
    dataTable({
      title: "Observations",
      columns: [["Station", "text"], ["From", "text"], ["To", "text"], ["Observed angle", "number"], ["Distance to the next station (m)", "number"]],
      rows: result.bowditch.angles.map((a, i) => ({
        cells: [a.at, a.back, a.forward, angle(a.observed_dms), file.legs[i] ? metres(file.legs[i].dist) : ""],
      })),
    }),
    ...Map.groupBy(tool.settings, (s) => s.group).entries().map(([title, list]) => h("p", {}, `${title}: ${list.map(setting).join("; ")}.`)),
  ];
}
