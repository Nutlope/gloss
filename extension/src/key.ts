/**
 * The small window for the reader's Together key: what is left of today's
 * free reading, and a field for the key. The page Gloss is open on hears the
 * key arrive and picks up where it stopped; this window closes itself.
 */

import { resetsAt, type Free, type ToBackground } from "./shared";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const ask = <T>(msg: ToBackground) => chrome.runtime.sendMessage(msg) as Promise<T>;

async function show() {
  const f = await ask<Free>({ type: "free" }).catch(() => null);
  $("ownCard").hidden = !f?.own;
  $("label").textContent = f?.own ? "Use a different key" : "Paste your key to keep reading, with no limit";
  const free = f && !f.own && f.house && f.left !== null;
  $("freeCard").hidden = !free;
  if (!free) return;
  const left = Math.max(0, Math.min(1, f.left!));
  const pct = Math.round(left * 100);
  $("freeCard").classList.toggle("low", left <= 0.25);
  $("left").textContent = left > 0 ? `${Math.max(1, pct)}% left` : "Used up";
  requestAnimationFrame(() => ($("bar").style.width = `${pct}%`));
  $("note").textContent = `${left > 0 ? `Resets ${resetsAt()}.` : `Back ${resetsAt()}, or add your key now.`}${f.signedIn ? "" : " Signed in to Gloss, you get twice as much."}`;
}

function say(text: string, tone: "" | "bad" | "good" = "") {
  const m = $("msg");
  m.textContent = text;
  m.className = `msg ${tone}`;
}

$<HTMLFormElement>("form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $<HTMLInputElement>("key");
  const key = input.value.trim();
  if (!key) return input.focus();
  const save = $<HTMLButtonElement>("save");
  save.disabled = true;
  say("Checking it with Together");
  const r = await ask<{ ok: boolean; error?: string }>({ type: "saveKey", key }).catch(() => ({ ok: false, error: "Something went wrong. Try again." }));
  save.disabled = false;
  if (!r.ok) return say(r.error ?? "That key didn't work.", "bad");
  input.value = "";
  say("Saved. Gloss is picking up where it stopped.", "good");
  setTimeout(() => window.close(), 1400);
});

$("remove").addEventListener("click", async () => {
  await ask({ type: "saveKey", key: "" });
  say("Removed. Gloss is back on the free daily reading.");
  void show();
});

void show();
$<HTMLInputElement>("key").focus();
