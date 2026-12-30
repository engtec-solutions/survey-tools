// "Report a problem": the user sees the whole report before GitHub opens.

import { copyText, download, h } from "./dom.js";
import { compose, recorded, versionText } from "./problem.js";
import { dialog } from "./shell.js";

let source = null;

/**
 * A tool gives a function that describes its present state: `file`, which "Save" would write,
 * `unread`, the cells that cannot be read, and `facts`, other settings.
 */
export function reportData(describe) {
  source = describe;
}

export function reportProblem(tool) {
  const area = (label, rows) => {
    const field = h("textarea", { rows, maxlength: 4000 });
    return [field, h("label", { class: "field" }, h("span", {}, label), field)];
  };
  const [what, whatField] = area("What happened?", 3);
  const [expected, expectedField] = area("What did you expect?", 2);
  const include = h("input", { type: "checkbox", checked: true });
  const preview = h("pre", { tabindex: "0", "aria-label": "The report" });
  const note = h("p", { class: "note-line", role: "status" });
  const open = h("a", { class: "button primary", target: "_blank", rel: "noopener noreferrer" });
  const button = (text, action) => {
    const b = h("button", { type: "button" }, text);
    b.addEventListener("click", action);
    return b;
  };
  const data = source?.() ?? null;
  let report = null;

  function update() {
    report = compose({
      tool, what: what.value, expected: expected.value, version: versionText(), browser: navigator.userAgent,
      size: `${innerWidth} × ${innerHeight}`, errors: recorded(), data: include.checked ? data : null,
    });
    preview.textContent = `${report.title}\n\n${report.text}`;
    open.href = report.url;
    open.textContent = report.fits ? "Open the form on GitHub" : "Copy the report and open GitHub";
    note.textContent = report.fits ? "" : "This report is too long for a link. Paste it into the first box of the GitHub form.";
    note.hidden = report.fits;
  }
  function say(text) {
    note.textContent = text;
    note.hidden = false;
  }
  function copy() {
    // Safari copies only when some text is selected.
    getSelection().selectAllChildren(preview);
    const done = copyText(report.text);
    getSelection().removeAllRanges();
    return done;
  }
  open.addEventListener("click", (event) => {
    if (!what.value.trim()) {
      event.preventDefault();
      say("Write what happened first.");
      what.focus();
    } else if (!report.fits) {
      say(copy() ? "The report is copied. Paste it into the first box of the GitHub form." : "The report was not copied. Download it, and add the file to the GitHub form.");
    }
  });

  dialog("Report a problem", h("div", { class: "problem" },
    whatField, expectedField,
    data ? h("label", { class: "tick" }, include, "Include my data") : null,
    h("h3", {}, "This is the report"), preview,
    h("p", {}, "Nothing is sent until you press Submit on GitHub. You need a GitHub account, and everyone can read the report."),
    note,
    h("div", { class: "row" }, open,
      button("Copy report", () => say(copy() ? "The report is copied." : "The report was not copied. Download it instead.")),
      button("Download report file", () => download("survey-tools-report.md", "text/markdown;charset=utf-8", `# ${report.title}\n\n${report.text}\n`)))));
  for (const field of [what, expected]) field.addEventListener("input", update);
  include.addEventListener("change", update);
  update();
  what.focus();
}
