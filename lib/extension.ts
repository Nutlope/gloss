"use client";

import { useEffect, useState } from "react";

/**
 * The browser extension, as the site offers it. Once it is listed on the
 * Chrome Web Store, set NEXT_PUBLIC_CHROME_STORE_URL to its page there and the
 * site offers only that. Until then it is a zip to load by hand, built from
 * extension/ by `npm run build` there.
 */
export const EXTENSION = {
  storeUrl: process.env.NEXT_PUBLIC_CHROME_STORE_URL ?? "",
  zip: "/gloss-extension.zip",
};

/**
 * How the extension got here, once it has said it is installed (it marks the
 * Gloss site's pages): from the store, or loaded by hand, as every copy before
 * 1.1 was. A copy loaded by hand never updates itself.
 */
export function useExtensionInstalled(): false | "store" | "hand" {
  const [on, setOn] = useState<false | "store" | "hand">(false);
  useEffect(() => {
    const check = () => {
      const d = document.documentElement.dataset;
      setOn(d.glossExtension ? (d.glossFrom === "store" ? "store" : "hand") : false);
    };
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
