// Starts the page. The page says which tool it is for in data-tool. The front page has none.

import { mountHome } from "./home.js";
import { record, watch } from "./problem.js";
import { reportProblem } from "./problem-dialog.js";
import { asset, header } from "./shell.js";
import { TOOLS } from "./tools.js";

// choose.js is about to open the accessible version.
if (document.documentElement.hidden) await new Promise(() => {});

watch(window);
const id = document.body.dataset.tool;
const entry = TOOLS.find((t) => t.id === id);
const main = document.getElementById("app");

if (entry) {
  const module = await entry.load();
  document.body.prepend(header(id, module.explain, () => reportProblem(entry.title)));
  main.append(Object.assign(document.createElement("h1"), { className: "hidden", textContent: entry.title }));
  await module.mount(main);
} else {
  document.body.prepend(header(null, null, () => reportProblem("Front page")));
  await mountHome(main).catch(record); // The drawings need the calculator. The links do not.
}
document.querySelector("nav [aria-current]")?.scrollIntoView();
document.documentElement.dataset.ready = "true";
if ("serviceWorker" in navigator) navigator.serviceWorker.register(asset("sw.js")).catch(() => {});
