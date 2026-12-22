/** What the extension's pieces say to each other, and the reader's settings. */

import type { Primer, Simpler } from "../../lib/simple";

/** Set by the build: www.usegloss.io, or another server for a `--local` or `--server=` build. */
declare const __GLOSS_SERVER__: string;
export const SERVER = __GLOSS_SERVER__;

/** What a page needs to know. Never the reader's key, only the service worker has that. */
export type PageSettings = {
  /** What the toolbar button switches to. */
  level: Simpler;
  /** Underline the hard words. */
  words: boolean;
  /** The reader has read what Gloss sends and allowed it. Nothing is sent before that. */
  agreed: boolean;
};

/** Raise this when what Gloss sends changes, and every reader is asked again. */
export const CONSENT = 1;

/** The server routes a page may call through the extension. */
export const ALLOWED_PATHS = ["/api/simple", "/api/simplify", "/api/ask"];

/** The rewrites kept for one page, so coming back to it asks for nothing again. */
export type Kept = { sig: string; primer?: Primer; plain: Record<string, string>; five: Record<string, string>; t: number };

export type ToContent =
  | { type: "ping" }
  | { type: "toggle"; shortcut?: string }
  | { type: "explain"; text?: string; shortcut?: string }
  /** The reader added or removed their key: only which of the two, never the key. */
  | { type: "key"; added: boolean };

export type ToBackground =
  /* From a page Gloss is open on. */
  | { type: "settings" }
  | { type: "set"; level?: Simpler; words?: boolean }
  | { type: "agree" }
  | { type: "options" }
  /** Opens a page of the Gloss site in a new tab. */
  | { type: "open"; path: string }
  /** The small window for the reader's Together key, over the page they are on. */
  | { type: "key" }
  /** Today's free use on the shared key, and whether the reader has their own. */
  | { type: "free" }
  /** The rewrites kept for a page of the asking site; the worker adds which site itself. */
  | { type: "pageGet"; path: string }
  | { type: "pagePut"; path: string; kept: Kept }
  /** The shortcut the browser gave the extension, empty when it gave none. The Gloss site shows it too. */
  | { type: "shortcut" }
  /* From the extension's own windows only. */
  /** Check a key with Together (through the Gloss server), then keep it. Empty removes it. */
  | { type: "saveKey"; key: string }
  /** How many pages' rewrites are kept here. */
  | { type: "keptCount" }
  | { type: "forgetPages" }
  /** Take the permission back: Gloss asks again before the next page. */
  | { type: "disagree" };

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
