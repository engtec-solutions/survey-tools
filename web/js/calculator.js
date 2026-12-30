// The calculation core, which is WebAssembly.

import init, { adjust_traverse as adjust } from "../pkg/traverse_wasm.js";

export const ready = init;
export const calculateText = (text) => JSON.parse(adjust(text));
export const calculate = (file) => calculateText(JSON.stringify(file));
