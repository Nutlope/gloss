/**
 * The extension's service worker. It puts Gloss on a page when asked (the
 * toolbar button, the shortcut, the right-click menu), passes the page's
 * requests on to the Gloss server, and keeps the reader's settings and key.
 *
 * Gloss only ever reads a page after one of those clicks: it uses activeTab,
 * so it has no access to the sites you visit until you ask. And it sends
 * nothing at all until the reader has allowed it once, which is checked here
 * and not only on the page.
 */

import { readKey, writeKey } from "./keystore";
import { ALLOWED_PATHS, CONSENT, SERVER, type ApiReply, type ApiRequest, type Free, type Kept, type PageSettings, type ToBackground, type ToContent } from "./shared";

/** Pages can't read the extension's storage: what they need, they ask for here. */
const locked = chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" }).catch((err) => console.warn("Gloss could not close its storage to pages:", err));

/* ---------------- opening on a page ---------------- */

/** Puts the content script on the tab, once, then hands it the message. */
async function deliver(tab: chrome.tabs.Tab | undefined, msg: ToContent) {
  if (!tab?.id) return;
  const id = tab.id;
  if (!/^(https?|file):/.test(tab.url ?? "")) return cannotRead(id);
  let there = false;
  try {
    there = Boolean(await chrome.tabs.sendMessage(id, { type: "ping" } satisfies ToContent));
  } catch {
    // No content script yet, or one from before an update, which can no longer hear us.
  }
  try {
    await locked;
    if (!there) await chrome.scripting.executeScript({ target: { tabId: id }, files: ["content.js"] });
    await chrome.tabs.sendMessage(id, msg);
  } catch {
    await cannotRead(id);
  }
}

/** Pages the browser keeps to itself (the Web Store, a new tab, its settings): say so, instead of nothing happening. */
async function cannotRead(tabId: number) {
  try {
    await chrome.action.setPopup({ tabId, popup: "cannot-read.html" });
    await chrome.action.openPopup();
  } catch {
    // An older browser, or no window in front: a mark on the button for a moment.
    await chrome.action.setBadgeText({ tabId, text: "!" }).catch(() => {});
    setTimeout(() => void chrome.action.setBadgeText({ tabId, text: "" }).catch(() => {}), 4000);
  } finally {
    // The button goes back to opening Gloss: this tab may be an article next.
    await chrome.action.setPopup({ tabId, popup: "" }).catch(() => {});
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
  if (command === "explain-selection") void deliver(tab, { type: "explain", shortcut: await shortcut() });
});

chrome.runtime.onInstalled.addListener((details) => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: "gloss-explain", title: "Explain “%s” with Gloss", contexts: ["selection"] });
    chrome.contextMenus.create({ id: "gloss-page", title: "Explain this page simply", contexts: ["page"] });
  });
  // Version 1.0 could point at another server; that is now a build of its own.
  void chrome.storage.local.remove("server");
  if (details.reason === "install") void chrome.tabs.create({ url: `${SERVER}/extension?installed=1` });
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const sc = await shortcut();
  if (info.menuItemId === "gloss-explain") void deliver(tab, { type: "explain", text: info.selectionText, shortcut: sc });
  else if (info.menuItemId === "gloss-page") void deliver(tab, { type: "toggle", shortcut: sc });
});

/* ---------------- settings ---------------- */

async function settings(): Promise<PageSettings> {
  const s = (await chrome.storage.local.get(["level", "words", "agreed"])) as { level?: string; words?: boolean; agreed?: number };
  return { level: s.level === "five" ? "five" : "plain", words: s.words !== false, agreed: s.agreed === CONSENT };
}

/** Tells the pages Gloss is open on. The others have no one listening, which is fine. */
async function tellPages(msg: ToContent) {
  for (const t of await chrome.tabs.query({})) if (t.id) chrome.tabs.sendMessage(t.id, msg).catch(() => {});
}

/* ---------------- the rewrites kept from earlier visits ---------------- */

const KEEP_PAGES = 40;
const MAX_KEPT = 2_000_000;

async function keptPages(): Promise<string[]> {
  const { pages } = (await chrome.storage.local.get("pages")) as { pages?: string[] };
  return Array.isArray(pages) ? pages : [];
}

async function keep(name: string, kept: Kept) {
  if (JSON.stringify(kept).length > MAX_KEPT) return;
  const list = [name, ...(await keptPages()).filter((k) => k !== name)];
  // Older pages make room first, so a full store never stops this one being kept.
  const drop = list.splice(KEEP_PAGES);
  if (drop.length) await chrome.storage.local.remove(drop);
  try {
    await chrome.storage.local.set({ [name]: kept, pages: list });
  } catch {
    // Still full: let the older half go and try once more.
    const older = list.splice(Math.max(1, Math.ceil(list.length / 2)));
    await chrome.storage.local.remove(older);
    await chrome.storage.local.set({ [name]: kept, pages: list });
  }
}

