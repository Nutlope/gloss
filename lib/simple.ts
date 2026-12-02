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

export const LEVELS: { key: Level; label: string; short: string; hint: string }[] = [
  { key: "original", label: "As written", short: "As written", hint: "The author's own words" },
  { key: "plain", label: "Plain English", short: "Plain", hint: "Every fact kept, the jargon taken out" },
  { key: "five", label: "Like I'm five", short: "Like I'm 5", hint: "Short sentences and everyday comparisons" },
];

export const levelLabel = (l: Level) => LEVELS.find((x) => x.key === l)!.short;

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
  | { type: "error"; text: string };

/** Past this a long text is sent as a window around the reader, like an answer's. */
export const SIMPLE_BUDGET = 360_000;

/** The items closest to `focus`, within the budget. */
export function windowItems(items: SimpleItem[], focus = 0): { items: SimpleItem[]; partial: boolean } {
  const total = items.reduce((a, it) => a + it.text.length, 0);
  if (total <= SIMPLE_BUDGET) return { items, partial: false };
  let lo = Math.max(0, Math.min(items.length - 1, focus));
  let hi = lo;
  let used = items[lo]?.text.length ?? 0;
  while (lo > 0 || hi < items.length - 1) {
    const before = used;
    if (hi < items.length - 1 && used + items[hi + 1].text.length <= SIMPLE_BUDGET) used += items[++hi].text.length;
    if (lo > 0 && used + items[lo - 1].text.length <= SIMPLE_BUDGET) used += items[--lo].text.length;
    if (used === before) break;
  }
  return { items: items.slice(lo, hi + 1), partial: true };
}

/** Markers the model writes before each rewritten item: [¶12] or [§3]. */
export const MARKER = /\[\s*(¶|§)\s*(\d+)\s*\]/g;

/** Model text made safe for the page: no dashes the house style bans, no gloss marks, one line. */
export function tidyRewrite(s: string): string {
  return s
    .replace(/==/g, "")
    .replace(/(\d)\s*[–—]\s*(\d)/g, "$1-$2")
    .replace(/\s*—\s*/g, ", ")
    .replace(/\s+–\s+/g, ", ")
    .replace(/–/g, "-")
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
