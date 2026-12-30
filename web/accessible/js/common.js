// The pages that every tool has: the list of tasks, the files and the method.

import { h } from "../../js/dom.js";
import { asset } from "../../js/versions.js";
import { actions, button, details, field, form, link } from "./parts.js";

/** The list of tasks. A task is [title, address, words about it, status]. */
export const tasks = (items) => h("ul", { class: "tasks" }, items.map(([title, address, words, status], i) => h("li", {},
  h("div", {}, link(title, address, { "aria-describedby": `task-${i}` }), words ? h("div", { class: "hint" }, words) : null),
  h("div", { class: "status", id: `task-${i}` }, status))));

/** The conventions and the method. `parts` is a list of [title, lines]. */
export const methodParts = (parts) => parts.map(([title, lines]) => [h("h2", {}, title), h("ul", {}, lines.map((l) => h("li", {}, l)))]);

/** The keyboard for numbers has no minus on some phones. */
export const signs = (fields) => details("If a coordinate is negative", h("p", {}, "The keyboard of some phones has no minus sign."),
  h("div", { class: "buttons" }, fields.map(([name, { input }]) => button(`Change the sign of the ${name}`, () => {
    const text = input.value.trim();
    input.value = /^[-\u2212\u2013]/.test(text) ? text.slice(1) : `-${text}`;
    input.dispatchEvent(new Event("input"));
    input.focus();
  }))));

/** The text of an example, or null. */
export async function openExample(file) {
  try {
    const response = await fetch(asset(`examples/${file}`));
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}

/**
 * A field for a file, with its button. `open` gets the file. It gives { message } if it cannot use the
 * file, or { done }, the action that uses it.
 */
export function fileForm({ id = "file", label, hint = null, accept, nothing, open }) {
  const file = field({ id, kind: "file", label, hint, accept });
  let done = null;
  return form({
    fields: [file],
    check: async () => {
      const [chosen] = file.input.files;
      const { message, done: action } = chosen ? await open(chosen) : { message: nothing };
      done = action;
      return message ? [{ field: file, message }] : [];
    },
    submits: [["Open the file", () => done()]],
  });
}

export function fileParts({ label, accept, nothing, open, save, examples, fresh }) {
  return [
    h("h2", {}, "Open a file"),
    fileForm({ label, accept, nothing, open }),
    h("h2", {}, "Save"),
    h("p", {}, "The file has everything that you entered. The full version opens it too."),
    actions(save),
    h("h2", {}, "Examples"),
    h("div", { class: "buttons" }, examples.map(([text, action]) => button(text, action))),
    h("h2", {}, "Start again"),
    h("div", { class: "buttons" }, button(...fresh)),
  ];
}
