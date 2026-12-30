// Keeps the traverse on this device, so that every tool and the next visit have it.

import { complete, isTraverse } from "./traverse.js";

const KEY = "engtec.traverse.1";
const LAYOUT = "engtec.layout.1";

export const toText = (state) => JSON.stringify(state);

export function fromText(text) {
  try {
    const value = complete(JSON.parse(text));
    return isTraverse(value) ? value : null;
  } catch {
    return null;
  }
}

// Storage can be full or turned off. The tools still work without it.
export function attempt(action) {
  try {
    return action();
  } catch {
    return null;
  }
}

export const load = () => fromText(attempt(() => localStorage.getItem(KEY)));
export const keep = (state) => attempt(() => { localStorage.setItem(KEY, toText(state)); return true; }) ?? false;

/** Tells when the traverse changes in another window, so that two tools can be open together. */
export function onOtherWindow(changed) {
  addEventListener("storage", (event) => {
    const state = event.key === KEY && fromText(event.newValue);
    if (state) changed(state);
  });
}

export const loadLayout = () => attempt(() => JSON.parse(localStorage.getItem(LAYOUT))) ?? {};
export const keepLayout = (layout) => attempt(() => localStorage.setItem(LAYOUT, JSON.stringify(layout)));
