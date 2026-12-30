// Keeps the transformation on this device, apart from the traverse. A list of points can be long,
// so it has its own place and is written only when it changes.

import { attempt } from "../store.js";
import { blank, isTransformation } from "./state.js";

const KEY = "engtec.grid.1";
const LIST = "engtec.grid.1.list";
let kept; // The list that is stored now.

const read = (key) => attempt(() => JSON.parse(localStorage.getItem(key)));

function isList(list) {
  return Array.isArray(list?.rows) && list.rows.every((r) => Array.isArray(r) && r.every((c) => typeof c === "string"))
    && [list.first, list.id, list.e, list.n].every(Number.isInteger) && list.first >= 0 && list.first < list.rows.length
    && list.e >= 0 && list.n >= 0 && typeof list.delimiter === "string" && typeof list.end === "string";
}

export function load() {
  const state = { ...blank(), ...read(KEY) };
  if (!isTransformation(state)) return null;
  const list = read(LIST);
  state.list = isList(list) ? list : null;
  kept = state.list;
  return state;
}

/** Gives false if the device does not keep it. */
export function keep(state) {
  const { list, ...rest } = state;
  return attempt(() => {
    if (list !== kept) {
      kept = undefined;
      localStorage.removeItem(LIST);
      if (list) localStorage.setItem(LIST, JSON.stringify(list));
      kept = list;
    }
    localStorage.setItem(KEY, JSON.stringify(rest));
    return true;
  }) ?? false;
}

/** Tells when the transformation changes in another window. */
export function onOtherWindow(changed) {
  addEventListener("storage", (event) => {
    const state = event.key === KEY && event.newValue ? load() : null;
    if (state) changed(state);
  });
}
