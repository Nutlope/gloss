"use client";

import { keyWhy, type KeyWhy } from "./key-need";
import { flushSync } from "react-dom";
import { create } from "zustand";
import { isHeading, type Block } from "./article";
import type { DocIndex } from "./doc";
import { morph, prefersReduced } from "./morph";
import { readApiKey } from "./ask";
import { eventReader, nextLevel, nextPiece, piecesFor, windowFor, windowItems, type Level, type Piece, type Primer, type SimpleDoc, type SimpleEvent, type SimpleItem, type Simpler } from "./simple";

/**
 * Explain it simply, in the reader. One entry per text: the level it is shown
 * at, the plain-words opening, and every part rewritten so far at each level.
 * Rewrites are kept on this device, so a text flips between its versions
 * instantly once it has been read through.
 */

export type PrimerState = { status: "loading" } | { status: "ready"; data: Primer } | { status: "error"; error: string; needKey?: boolean; why?: KeyWhy };

export type SimpleEntry = {
  level: Level;
  /** The simpler level E flips back to. */
  last: Simpler;
  primer?: PrimerState;
  text: Record<Simpler, Record<string, string>>;
  /** Parts being rewritten right now. */
  pending: Record<Simpler, Record<string, true>>;
  error?: { level: Simpler; text: string; needKey?: boolean; why?: KeyWhy };
};

type State = {
  by: Record<string, SimpleEntry>;
  /** Underline the words a newcomer would trip on. */
  words: boolean;
  /** When the dial last moved by key or by the bar's button: the reader is shown where it landed. */
  hud: number;
};

const blank = (): SimpleEntry => ({ level: "original", last: "plain", text: { plain: {}, five: {} }, pending: { plain: {}, five: {} } });

export const useSimple = create<State>(() => ({ by: {}, words: true, hud: 0 }));

export const useSimpleEntry = (id: string): SimpleEntry => useSimple((s) => s.by[id] ?? BLANK);
const BLANK = blank();

/* ---------------- keeping it on this device ---------------- */

