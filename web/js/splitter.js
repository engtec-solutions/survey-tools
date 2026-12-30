// A line between two panes that can be dragged, or moved with the arrow keys.

import { h } from "./dom.js";
import { keepLayout, loadLayout } from "./store.js";

/**
 * The line sets the size of `pane` through the CSS property --<key>-size, and the size is kept
 * under the same key. `across` is a line between left and right; otherwise the pane is below it.
 * With `above`, the pane is above the line.
 */
export function splitter({ key, label, pane, across = false, above = false }) {
  const root = document.documentElement.style;
  const apply = (value) => {
    const percent = Math.round(Math.min(75, Math.max(20, value)) * 10) / 10;
    root.setProperty(`--${key}-size`, `${percent}%`);
    bar.setAttribute("aria-valuenow", percent);
    keepLayout({ ...loadLayout(), [key]: percent });
  };
  const bar = h("div", { class: `splitter ${across ? "across" : "down"}`, role: "separator", tabindex: "0", "aria-label": label, "aria-orientation": across ? "vertical" : "horizontal", "aria-valuemin": 20, "aria-valuemax": 75 });
  const size = () => {
    const whole = bar.parentElement;
    return across ? (100 * pane.offsetWidth) / whole.offsetWidth : (100 * pane.offsetHeight) / whole.offsetHeight;
  };
  bar.addEventListener("pointerdown", (event) => { event.preventDefault(); bar.setPointerCapture(event.pointerId); });
  bar.addEventListener("pointermove", (event) => {
    if (!bar.hasPointerCapture(event.pointerId)) return;
    const box = bar.parentElement.getBoundingClientRect();
    if (across) apply((100 * (event.clientX - box.left)) / box.width);
    else apply((100 * (above ? event.clientY - box.top : box.bottom - event.clientY)) / box.height);
  });
  bar.addEventListener("dblclick", () => {
    root.removeProperty(`--${key}-size`);
    keepLayout({ ...loadLayout(), [key]: undefined });
  });
  bar.addEventListener("keydown", (event) => {
    const down = above ? 2 : -2;
    const by = (across ? { ArrowLeft: -2, ArrowRight: 2 } : { ArrowUp: -down, ArrowDown: down })[event.key];
    if (!by) return;
    event.preventDefault();
    apply(size() + by);
  });
  const kept = loadLayout()[key];
  if (kept) root.setProperty(`--${key}-size`, `${kept}%`);
  return bar;
}
