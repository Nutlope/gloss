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

/** The server routes the page may call through the extension. */
export const ALLOWED_PATHS = ["/api/simple", "/api/simplify", "/api/ask"];

export type ToContent = { type: "ping" } | { type: "toggle"; shortcut?: string } | { type: "explain"; text?: string; shortcut?: string };
export type ToBackground = { type: "options" } | { type: "open"; url: string };

export type ApiRequest = { path: string; body: unknown };
export type ApiReply = { type: "head"; status: number; ok: boolean } | { type: "chunk"; text: string } | { type: "end" } | { type: "fail"; text: string };
