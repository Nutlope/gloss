/**
 * The extension's service worker. It does three things: puts Gloss on a page
 * when asked (the toolbar button, the shortcut, the right-click menu), passes
 * the page's requests on to the Gloss server, and opens the settings.
 *
 * Gloss only ever reads a page after one of those clicks: it uses activeTab,
 * so it has no access to the sites you visit until you ask.
 */

import { getSettings, ALLOWED_PATHS, type ApiRequest, type ApiReply, type Free, type ToContent, type ToBackground } from "./shared";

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

chrome.runtime.onMessage.addListener((msg: ToBackground, _sender, reply) => {
  if (msg.type === "options") chrome.runtime.openOptionsPage();
  else if (msg.type === "open") chrome.tabs.create({ url: msg.url });
  else if (msg.type === "key") void openKeyWindow();
  else if (msg.type === "free") {
    void free().then(reply);
    return true;
  } else if (msg.type === "saveKey") {
    void saveKey(msg.key).then(reply);
    return true;
  } else if (msg.type === "shortcut") {
    void shortcut().then(reply);
    return true;
  }
  return false;
});

/** One small window for the key, brought forward if it is already open (found by its page: the worker forgets between wakes). */
async function openKeyWindow() {
  const url = chrome.runtime.getURL("key.html");
  const [open] = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.TAB], documentUrls: [url] });
  if (open && open.windowId >= 0) {
    await chrome.windows.update(open.windowId, { focused: true });
    return;
  }
  await chrome.windows.create({ url, type: "popup", width: 440, height: 450, focused: true });
}

/** Today's free reading on the shared key, for the reader this browser is signed in as (or its address). */
async function free(): Promise<Free> {
  const { server, apiKey } = await getSettings();
  if (apiKey) return { own: true, house: true, left: null, signedIn: false };
  try {
    const res = await fetch(`${server}/api/key`, { credentials: "include", signal: AbortSignal.timeout(8000) });
    const j = (await res.json()) as { house?: boolean; free?: { left: number; signedIn: boolean } | null };
    return { own: false, house: Boolean(j.house), left: j.free ? j.free.left : null, signedIn: Boolean(j.free?.signedIn) };
  } catch {
    return { own: false, house: true, left: null, signedIn: false };
  }
}

/** Asks Together, through the Gloss server, whether the key works (a free model listing), then keeps it here. */
async function saveKey(key: string): Promise<{ ok: boolean; error?: string }> {
  const k = key.trim();
  if (!k) {
    await chrome.storage.local.remove("apiKey");
    return { ok: true };
  }
  const { server } = await getSettings();
  try {
    const res = await fetch(`${server}/api/key`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apiKey: k }), signal: AbortSignal.timeout(12_000) });
    const j = (await res.json()) as { ok?: boolean; busy?: boolean; lost?: boolean };
    if (j.lost) return { ok: false, error: "Couldn't check the key just now. Try again in a moment." };
    if (j.busy) return { ok: false, error: "That's a few tries in a row. Wait a minute, then try again." };
    if (!j.ok) return { ok: false, error: "Together didn't accept that key. Check it and try again." };
  } catch {
    return { ok: false, error: `Couldn't reach ${new URL(server).host} to check the key. Try again in a moment.` };
  }
  await chrome.storage.local.set({ apiKey: k });
  return { ok: true };
}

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
      const left = res.headers.get("X-Free-Left");
      send({ type: "head", status: res.status, ok: res.ok, ...(left !== null && !apiKey ? { free: Number(left) } : {}) });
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
