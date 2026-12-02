"use client";

import { flushSync } from "react-dom";
import { create } from "zustand";
import { isHeading, type Block } from "./article";
import type { DocIndex } from "./doc";
import { morph, prefersReduced } from "./morph";
import { readApiKey } from "./ask";
import { windowItems, type Level, type Primer, type SimpleDoc, type SimpleEvent, type SimpleItem, type Simpler } from "./simple";

/**
 * Explain it simply, in the reader. One entry per text: the level it is shown
 * at, the plain-words opening, and every part rewritten so far at each level.
 * Rewrites are kept on this device, so a text flips between its versions
 * instantly once it has been read through.
 */

export type PrimerState = { status: "loading" } | { status: "ready"; data: Primer } | { status: "error"; error: string; needKey?: boolean };

export type SimpleEntry = {
  level: Level;
  /** The simpler level E flips back to. */
  last: Simpler;
  primer?: PrimerState;
  text: Record<Simpler, Record<string, string>>;
  /** Parts being rewritten right now. */
  pending: Record<Simpler, Record<string, true>>;
  error?: { level: Simpler; text: string; needKey?: boolean };
};

type State = {
  by: Record<string, SimpleEntry>;
  /** Underline the words a newcomer would trip on. */
  words: boolean;
  /** The panel in the top bar, opened from anywhere (the composer's chip, a shortcut). */
  panel: boolean;
};

const blank = (): SimpleEntry => ({ level: "original", last: "plain", text: { plain: {}, five: {} }, pending: { plain: {}, five: {} } });

export const useSimple = create<State>(() => ({ by: {}, words: true, panel: false }));

export const useSimpleEntry = (id: string): SimpleEntry => useSimple((s) => s.by[id] ?? BLANK);
const BLANK = blank();

/* ---------------- keeping it on this device ---------------- */

const PREFIX = "gloss:simple:";
const INDEX = "gloss:simple-index";
const WORDS = "gloss:simple-words";
const KEEP = 24;

let wordsRead = false;
function readWords() {
  if (wordsRead) return;
  wordsRead = true;
  try {
    const v = localStorage.getItem(WORDS);
    if (v !== null) useSimple.setState({ words: v === "1" });
  } catch {}
}

export function setWords(on: boolean) {
  useSimple.setState({ words: on });
  try {
    localStorage.setItem(WORDS, on ? "1" : "0");
  } catch {}
}

function load(id: string): SimpleEntry {
  readWords();
  const have = useSimple.getState().by[id];
  if (have) return have;
  const e = blank();
  try {
    const raw = JSON.parse(localStorage.getItem(PREFIX + id) ?? "null") as Partial<SimpleEntry> & { primerData?: Primer } | null;
    if (raw) {
      e.level = raw.level === "plain" || raw.level === "five" ? raw.level : "original";
      e.last = raw.last === "five" ? "five" : "plain";
      e.text = { plain: raw.text?.plain ?? {}, five: raw.text?.five ?? {} };
      if (raw.primerData) e.primer = { status: "ready", data: raw.primerData };
    }
  } catch {}
  useSimple.setState((s) => ({ by: { ...s.by, [id]: e } }));
  return e;
}

const saveTimers = new Map<string, ReturnType<typeof setTimeout>>();
function save(id: string) {
  const t = saveTimers.get(id);
  if (t) clearTimeout(t);
  saveTimers.set(
    id,
    setTimeout(() => {
      const e = useSimple.getState().by[id];
      if (!e) return;
      try {
        const primerData = e.primer?.status === "ready" ? e.primer.data : undefined;
        localStorage.setItem(PREFIX + id, JSON.stringify({ level: e.level, last: e.last, text: e.text, primerData }));
        // The most recent texts stay; older rewrites make room.
        const index = [id, ...(JSON.parse(localStorage.getItem(INDEX) ?? "[]") as string[]).filter((x) => x !== id)];
        for (const old of index.slice(KEEP)) localStorage.removeItem(PREFIX + old);
        localStorage.setItem(INDEX, JSON.stringify(index.slice(0, KEEP)));
      } catch {}
    }, 500)
  );
}

function patch(id: string, fn: (e: SimpleEntry) => SimpleEntry) {
  useSimple.setState((s) => ({ by: { ...s.by, [id]: fn(s.by[id] ?? blank()) } }));
  save(id);
}

/* ---------------- the text as parts ---------------- */

/** Which blocks are sent: prose, headings, lists, quotes and code. Pictures and tables stay as they are. */
const sendable = (b: Block) => b.type !== "figure" && b.type !== "table";

const docs = new WeakMap<DocIndex, { doc: SimpleDoc; keyOf: Map<string, string>; blockOf: Map<string, string> }>();

