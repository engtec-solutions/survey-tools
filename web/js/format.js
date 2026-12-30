// Numbers as the results show them.

import { fixed, grouped } from "./dom.js";

const minus = (text) => text.replace("-", "\u2212");

export const decimals = (value, places) => minus(fixed(value, places));
export const metres = (value) => decimals(value, 3);
export const fine = (value) => decimals(value, 4);
export const mm = (value) => decimals(value, 1);
export const seconds = (value) => `${decimals(value, 1)}″`;
export const ratio = (value) => (value === null ? "No misclosure" : `1 in ${grouped(value)}`);
/** The calculation writes 89°57'41.0". */
export const angle = (dms) => dms.replace("'", "′").replace('"', "″");
