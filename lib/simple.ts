/**
 * Explain it simply: the shared model. Safe on server and client, and the
 * browser extension uses the same shapes, so a page read anywhere is
 * simplified by the same routes.
 *
 * A text is sent as items. Paragraphs keep the reader's own numbers (¶n), so
 * an answer's citations still point at the right place; headings are §n.
 */

import type { Usage } from "./models";

export type Level = "original" | "plain" | "five";
export type Simpler = Exclude<Level, "original">;

/**
 * One dial, from the author's words to the simplest telling. Each stop is
 * named for what the reader gets, the same way everywhere it shows.
 */
export const LEVELS: { key: Level; label: string; hint: string }[] = [
  { key: "original", label: "Original", hint: "The author's own words" },
  { key: "plain", label: "Plain English", hint: "Every point kept, without the jargon" },
  { key: "five", label: "Like I'm 5", hint: "Short sentences and everyday comparisons" },
];

export const levelLabel = (l: Level) => LEVELS.find((x) => x.key === l)!.label;
export const levelHint = (l: Level) => LEVELS.find((x) => x.key === l)!.hint;

/** The next stop on the dial, wrapping round: Original, Plain English, Like I'm 5, Original. */
export function nextLevel(l: Level, dir: 1 | -1 = 1): Level {
  const i = LEVELS.findIndex((x) => x.key === l);
  return LEVELS[(i + dir + LEVELS.length) % LEVELS.length].key;
}

export type ItemKind = "p" | "h" | "li" | "quote" | "code" | "note";
export type SimpleItem = { k: string; kind: ItemKind; text: string };
export type SimpleDoc = { title: string; author?: string; items: SimpleItem[]; partial?: boolean };

/** A word or phrase from the text, in plain words and as a comparison a child would get. */
export type Term = { term: string; plain: string; five?: string };
export type Primer = { gist: string; five: string; terms: Term[] };

export type SimpleEvent =
  | { type: "item"; k: string; text: string }
  | { type: "usage"; usage: Usage }
  | { type: "done" }
  /** `busy`: Together asked to slow down; the client rests and asks again. `code`: the reader's own key is the way on. */
  | { type: "error"; text: string; busy?: boolean; code?: "need_key"; reason?: "everyone" };

/** Past this a long text is sent as a window around the reader, like an answer's. */
export const SIMPLE_BUDGET = 360_000;
/**
 * A rewrite needs less around it than the summary of the whole: a book or a long
 * paper sends this much around each piece, which reads faster and costs less.
 */
export const REWRITE_BUDGET = 150_000;

/** The items closest to `focus`, within the budget. */
export function windowItems(items: SimpleItem[], focus = 0, budget = SIMPLE_BUDGET): { items: SimpleItem[]; partial: boolean } {
  const total = items.reduce((a, it) => a + it.text.length, 0);
  if (total <= budget) return { items, partial: false };
  let lo = Math.max(0, Math.min(items.length - 1, focus));
  let hi = lo;
  let used = items[lo]?.text.length ?? 0;
  while (lo > 0 || hi < items.length - 1) {
    const before = used;
    if (hi < items.length - 1 && used + items[hi + 1].text.length <= budget) used += items[++hi].text.length;
    if (lo > 0 && used + items[lo - 1].text.length <= budget) used += items[--lo].text.length;
    if (used === before) break;
  }
  return { items: items.slice(lo, hi + 1), partial: true };
}

/**
 * The window sent with a piece that starts at part `at`. Pieces near one another
 * get the very same window, so Together's prompt cache serves it rather than
 * reading a long text afresh for every piece. Windows are fixed stretches of
 * the text, half a window apart; a piece's window reaches a quarter of a
 * window either side of the stretch the piece starts in.
 */
export function windowFor(items: SimpleItem[], at: number, budget = REWRITE_BUDGET): { items: SimpleItem[]; partial: boolean } {
  const total = items.reduce((a, it) => a + it.text.length, 0);
  if (total <= budget) return { items, partial: false };
  const step = budget / 2;
  let pos = 0;
  for (let i = 0; i < at && i < items.length; i++) pos += items[i].text.length;
  const from = Math.max(0, Math.min(total - budget, Math.floor(pos / step) * step - budget / 4));
  // Whole parts from the first that starts at `from` or after, until the budget is spent.
  let lo = 0;
  let acc = 0;
  while (lo < items.length - 1 && acc < from) acc += items[lo++].text.length;
  let hi = lo;
  let used = items[lo].text.length;
  while (hi < items.length - 1 && used + items[hi + 1].text.length <= budget) used += items[++hi].text.length;
  // A piece is never sent without its own parts, however the stretch falls.
  const start = Math.min(lo, at);
  return { items: items.slice(start, Math.max(hi, Math.min(items.length - 1, at)) + 1), partial: true };
}

/* ---------------- asking for a text in pieces ---------------- */

/** A piece is about a screenful: big enough to read on from, small enough to arrive quickly. */
const PIECE_CHARS = 2600;
const PIECE_PARTS = 12;
/** What a piece may send in all, code at full length: the server turns away more than 13,500. */
const PIECE_SEND = 12_000;

/** Parts of the text to rewrite in one call, and where the first of them sits in the text. */
export type Piece<L extends string = Simpler> = {
  level: L;
  items: SimpleItem[];
  at: number;
  /** Times it was sent back to wait by a limit. */
  tries?: number;
  /** Asked again already after coming back empty. */
  retried?: boolean;
};

