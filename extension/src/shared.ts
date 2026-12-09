/** What the extension's pieces say to each other, and the reader's settings. */

import type { Simpler } from "../../lib/simple";

/** Set by the build: www.usegloss.io, or the dev server for a `--local` build. */
declare const __GLOSS_SERVER__: string;
export const DEFAULT_SERVER = __GLOSS_SERVER__;

export type Settings = {
  /** The Gloss server the requests go to, without a trailing slash. */
  server: string;
  /** The reader's own Together key; empty uses Gloss's free daily allowance. */
  apiKey: string;
  /** What the toolbar button switches to. */
  level: Simpler;
  /** Underline the hard words. */
  words: boolean;
};

export async function getSettings(): Promise<Settings> {
  const s = (await chrome.storage.local.get(["server", "apiKey", "level", "words"])) as Partial<Settings>;
  return {
    server: (typeof s.server === "string" && /^https?:\/\//.test(s.server) ? s.server : DEFAULT_SERVER).replace(/\/+$/, ""),
    apiKey: typeof s.apiKey === "string" ? s.apiKey.trim() : "",
    level: s.level === "five" ? "five" : "plain",
    words: s.words !== false,
  };
}

/** The settings a page needs, read without the reader's key: only the service worker ever holds that. */
export async function getPageSettings(): Promise<PageSettings> {
  const s = (await chrome.storage.local.get(["server", "level", "words"])) as Partial<Settings>;
  return {
    server: (typeof s.server === "string" && /^https?:\/\//.test(s.server) ? s.server : DEFAULT_SERVER).replace(/\/+$/, ""),
    level: s.level === "five" ? "five" : "plain",
    words: s.words !== false,
  };
}
export type PageSettings = Omit<Settings, "apiKey">;

/** The server routes the page may call through the extension. */
export const ALLOWED_PATHS = ["/api/simple", "/api/simplify", "/api/ask"];

export type ToContent = { type: "ping" } | { type: "toggle"; shortcut?: string } | { type: "explain"; text?: string; shortcut?: string };
export type ToBackground =
  | { type: "options" }
  | { type: "open"; url: string }
  /** The small window for the reader's Together key, over the page they are on. */
  | { type: "key" }
  /** Today's free use on the shared key, and whether the reader has their own. */
  | { type: "free" }
  /** Check a key with Together (through the Gloss server), then keep it. Empty removes it. */
  | { type: "saveKey"; key: string }
  /** The shortcut the browser gave the extension, empty when it gave none, for the Gloss site to show. */
  | { type: "shortcut" };

/** Today's free reading, as the server counts it: the share left (0 to 1), and whether it knows who you are. */
export type Free = { own: boolean; house: boolean; left: number | null; signedIn: boolean };

/** The server counts days in UTC: when today's free reading comes back, in the reader's own time. */
export function resetsAt(): string {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  if (next.getTime() - now.getTime() < 3_600_000) return "within the hour";
  const time = !next.getHours() && !next.getMinutes() ? "midnight" : next.toLocaleTimeString([], next.getMinutes() ? { hour: "numeric", minute: "2-digit" } : { hour: "numeric" });
  return `at ${time}${next.getDate() !== now.getDate() && time !== "midnight" ? " tomorrow" : ""}`;
}

export type ApiRequest = { path: string; body: unknown };
export type ApiReply = { type: "head"; status: number; ok: boolean; free?: number } | { type: "chunk"; text: string } | { type: "end" } | { type: "fail"; text: string };
