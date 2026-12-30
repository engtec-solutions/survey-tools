// The front page: every tool, with a drawing from the tool itself.

import { calculate, fitGrid, ready } from "./calculator.js";
import { h } from "./dom.js";
import { stillPlan } from "./plan.js";
import { fromResult } from "./plan-model.js";
import { asset } from "./shell.js";
import { TOOLS } from "./tools.js";
import { ART, model } from "./transformation/plan.js";
import * as grid from "./transformation/state.js";
import { evaluate, fromFile } from "./traverse.js";

/** The drawing of a card, as arguments for stillPlan. */
const example = async (file) => (await fetch(asset(`examples/${file}`))).json();
const traverse = (file, method) => async () => [fromResult(evaluate(fromFile(await example(file)), calculate), method), 58];
const DRAWINGS = {
  bowditch: traverse("link-traverse.json", "bowditch"),
  "least-squares": traverse("loop-traverse.json", "least_squares"),
  "grid-transformation": async () => {
    const state = grid.fromFile(await example("grid/site-grid.json"));
    return [model(state, grid.evaluate(state, fitGrid), null, "a"), 70, ART];
  },
};

export async function mountHome(container) {
  const cards = TOOLS.map((tool) => {
    const picture = h("div", { class: "picture" });
    return { tool, picture, element: h("a", { class: "tool", href: asset(`${tool.id}/`) },
      picture, h("div", { class: "tool-text" }, h("h2", {}, tool.title), h("p", {}, tool.summary), h("span", { class: "button primary" }, "Open"))) };
  });
  container.append(h("div", { class: "home" },
    h("div", { class: "home-head" }, h("h1", {}, "Surveying tools from Engtec"),
      h("p", {}, "Free to use in your browser. Your data stays on your device.")),
    h("div", { class: "tools" }, cards.map((c) => c.element))));

  await ready();
  await Promise.all(cards.filter((c) => DRAWINGS[c.tool.id]).map(async ({ tool, picture }) => {
    const [plan, pad, art] = await DRAWINGS[tool.id]();
    picture.append(stillPlan(plan, 760, 400, pad, art).element);
  }));
}
