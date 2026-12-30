// Starts the page. The page says which tool it is for in data-tool. The front page has none.

import { mountHome } from "./home.js";
import { asset, header } from "./shell.js";
import { TOOLS } from "./tools.js";

const id = document.body.dataset.tool;
const entry = TOOLS.find((t) => t.id === id);
const main = document.getElementById("app");

if (entry) {
  const module = await entry.load();
  document.body.prepend(header(id, module.explain));
  main.append(Object.assign(document.createElement("h1"), { className: "hidden", textContent: entry.title }));
  await module.mount(main);
} else {
  document.body.prepend(header(null));
  await mountHome(main).catch(() => {}); // The drawings need the calculator. The links do not.
}
document.querySelector("nav [aria-current]")?.scrollIntoView();
document.documentElement.dataset.ready = "true";
if ("serviceWorker" in navigator) navigator.serviceWorker.register(asset("sw.js")).catch(() => {});
