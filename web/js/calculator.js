// The calculation core, which is WebAssembly.

import init, { adjust_traverse as adjust, convert_points as convert, fit_grid as fit } from "../pkg/traverse_wasm.js";

export const ready = init;
export const calculateText = (text) => JSON.parse(adjust(text));
export const calculate = (file) => calculateText(JSON.stringify(file));

export const fitGrid = (file) => JSON.parse(fit(JSON.stringify(file)));
/** Easting, Northing, Easting and so on, in the direction of the transformation. */
export const convertPoints = (file, coordinates) => convert(JSON.stringify(file), coordinates);
