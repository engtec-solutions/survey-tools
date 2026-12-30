// Drives an installed Chrome or Chromium through its DevTools protocol, so the tests need no
// packages. Set CHROME to the program if it is not found.

import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { extname, join, normalize } from "node:path";

const NAMES = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser", "chrome"];
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json",
  ".svg": "image/svg+xml", ".wasm": "application/wasm", ".webmanifest": "application/manifest+json", ".txt": "text/plain",
};

export function findChrome() {
  if (process.env.CHROME) return process.env.CHROME;
  return NAMES.find((name) => spawnSync(name, ["--version"]).status === 0) ?? null;
}

/** Serves a folder on a free port of this computer, below the path `base`. */
export async function serve(folder, base = "/") {
  const server = createServer(async (request, response) => {
    let path = normalize(decodeURIComponent(new URL(request.url, "http://x").pathname));
    if (!path.startsWith(base)) return void response.writeHead(404).end();
    path = path.slice(base.length - 1);
    if (path.endsWith("/")) path += "index.html";
    try {
      const body = await readFile(join(folder, path));
      response.writeHead(200, { "Content-Type": TYPES[extname(path)] ?? "application/octet-stream" }).end(body);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return { address: `http://127.0.0.1:${server.address().port}${base}`, stop: () => { server.close(); server.closeAllConnections(); } };
}

export async function launch(chrome) {
  const profile = await mkdtemp(join(tmpdir(), "survey-tools-"));
  const program = spawn(chrome, [
    "--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run",
    "--disable-gpu", "--no-sandbox", "about:blank",
  ], { stdio: ["ignore", "ignore", "pipe"] });
  const address = await new Promise((done, fail) => {
    let text = "";
    program.stderr.on("data", (data) => {
      text += data;
      const match = text.match(/listening on (ws:\S+)/);
      if (match) done(match[1]);
    });
    program.on("exit", () => fail(new Error(`The browser stopped. ${text}`)));
  });
  const socket = new WebSocket(address);
  await new Promise((done) => { socket.onopen = done; });
  let last = 0;
  const waiting = new Map();
  const listeners = [];
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    if (!message.id) return listeners.forEach((l) => l(message));
    const { done, fail } = waiting.get(message.id);
    waiting.delete(message.id);
    return message.error ? fail(new Error(message.error.message)) : done(message.result);
  };
  const send = (method, params = {}, sessionId) => new Promise((done, fail) => {
    last += 1;
    waiting.set(last, { done, fail });
    socket.send(JSON.stringify({ id: last, method, params, sessionId }));
  });
  return {
    /** A page with its own storage. */
    async page({ width = 1920, height = 1080 } = {}) {
      const { browserContextId } = await send("Target.createBrowserContext");
      const { targetId } = await send("Target.createTarget", { url: "about:blank", browserContextId });
      const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
      return newPage((method, params) => send(method, params, sessionId), listeners, sessionId, { width, height },
        () => send("Target.disposeBrowserContext", { browserContextId }),
        () => send("Browser.grantPermissions", { permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"], browserContextId }));
    },
    async stop() {
      program.removeAllListeners("exit");
      const ended = new Promise((done) => { program.on("exit", done); });
      send("Browser.close").catch(() => {});
      await ended;
      socket.close();
      await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}

const KEYS = { Enter: 13, Space: 32, Tab: 9, Escape: 27, Delete: 46, Backspace: 8, ArrowUp: 38, ArrowDown: 40, ArrowLeft: 37, ArrowRight: 39, F2: 113 };

async function newPage(send, listeners, sessionId, size, close, allowClipboard) {
  const errors = [];
  listeners.push((m) => {
    if (m.sessionId !== sessionId) return;
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === "Log.entryAdded" && m.params.entry.level === "error") errors.push(m.params.entry.text);
  });
  await Promise.all([send("Page.enable"), send("Runtime.enable"), send("Log.enable"), send("Network.enable")]);
  const page = {
    errors, send, close,
    resize: (width, height) => send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }),
    /** A phone or a tablet: the screen is touched, and there is no mouse. */
    async touch(width, height) {
      await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
      await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: true });
    },
    async tap(x, y) {
      await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] });
      await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    },
    listen: (method, action) => listeners.push((m) => { if (m.sessionId === sessionId && m.method === method) action(m.params); }),
    /** Runs the code in each new page before its own scripts. */
    before: (code) => send("Page.addScriptToEvaluateOnNewDocument", { source: code }),
    async evaluate(code) {
      const { result, exceptionDetails } = await send("Runtime.evaluate", { expression: code, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    /** The text on the clipboard, after a real copy. */
    async clipboard() {
      await allowClipboard();
      return page.evaluate("navigator.clipboard.readText()");
    },
    /** Waits until the code gives a true value. */
    async until(code, what = code) {
      const end = Date.now() + 8000;
      while (Date.now() < end) {
        if (await page.evaluate(code).catch(() => false)) return;
        await new Promise((done) => setTimeout(done, 40));
      }
      throw new Error(`Waited too long for: ${what}. ${errors.join(" ")}`);
    },
    async open(address) {
      await send("Page.navigate", { url: address });
      await page.until(`location.href.startsWith(${JSON.stringify(address.split("?")[0])}) && document.documentElement.dataset.ready === "true"`, address);
    },
    async click(selector, modifiers = 0) {
      const [x, y] = await page.evaluate(`(() => {
        const e = document.querySelector(${JSON.stringify(selector)}); e.scrollIntoView({ block: "nearest" });
        const b = e.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
      for (const type of ["mousePressed", "mouseReleased"]) {
        await send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, modifiers });
      }
    },
    /** Drags from the middle of one element to the middle of another. */
    async drag(from, to) {
      const middle = (selector) => page.evaluate(`(() => { const b = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; })()`);
      const [[x1, y1], [x2, y2]] = [await middle(from), await middle(to)];
      const mouse = (type, x, y, buttons) => send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons, clickCount: 1 });
      await mouse("mousePressed", x1, y1, 1);
      for (let i = 1; i <= 8; i += 1) await mouse("mouseMoved", x1 + ((x2 - x1) * i) / 8, y1 + ((y2 - y1) * i) / 8, 1);
      await mouse("mouseReleased", x2, y2, 0);
    },
    type: (text) => send("Input.insertText", { text }),
    async press(combination) {
      const parts = combination.split("+");
      const key = parts.pop();
      const modifiers = (parts.includes("Ctrl") ? 2 : 0) + (parts.includes("Shift") ? 8 : 0);
      const code = KEYS[key] ?? key.toUpperCase().charCodeAt(0);
      const common = { key: key === "Space" ? " " : key, code: KEYS[key] ? key : `Key${key.toUpperCase()}`, windowsVirtualKeyCode: code, modifiers };
      // A link or a button is pressed by the character of the key.
      const text = { Enter: "\r", Space: " " }[key];
      await send("Input.dispatchKeyEvent", { type: KEYS[key] && !text ? "rawKeyDown" : "keyDown", text, ...common });
      await send("Input.dispatchKeyEvent", { type: "keyUp", ...common });
    },
    paste: (text) => page.evaluate(`(() => { const data = new DataTransfer(); data.setData("text/plain", ${JSON.stringify(text)});
      document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true })); })()`),
    async picture() {
      const { data } = await send("Page.captureScreenshot", { format: "png" });
      return Buffer.from(data, "base64");
    },
    offline: (offline) => send("Network.emulateNetworkConditions", { offline, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }),
  };
  await page.resize(size.width, size.height);
  return page;
}
