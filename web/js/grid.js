// Moves between cells and selects blocks of cells as a spreadsheet does.
//
// A cell is an element with data-r and data-c. It is typed in if it holds an input. A heading with
// data-pick selects a row ("row"), a column ("col") or everything ("all").

import { toTabs } from "./tabs.js";

const grids = new WeakMap(); // The grid of each table.
let listening = false;
let current = null; // The grid that has the block.

export function focusCell(input) {
  input.focus();
  input.select?.();
}

/**
 * Adds the mouse, the keys and the clipboard to a table. `commands` can have:
 * - copy(range): the text of the cells. Without it, the text on the screen is copied;
 * - clear(range): empties the cells;
 * - paste(text, cell, block): gives false if the browser must do its usual paste;
 * - commit(): keeps the value that is being typed;
 * - insert(row) and remove(row).
 * A range has the numbers top, left, bottom and right.
 */
export function spreadsheet(table, commands = {}) {
  if (!listening) {
    // One set for all tables, because the results are drawn again for each change.
    for (const [type, action] of [["mousedown", press], ["copy", copy], ["cut", copy], ["paste", paste]]) document.addEventListener(type, action);
    listening = true;
  }
  const grid = { table, commands, start: null, end: null };
  grids.set(table, grid);
  let before = "";

  table.addEventListener("focusin", (event) => {
    const cell = event.target.closest("[data-r]");
    if (!cell) return;
    if (current !== grid) current?.clear();
    current = grid;
    grid.clear();
    if (!event.target.matches("input")) return;
    before = event.target.value;
    event.target.select();
  });
  // Text that is dragged would end the selection of cells.
  table.addEventListener("dragstart", (event) => event.preventDefault());
  // The mouse button would put the caret in the text and lose the selection.
  table.addEventListener("mouseup", (event) => {
    if (event.target.matches("input") && event.target.dataset.fresh) event.preventDefault();
    delete event.target.dataset.fresh;
  });
  table.addEventListener("input", () => grid.clear());
  table.addEventListener("keydown", (event) => keys(event));

  grid.at = (r, c) => {
    const cell = table.querySelector(`[data-r="${r}"][data-c="${c}"]`);
    return cell && !cell.closest("[hidden]") ? cell : null;
  };
  grid.field = (cell) => cell.querySelector("input") ?? cell;
  grid.last = () => {
    const last = { r: 0, c: 0 };
    while (grid.at(last.r + 1, 0)) last.r += 1;
    while (grid.at(0, last.c + 1)) last.c += 1;
    return last;
  };
  /** The cells that are selected, or null for one cell. */
  grid.range = () => grid.start && {
    top: Math.min(grid.start.r, grid.end.r), left: Math.min(grid.start.c, grid.end.c),
    bottom: Math.max(grid.start.r, grid.end.r), right: Math.max(grid.start.c, grid.end.c),
  };
  grid.clear = () => {
    if (!grid.start) return;
    grid.start = grid.end = null;
    paint();
  };
  /** Selects from one cell to another. The cursor is in the first one. */
  grid.select = (start, end) => {
    const first = grid.at(start.r, start.c);
    if (!first || !grid.at(end.r, end.c)) return;
    const field = grid.field(first);
    if (document.activeElement === field) commands.commit?.();
    else field.focus();
    before = field.value;
    field.select?.();
    [grid.start, grid.end] = start.r === end.r && start.c === end.c ? [null, null] : [start, end];
    paint();
  };

  function paint() {
    const range = grid.range();
    for (const cell of table.querySelectorAll("[data-r]")) {
      const { r, c } = place(cell);
      cell.classList.toggle("in-range", Boolean(range) && r >= range.top && r <= range.bottom && c >= range.left && c <= range.right);
    }
  }

  function keys(event) {
    const cell = event.target.closest("[data-r]");
    if (!cell || event.isComposing) return;
    const input = event.target.matches("input") ? event.target : null;
    const { r, c } = place(cell);
    const range = grid.range();
    const all = !input || range || (input.selectionStart === 0 && input.selectionEnd === input.value.length);
    const caret = input && input.selectionStart === input.selectionEnd ? input.selectionStart : null;
    const control = event.ctrlKey || event.metaKey;
    const typed = Boolean(table.querySelector("[data-r] input"));
    /** The next cell in a direction. In a table for typing, the cells that only show text are left out. */
    const next = (down, right) => {
      for (let i = 1; ; i += 1) {
        const found = grid.at(r + i * down, c + i * right);
        if (!found || !typed || found.querySelector("input")) return found;
      }
    };
    const go = (target) => {
      event.preventDefault();
      if (target) focusCell(grid.field(target));
      else grid.clear();
    };
    const extend = (down, right) => {
      event.preventDefault();
      const end = grid.end ?? { r, c };
      const last = grid.last();
      const to = control
        ? { r: down ? (down > 0 ? last.r : 0) : end.r, c: right ? (right > 0 ? last.c : 0) : end.c }
        : { r: end.r + down, c: end.c + right };
      grid.select({ r, c }, grid.at(to.r, to.c) ? to : end);
      grid.at((grid.end ?? { r }).r, (grid.end ?? { c }).c).scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    switch (event.key) {
      case "Enter":
        if (control && commands.insert) return void (event.preventDefault(), commands.insert(r));
        if (event.shiftKey) return go(next(-1, 0));
        // At the end of a column, go to the top of the next one.
        return go(next(1, 0) ?? [1, 2].map((i) => grid.at(0, c + i)).find((x) => x && (!typed || x.querySelector("input"))));
      case "ArrowDown": return event.shiftKey ? extend(1, 0) : go(next(1, 0));
      case "ArrowUp": return event.shiftKey ? extend(-1, 0) : go(next(-1, 0));
      case "ArrowLeft":
        if (event.shiftKey) return all ? extend(0, -1) : undefined;
        if (!control && (all || caret === 0)) go(next(0, -1));
        return undefined;
      case "ArrowRight":
        if (event.shiftKey) return all ? extend(0, 1) : undefined;
        if (!control && (all || caret === input.value.length)) go(next(0, 1));
        return undefined;
      case "a":
      case "A":
        // While a value is being typed, the first Ctrl+A selects its text.
        if (!control || !all) return undefined;
        event.preventDefault();
        return grid.select({ r: 0, c: 0 }, grid.last());
      case "F2":
        event.preventDefault();
        grid.clear();
        return input?.setSelectionRange(input.value.length, input.value.length);
      case "Escape":
        if (range) return grid.clear();
        if (!input) return undefined;
        input.value = before;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        return input.select();
      case "Delete":
      case "Backspace":
        if (event.key === "Delete" && control && commands.remove) return void (event.preventDefault(), commands.remove(r));
        if (!range) return undefined;
        event.preventDefault();
        commands.clear?.(range);
        return input?.select();
      default: return undefined;
    }
  }
}

const place = (cell) => ({ r: Number(cell.dataset.r), c: Number(cell.dataset.c) });
const gridOf = (element) => grids.get(element?.closest?.("table"));

// ---------------------------------------------------------------- The mouse

function press(event) {
  let { target } = event;
  let grid = gridOf(target);
  if (current && current !== grid) current.clear();
  if (!grid) return;
  if (!target.closest("[data-r] input")) {
    // When the user leaves a cell, the results can be drawn again. Then the cell is a new element.
    if (!grid.table.contains(document.activeElement)) document.activeElement.blur();
    if (!target.isConnected) target = document.elementFromPoint(event.clientX, event.clientY);
    grid = gridOf(target);
    if (!grid) return;
  }
  const cell = target.closest("[data-r]");
  const pick = target.closest("[data-pick]")?.dataset.pick;
  if ((!cell && !pick) || target.closest("button")) return;
  const range = grid.range();
  if (event.button !== 0) {
    // The menu of the browser must act on the block that is selected.
    if (cell?.classList.contains("in-range")) event.preventDefault();
    return;
  }

  const last = grid.last();
  const whole = pick ?? "cell";
  const heading = target.closest("[data-pick]");
  /** The first or last cell of what is at a heading or a cell. */
  const corner = (element, end) => {
    const { pickRow, pickCol } = element.dataset;
    if (whole === "all") return end ? last : { r: 0, c: 0 };
    if (whole === "row") return { r: Number(pickRow ?? element.dataset.r), c: end ? last.c : 0 };
    if (whole === "col") return { r: end ? last.r : 0, c: Number(pickCol ?? element.dataset.c) };
    return place(element);
  };
  const active = grid.table.contains(document.activeElement) && document.activeElement.closest("[data-r]");
  let start = corner(heading ?? cell, false);
  if (event.shiftKey && active) {
    if (cell && active === cell && !range) return; // selects text in the cell
    event.preventDefault();
    const from = place(active);
    start = { r: whole === "col" ? 0 : from.r, c: whole === "row" ? 0 : from.c };
    grid.select(start, corner(heading ?? cell, true));
  } else if (heading) {
    event.preventDefault();
    grid.select(start, corner(heading, true));
  } else if (cell.querySelector("input")) {
    const input = cell.querySelector("input");
    if (document.activeElement !== input) input.dataset.fresh = "1";
    grid.clear();
  } else {
    event.preventDefault();
    grid.select(start, start);
  }
  if (whole === "all") return;

  const scroller = grid.table.parentElement;
  const move = (e) => {
    if (!(e.buttons & 1)) return stop();
    const box = scroller.getBoundingClientRect();
    const inside = (v, low, high) => Math.min(high - 2, Math.max(low + 2, v));
    const over = document.elementFromPoint(inside(e.clientX, box.left, box.right), inside(e.clientY, box.top, box.bottom))?.closest("[data-r], [data-pick]");
    if (!over || gridOf(over) !== grid) return undefined;
    if (over.dataset.pick && over.dataset.pick !== whole) return undefined;
    const to = corner(over, true);
    // Beyond the edge, the table scrolls by a row for each move.
    if (whole !== "col" && e.clientY > box.bottom && grid.at(to.r + 1, to.c)) to.r += 1;
    if (whole !== "col" && e.clientY < box.top && grid.at(to.r - 1, to.c)) to.r -= 1;
    const now = grid.end ?? start;
    if (to.r === now.r && to.c === now.c) return undefined;
    e.preventDefault();
    grid.select(start, to);
    if (whole !== "col") grid.at(to.r, to.c).scrollIntoView({ block: "nearest", inline: "nearest" });
    return undefined;
  };
  const stop = () => {
    document.removeEventListener("mousemove", move);
    document.removeEventListener("mouseup", stop);
    // The browser can put the caret in the first cell. The next key must replace its text.
    setTimeout(() => { if (grid.start && grid.table.contains(document.activeElement)) document.activeElement.select?.(); });
  };
  document.addEventListener("mousemove", move);
  document.addEventListener("mouseup", stop);
}

// ---------------------------------------------------------------- The clipboard

/** The text of results. A spreadsheet reads -0.0045 as a number, but not with a printed minus sign. */
const shownText = (grid, { top, left, bottom, right }) => toTabs(
  Array.from({ length: bottom - top + 1 }, (_, i) => Array.from({ length: right - left + 1 }, (__, j) =>
    grid.at(top + i, left + j).textContent.replaceAll("\u2212", "-"))));

function copy(event) {
  const grid = gridOf(document.activeElement);
  const cell = grid && document.activeElement.closest("[data-r]");
  if (!cell || document.querySelector("dialog[open]")) return;
  let range = grid.range();
  if (!range) {
    if (cell.querySelector("input")) return; // The browser copies the text that is selected.
    const { r, c } = place(cell);
    range = { top: r, left: c, bottom: r, right: c };
  }
  event.preventDefault();
  event.clipboardData.setData("text/plain", (grid.commands.copy ?? ((x) => shownText(grid, x)))(range));
  if (event.type !== "cut") return;
  grid.commands.clear?.(range);
  document.activeElement.select?.();
}

function paste(event) {
  const grid = gridOf(document.activeElement);
  const cell = grid && document.activeElement.closest("[data-r]");
  if (!cell || !grid.commands.paste || document.querySelector("dialog[open]")) return;
  const range = grid.range();
  const at = range ? { r: range.top, c: range.left } : place(cell);
  const block = Boolean(range) || !cell.querySelector("input");
  if (grid.commands.paste(event.clipboardData.getData("text/plain"), at, block) === false) return;
  event.preventDefault();
  grid.clear();
  const target = grid.at(at.r, at.c);
  if (target) focusCell(grid.field(target));
}