const PREFIX = "gloss:simple:";
const INDEX = "gloss:simple-index";
const WORDS = "gloss:simple-words";
const KEEP = 24;
/** Characters all kept rewrites may take together: well under what any browser allows, leaving room for notes and highlights. */
const BUDGET = 1_500_000;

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
        let body = JSON.stringify({ level: e.level, last: e.last, text: e.text, primerData });
        // A text too long to keep whole keeps its level and opening; its rewrites are asked again next time.
        if (body.length > BUDGET / 2) body = JSON.stringify({ level: e.level, last: e.last, primerData });
        // The most recent texts stay; older rewrites make room, by count and by size, before this one is written.
        const before = JSON.parse(localStorage.getItem(INDEX) ?? "[]") as (string | [string, number])[];
        const others = before.map((x): [string, number] => (typeof x === "string" ? [x, localStorage.getItem(PREFIX + x)?.length ?? 0] : x)).filter(([x]) => x !== id);
        const keep: [string, number][] = [[id, body.length]];
        let used = body.length;
        for (const [x, n] of others) {
          if (keep.length < KEEP && used + n <= BUDGET) {
            keep.push([x, n]);
            used += n;
          } else localStorage.removeItem(PREFIX + x);
        }
        localStorage.setItem(INDEX, JSON.stringify(keep));
        try {
          localStorage.setItem(PREFIX + id, body);
        } catch {
          // Still no room (the reader's own things fill it): this text's rewrites are the ones let go.
          localStorage.removeItem(PREFIX + id);
        }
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
    for (let tries = 0; ; tries++) {
      const res = await fetch("/api/simple", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ apiKey: apiKey || undefined, doc: { ...doc, items: w.items, partial: w.partial } }),
      });
      freeLeft(res);
      let j: { primer?: Primer; error?: string; code?: string; reason?: string; busy?: boolean } = {};
      try {
        j = await res.json();
      } catch {
        // Not JSON: a timeout or an error page on the way.
        j = { error: busyText(res.status) };
      }
      // Together, or Gloss's own limit, asked to slow down: wait a little and ask again, twice at most.
      if ((j.busy || (res.status === 429 && j.code !== "need_key")) && tries < 2) {
        await new Promise((r) => setTimeout(r, 4000 * (tries + 1)));
        continue;
      }
      patch(id, (x) => ({ ...x, primer: j.primer ? { status: "ready", data: j.primer } : { status: "error", error: j.error ?? "Could not explain this text.", needKey: j.code === "need_key", why: keyWhy(j) } }));
      break;
    }
  } catch {
    patch(id, (x) => ({ ...x, primer: { status: "error", error: LOST } }));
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
const PARALLEL = 3;

type Queue = { ix: DocIndex; pieces: Piece<Simpler>[]; running: number; focus: () => number; stopped?: boolean; restUntil?: number };

/** How long the queue rests when the server says it is getting requests too fast: longer each time, past its one-minute window. */
const restMs = (tries: number) => Math.min(20_000, 5000 * 2 ** tries);
const MAX_TRIES = 6;
const queues = new Map<string, Queue>();
const inflight = new Map<string, AbortController>();

/**
 * Makes sure every part of the text is (being) rewritten at this level, the
 * parts around `focus()` first. Safe to call often: nothing is asked twice.
 */
export function ensureLevel(ix: DocIndex, level: Simpler, focus: () => string | null) {
  const id = ix.article.id;
  const e = load(id);
  const { doc, keyOf } = partsOf(ix);
  const index = new Map(doc.items.map((it, i) => [it.k, i]));
  // The reader's place as a part: the block they are on, or the nearest one above it that is sent (a picture is not).
  const focusIndex = () => {
    const b = focus();
    if (!b) return 0;
    for (let i = ix.order.get(b) ?? 0; i >= 0; i--) {
      const at = index.get(keyOf.get(ix.article.blocks[i]?.id ?? "") ?? "");
      if (at !== undefined) return at;
    }
    return 0;
  };
  const q = queues.get(id) ?? { ix, pieces: [], running: 0, focus: focusIndex };
  q.ix = ix;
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
  const rest = (q.restUntil ?? 0) - Date.now();
  if (rest > 0) {
    // Resting after a burst limit: come back once, when it is over.
    if (!q.running) setTimeout(() => pump(ix), rest + 50);
    return;
  }
  while (q.running < PARALLEL && q.pieces.length) {
    // The rest of a long text waits until the reader comes nearer (`nudge`).
    const i = nextPiece(q.pieces, q.focus());
    if (i < 0) break;
    const [piece] = q.pieces.splice(i, 1);
    q.running++;
    void runPiece(ix, piece).finally(() => {
      q.running--;
      pump(ix);
    });
  }
}

async function runPiece(ix: DocIndex, piece: Piece<Simpler>) {
  const id = ix.article.id;
  const { doc } = partsOf(ix);
  const keys = piece.items.map((it) => it.k);
  patch(id, (x) => ({ ...x, pending: { ...x.pending, [piece.level]: { ...x.pending[piece.level], ...Object.fromEntries(keys.map((k) => [k, true])) } } }));
  const e = useSimple.getState().by[id];
  const prev = doc.items.slice(Math.max(0, piece.at - 2), piece.at).filter((it) => e?.text[piece.level][it.k]);
  const primer = e?.primer?.status === "ready" ? { gist: e.primer.data.gist, five: e.primer.data.five } : undefined;
  const w = windowFor(doc.items, piece.at);
  const ctrl = new AbortController();
  const tag = `${id}:${piece.level}:${keys[0]}`;
  inflight.set(tag, ctrl);
  const got = new Set<string>();
  let requeued = false;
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
    // Too many at once (a long text, or two levels back to back): rest a moment and ask again, without an error.
    if (res.status === 429) {
      let code: string | undefined;
      try {
        code = ((await res.clone().json()) as { code?: string }).code;
      } catch {}
      const q = queues.get(id);
      if (code !== "need_key" && q && (piece.tries ?? 0) < MAX_TRIES) {
        q.restUntil = Math.max(q.restUntil ?? 0, Date.now() + restMs(piece.tries ?? 0));
        // Only while the reader is still on this level; otherwise it comes back when they are.
        if (useSimple.getState().by[id]?.level === piece.level) q.pieces.push({ ...piece, tries: (piece.tries ?? 0) + 1 });
        requeued = true;
        return;
      }
    }
    if (!res.ok || !res.body) {
      let error = busyText(res.status);
      let needKey = false;
      let why: KeyWhy | undefined;
      try {
        const j = (await res.json()) as { error?: string; code?: string; reason?: string };
        error = j.error ?? error;
        needKey = j.code === "need_key";
        why = keyWhy(j);
      } catch {}
      fail(ix, piece.level, error, needKey, why);
      return;
    }
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    let busy = false;
    const read = eventReader<SimpleEvent>((ev) => {
      if (ev.type === "item") {
        got.add(ev.k);
        arrive(ix, piece.level, ev.k, ev.text);
      } else if (ev.type === "error") {
        // Together asked to slow down before writing anything: rest and ask again, as for Gloss's own limit.
        if (ev.busy && !got.size && (piece.tries ?? 0) < MAX_TRIES) busy = true;
        else fail(ix, piece.level, ev.text, false);
      }
    });
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      read(dec.decode(value, { stream: true }));
    }
    if (busy) {
      const q = queues.get(id);
      if (q) {
        q.restUntil = Math.max(q.restUntil ?? 0, Date.now() + restMs(piece.tries ?? 0));
        if (useSimple.getState().by[id]?.level === piece.level) q.pieces.push({ ...piece, tries: (piece.tries ?? 0) + 1 });
      }
      requeued = true;
    }
  } catch {
    if (!ctrl.signal.aborted) fail(ix, piece.level, LOST, false);
  } finally {
    inflight.delete(tag);
    clear();
    const missed = piece.items.filter((it) => !got.has(it.k));
    const now = useSimple.getState().by[id];
    if (requeued || !missed.length || ctrl.signal.aborted || now?.error?.level === piece.level || now?.level !== piece.level) return;
    if (missed.length < piece.items.length) {
      // Parts the model skipped go back in the queue as a piece of their own.
      queues.get(id)?.pieces.push({ level: piece.level, items: missed, at: doc.items.findIndex((it) => it.k === missed[0].k) });
    } else if (!piece.tries) {
      // Nothing came back at all: ask once more before saying so.
      queues.get(id)?.pieces.push({ ...piece, tries: 1 });
    } else {
      // Still nothing: say so, or those paragraphs would show as rewriting forever.
      fail(ix, piece.level, "Part of the text came back without a rewrite.", false);
    }
  }
}

