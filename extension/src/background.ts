/**
 * The extension's service worker. It does three things: puts Gloss on a page
 * when asked (the toolbar button, the shortcut, the right-click menu), passes
 * the page's requests on to the Gloss server, and opens the settings.
 *
 * Gloss only ever reads a page after one of those clicks: it uses activeTab,
 * so it has no access to the sites you visit until you ask.
 */

import { getSettings, ALLOWED_PATHS, type ApiRequest, type ApiReply, type ToContent, type ToBackground } from "./shared";

/** Puts the content script on the tab, once, then hands it the message. */
async function deliver(tab: chrome.tabs.Tab | undefined, msg: ToContent) {
  if (!tab?.id || !/^https?:|^file:/.test(tab.url ?? "")) return;
  const id = tab.id;
  let there = false;
  try {
    there = Boolean(await chrome.tabs.sendMessage(id, { type: "ping" } satisfies ToContent));
  } catch {
    // No content script yet.
  }
  try {
    if (!there) await chrome.scripting.executeScript({ target: { tabId: id }, files: ["content.js"] });
    await chrome.tabs.sendMessage(id, msg);
  } catch (err) {
    // Pages the browser keeps to itself (the Web Store, the new tab page) can't be read.
    console.warn("Gloss could not open on this page:", err);
  }
}

/** The shortcut as the browser shows it, so the page can say which keys switch back. */
async function shortcut(): Promise<string> {
  try {
    const all = await chrome.commands.getAll();
    return all.find((c) => c.name === "_execute_action")?.shortcut ?? "";
  } catch {
    return "";
  }
}

chrome.action.onClicked.addListener(async (tab) => deliver(tab, { type: "toggle", shortcut: await shortcut() }));

chrome.commands.onCommand.addListener(async (command, tab) => {
  if (command === "explain-selection") deliver(tab, { type: "explain", shortcut: await shortcut() });
});

chrome.runtime.onInstalled.addListener(async (details) => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "gloss-explain", title: "Explain “%s” with Gloss", contexts: ["selection"] });
    chrome.contextMenus.create({ id: "gloss-page", title: "Explain this page simply", contexts: ["page"] });
  });
  if (details.reason === "install") {
    const { server } = await getSettings();
    chrome.tabs.create({ url: `${server}/extension?installed=1` });
  }
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const sc = await shortcut();
  if (info.menuItemId === "gloss-explain") deliver(tab, { type: "explain", text: info.selectionText, shortcut: sc });
  else if (info.menuItemId === "gloss-page") deliver(tab, { type: "toggle", shortcut: sc });
});

chrome.runtime.onMessage.addListener((msg: ToBackground) => {
  if (msg.type === "options") chrome.runtime.openOptionsPage();
  else if (msg.type === "open") chrome.tabs.create({ url: msg.url });
});

/**
 * Requests to the Gloss server go through here. The page's own rules (its
 * content security policy, cross-origin limits) would block them, and the
 * reader's Together key never has to touch the page.
 */
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "gloss-api") return;
  const ctrl = new AbortController();
  port.onDisconnect.addListener(() => ctrl.abort());
  const send = (m: ApiReply) => {
    try {
      port.postMessage(m);
    } catch {
      ctrl.abort();
    }
  };
  port.onMessage.addListener(async (req: ApiRequest) => {
    if (!ALLOWED_PATHS.includes(req.path)) return send({ type: "fail", text: "Gloss can't do that." });
    const { server, apiKey } = await getSettings();
    try {
      const res = await fetch(server + req.path, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
        body: JSON.stringify(req.body),
        credentials: "include",
        signal: ctrl.signal,
      });
      send({ type: "head", status: res.status, ok: res.ok });
      if (res.body) {
        const reader = res.body.getReader();
        const dec = new TextDecoder();
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          send({ type: "chunk", text: dec.decode(value, { stream: true }) });
        }
      }
      send({ type: "end" });
    } catch (err) {
      if (!ctrl.signal.aborted) send({ type: "fail", text: navigator.onLine ? `Gloss couldn't reach ${new URL(server).host}.` : "You're offline." });
      void err;
    }
  });
});
