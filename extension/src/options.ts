/** The settings page: how simple, the shortcut, the reader's own key and server. */

import { DEFAULT_SERVER, getSettings } from "./shared";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function flash(id: string) {
  const el = $(id);
  el.classList.add("on");
  setTimeout(() => el.classList.remove("on"), 1600);
}

async function init() {
  const s = await getSettings();
  document.querySelectorAll<HTMLInputElement>('input[name="level"]').forEach((r) => {
    r.checked = r.value === s.level;
    r.addEventListener("change", () => r.checked && chrome.storage.local.set({ level: r.value }));
  });
  const words = $<HTMLInputElement>("words");
  words.checked = s.words;
  words.addEventListener("change", () => chrome.storage.local.set({ words: words.checked }));

  const all = await chrome.commands.getAll();
  const sc = all.find((c) => c.name === "_execute_action")?.shortcut;
  $("shortcut").textContent = sc || "Not set";
  $("change").addEventListener("click", () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" }));

  const key = $<HTMLInputElement>("key");
  key.value = s.apiKey;
  $("saveKey").addEventListener("click", async () => {
    await chrome.storage.local.set({ apiKey: key.value.trim() });
    flash("keySaved");
  });

  const server = $<HTMLInputElement>("server");
  server.value = s.server === DEFAULT_SERVER ? "" : s.server;
  $("saveServer").addEventListener("click", async () => {
    const raw = server.value.trim().replace(/\/+$/, "");
    if (!raw) {
      await chrome.storage.local.remove("server");
      return flash("serverSaved");
    }
    let origin: string;
    try {
      origin = new URL(raw).origin;
    } catch {
      server.setCustomValidity("That doesn't look like a web address.");
      server.reportValidity();
      return;
    }
    server.setCustomValidity("");
    // The extension may only talk to a server the reader allowed.
    const granted = await chrome.permissions.request({ origins: [`${origin}/*`] });
    if (!granted) return;
    await chrome.storage.local.set({ server: origin });
    flash("serverSaved");
  });
}

void init();
