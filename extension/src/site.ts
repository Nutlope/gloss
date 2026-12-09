/**
 * Runs on the Gloss site only: tells the page the extension is installed, and
 * the shortcut the browser gave it, so the extension page can show that
 * instead of the download.
 */
import type { ToBackground } from "./shared";

const version = chrome.runtime.getManifest().version;
document.documentElement.dataset.glossExtension = version;
window.dispatchEvent(new CustomEvent("gloss:extension", { detail: version }));

const ask: ToBackground = { type: "shortcut" };
chrome.runtime
  .sendMessage(ask)
  .then((keys: unknown) => {
    // Empty when another extension already had the keys and the browser gave Gloss none.
    document.documentElement.dataset.glossKeys = typeof keys === "string" ? keys : "";
    window.dispatchEvent(new CustomEvent("gloss:extension", { detail: version }));
  })
  .catch(() => {});
