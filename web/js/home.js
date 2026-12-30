// The front page: every tool, with a drawing from the tool itself.

import { calculate, ready } from "./calculator.js";
import { h } from "./dom.js";
import { stillPlan } from "./plan.js";
import { fromResult } from "./plan-model.js";
import { asset } from "./shell.js";
import { TOOLS } from "./tools.js";
import { evaluate, fromFile } from "./traverse.js";

const DRAWINGS = { bowditch: ["link-traverse", "bowditch"], "least-squares": ["loop-traverse", "least_squares"] };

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
    const [file, method] = DRAWINGS[tool.id];
    const state = fromFile(await (await fetch(asset(`examples/${file}.json`))).json());
    picture.append(stillPlan(fromResult(evaluate(state, calculate), method), 760, 400, 58).element);
  }));
}
