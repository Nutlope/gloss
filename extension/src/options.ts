/** The settings page: how simple, the shortcut, the reader's own key, and what Gloss keeps. */

import { CONSENT, type Free, type ToBackground } from "./shared";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ask = <T>(msg: ToBackground) => chrome.runtime.sendMessage(msg) as Promise<T>;

function say(text: string, tone: "" | "bad" | "good" = "") {
  $("keyMsg").textContent = text;
  $("keyMsg").className = `msg ${tone}`;
}

async function showKey() {
  const own = Boolean((await ask<Free | null>({ type: "free" }).catch(() => null))?.own);
  $("own").hidden = !own;
  $<HTMLInputElement>("key").placeholder = own ? "Paste a different key" : "Paste your key";
}

async function showPrivacy() {
  const kept = (await ask<number | null>({ type: "keptCount" }).catch(() => null)) ?? 0;
  $("kept").textContent = kept ? `Rewrites of ${kept === 1 ? "one page" : `${kept} pages`} are kept in this browser, so they open at once next time.` : "No pages are kept in this browser right now.";
  $<HTMLButtonElement>("forget").hidden = !kept;
  const { agreed } = (await chrome.storage.local.get("agreed")) as { agreed?: number };
  const yes = agreed === CONSENT;
  $("allowed").textContent = yes ? "You've allowed Gloss to read the pages you open it on." : "Gloss will ask for your permission the next time you open it on a page.";
  $("disagree").hidden = !yes;
}

async function init() {
  const s = (await chrome.storage.local.get(["level", "words"])) as { level?: string; words?: boolean };
  document.querySelectorAll<HTMLInputElement>('input[name="level"]').forEach((r) => {
    r.checked = r.value === (s.level === "five" ? "five" : "plain");
    r.addEventListener("change", () => r.checked && chrome.storage.local.set({ level: r.value }));
  });
  const words = $<HTMLInputElement>("words");
  words.checked = s.words !== false;
  words.addEventListener("change", () => chrome.storage.local.set({ words: words.checked }));

  const showShortcut = async () => {
    const all = await chrome.commands.getAll();
    $("shortcut").textContent = all.find((c) => c.name === "_execute_action")?.shortcut || "Not set";
  };
  void showShortcut();
  // Back from the browser's shortcuts page, or from reading more pages: what is shown catches up.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    void showShortcut();
    void showPrivacy();
  });
  $("change").addEventListener("click", () => chrome.tabs.create({ url: "chrome://extensions/shortcuts" }));

  $<HTMLFormElement>("keyForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const input = $<HTMLInputElement>("key");
    if (!input.value.trim()) return input.focus();
    const save = $<HTMLButtonElement>("saveKey");
    save.disabled = true;
    say("Checking it with Together");
    const r = (await ask<{ ok: boolean; error?: string } | null>({ type: "saveKey", key: input.value }).catch(() => null)) ?? { ok: false };
    save.disabled = false;
    if (!r.ok) return say(r.error ?? "Something went wrong. Try again.", "bad");
    input.value = "";
    say("Saved.", "good");
    void showKey();
  });
  $("removeKey").addEventListener("click", async () => {
    await ask({ type: "saveKey", key: "" });
    say("Removed. Gloss is back on the free daily reading.");
    void showKey();
  });

  $("forget").addEventListener("click", async () => {
    await ask({ type: "forgetPages" });
    void showPrivacy();
  });
  $("disagree").addEventListener("click", async () => {
    await ask({ type: "disagree" });
    void showPrivacy();
  });
  $("version").textContent = `Version ${chrome.runtime.getManifest().version}.`;
  void showKey();
  void showPrivacy();
}

void init();