/** One write at a time, or two pages saving at once would each lose the other's place in the list. */
let writing: Promise<unknown> = Promise.resolve();
function inTurn(job: () => Promise<unknown>): Promise<unknown> {
  writing = writing.then(job, job);
  return writing.catch(() => {});
}

/* ---------------- what pages and the extension's own windows ask for ---------------- */

async function answer(msg: ToBackground, from: chrome.runtime.MessageSender): Promise<unknown> {
  await locked;
  // The settings page and the key window. A page's content script can never pass for them: the browser fills this in.
  const own = from.origin === self.location.origin;
  // A page only ever reaches what was kept for its own site.
  const name = (path: string) => `page:${from.origin ?? ""}${path}`;
  switch (msg.type) {
    case "settings":
      return settings();
    case "set":
      return chrome.storage.local.set({
        ...(msg.level === "plain" || msg.level === "five" ? { level: msg.level } : {}),
        ...(typeof msg.words === "boolean" ? { words: msg.words } : {}),
      });
    case "agree":
      return chrome.storage.local.set({ agreed: CONSENT });
    case "options":
      return chrome.runtime.openOptionsPage();
    case "open": {
      const url = new URL(msg.path, SERVER);
      return url.origin === new URL(SERVER).origin ? void (await chrome.tabs.create({ url: url.href })) : undefined;
    }
    case "key":
      return openKeyWindow();
    case "free":
      return free();
    case "shortcut":
      return shortcut();
    case "pageGet":
      return (await chrome.storage.local.get(name(msg.path)))[name(msg.path)] ?? null;
    case "pagePut":
      // A private window leaves nothing behind.
      if (!from.tab?.incognito) await inTurn(() => keep(name(msg.path), msg.kept));
      return;
  }
  if (!own) return;
  switch (msg.type) {
    case "saveKey":
      return saveKey(msg.key);
    case "keptCount":
      return (await keptPages()).length;
    case "forgetPages":
      return inTurn(async () => {
        const all = Object.keys(await chrome.storage.local.get(null));
        await chrome.storage.local.remove(all.filter((k) => k === "pages" || k.startsWith("page:")));
      });
    case "disagree":
      return chrome.storage.local.remove("agreed");
  }
}

chrome.runtime.onMessage.addListener((msg: ToBackground, from, reply) => {
  if (from.id !== chrome.runtime.id) return false;
  answer(msg, from).then(
    (r) => reply(r ?? null),
    (err) => {
      console.warn("Gloss:", err);
      reply(null);
    }
  );
  return true;
});

/** One small window for the key, brought forward if it is already open (found by its page: the worker forgets between wakes). */
async function openKeyWindow() {
  const url = chrome.runtime.getURL("key.html");
  const [open] = await chrome.runtime.getContexts({ contextTypes: [chrome.runtime.ContextType.TAB], documentUrls: [url] });
  if (open && open.windowId >= 0) await chrome.windows.update(open.windowId, { focused: true });
  else await chrome.windows.create({ url, type: "popup", width: 440, height: 450, focused: true });
}

/** Today's free reading on the shared key, for the reader this browser is signed in as (or its address). */
async function free(): Promise<Free> {
  if (await readKey()) return { own: true, house: true, left: null, signedIn: false };
  try {
    const res = await fetch(`${SERVER}/api/key`, { credentials: "include", signal: AbortSignal.timeout(8000) });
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
    await writeKey("");
    void tellPages({ type: "key", added: false });
    return { ok: true };
  }
  try {
    const res = await fetch(`${SERVER}/api/key`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ apiKey: k }), signal: AbortSignal.timeout(12_000) });
    const j = (await res.json()) as { ok?: boolean; busy?: boolean; lost?: boolean };
    if (j.lost) return { ok: false, error: "Couldn't check the key just now. Try again in a moment." };
    if (j.busy) return { ok: false, error: "That's a few tries in a row. Wait a minute, then try again." };
    if (!j.ok) return { ok: false, error: "Together didn't accept that key. Check it and try again." };
  } catch {
    return { ok: false, error: `Couldn't reach ${new URL(SERVER).host} to check the key. Try again in a moment.` };
  }
  try {
    await writeKey(k);
  } catch {
    return { ok: false, error: "This browser couldn't save the key. Try again." };
  }
  void tellPages({ type: "key", added: true });
  return { ok: true };
}

/* ---------------- requests to the Gloss server ---------------- */

/**
 * They go through here because the page's own rules (its content security
 * policy, cross-origin limits) would block them, and so the reader's Together
 * key never has to touch the page.
 */
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== "gloss-api" || port.sender?.id !== chrome.runtime.id) return;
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
    if (!(await settings()).agreed) return send({ type: "fail", text: "Gloss needs your permission first. Close it here and open it again." });
    const apiKey = await readKey();
    try {
      const res = await fetch(SERVER + req.path, {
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
    } catch {
      if (!ctrl.signal.aborted) send({ type: "fail", text: navigator.onLine ? `Gloss couldn't reach ${new URL(SERVER).host}.` : "You're offline." });
    }
  });
});
