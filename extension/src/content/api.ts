/** Requests to the Gloss server, carried by the service worker and streamed back. */

import { keyWhy, type KeyWhy } from "../../../lib/key-need";
import { badReply } from "../../../lib/trouble";
import type { ApiReply } from "../shared";

/** True once the browser has updated or removed the extension under an open page: its old copy is cut off for good. */
export const gone = () => !chrome.runtime?.id;
const UPDATED = "Gloss was just updated. Open it again from the toolbar to keep going.";

export type Handlers = {
  head?: (status: number, ok: boolean) => void;
  chunk?: (text: string) => void;
  end?: () => void;
  fail?: (text: string) => void;
};

/** Told what is left of today's free reading, whenever the server says (every request on the shared key). */
export const freeListeners = new Set<(left: number) => void>();

/** Sends a request; returns a function that stops it. */
export function post(path: string, body: unknown, on: Handlers): () => void {
  let over = false;
  let port: chrome.runtime.Port;
  try {
    port = chrome.runtime.connect({ name: "gloss-api" });
  } catch {
    // The browser updated Gloss while this page was open: this copy can no longer reach it.
    queueMicrotask(() => on.fail?.(UPDATED));
    return () => {};
  }
  port.onMessage.addListener((m: ApiReply) => {
    if (over) return;
    if (m.type === "head") {
      if (typeof m.free === "number") for (const f of freeListeners) f(m.free);
      on.head?.(m.status, m.ok);
    }
    else if (m.type === "chunk") on.chunk?.(m.text);
    else if (m.type === "end") {
      over = true;
      on.end?.();
      port.disconnect();
    } else if (m.type === "fail") {
      over = true;
      on.fail?.(m.text);
      port.disconnect();
    }
  });
  port.onDisconnect.addListener(() => {
    if (over) return;
    over = true;
    on.fail?.(gone() ? UPDATED : "Gloss lost its connection. Try again.");
  });
  port.postMessage({ path, body });
  return () => {
    if (over) return;
    over = true;
    port.disconnect();
  };
}

export type JsonReply<T> = { ok: boolean; status: number; data: T | null; text: string };

/** A request whose answer is one JSON document. */
export function postJson<T>(path: string, body: unknown): { done: Promise<JsonReply<T>>; stop: () => void } {
  let status = 0;
  let ok = false;
  let text = "";
  let stop = () => {};
  const done = new Promise<JsonReply<T>>((resolve) => {
    stop = post(path, body, {
      head: (s, o) => ((status = s), (ok = o)),
      chunk: (t) => (text += t),
      end: () => {
        let data: T | null = null;
        try {
          data = JSON.parse(text) as T;
        } catch {}
        resolve({ ok, status, data, text });
      },
      fail: (t) => resolve({ ok: false, status: 0, data: null, text: JSON.stringify({ error: t }) }),
    });
  });
  return { done, stop };
}

/** What the server said went wrong, and whether a key or signing in would fix it. */
export function problem(status: number, raw: unknown): { text: string; needKey: boolean; signIn: boolean; why?: KeyWhy } {
  const j = (raw ?? {}) as { error?: string; code?: string; signIn?: boolean; reason?: string };
  return {
    text: j.error ?? (status ? badReply(status) : "Gloss couldn't be reached."),
    needKey: j.code === "need_key",
    signIn: Boolean(j.signIn),
    why: keyWhy(j),
  };
}
