// The parts that the pages are made of. They follow the patterns of the GOV.UK Design System:
// one column, the label and the hint above the box, and each error at its box and in a list.

import { h } from "../../js/dom.js";

export const button = (text, action, { kind = "second", hidden = null } = {}) => {
  const b = h("button", { type: "button", class: `button ${kind}` }, text, hidden ? unseen(` ${hidden}`) : null);
  b.addEventListener("click", action);
  return b;
};
/** Words for a screen reader only. */
export const unseen = (text) => h("span", { class: "unseen" }, text);
export const link = (text, href, { hidden = null, ...attributes } = {}) => h("a", { href, ...attributes }, text, hidden ? unseen(` ${hidden}`) : null);
export const next = (text, href) => h("a", { href, class: "button first" }, text);
export const details = (title, ...content) => h("details", {}, h("summary", {}, title), h("div", { class: "details-body" }, content));
export const list = (items) => h("ul", { class: "plain" }, items.map((i) => h("li", {}, i)));

/** Buttons with a line that says what they did. The line does not move the focus. */
export function actions(...make) {
  const line = h("p", { role: "status", class: "said" });
  return h("div", { class: "actions" }, h("div", { class: "buttons" }, make.map((m) => m((text) => { line.textContent = text; }))), line);
}

/** Names and values. A value can be text or an element. */
export const summary = (rows, attributes = {}) => h("dl", { class: "summary", ...attributes },
  rows.map(([name, value]) => h("div", {}, h("dt", {}, name), h("dd", {}, value))));

/** A box with its own heading and links, for one thing in a list of things. */
export const card = ({ title, tag = null, rows, links = [], level = "h2", id = null }) => h("section", { class: "card", "aria-labelledby": id },
  h("div", { class: "card-head" }, h(level, { id }, title), tag), rows.length > 0 ? summary(rows) : null,
  links.length > 0 ? h("div", { class: "buttons" }, links) : null);

export const tag = (text, kind = "") => h("strong", { class: `tag ${kind}` }, text);

// ---------------------------------------------------------------- Fields

const describe = (element, ids) => {
  if (ids.length > 0) element.setAttribute("aria-describedby", ids.join(" "));
  else element.removeAttribute("aria-describedby");
};
const errorLine = (id, message) => h("p", { class: "error", id: `${id}-error` }, unseen("Error: "), message);
const hintLine = (id, hint) => (hint ? h("div", { class: "hint", id: `${id}-hint` }, hint) : null);

/** Shows or removes the error of a field. `described` is the element that a screen reader reads. */
function fault(wrapper, before, described, id, hint, mark) {
  return (message) => {
    wrapper.querySelector(`#${CSS.escape(id)}-error`)?.remove();
    wrapper.classList.toggle("wrong", Boolean(message));
    if (message) before.before(errorLine(id, message));
    describe(described, [hint ? `${id}-hint` : null, message ? `${id}-error` : null].filter(Boolean));
    mark(message);
  };
}
const invalid = (input, bad) => (bad ? input.setAttribute("aria-invalid", "true") : input.removeAttribute("aria-invalid"));

/** One box. `kind` is "text" or "number", and "area" has several lines. */
export function field({ id, label, hint = null, value = "", kind = "text", size = null, input: typed = null, accept = null }) {
  const input = kind === "area" ? h("textarea", { id, rows: 5, spellcheck: "false", autocomplete: "off" })
    : kind === "file" ? h("input", { id, type: "file", accept })
      : h("input", { id, type: "text", inputmode: kind === "number" ? "decimal" : "text", class: size, maxlength: 80, autocomplete: "off", autocapitalize: "off", spellcheck: "false" });
  if (kind !== "file") input.value = value;
  if (typed) input.addEventListener("input", () => typed(input.value));
  const element = h("div", { class: "field" }, h("label", { for: id }, label), hintLine(id, hint), input);
  const setError = fault(element, input, input, id, hint, (message) => invalid(input, message));
  setError(null);
  return { id, element, input, setError };
}

/** Several boxes in a row for one value, such as degrees, minutes and seconds. */
export function boxes({ id, legend, hint = null, parts, input: typed }) {
  const inputs = parts.map((p) => h("input", { id: `${id}-${p.key}`, type: "text", inputmode: "decimal", class: p.size, maxlength: 30, autocomplete: "off", spellcheck: "false" }));
  inputs.forEach((input, i) => {
    input.value = parts[i].value;
    input.addEventListener("input", () => typed(inputs.map((x) => x.value)));
  });
  const row = h("div", { class: "boxes" }, parts.map((p, i) => h("div", {}, h("label", { for: inputs[i].id }, p.label), inputs[i])));
  const group = h("fieldset", {}, h("legend", {}, legend), hintLine(id, hint), row);
  const element = h("div", { class: "field" }, group);
  const setError = fault(element, row, group, id, hint, () => {});
  setError(null);
  return {
    id, element, input: inputs[0], inputs,
    /** `at` is the box with the mistake. */
    setError(message, at = 0) {
      setError(message);
      inputs.forEach((input, i) => {
        invalid(input, message && i === at);
        describe(input, message && i === at ? [`${id}-error`] : []);
      });
      this.input = inputs[at];
    },
  };
}

