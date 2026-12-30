// Starts a page of the accessible version. The page says which tool it is for in data-tool. The
// front page has none. The calculation, the results and the kept data are those of the full version.

import { ready } from "../../js/calculator.js";
import { h } from "../../js/dom.js";
import { record, REPOSITORY, versionText, watch } from "../../js/problem.js";
import { asset, otherVersion } from "../../js/versions.js";
import { TOOLS } from "../../js/tools.js";
import { showPages } from "./pages.js";
import { link, list } from "./parts.js";
import { problemPage } from "./problem.js";

// choose.js is about to open the other version.
if (document.documentElement.hidden) await new Promise(() => {});

watch(window);
const id = document.body.dataset.tool ?? null;
const entry = TOOLS.find((t) => t.id === id);
const title = entry?.title ?? "Surveying tools from Engtec";
const outside = { target: "_blank", rel: "noopener noreferrer", hidden: "(opens in a new tab)" };
const main = document.getElementById("main");
const above = h("nav", { class: "wrap", "aria-label": "Back" });
const said = h("div", { class: "wrap", role: "status" }); // For a message that belongs to no button.

const skip = link("Skip to the main content", "#main", { class: "skip" });
skip.addEventListener("click", (event) => { // The part of the address after # is the name of the page.
  event.preventDefault();
  main.focus();
});
document.body.prepend(skip,
  h("header", {},
    h("div", { class: "bar" }, h("div", { class: "wrap" },
      h("a", { class: "brand", href: asset("accessible/"), "aria-label": `Engtec Survey Tools, home` },
        h("img", { src: asset("img/engtec-logo-white.svg"), alt: "", width: 140, height: 28 }), h("span", {}, "Survey Tools")))),
    h("div", { class: "wrap other-version" }, h("p", {}, "This is the accessible version. ", link("Change to the full version", otherVersion("full", id))))),
  above, said);
document.body.append(h("footer", {}, h("div", { class: "wrap" },
  h("nav", { "aria-label": "Help" }, list([
    link("Report a problem", "#/problem"),
    ...(entry ? [link("All survey tools", asset("accessible/"))] : []),
    link("Third-party notices", asset("third-party-notices.txt")),
  ])),
  h("p", {}, "Your data stays on this device. There is no tracking and there are no cookies."),
  h("p", {}, "Version: ", link(versionText(), `${REPOSITORY}/blob/main/CHANGELOG.md`, { class: "version", ...outside, hidden: ". List of changes, opens in a new tab" })))));

const front = () => ({
  title,
  body: [
    h("p", { class: "lead" }, "Free to use in your browser."),
    h("ul", { class: "plain tools" }, TOOLS.map((t) => h("li", {}, h("h2", {}, link(t.title, asset(`accessible/${t.id}/`))), h("p", {}, t.summary)))),
  ],
});

let pages = { "": front };
let describe = null;
const site = {
  /** Shows a message without moving the focus. */
  say: (text) => said.replaceChildren(h("p", { class: "notice" }, text)),
  go: (...args) => shown.go(...args),
  render: () => shown.render(),
};
if (entry) {
  try {
    await ready();
    const { mount } = await import(id === "grid-transformation" ? "./transformation.js" : "./traverse.js");
    ({ pages, describe } = await mount(entry, site));
  } catch (error) {
    record(error);
    pages = { "": () => ({ title: "The calculator did not load", body: [h("p", {}, "Check your connection. Then load this page again.")] }) };
  }
}
const shown = showPages({
  above, main, tool: title,
  pages: { problem: () => problemPage(entry?.title ?? "Front page", describe, ["#/", entry ? `Back to ${title}` : "Back to the list of tools"]), ...pages },
});
shown.render();
document.documentElement.dataset.ready = "true";
if ("serviceWorker" in navigator) navigator.serviceWorker.register(asset("sw.js")).catch(() => {});
