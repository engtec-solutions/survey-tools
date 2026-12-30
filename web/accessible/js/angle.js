// An angle in three boxes: degrees, minutes and seconds. A phone has no space or ° on its keyboard
// for numbers, so one box for the whole angle does not work there. The first box also takes a whole
// angle, in any form that parseAngle reads.

import { parseAngle, parseNumber } from "../../js/parse.js";

/** One text for the three boxes. A box that is empty before a full one gives "?", as in a file. */
export function joinAngle(boxes) {
  const parts = boxes.map((b) => b.trim());
  while (parts.length > 0 && !parts.at(-1)) parts.pop();
  return parts.map((p) => p || "?").join(" ");
}

/** The three boxes for a text. Text that is not an angle stays in the first box. */
export function splitAngle(text) {
  const { dms } = parseAngle(text);
  if (dms) return dms.map((v, i) => (i === 0 ? String(v) : String(v).replace(/^\d(?=\.|$)/, "0$&")));
  const parts = text.trim().split(/\s+/);
  return parts.length === 3 ? parts.map((p) => (p === "?" ? "" : p)) : [text.trim(), "", ""];
}

const NAMES = ["degrees", "minutes", "seconds"];

/** The message for an angle that is wrong, and the box that it is about. */
export function angleFault(boxes, message) {
  const text = joinAngle(boxes);
  const empty = text.split(" ").indexOf("?");
  if (empty >= 0) return { message: `Enter the ${NAMES[empty]}.`, at: empty };
  // With more than one box in use, each box must be a number.
  const strange = boxes.slice(1).some((b) => b.trim()) ? boxes.findIndex((b) => parseNumber(b).error) : -1;
  if (strange >= 0) return { message, at: strange };
  return { message, at: Math.max(0, ["Degrees", "Minutes", "Seconds"].findIndex((name) => message.startsWith(name))) };
}
