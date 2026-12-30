// The list of tools on the site. To add a tool: add it here, write its module in js/tools/ with a
// mount(container) function, and add a page for it. CONTRIBUTING.md has the steps.

export const SITE = "Engtec Survey Tools";
export const VERSION = "0.1.0";

export const TOOLS = [
  {
    id: "bowditch",
    title: "Bowditch traverse",
    summary: "Balance the angles, share the misclosure in proportion to the leg lengths and check the accuracy ratio.",
    load: () => import("./tools/bowditch.js"),
  },
  {
    id: "least-squares",
    title: "Least squares traverse",
    summary: "Weight each observation by its standard error. Get error ellipses and find the observation that does not fit.",
    load: () => import("./tools/least-squares.js"),
  },
  {
    id: "grid-transformation",
    title: "Grid transformation",
    summary: "Convert coordinates between the national grid and a site grid, from points that you know in both. Convert a whole CSV file at once.",
    load: () => import("./tools/grid-transformation.js"),
  },
];
