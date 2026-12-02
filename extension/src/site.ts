/**
 * Runs on the Gloss site only: tells the page the extension is installed, so
 * the extension page can show that instead of the download.
 */
const version = chrome.runtime.getManifest().version;
document.documentElement.dataset.glossExtension = version;
window.dispatchEvent(new CustomEvent("gloss:extension", { detail: version }));
