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

/** The extension's shortcut, as this computer writes it. Empty until mounted, so the server render matches. */
export function useShortcut(): string {
  const [keys, setKeys] = useState("");
  useEffect(() => setKeys(/Mac|iPhone|iPad/.test(navigator.platform) ? "⌥⇧E" : "Alt+Shift+E"), []);
  return keys;
}