/** The text as parts with their markers: ¶n is the reader's own paragraph number, §n a heading. */
export function partsOf(ix: DocIndex) {
  const have = docs.get(ix);
  if (have) return have;
  const items: SimpleItem[] = [];
  const keyOf = new Map<string, string>();
  const blockOf = new Map<string, string>();
  let h = 0;
  for (const b of ix.article.blocks) {
    if (!sendable(b)) continue;
    const text = ix.texts.get(b.id) ?? "";
    if (!text.trim()) continue;
    const k = isHeading(b) ? `§${++h}` : `¶${ix.numbers.get(b.id)}`;
    if (k === "¶undefined") continue;
    keyOf.set(b.id, k);
    blockOf.set(k, b.id);
    items.push({ k, kind: isHeading(b) ? "h" : b.type === "pre" ? "code" : b.type === "li" ? "li" : b.type === "quote" ? "quote" : b.type === "note" ? "note" : "p", text });
  }
  const out = { doc: { title: ix.article.title, author: ix.article.author, items }, keyOf, blockOf };
  docs.set(ix, out);
  return out;
}

/* ---------------- the plain-words opening ---------------- */

const primers = new Set<string>();

export async function ensurePrimer(ix: DocIndex) {
  const id = ix.article.id;
  const e = load(id);
  if (e.primer?.status === "ready" || e.primer?.status === "loading" || primers.has(id)) return;
  primers.add(id);
  patch(id, (x) => ({ ...x, primer: { status: "loading" } }));
  const { doc } = partsOf(ix);
  try {
    const apiKey = readApiKey();
    const w = windowItems(doc.items, 0);
    const res = await fetch("/api/simple", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ apiKey: apiKey || undefined, doc: { ...doc, items: w.items, partial: w.partial } }),
    });
    freeLeft(res);
    const j = (await res.json()) as { primer?: Primer; error?: string; code?: string };
    patch(id, (x) => ({ ...x, primer: j.primer ? { status: "ready", data: j.primer } : { status: "error", error: j.error ?? "Could not explain this text.", needKey: j.code === "need_key" } }));
  } catch (err) {
    patch(id, (x) => ({ ...x, primer: { status: "error", error: `Connection lost: ${String(err)}` } }));
  } finally {
    primers.delete(id);
  }
}

export function retryPrimer(ix: DocIndex) {
  patch(ix.article.id, (x) => ({ ...x, primer: undefined }));
  void ensurePrimer(ix);
}

/* ---------------- rewriting, nearest first ---------------- */

/** A piece is a run of neighbouring parts, small enough to come back in a few seconds. */
const PIECE_CHARS = 2600;
const PIECE_PARTS = 12;
const PARALLEL = 3;

type Piece = { level: Simpler; items: SimpleItem[]; at: number };
type Queue = { pieces: Piece[]; running: number; focus: () => number; stopped?: boolean };
const queues = new Map<string, Queue>();
const inflight = new Map<string, AbortController>();

function piecesFor(items: SimpleItem[], level: Simpler, have: Record<string, string>, busy: Record<string, true>): Piece[] {
  const out: Piece[] = [];
  let cur: SimpleItem[] = [];
  let chars = 0;
  let at = 0;
  const close = () => {
    if (cur.length) out.push({ level, items: cur, at });
    cur = [];
    chars = 0;
  };
  items.forEach((it, idx) => {
    if (have[it.k] || busy[it.k]) {
      close();
      return;
    }
    const c = it.kind === "code" ? Math.min(it.text.length, 400) : it.text.length;
    if (cur.length && (chars + c > PIECE_CHARS || cur.length >= PIECE_PARTS)) close();
    if (!cur.length) at = idx;
    cur.push(it);
    chars += c;
  });
  close();
  return out;
}

/**
 * Makes sure every part of the text is (being) rewritten at this level, the
 * parts around `focus()` first. Safe to call often: nothing is asked twice.
 */
export function ensureLevel(ix: DocIndex, level: Simpler, focus: () => string | null) {
  const id = ix.article.id;
  const e = load(id);
  const { doc, keyOf } = partsOf(ix);
  const index = new Map(doc.items.map((it, i) => [it.k, i]));
  const focusIndex = () => {
    const b = focus();
    return (b && index.get(keyOf.get(b) ?? "")) || 0;
  };
  const q = queues.get(id) ?? { pieces: [], running: 0, focus: focusIndex };
  q.focus = focusIndex;
  q.stopped = false;
  queues.set(id, q);
  const queued = new Set(q.pieces.filter((p) => p.level === level).flatMap((p) => p.items.map((it) => it.k)));
  const busy = { ...e.pending[level] };
  for (const k of queued) busy[k] = true;
  q.pieces.push(...piecesFor(doc.items, level, e.text[level], busy));
  if (e.error?.level === level) patch(id, (x) => ({ ...x, error: undefined }));
  pump(ix);
}

