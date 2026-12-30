// The built site on a web server, and a browser for it.

import { fileURLToPath } from "node:url";
import { findChrome, launch, serve } from "./browser.js";

/**
 * The site is in a folder of the server, as on a project page of GitHub, so an absolute link does
 * not work. Without a browser the scenarios are skipped. In CI that would hide a problem, so it
 * fails there.
 */
export async function openSite() {
  const chrome = findChrome();
  if (!chrome && process.env.CI) throw new Error("Chrome was not found. Set CHROME to the program.");
  if (!chrome) return { site: null, browser: null, stop() {} };
  const site = await serve(fileURLToPath(new URL("../dist", import.meta.url)), "/survey-tools/");
  const browser = await launch(chrome);
  return { site, browser, async stop() { await browser.stop(); site.stop(); } };
}