/** Radio buttons. A choice is [value, text, hint, element], and the element belongs to the choice. */
export function radios({ id, legend, hint = null, value, choices, input: typed }) {
  const items = choices.map(([v, text, help, extra], i) => {
    const input = h("input", { type: "radio", name: id, id: `${id}-${i}`, value: v, checked: v === value, "aria-describedby": help ? `${id}-${i}-hint` : null });
    return { input, extra, element: [h("div", { class: "choice" }, input, h("label", { for: input.id }, text), help ? h("div", { class: "hint", id: `${id}-${i}-hint` }, help) : null), extra ? h("div", { class: "belongs" }, extra) : null] };
  });
  const show = () => { for (const i of items) if (i.extra) i.extra.parentElement.hidden = !i.input.checked; };
  const element = h("div", { class: "field" }, h("fieldset", {}, h("legend", {}, legend), hintLine(id, hint), items.map((i) => i.element)));
  element.addEventListener("change", (event) => {
    if (event.target.name !== id) return;
    show();
    typed(event.target.value);
  });
  describe(element.firstChild, hint ? [`${id}-hint`] : []);
  show();
  return { id, element, input: items[0].input, setError() {} };
}

export function checkbox({ id, label, hint = null, checked, input: typed }) {
  const input = h("input", { type: "checkbox", id, checked, "aria-describedby": hint ? `${id}-hint` : null });
  input.addEventListener("change", () => typed(input.checked));
  return { id, input, setError() {}, element: h("div", { class: "field" }, h("div", { class: "choice box" }, input, h("label", { for: id }, label), hint ? h("div", { class: "hint", id: `${id}-hint` }, hint) : null)) };
}

export function select({ id, label, hint = null, value, choices }) {
  const input = h("select", { id }, choices.map(([v, text]) => h("option", { value: v, selected: String(v) === String(value) }, text)));
  const element = h("div", { class: "field" }, h("label", { for: id }, label), hintLine(id, hint), input);
  const setError = fault(element, input, input, id, hint, (message) => invalid(input, message));
  setError(null);
  return { id, element, input, setError };
}

// ---------------------------------------------------------------- Forms

let errorNumber = 0;

/**
 * A form. `check` gives a list of { field, message, at }. With no errors, the button that was
 * pressed is done. `submits` is a list of [text, action], and the first one is the main button.
 */
export function form({ fields, inside = [], before = [], after = [], check = () => [], submits }) {
  const list = h("div");
  const buttons = submits.map(([text], i) => h("button", { type: "submit", class: `button ${i === 0 ? "first" : "second"}`, value: i }, text));
  const element = h("form", { novalidate: true }, before, fields.map((f) => f.element), after, h("div", { class: "buttons" }, buttons));

  function show(errors, { focus = true } = {}) {
    list.replaceChildren();
    const first = new Map();
    for (const e of errors) if (!first.has(e.field)) first.set(e.field, e);
    for (const f of [...fields, ...inside]) f.setError(first.get(f)?.message ?? null, first.get(f)?.at);
    document.title = document.title.replace(/^Error: /, "");
    if (errors.length === 0) return;
    document.title = `Error: ${document.title}`;
    errorNumber += 1;
    const id = `errors-${errorNumber}`;
    const box = h("div", { class: "errors", tabindex: "-1", role: "alert", "aria-labelledby": id },
      h("h2", { id }, "There is a problem"),
      h("ul", { class: "plain" }, errors.map(({ field: f, message, at }) => {
        const input = f.inputs?.[at ?? 0] ?? f.input;
        const to = h("a", { href: `#${input.id}` }, message);
        to.addEventListener("click", (event) => {
          event.preventDefault();
          reach(input);
        });
        return h("li", {}, to);
      })));
    list.append(box);
    if (!focus) return;
    box.scrollIntoView({ block: "start" });
    box.focus({ preventScroll: true });
  }
  element.addEventListener("submit", async (event) => {
    event.preventDefault();
    const [, action] = submits[Number(event.submitter?.value ?? 0)];
    const errors = await check();
    show(errors);
    if (errors.length === 0) action();
  });
  return { element, list, show, check };
}

/** Moves to a box, with its label in view. */
export function reach(input) {
  (input.closest("fieldset") ?? input.closest(".field") ?? input).scrollIntoView({ block: "start" });
  input.focus({ preventScroll: true });
}

// ---------------------------------------------------------------- Tables

/**
 * A table that becomes a list of rows when it is wider than its place, for any font and any zoom.
 * The roles stay, because a browser forgets that it is a table when its cells are blocks. The
 * heading in each cell is hidden from a screen reader, which reads the column heading.
 */
export function table({ title: caption, columns, rows, foot = null }) {
  const names = columns.map(([name]) => name || "Status");
  const cell = (value, i, kind) => h(i === 0 ? "th" : "td", { scope: i === 0 ? "row" : null, role: i === 0 ? "rowheader" : "cell", class: `${columns[i][1] ?? ""} ${value === "" ? "none" : ""} ${kind ?? ""}`.trim() || null },
    h("span", { class: "name", "aria-hidden": "true" }, names[i]), h("span", { class: "value" }, value));
  const line = ({ cells, flagged }) => h("tr", { role: "row", class: flagged ? "flagged" : null }, cells.map((c, i) => cell(c, i)));
  const element = h("table", { role: "table", class: "stacked" },
    h("caption", {}, caption),
    h("thead", { role: "rowgroup" }, h("tr", { role: "row" }, names.map((name, i) => h("th", { scope: "col", role: "columnheader", class: columns[i][1] }, name)))),
    h("tbody", { role: "rowgroup" }, rows.map(line)),
    foot ? h("tfoot", { role: "rowgroup" }, line({ cells: foot })) : null);
  const box = h("div", { class: "table" }, element);
  const fit = () => {
    if (box.clientWidth === 0) return;
    element.classList.remove("stacked");
    element.classList.toggle("stacked", element.offsetWidth > box.clientWidth);
  };
  // The place changes with the window, and the table changes with the font and the spacing.
  const watch = new ResizeObserver(() => requestAnimationFrame(fit));
  watch.observe(box);
  watch.observe(element);
  return box;
}
