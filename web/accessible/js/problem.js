// "Report a problem" as a page. The user sees the whole report before GitHub opens.

import { copyText, download, h } from "../../js/dom.js";
import { compose, recorded, versionText } from "../../js/problem.js";
import { button, checkbox, field, form } from "./parts.js";

/** `describe` gives the state of the tool: see problem-dialog.js of the full version. */
export function problemPage(tool, describe, back) {
  const data = describe?.() ?? null;
  const area = (id, label) => field({ id, label, kind: "area", input: update });
  const what = area("what", "What happened?");
  const expected = area("expected", "What did you expect? (optional)");
  const include = data ? checkbox({ id: "include", label: "Include my data", hint: "The values that you entered help us to see the same problem.", checked: true, input: update }) : null;
  const preview = h("pre", { id: "report" });
  const note = h("p", { role: "status", class: "said" });
  const open = h("a", { class: "button first", target: "_blank", rel: "noopener noreferrer" });
  let report = null;

  function update() {
    report = compose({
      tool: `${tool}, accessible version`, what: what.input.value, expected: expected.input.value, version: versionText(), browser: navigator.userAgent,
      size: `${innerWidth} × ${innerHeight}`, errors: recorded(), data: !include || include.input.checked ? data : null,
    });
    preview.textContent = `${report.title}\n\n${report.text}`;
    open.href = report.url;
    open.textContent = report.fits ? "Open the form on GitHub" : "Copy the report and open GitHub";
    long.hidden = report.fits;
  }
  const long = h("p", { class: "inset" }, "This report is too long for a link. Paste it into the first box of the GitHub form.");
  function copy() {
    getSelection().selectAllChildren(preview); // Safari copies only when some text is selected.
    const done = copyText(report.text);
    getSelection().removeAllRanges();
    return done;
  }
  const page = form({
    fields: [what, expected, include].filter(Boolean),
    check: () => (what.input.value.trim() ? [] : [{ field: what, message: "Write what happened." }]),
    after: [
      h("h2", {}, "This is the report"), preview,
      h("p", {}, "Nothing is sent until you press Submit on GitHub. You need a GitHub account, and everyone can read the report. GitHub opens in a new tab."), long],
    submits: [],
  });
  open.addEventListener("click", (event) => {
    const errors = page.check();
    page.show(errors);
    if (errors.length > 0) event.preventDefault();
    else if (!report.fits) note.textContent = copy() ? "The report is copied. Paste it into the first box of the GitHub form." : "The report was not copied. Download it, and add the file to the GitHub form.";
  });
  page.element.addEventListener("submit", (event) => event.preventDefault());
  update();
  return {
    title: "Report a problem", back,
    body: [page, h("div", { class: "buttons" }, open,
      button("Copy the report", () => { note.textContent = copy() ? "The report is copied." : "The report was not copied. Download it instead."; }),
      button("Download the report", () => { download("survey-tools-report.md", "text/markdown;charset=utf-8", `# ${report.title}\n\n${report.text}\n`); note.textContent = "The report is in your downloads folder."; })), note],
  };
}