/**
 * The parts not yet had or asked for, cut into pieces of neighbouring parts.
 * Code counts for little: it comes back as one sentence.
 */
export function piecesFor<L extends string>(items: SimpleItem[], level: L, have: Record<string, unknown>, busy: Record<string, unknown>): Piece<L>[] {
  const out: Piece<L>[] = [];
  let cur: SimpleItem[] = [];
  let chars = 0;
  let sent = 0;
  let at = 0;
  const close = () => {
    if (cur.length) out.push({ level, items: cur, at });
    cur = [];
    chars = 0;
    sent = 0;
  };
  items.forEach((it, idx) => {
    if (have[it.k] || busy[it.k]) {
      close();
      return;
    }
    // Code counts short toward the size of a piece (it becomes a sentence or two), but in full toward what is sent.
    const c = it.kind === "code" ? Math.min(it.text.length, 400) : it.text.length;
    if (cur.length && (chars + c > PIECE_CHARS || sent + it.text.length > PIECE_SEND || cur.length >= PIECE_PARTS)) close();
    if (!cur.length) at = idx;
    cur.push(it);
    chars += c;
    sent += it.text.length;
  });
  close();
  return out;
}

/** The piece nearest the reader's place, and below it before above it: that is where they are going. */
export function nearestPiece(pieces: { at: number; items: unknown[] }[], focus: number): number {
  let best = 0;
  let bestD = Infinity;
  pieces.forEach((p, i) => {
    const end = p.at + p.items.length - 1;
    const d = focus < p.at ? p.at - focus : focus > end ? (focus - end) * 1.6 : 0;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/**
 * How far from the reader a piece may be, in parts, and still be asked for. A
 * long text (a book, a paper) is rewritten as it is read rather than all at
 * once, so a reader at its start doesn't spend the day's free reading, or
 * their own key, on chapters they may never reach. An article fits whole.
 */
const AHEAD = 150;
const BEHIND = 40;
export function inReach(p: { at: number; items: unknown[] }, focus: number): boolean {
  return p.at <= focus + AHEAD && p.at + p.items.length - 1 >= focus - BEHIND;
}

/** The nearest piece within reach of the reader, or -1 when the rest of the text waits for them. */
export function nextPiece(pieces: { at: number; items: unknown[] }[], focus: number): number {
  const near = pieces.map((p, i) => ({ p, i })).filter(({ p }) => inReach(p, focus));
  return near.length ? near[nearestPiece(near.map(({ p }) => p), focus)].i : -1;
}

/** Reads server-sent events as they stream: feed it text, it hands back each event's JSON. */
export function eventReader<E>(on: (e: E) => void) {
  let buf = "";
  return (chunk: string) => {
    buf += chunk;
    const frames = buf.split("\n\n");
    buf = frames.pop() ?? "";
    for (const f of frames) {
      if (!f.startsWith("data:")) continue;
      let e: E;
      try {
        e = JSON.parse(f.slice(5).trim()) as E;
      } catch {
        continue; // A frame that isn't JSON is skipped.
      }
      on(e);
    }
  };
}

/** Markers the model writes before each rewritten item: [¶12] or [§3]. */
export const MARKER = /\[\s*(¶|§)\s*(\d+)\s*\]/g;

/** Model text made safe for the page: no dashes the house style bans, no gloss marks, one line. */
export function tidyRewrite(s: string): string {
  return s
    .replace(/==/g, "")
    .replace(/(\d)\s*[\u2013\u2014]\s*(\d)/g, "$1-$2")
    .replace(/\s*\u2014\s*/g, ", ")
    .replace(/\s+\u2013\s+/g, ", ")
    .replace(/\u2013/g, "-")
    .replace(/^#+\s*/, "")
    .replace(/^[-*]\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

/* ---------------- finding terms in text ---------------- */

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Acronyms and code names match exactly; ordinary words match in any case. */
function termPattern(term: string): RegExp {
  const exact = /[A-Z]{2,}|[_()]|[a-z][A-Z]/.test(term);
  // Word edges only where the term itself starts or ends with a word character.
  const pre = /^\w/.test(term) ? "(?<![\\w-])" : "";
  const post = /\w$/.test(term) ? "(?![\\w])" : "";
  return new RegExp(`${pre}${escapeRe(term).replace(/\s+/g, "\\s+")}${post}`, exact ? "g" : "gi");
}

export type TermHit = { from: number; to: number; i: number };

/**
 * Where the terms occur in one piece of text. Longer terms win where two
 * overlap ("memory limit" over "memory"), and each term is marked once per
 * piece of text, so a paragraph never turns into a field of underlines.
 */
export function findTerms(text: string, terms: Term[], skip?: Set<number>, start = 0): TermHit[] {
  const hits: TermHit[] = [];
  const order = terms.map((t, i) => ({ t, i })).sort((a, b) => b.t.term.length - a.t.term.length);
  for (const { t, i } of order) {
    if (skip?.has(i)) continue;
    const re = termPattern(t.term);
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const from = m.index;
      const to = from + m[0].length;
      if (from >= start && !hits.some((h) => from < h.to && to > h.from)) {
        hits.push({ from, to, i });
        break;
      }
    }
  }
  return hits.sort((a, b) => a.from - b.from);
}

/** True when the term appears somewhere in the text, by the same rule as findTerms. */
export const termIn = (text: string, term: string) => termPattern(term).test(text);
