// Reads the numbers and angles that people type or paste, and writes them in one form.

const MINUS = /[\u2212\u2013]/g;
const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)$/;
const ANGLE_HELP = "Enter degrees, minutes and seconds, such as 89 57 41, or decimal degrees, such as 89.9614.";

/** Gives { value } or { error }. Empty text gives a value of null. */
export function parseNumber(text) {
  let clean = String(text ?? "").trim().replace(MINUS, "-").replace(/\s*m$/i, "");
  if (clean === "") return { value: null };
  // 4,512.386 and 4 512.386 are clear. 4,512 is not: it can be 4.512 or 4512.
  if (/^[+-]?\d{1,3}(,\d{3})+\.\d+$/.test(clean)) clean = clean.replaceAll(",", "");
  else if (/^[+-]?\d{1,3}([ \u00a0\u202f]\d{3})+(\.\d+)?$/.test(clean)) clean = clean.replace(/\s/g, "");
  if (NUMBER.test(clean)) return { value: Number(clean) };
  if (/^[+-]?\d[\d,]*$/.test(clean)) return { error: "Use a point for the decimals, not a comma." };
  return { error: "Enter a number, such as 123.456." };
}

/**
 * Gives { dms: [degrees, minutes, seconds] } or { error }. Empty text gives a value of null.
 * The range is not checked here: the calculation does that.
 */
export function parseAngle(text) {
  const clean = String(text ?? "").trim().replace(MINUS, "-");
  if (clean === "") return { dms: null };
  if (NUMBER.test(clean)) return { dms: toDms(Number(clean)) };
  const parts = clean
    .replace(/(\d)\s*-\s*(?=\d)/g, "$1 ") // 89-57-41
    .replace(/[°º˚d:'′’"″”ms]/gi, " ")
    .trim().split(/\s+/);
  if (parts.length > 3 || parts.length < 1 || !parts.every((p) => NUMBER.test(p))) return { error: ANGLE_HELP };
  const numbers = parts.map(Number);
  if (parts.length === 1) return { dms: toDms(numbers[0]) };
  if (parts.length === 2) {
    if (!Number.isInteger(numbers[0])) return { error: ANGLE_HELP };
    const [minutes, seconds] = split(numbers[1]);
    return { dms: [numbers[0], minutes, seconds] };
  }
  return { dms: numbers };
}

/** 57.5 gives [57, 30]. Seconds are kept to 0.0001. */
function split(value) {
  const seconds = Math.round(value * 60 * 1e4) / 1e4;
  const whole = Math.floor(seconds / 60);
  return [whole, Math.round((seconds - whole * 60) * 1e4) / 1e4];
}

function toDms(degrees) {
  if (degrees < 0 || Number.isInteger(degrees)) return [degrees, 0, 0];
  const [minutes, seconds] = split(degrees * 60);
  return [Math.floor(minutes / 60), minutes % 60, seconds];
}

/** [89, 5, 7.5] gives 89°05′07.5″. */
export function formatAngle([d, m, s]) {
  const two = (v) => String(v).replace(/^\d(?=\.|$)/, "0$&");
  return `${d}°${two(m)}′${two(s)}″`;
}

/** At least the millimetre, and never fewer digits than the value has. */
export function formatMetres(value) {
  const text = value.toFixed(3);
  return Number(text) === value ? text : String(value);
}
