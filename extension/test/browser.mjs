// Chrome with the extension in it, driven over its debugging pipe. No packages needed.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const CHROME = process.env.CHROME ?? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"].find(existsSync);

export async function launch({ ext, w = 1280, h = 800, dpr = 1, dark = false, args = [] }) {
  const profile = mkdtempSync(join(tmpdir(), "gloss-test-"));
  const chrome = spawn(CHROME, [...(process.env.HEADED ? [] : ["--headless=new"]), "--remote-debugging-pipe", "--enable-unsafe-extension-debugging", "--mute-audio", "--no-first-run", "--hide-scrollbars", `--user-data-dir=${profile}`, `--window-size=${w},${h}`, ...args, "about:blank"], { stdio: ["ignore", "ignore", "ignore", "pipe", "pipe"] });
  const waiting = new Map();
  const listeners = new Set();
  let n = 0;
  let buf = "";
  chrome.stdio[4].on("data", (d) => {
    buf += d;
    for (let i = buf.indexOf("\0"); i >= 0; i = buf.indexOf("\0")) {
      const m = JSON.parse(buf.slice(0, i));
      buf = buf.slice(i + 1);
      if (m.id) waiting.get(m.id)?.(m), waiting.delete(m.id);
      else for (const l of listeners) l(m);
    }
  });
  const send = (method, params = {}, sessionId) =>
    new Promise((resolve, reject) => {
      const id = ++n;
      waiting.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
      chrome.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + "\0");
    });
  const targets = async () => (await send("Target.getTargets")).targetInfos;

  const errors = [];
  /** A tab, a window or the worker, ready to run code in. `worlds` names the extension's isolated world on a page. */
  const attach = async (targetId) => {
    const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const worlds = [];
    listeners.add((m) => {
      if (m.sessionId !== sessionId) return;
      if (m.method === "Runtime.executionContextCreated" && m.params.context.auxData?.type === "isolated") worlds.push(m.params.context);
      if (m.method === "Runtime.executionContextDestroyed") worlds.splice(0, worlds.length, ...worlds.filter((c) => c.uniqueId !== m.params.executionContextUniqueId));
      if (m.method === "Runtime.executionContextsCleared") worlds.length = 0;
      if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
      if (m.method === "Runtime.consoleAPICalled" && /error|warning/.test(m.params.type)) errors.push(m.params.args.map((a) => a.value ?? a.description).join(" "));
      if (m.method === "Log.entryAdded" && m.params.entry.level === "error") errors.push(`${m.params.entry.text} ${m.params.entry.url ?? ""}`);
    });
    await send("Runtime.enable", {}, sessionId);
    await send("Log.enable", {}, sessionId).catch(() => {});
    const run = async (expression, world) => {
      const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, ...(world ? { contextId: world } : {}) }, sessionId);
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    const page = {
      targetId,
      sessionId,
      worlds,
      run,
      send: (m, p) => send(m, p, sessionId),
      /** Runs in the newest copy of the content script; `g` is Gloss. */
      gloss: async (expr) => (worlds.length ? run(`(() => { const g = window.__glossExtension; return g ? (${expr}) : undefined })()`, worlds.at(-1).id) : undefined),
      until: async (test, ms = 5000) => {
        for (const end = Date.now() + ms; ; await sleep(60)) {
          const v = await (typeof test === "function" ? test() : run(test)).catch(() => undefined);
          if (v) return v;
          if (Date.now() > end) return v;
        }
      },
      click: async (x, y) => {
        for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", clickCount: type === "mouseMoved" ? 0 : 1 }, sessionId);
      },
      /** Clicks something of Gloss's own, inside its closed shadow root, as a person would. */
      press: async (find) => {
        const at = await page.gloss(`(() => { const el = ${find.startsWith("text:") ? `[...g.ui.root.querySelectorAll("button, a")].find((b) => b.textContent.trim() === ${JSON.stringify(find.slice(5))})` : `g.ui.root.querySelector(${JSON.stringify(find)})`}; if (!el) return null; el.scrollIntoView({ block: "nearest" }); const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
        if (!at) throw new Error(`Gloss has no "${find}" to press`);
        await page.click(...at);
      },
      key: async (key, code = key, windowsVirtualKeyCode = 0) => {
        for (const type of ["keyDown", "keyUp"]) await send("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode }, sessionId);
      },
      goto: async (url) => {
        await send("Page.navigate", { url }, sessionId);
        await page.until(`document.readyState === "complete" && location.href !== "about:blank"`);
        await sleep(150);
      },
      shot: async (file, clip) => {
        const { data } = await send("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }, sessionId);
        writeFileSync(file, Buffer.from(data, "base64"));
      },
    };
    return page;
  };
  const size = async (page) => {
    await page.send("Page.enable");
    await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile: false });
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: dark ? "dark" : "light" }] });
    return page;
  };
  const open = async (url = "about:blank") => {
    const page = await size(await attach((await send("Target.createTarget", { url: "about:blank" })).targetId));
    if (url !== "about:blank") await page.goto(url);
    return page;
  };

  await sleep(600);
  const { id } = await send("Extensions.loadUnpacked", { path: ext });
  /** The service worker, woken if it has gone to sleep. */
  const worker = async () => {
    for (let i = 0; i < 60; i++) {
      const t = (await targets()).find((t) => t.type === "service_worker" && t.url.includes(id));
      if (t) return attach(t.targetId);
      await sleep(100);
    }
    throw new Error("The service worker never started");
  };
  return {
    id,
    errors,
    send,
    targets,
    attach,
    open,
    worker,
    /** The toolbar button, pressed for real, so Gloss gets the access a click gives it and no more. */
    pressButton: async (page) => {
      // The button acts on the tab in front, as it does for a person.
      await send("Target.activateTarget", { targetId: page.targetId });
      const url = await page.run("location.href");
      const tab = (await send("Target.getTargets", { filter: [{ type: "tab" }] })).targetInfos.find((t) => t.url === url);
      return send("Extensions.triggerAction", { id, targetId: tab.targetId });
    },
    reload: () => send("Extensions.loadUnpacked", { path: ext }),
    close: async () => {
      const gone = new Promise((r) => chrome.once("exit", r));
      chrome.kill();
      await gone;
      rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    },
  };
}
