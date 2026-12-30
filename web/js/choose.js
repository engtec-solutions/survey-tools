// Chooses the full version or the accessible version, before the page is drawn. This is an ordinary
// script and not a module, because a module runs too late. README.md has the rule.

(() => {
  const KEY = "engtec.version.1";
  const FOLDER = "accessible/";
  const root = new URL("../", document.currentScript.src).href;
  const versionOf = (address) => (address.startsWith(root + FOLDER) ? "accessible" : address.startsWith(root) ? "full" : null);
  const here = versionOf(location.href);
  const query = new URLSearchParams(location.search);

  // A link to the other version has the choice in its address, so it also works without storage.
  const asked = ["full", "accessible"].find((v) => v === query.get("version"));
  let kept = null;
  try {
    if (asked) localStorage.setItem(KEY, asked);
    kept = localStorage.getItem(KEY);
  } catch { /* The browser keeps nothing. */ }
  const chosen = asked ?? (["full", "accessible"].includes(kept) ? kept : null);

  // Without a choice, a visitor who is already in one version stays there.
  const small = matchMedia("(pointer: coarse), (max-width: 37.5em)").matches;
  const usual = here === "full" && small && versionOf(document.referrer) !== "full" ? "accessible" : here;
  const wanted = chosen ?? usual;

  if (wanted !== here) {
    const page = location.href.split(/[?#]/)[0].slice(root.length);
    document.documentElement.hidden = true; // Nothing is drawn while the other page loads.
    location.replace(root + (wanted === "accessible" ? FOLDER + page : page.slice(FOLDER.length)) + location.search);
  } else if (asked) {
    // The address is clean again, for a bookmark or for another person.
    query.delete("version");
    history.replaceState(null, "", location.pathname + (query.size > 0 ? `?${query}` : "") + location.hash);
  }
})();
