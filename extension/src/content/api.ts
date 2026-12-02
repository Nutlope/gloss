/** Requests to the Gloss server, carried by the service worker and streamed back. */

import type { ApiReply } from "../shared";

export type Handlers = {
  head?: (status: number, ok: boolean) => void;
  chunk?: (text: string) => void;
  end?: () => void;
  fail?: (text: string) => void;
};

/** Sends a request; returns a function that stops it. */
export function post(path: string, body: unknown, on: Handlers): () => void {
  let over = false;
  const port = chrome.runtime.connect({ name: "gloss-api" });
  port.onMessage.addListener((m: ApiReply) => {
    if (over) return;
    if (m.type === "head") on.head?.(m.status, m.ok);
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
    on.fail?.("Gloss lost its connection. Try again.");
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
export function problem(status: number, raw: unknown): { text: string; needKey: boolean; signIn: boolean } {
  const j = (raw ?? {}) as { error?: string; code?: string; signIn?: boolean };
  return {
    text: j.error ?? (status ? `Something went wrong (${status}).` : "Gloss couldn't be reached."),
    needKey: j.code === "need_key",
    signIn: Boolean(j.signIn),
  };
}
