// What a problem report has in it, and the address of the GitHub form that it fills in.
// There are no page elements here. problem-dialog.js shows it.

import { COMMIT, VERSION } from "./build.js";

export const REPOSITORY = "https://github.com/engtec-solutions/survey-tools";
/**
 * The longest address, counted after it is encoded a second time. A user who is not signed in goes
 * to the sign-in page first, with the address inside another one. GitHub failed at 7000.
 */
export const LONGEST = 6000;
const MOST_ERRORS = 5;

/** Such as "v0.2.0 · 1a2b3c4". The site without a build has no version. */
export const versionText = (version = VERSION, commit = COMMIT) =>
  (version === "dev" ? version : `v${version}`) + (commit ? ` · ${commit}` : "");

// ---------------------------------------------------------------- Errors

const errors = [];

/** Remembers an error of the program, in memory only. */
export function record(error) {
  const text = String(error?.stack || error?.message || error);
  errors.push(text.length > 600 ? `${text.slice(0, 600)} …` : text);
  errors.splice(0, errors.length - MOST_ERRORS);
}

export const recorded = () => [...errors];

/** Remembers the errors that nothing else catches. */
export function watch(target) {
  target.addEventListener("error", (event) => record(event.error ?? event.message));
  target.addEventListener("unhandledrejection", (event) => record(event.reason));
}

// ---------------------------------------------------------------- The report

/** A block of code. Its fence is longer than any row of backticks in the text. */
function block(text, language = "") {
  const longest = Math.max(2, ...(text.match(/`+/g) ?? []).map((run) => run.length));
  const fence = "`".repeat(longest + 1);
  return `${fence}${language}\n${text}\n${fence}`;
}

function details({ tool, version, browser, size, errors: list, data }, indent) {
  const facts = [["Tool", tool], ["Version", version], ["Browser", browser], ["Window", size], ...(data?.facts ?? [])];
  return [
    facts.map(([name, value]) => `- ${name}: ${value}`).join("\n"),
    list.length > 0 ? `Errors:\n\n${block(list.join("\n\n"))}` : null,
    data?.unread?.length > 0 ? `Cells that cannot be read:\n\n${block(data.unread.map(([path, text]) => `${path}: ${text}`).join("\n"))}` : null,
    data ? `<details><summary>Data</summary>\n\n${block(JSON.stringify(data.file, null, indent), "json")}\n\n</details>` : null,
  ].filter(Boolean).join("\n\n");
}

const address = (fields) =>
  `${REPOSITORY}/issues/new?${Object.entries({ template: "problem.yml", ...fields }).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;

/**
 * Makes the report and the address of the form. `fits` is false when the report is too long for an
 * address. Then the form only has a title, and the user pastes the text into it.
 */
export function compose(input) {
  const what = input.what.trim();
  const expected = input.expected.trim();
  const [line] = what.split("\n");
  const title = `${input.tool}: ${line ? (line.length > 80 ? `${line.slice(0, 79).trimEnd()}…` : line) : "problem"}`;
  const text = (part) => [["What happened?", what], ["What did you expect?", expected], ["Details", part]]
    .filter(([, value]) => value).map(([name, value]) => `### ${name}\n\n${value}`).join("\n\n");
  // The data is easier to read with line breaks, but it is shorter without them.
  for (const indent of [2, 0]) {
    const part = details(input, indent);
    const url = address({ title, what, expected, details: part });
    if (encodeURIComponent(url).length <= LONGEST) return { title, url, text: text(part), fits: true };
  }
  return { title, url: address({ title, what: "Paste the report here." }), text: text(details(input, 2)), fits: false };
}