const LOST = "The connection dropped before Gloss finished. Try again.";
/** What a reader is told when a reply is not the JSON Gloss sends: a timeout or an error page on the way. */
const busyText = (status: number) => (status === 504 || status === 408 ? "That took too long. Try again." : `Gloss couldn't finish that just now (${status}). Try again.`);

function fail(ix: DocIndex, level: Simpler, text: string, needKey: boolean, why?: KeyWhy) {
  const id = ix.article.id;
  patch(id, (x) => ({ ...x, error: { level, text, needKey, why } }));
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
    const m = morph(s.host, s.live, s.before, s.h, { tint, reduced: reduced || first, delay: Math.min(i, 8) * 60 });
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
  // Pieces still waiting for the level the reader left are dropped: they come back if the reader does.
  const q = queues.get(id);
  if (q) q.pieces = q.pieces.filter((p) => p.level === level);
  const changed = ix.article.blocks.filter((b) => shownText(e, ix, b.id, e.level) !== shownText(e, ix, b.id, level)).map((b) => b.id);
  withMorph(ix, changed, () => patch(id, (x) => ({ ...x, level, last: level === "original" ? x.last : level })));
  if (level !== "original") {
    void ensurePrimer(ix);
    ensureLevel(ix, level, focus);
  }
}

/** E, or the bar's button: one stop along the dial (Shift+E, one back), and a glimpse of where it landed. */
export function stepLevel(ix: DocIndex, dir: 1 | -1, focus: () => string | null) {
  const e = load(ix.article.id);
  setLevel(ix, nextLevel(e.level, dir), focus);
  useSimple.setState({ hud: Date.now() });
}

/** Opening a text that was last read simply: pick up its rewriting where it left off. */
export function resume(ix: DocIndex, focus: () => string | null) {
  const e = load(ix.article.id);
  if (e.level !== "original") {
    void ensurePrimer(ix);
    ensureLevel(ix, e.level, focus);
  }
}

/** The reader moved through the text: ask for what is now within reach. */
export function nudge(id: string) {
  const q = queues.get(id);
  if (q && !q.stopped && q.pieces.length && q.running < PARALLEL) pump(q.ix);
}

/**
 * The reader left the text: nothing more is asked for it. Requests already
 * running finish (a few seconds at most) so what they bring is kept.
 */
export function pause(id: string) {
  const q = queues.get(id);
  if (!q) return;
  q.stopped = true;
  q.pieces = [];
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
