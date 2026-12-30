// Shows one page at a time. The address after "#/" says which one, so the Back button works.

import { h } from "../../js/dom.js";
import { SITE } from "../../js/tools.js";
import { button, link, reach } from "./parts.js";

const place = () => (location.hash.startsWith("#/") ? location.hash.slice(2).split("/").map(decodeURIComponent) : [""]);

/**
 * `pages` has a function for each first word of an address. It gets the other words and gives:
 * - title: the heading. `name` is the title for the browser, if it is different;
 * - back: [address, text] of the page above this one;
 * - body: elements, or a form from parts.js. `focus` is a field of the form to go to;
 * An unknown address, or a function that gives null, shows the first page, whose name is "".
 */
export function showPages({ above, main, tool, pages }) {
  let notice = null;
  let first = true;

  function render() {
    const [name, ...rest] = place();
    const page = (Object.hasOwn(pages, name) && pages[name](...rest)) || pages[""]();
    above.replaceChildren(page.back ? link(page.back[1], page.back[0], { class: "back" }) : "");
    above.hidden = !page.back;
    const forms = page.body.flat(Infinity).filter(Boolean).map((part) => (part.show ? part : null)).filter(Boolean);
    const heading = h("h1", { tabindex: "-1" }, page.title);
    const said = notice && message(notice);
    main.replaceChildren(...forms.map((f) => f.list), ...(said ? [said] : []), heading,
      ...page.body.flat(Infinity).filter(Boolean).map((part) => part.element ?? part));
    document.title = [page.title === tool ? null : page.title, tool, SITE].filter((t, i, all) => t && all.indexOf(t) === i).join(" – ");
    notice = null;
    if (page.focus) {
      const [form] = forms;
      Promise.resolve(form.check()).then((errors) => {
        form.show(errors, { focus: false });
        reach(errors[0]?.field === page.focus ? page.focus.inputs?.[errors[0].at ?? 0] ?? page.focus.input : page.focus.input);
      });
    } else if (said || !first) {
      scrollTo(0, 0);
      (said ?? heading).focus({ preventScroll: true });
    }
    first = false;
  }

  /** What the last action did. The button can be used until the next page. */
  function message({ text, action }) {
    return h("div", { class: "notice", role: "alert", tabindex: "-1" }, h("p", {}, text), action ? button(action[0], action[1], { kind: "second" }) : null);
  }

  addEventListener("hashchange", () => {
    if (location.hash === "" || location.hash.startsWith("#/")) render();
  });

  return {
    render,
    /** Goes to a page, with a message at its top. */
    go(address, text = null, action = null) {
      notice = text ? { text, action } : null;
      if (location.hash === address || (address === "#/" && location.hash === "")) render();
      else location.hash = address;
    },
  };
}