function pump(ix: DocIndex) {
  const id = ix.article.id;
  const q = queues.get(id);
  if (!q || q.stopped) return;
  while (q.running < PARALLEL && q.pieces.length) {
    // The piece nearest the reader, and below it before above it.
    const f = q.focus();
    let best = 0;
    let bestD = Infinity;
    q.pieces.forEach((p, i) => {
      const end = p.at + p.items.length - 1;
      const d = f < p.at ? p.at - f : f > end ? (f - end) * 1.6 : 0;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    const [piece] = q.pieces.splice(best, 1);
    q.running++;
    void runPiece(ix, piece).finally(() => {
      q.running--;
      pump(ix);
    });
  }
}

async function runPiece(ix: DocIndex, piece: Piece) {
  const id = ix.article.id;
  const { doc } = partsOf(ix);
  const keys = piece.items.map((it) => it.k);
  patch(id, (x) => ({ ...x, pending: { ...x.pending, [piece.level]: { ...x.pending[piece.level], ...Object.fromEntries(keys.map((k) => [k, true])) } } }));
  const e = useSimple.getState().by[id];
  const prev = doc.items.slice(Math.max(0, piece.at - 2), piece.at).filter((it) => e?.text[piece.level][it.k]);
  const primer = e?.primer?.status === "ready" ? { gist: e.primer.data.gist, five: e.primer.data.five } : undefined;
  const w = windowItems(doc.items, piece.at);
  const ctrl = new AbortController();
  const tag = `${id}:${piece.level}:${keys[0]}`;
  inflight.set(tag, ctrl);
  const got = new Set<string>();
  const clear = () =>
    patch(id, (x) => {
      const p = { ...x.pending[piece.level] };
      for (const k of keys) delete p[k];
      return { ...x, pending: { ...x.pending, [piece.level]: p } };
    });
  try {
    const apiKey = readApiKey();
    const res = await fetch("/api/simplify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: ctrl.signal,
      body: JSON.stringify({
        apiKey: apiKey || undefined,
        doc: { ...doc, items: w.items, partial: w.partial },
        level: piece.level,
        keys,
        primer,
        before: prev.map((it) => ({ k: it.k, text: e!.text[piece.level][it.k] })),
      }),
    });
    freeLeft(res);
    if (!res.ok || !res.body) {
      let error = `Request failed (${res.status}).`;
      let needKey = false;
      try {
        const j = (await res.json()) as { error?: string; code?: string };
        error = j.error ?? error;
        needKey = j.code === "need_key";
      } catch {}
      fail(ix, piece.level, error, needKey);
      return;
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let buf = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      const frames = buf.split("\n\n");
      buf = frames.pop() ?? "";
      for (const f of frames) {
        if (!f.startsWith("data:")) continue;
        let ev: SimpleEvent;
        try {
          ev = JSON.parse(f.slice(5).trim());
        } catch {
          continue;
        }
        if (ev.type === "item") {
          got.add(ev.k);
          arrive(ix, piece.level, ev.k, ev.text);
        } else if (ev.type === "error") fail(ix, piece.level, ev.text, false);
      }
    }
  } catch (err) {
    if (!ctrl.signal.aborted) fail(ix, piece.level, `Connection lost: ${String(err)}`, false);
  } finally {
    inflight.delete(tag);
    clear();
    // Parts the model skipped go back in the queue once, as a piece of their own.
    const missed = piece.items.filter((it) => !got.has(it.k));
    if (missed.length && missed.length < piece.items.length && !useSimple.getState().by[id]?.error) {
      queues.get(id)?.pieces.push({ level: piece.level, items: missed, at: doc.items.findIndex((it) => it.k === missed[0].k) });
    }
  }
}

function fail(ix: DocIndex, level: Simpler, text: string, needKey: boolean) {
  const id = ix.article.id;
  patch(id, (x) => ({ ...x, error: { level, text, needKey } }));
  // Out of free reading, or no key: stop asking until the reader does something.
  const q = queues.get(id);
  if (q && needKey) {
    q.stopped = true;
    q.pieces = [];
  }
}

/* ---------------- what the page shows, and the morph between versions ---------------- */

/** The rewritten text a block shows at a level, or undefined while it is still as written. */
export function shownText(e: SimpleEntry, ix: DocIndex, blockId: string, level = e.level): string | undefined {
  if (level === "original") return undefined;
  const k = partsOf(ix).keyOf.get(blockId);
  return k ? e.text[level][k] : undefined;
}

/** Blocks on screen, or near it, whose words would change. */
function onScreen(blockIds: Iterable<string>) {
  const out: { id: string; host: HTMLElement; live: HTMLElement; before: HTMLElement; h: number }[] = [];
  const vh = window.innerHeight;
  for (const id of blockIds) {
    const host = document.querySelector<HTMLElement>(`.prose-read [data-block="${CSS.escape(id)}"]`);
    const live = host?.querySelector<HTMLElement>(":scope > .blk-text");
    if (!host || !live) continue;
    const r = host.getBoundingClientRect();
    if (r.bottom < -40 || r.top > vh + 40) continue;
    out.push({ id, host, live, before: live.cloneNode(true) as HTMLElement, h: host.offsetHeight });
  }
  return out;
}

const running = new Map<string, { cancel: () => void }>();
const pen = () => getComputedStyle(document.documentElement).getPropertyValue("--rubric").trim() || "#c1401b";

/**
 * Applies a change to what blocks show, and morphs the ones in view from
 * their old words to their new ones. Code keeps its text (its plain line
 * appears above it), so it is never morphed.
 */
export function withMorph(ix: DocIndex, blockIds: string[], apply: () => void) {
  const types = new Map(ix.article.blocks.map((b) => [b.id, b]));
  const ids = blockIds.filter((id) => types.get(id)?.type !== "pre");
  for (const id of ids) running.get(id)?.cancel();
  const snaps = onScreen(ids);
  flushSync(apply);
  const reduced = prefersReduced();
  const tint = pen();
  snaps.forEach((s, i) => {
    // React keeps the element, but look again in case this block was drawn afresh.
    const live = s.host.querySelector<HTMLElement>(":scope > .blk-text");
    if (!live || !s.host.isConnected) return;
    s.live = live;
    const first = s.host.classList.contains("is-first");
    // A paragraph whose words did not change (a cached flip that was already showing) is left alone.
    if (s.live.textContent === s.before.textContent) return;
    // The drop cap does not survive being cut into words, so the opening paragraph crossfades.
    const m = morph(s.host, s.live, s.before, s.h, { tint, reduced: reduced || first, delay: Math.min(i, 8) * 70 });
    running.set(s.id, m);
    void m.finished.then(() => running.get(s.id) === m && running.delete(s.id));
  });
}

/** A part arrived: store it, and morph its paragraph if the text is shown at that level. */
function arrive(ix: DocIndex, level: Simpler, k: string, text: string) {
  const id = ix.article.id;
  const blockId = partsOf(ix).blockOf.get(k);
  const apply = () =>
    patch(id, (x) => {
      const p = { ...x.pending[level] };
      delete p[k];
      return { ...x, text: { ...x.text, [level]: { ...x.text[level], [k]: text } }, pending: { ...x.pending, [level]: p } };
    });
  if (blockId && useSimple.getState().by[id]?.level === level) withMorph(ix, [blockId], apply);
  else apply();
}

/**
 * Shows the text at a level. The blocks in view morph in a wave from the top
 * of the screen down; the rest change instantly.
 */
export function setLevel(ix: DocIndex, level: Level, focus: () => string | null) {
  const id = ix.article.id;
  const e = load(id);
  if (e.level === level) return;
  const changed = ix.article.blocks.filter((b) => shownText(e, ix, b.id, e.level) !== shownText(e, ix, b.id, level)).map((b) => b.id);
  withMorph(ix, changed, () => patch(id, (x) => ({ ...x, level, last: level === "original" ? x.last : level })));
  if (level !== "original") {
    void ensurePrimer(ix);
    ensureLevel(ix, level, focus);
  }
}

/** E: between the text as written and the simpler version last read. */
export function flipLevel(ix: DocIndex, focus: () => string | null) {
  const e = load(ix.article.id);
  setLevel(ix, e.level === "original" ? e.last : "original", focus);
}

/** Opening a text that was last read simply: pick up its rewriting where it left off. */
export function resume(ix: DocIndex, focus: () => string | null) {
  const e = load(ix.article.id);
  if (e.level !== "original") {
    void ensurePrimer(ix);
    ensureLevel(ix, e.level, focus);
  }
}

/** Retry after an error (a key added, a connection back). */
export function retryLevel(ix: DocIndex, focus: () => string | null) {
  const e = load(ix.article.id);
  patch(ix.article.id, (x) => ({ ...x, error: undefined }));
  if (e.level !== "original") ensureLevel(ix, e.level, focus);
  if (e.primer?.status === "error") retryPrimer(ix);
}

function freeLeft(res: Response) {
  const left = res.headers.get("X-Free-Left");
  if (left !== null) window.dispatchEvent(new CustomEvent("gloss:free", { detail: Number(left) }));
}

/** Words to know, read once per text. */
export function useTerms(id: string) {
  return useSimple((s) => {
    const p = s.by[id]?.primer;
    return p?.status === "ready" ? p.data.terms : NONE;
  });
}
const NONE: Primer["terms"] = [];

export { load as loadSimple };
