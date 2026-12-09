"use client";

import { useEffect, useState } from "react";

/**
 * The browser extension, as the site offers it. Until it is listed on the
 * Chrome Web Store (NEXT_PUBLIC_CHROME_STORE_URL), it is a zip to load
 * unpacked, built from extension/ by `npm run build` there.
 */
export const EXTENSION = {
  storeUrl: process.env.NEXT_PUBLIC_CHROME_STORE_URL ?? "",
  zip: "/gloss-extension.zip",
};

/** True once the extension has said it is installed (it marks the Gloss site's pages). */
export function useExtensionInstalled(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const check = () => setOn(Boolean(document.documentElement.dataset.glossExtension));
    check();
    window.addEventListener("gloss:extension", check);
    return () => window.removeEventListener("gloss:extension", check);
  }, []);
  return on;
}

/**
 * The extension's shortcut, as this computer writes it: the keys the browser
 * gave it once it is installed, null when the browser gave it none. Empty
 * until mounted, so the server render matches.
 */
export function useShortcut(): string | null {
  const [keys, setKeys] = useState<string | null>("");
  useEffect(() => {
    const read = () => {
      const given = document.documentElement.dataset.glossKeys;
      if (given === undefined) setKeys(/Mac|iPhone|iPad/.test(navigator.platform) ? "⌥⇧E" : "Alt+Shift+E");
      // The browser already writes them the way this computer does: ⌥⇧E on a Mac, Alt+Shift+E elsewhere.
      else setKeys(given || null);
    };
    read();
    window.addEventListener("gloss:extension", read);
    return () => window.removeEventListener("gloss:extension", read);
  }, []);
  return keys;
}
