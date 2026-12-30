// The parts that every page has: the header, the menu, dialogs and short messages.

import { h } from "./dom.js";
import { REPOSITORY, versionText } from "./problem.js";
import { SITE, TOOLS } from "./tools.js";

/** The address of a file of the site, from any page. */
export const asset = (path) => new URL(`../${path}`, import.meta.url).href;

/** The version, as a link to the list of changes. */
const versionLink = () => h("a", { class: "version", href: `${REPOSITORY}/blob/main/CHANGELOG.md`, target: "_blank", rel: "noopener noreferrer", title: "Version. Opens the list of changes on GitHub." }, versionText());

export function header(current, explainTool, report) {
  const problem = h("button", { type: "button", class: "report-problem" }, "Report a problem");
  problem.addEventListener("click", report);
  const items = [
    ...(explainTool ? [["Method", explainTool], ["Keyboard shortcuts", shortcuts]] : []),
    ["Simple version", asset("accessible/")],
    ["Report a problem", report],
    ["About", about],
  ];
  return h("header", { class: "bar" },
    h("a", { class: "brand", href: asset("./"), "aria-label": `${SITE}, home` },
      h("img", { src: asset("img/engtec-logo-white.svg"), alt: "Engtec", width: 120, height: 24 }), h("span", {}, "Survey Tools")),
    h("nav", { "aria-label": "Tools" }, TOOLS.map((t) =>
      h("a", { href: asset(`${t.id}/`), "aria-current": t.id === current ? "page" : null }, t.title))),
    problem, versionLink(), menu("Menu", items, "align-end"));
}

/** A button that opens a list. An item is a title with an address or an action. */
export function menu(title, items, side) {
  const toggle = h("button", { type: "button", "aria-haspopup": "true", "aria-expanded": "false" }, title);
  const list = h("div", { class: "menu-list", hidden: true }, items.map(([text, target]) => {
    if (typeof target === "string") return h("a", { href: target }, text);
    const item = h("button", { type: "button" }, text);
    item.addEventListener("click", () => { close(); target(); });
    return item;
  }));
  const element = h("div", { class: `menu ${side ?? ""}` }, toggle, list);
  const outside = (event) => { if (!element.contains(event.target)) close(); };
  function close() {
    list.hidden = true;
    toggle.setAttribute("aria-expanded", "false");
    document.removeEventListener("pointerdown", outside);
  }
  toggle.addEventListener("click", () => {
    if (!list.hidden) return close();
    list.hidden = false;
    toggle.setAttribute("aria-expanded", "true");
    document.addEventListener("pointerdown", outside);
    return list.firstElementChild.focus();
  });
  element.addEventListener("keydown", (event) => {
    if (list.hidden) return;
    if (event.key === "Escape") { close(); toggle.focus(); }
    const move = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!move) return;
    event.preventDefault();
    const all = [...list.children];
    all[(all.indexOf(document.activeElement) + move + all.length) % all.length].focus();
  });
  element.addEventListener("focusout", (event) => { if (event.relatedTarget && !element.contains(event.relatedTarget)) close(); });
  return element;
}

export function dialog(title, content) {
  const close = h("button", { type: "button" }, "Close");
  const box = h("dialog", { "aria-labelledby": "dialog-title" },
    h("div", { class: "dialog-head" }, h("h2", { id: "dialog-title" }, title), close), h("div", { class: "dialog-body" }, content));
  close.addEventListener("click", () => box.close());
  box.addEventListener("click", (event) => { if (event.target === box) box.close(); });
  box.addEventListener("close", () => box.remove());
  document.body.append(box);
  box.showModal();
}

let timer;
/** Shows a short message at the bottom of the screen. */
export function say(text) {
  const box = document.getElementById("message") ?? document.body.appendChild(h("div", { id: "message", role: "status" }));
  box.textContent = text;
  box.classList.add("visible");
  clearTimeout(timer);
  timer = setTimeout(() => box.classList.remove("visible"), 6000);
}

function about() {
  dialog(SITE, [
    h("img", { src: asset("img/engtec-logo-navy.svg"), alt: "Engtec Solutions Ltd", width: 190, height: 38 }),
    h("p", {}, "Made by Engtec Solutions Ltd. Version: ", versionLink()),
    h("p", {}, "Your data stays on this device. There is no tracking and there are no cookies. The tools also work without a connection."),
    h("h3", {}, "Methods"),
    h("p", {}, "Bowditch: compared with the worked examples in Engineering Surveying, 6th edition (2007), Tables 6.1 and 6.2."),
    h("p", {}, "Least squares: variation of coordinates, compared with a separate calculation in SciPy for 200 random traverses."),
    h("p", {}, "Grid transformation: formulas from the same book, section 12.5 and equation 13.6, compared with a separate calculation in NumPy for 200 random transformations."),
    h("p", {}, h("a", { href: asset("third-party-notices.txt") }, "Third-party notices")),
  ]);
}

const KEYS = [
  ["Enter, Shift+Enter", "Down, up"], ["Tab, Shift+Tab", "Next cell, last cell"], ["Arrow keys", "Move between cells"],
  ["F2", "Change the text in a cell"], ["Escape", "Put back the old value"],
  ["Shift+arrow keys", "Select a block of cells"], ["Ctrl+Shift+arrow keys", "Select to the edge of the table"],
  ["Ctrl+A", "Select the whole table"], ["Click a row number or a title", "Select the row or the column"],
  ["Ctrl+C, Ctrl+X", "Copy, cut the block"], ["Delete", "Clear the block"],
  ["Ctrl+Enter", "Add a row below"], ["Ctrl+Delete", "Remove the row"],
  ["Ctrl+V", "Paste a value, or a block from a spreadsheet"], ["Ctrl+Z, Ctrl+Y", "Undo, redo"], ["Ctrl+S", "Save as a file"],
  ["Plan: +, −, F", "Zoom in, zoom out, fit"], ["Plan: arrow keys", "Move the plan"],
];
function shortcuts() {
  dialog("Keyboard shortcuts", h("dl", { class: "keys" }, KEYS.map(([key, what]) => h("div", {}, h("dt", {}, key), h("dd", {}, what)))));
}
