// Moves between cells as a spreadsheet does. A cell is an input with data-r and data-c.

const cell = (table, r, c) => table.querySelector(`input[data-r="${r}"][data-c="${c}"]:not(:disabled)`);

export function focusCell(input) {
  input.focus();
  input.select();
}

/** Adds the keys to a table. `commands` can have insert(row) and remove(row). */
export function spreadsheet(table, commands = {}) {
  let before = "";

  table.addEventListener("focusin", (event) => {
    if (!event.target.matches("input[data-r]")) return;
    before = event.target.value;
    event.target.select();
  });
  // The mouse button would put the caret in the text and lose the selection.
  table.addEventListener("mouseup", (event) => {
    if (event.target.matches("input[data-r]") && event.target.dataset.fresh) event.preventDefault();
    delete event.target.dataset.fresh;
  });
  table.addEventListener("mousedown", (event) => {
    if (event.target.matches("input[data-r]") && document.activeElement !== event.target) event.target.dataset.fresh = "1";
  });

  table.addEventListener("keydown", (event) => {
    const input = event.target;
    if (!input.matches("input[data-r]") || event.isComposing) return;
    const [r, c] = [Number(input.dataset.r), Number(input.dataset.c)];
    const all = input.selectionStart === 0 && input.selectionEnd === input.value.length;
    const caret = input.selectionStart === input.selectionEnd ? input.selectionStart : null;
    const control = event.ctrlKey || event.metaKey;
    const go = (target) => {
      event.preventDefault();
      if (target) focusCell(target);
    };
    switch (event.key) {
      case "Enter":
        if (control && commands.insert) return void (event.preventDefault(), commands.insert(r));
        if (event.shiftKey) return go(cell(table, r - 1, c));
        // At the end of a column, go to the top of the next one.
        return go(cell(table, r + 1, c) ?? cell(table, 0, c + 1));
      case "ArrowDown": return go(cell(table, r + 1, c));
      case "ArrowUp": return go(cell(table, r - 1, c));
      case "ArrowLeft":
        if (!event.shiftKey && !control && (all || caret === 0)) go(cell(table, r, c - 1));
        return undefined;
      case "ArrowRight":
        if (!event.shiftKey && !control && (all || caret === input.value.length)) go(cell(table, r, c + 1));
        return undefined;
      case "F2":
        event.preventDefault();
        return input.setSelectionRange(input.value.length, input.value.length);
      case "Escape":
        input.value = before;
        input.dispatchEvent(new Event("input", { bubbles: true }));
        return input.select();
      case "Delete":
        if (control && commands.remove) return void (event.preventDefault(), commands.remove(r));
        return undefined;
      default: return undefined;
    }
  });
}
