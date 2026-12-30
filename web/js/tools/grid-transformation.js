// The transformation between two grids, such as the national grid and a site grid.

import { dialog } from "../shell.js";
import { h } from "../dom.js";
import { mountTransformation } from "../transformation/screen.js";

export const tool = {
  id: "grid-transformation",
  summary: "Parameters",
  tabs: [["common", "Common points"], ["converted", "Converted points"]],
  invite: {
    title: "Enter two or more points that you know in both grids",
    text: "Type or paste their coordinates in the common points table. Then open a CSV file with the points to convert.",
  },
};

export const METHOD = [
  ["Transformation", [
    "E′ = E₀ + K (E cos θ − N sin θ)",
    "N′ = N₀ + K (N cos θ + E sin θ)",
    "θ is the rotation, K is the scale, and E₀ and N₀ are the shifts. Shapes and angles do not change.",
    "Whole circle bearing in the second grid = bearing in the first grid − θ.",
    "The formulas are those of Schofield and Breach, Engineering Surveying, 6th edition (2007), section 12.5 and equation 13.6.",
  ]],
  ["Fit to the common points", [
    "Two points give the four parameters exactly. More points give them by least squares: the sum of the squared residuals is the smallest possible. Every point has the same weight.",
    "Residual = computed − known, in the second grid. RMS = √(sum of the squared residual lengths ÷ number of points).",
    "Fixed at 1 keeps the distances as they are. Entered uses the scale factor from the first grid to the second.",
    "The points are converted back with the inverse of the same transformation.",
  ]],
  ["Ground and grid distances", [
    "National grid distances differ from distances on the ground by the local scale factor. A site grid that was set out with ground distances therefore has a scale that is not exactly 1.",
    "Nothing is rounded during the calculation.",
  ]],
];

export function explain() {
  dialog("Grid transformation", METHOD.map(([title, lines]) => [h("h3", {}, title), h("ul", {}, lines.map((l) => h("li", {}, l)))]).flat());
}

export const mount = (container) => mountTransformation(container, tool);
