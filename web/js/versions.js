// The addresses of the site and of its two versions. choose.js says which version a visitor gets.

/** The address of a file of the site, from any page. */
export const asset = (path) => new URL(`../${path}`, import.meta.url).href;

/** The folder of a page. The front page has no tool. */
export const pagePath = (version, tool) => `${version === "accessible" ? "accessible/" : ""}${tool ? `${tool}/` : ""}`;
/** The same page in the other version. The address has the choice in it, and choose.js keeps it. */
export const otherVersion = (version, tool) => asset(`${pagePath(version, tool)}?version=${version}`);
