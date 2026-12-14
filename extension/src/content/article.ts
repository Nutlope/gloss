/**
 * Finding the article on a live page: the same reading Gloss's server does
 * (Readability), but run on a copy so the page itself is never disturbed, and
 * mapped back to the page's own paragraphs so they can be rewritten in place.
 */

import { Readability } from "@mozilla/readability";
import type { ItemKind } from "../../../lib/simple";

export type Part = {
  /** ¶n for a paragraph, §n for a heading: the marker the server uses. */
  k: string;
  kind: ItemKind;
  /** The page's own element. It is hidden, never changed, while a rewrite shows. */
  el: HTMLElement;
  /** Its text, as the author wrote it. */
  text: string;
};

export type Found = {
  title: string;
  author?: string;
  parts: Part[];
  /** Paragraphs Gloss wrapped because the page sets them apart only with blank lines; `unwrapRuns` takes the wrappers out. */
  runs?: HTMLElement[];
};

const TAG = "data-gloss-i";
/** Elements Readability may hand back as a block of text. */
const TEXT_BLOCK = /^(P|LI|H[2-6]|BLOCKQUOTE|PRE|DD)$/;
/** Inside one of these a block is not plain running text, and rewriting it would lose structure. */
const NOT_PHRASING = "p, div, ul, ol, dl, table, pre, blockquote, figure, h1, h2, h3, h4, h5, h6, section, article, aside, header, footer, nav, form, hr, iframe, video, canvas";

/** The same for an article set straight in its box, where a <main> or <center> stands apart as a block of its own. */
const APART = `${NOT_PHRASING}, main, center`;

/** Elements whose text is never shown. */
const SILENT = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE)$/;

const clean = (s: string) => s.replace(/\s+/g, " ").trim();

function visible(el: HTMLElement): boolean {
  if (!el.getClientRects().length) return false;
  // Inside a closed <details>, text keeps its boxes but isn't shown.
  if (el.closest("details:not([open])") && !el.closest("summary")) return false;
  if (typeof el.checkVisibility === "function" && !el.checkVisibility({ visibilityProperty: true, contentVisibilityAuto: false })) return false;
  const cs = getComputedStyle(el);
  return cs.visibility !== "hidden" && cs.display !== "none";
}

/** A year or a date on its own, set apart from a heading only by styling: "<span>2004</span>The origin". */
const DATE_LABEL = /^(\d{4}|\p{L}{3,9}\.? \d{1,2},? \d{4}|\d{1,2} \p{L}{3,9}\.? \d{4})$/u;

/**
 * An element's text as a reader sees it: where styling alone separates two
 * words ("<span>2004</span>The origin"), a space, or a colon after a date.
 */
function readText(el: HTMLElement): string {
  let out = "";
  const walk = (n: Node, top: boolean) => {
    if (n.nodeType === 3) {
      out += (n as Text).data;
      return;
    }
    if (n.nodeType !== 1) return;
    const e = n as HTMLElement;
    if (SILENT.test(e.tagName)) return;
    if (e.tagName === "BR") {
      out += " ";
      return;
    }
    const start = out.length;
    for (const c of Array.from(e.childNodes)) walk(c, false);
    const own = out.slice(start);
    const next = (e.nextSibling?.textContent ?? "").slice(0, 3);
    if (own && next && ((/[\p{L}\p{N})]$/u.test(own) && /^[\p{Lu}\p{N}(]/u.test(next)) || (/\p{N}$/u.test(own) && /^\p{L}/u.test(next)))) {
      out += top && start === 0 && DATE_LABEL.test(own.trim()) ? ": " : " ";
    }
  };
  for (const c of Array.from(el.childNodes)) walk(c, true);
  return clean(out);
}

/** The share of an element's text that is links: a table of contents, a list of related posts. */
function linkShare(el: HTMLElement, text: string): number {
  let n = 0;
  el.querySelectorAll("a").forEach((a) => (n += clean(a.textContent ?? "").length));
  return text.length ? n / text.length : 0;
}

function kindOf(el: HTMLElement): ItemKind {
  const t = el.tagName;
  if (/^H[2-6]$/.test(t)) return "h";
  if (t === "PRE") return "code";
  if (t === "LI" || el.parentElement?.closest("li")) return "li";
  if (t === "BLOCKQUOTE" || el.closest("blockquote")) return "quote";
  return "p";
}

/** Readability on a copy of the page, then back to the page's own elements. */
function byReadability(doc: Document, skip: Element | null): { title?: string; author?: string; els: HTMLElement[] } {
  const all = Array.from(doc.body.getElementsByTagName("*")) as HTMLElement[];
  all.forEach((el, i) => el.setAttribute(TAG, String(i)));
  try {
    const copy = doc.cloneNode(true) as Document;
    const r = new Readability(copy, { charThreshold: 400 }).parse();
    if (!r?.content) return { els: [] };
    const out = new DOMParser().parseFromString(r.content, "text/html");
    const els: HTMLElement[] = [];
    out.body.querySelectorAll(`[${TAG}]`).forEach((e) => {
      if (!TEXT_BLOCK.test(e.tagName)) return;
      const live = all[Number(e.getAttribute(TAG))];
      if (live && (!skip || !skip.contains(live))) els.push(live);
    });
    return { title: r.title ?? undefined, author: r.byline ?? undefined, els };
  } catch {
    return { els: [] };
  } finally {
    for (const el of all) el.removeAttribute(TAG);
  }
}

/** When Readability finds nothing: every long paragraph outside the page's chrome. */
function byParagraphs(doc: Document, skip: Element | null): HTMLElement[] {
  return Array.from(doc.querySelectorAll<HTMLElement>("p")).filter(
    (p) => clean(p.textContent ?? "").length >= 80 && !p.closest("nav, header, footer, aside, form, [role=navigation], [role=complementary]") && (!skip || !skip.contains(p))
  );
}

/** Class or id names that say an element is not the article. */
const JUNK = /related|recommend|promo|newsletter|subscribe|share|social|comment|sidebar|avatar|author|byline|advert|sponsor|teaser|carousel|menu|breadcrumb|cookie|consent|(^|[-_ ])ad([-_ ]|$)/i;
const CHROME = "header, nav, footer, aside, form, [role=banner], [role=navigation], [role=contentinfo], [role=complementary], [aria-hidden=true]";
/** Headings of boxes that point elsewhere. */
const ELSEWHERE = /^(most popular|top stories|related|more from|more stories|read more|recommended|you might also like|newsletter|sign up|subscribe|comments?|share)\b/i;

const junk = (el: Element) => JUNK.test(`${el.getAttribute("class") ?? ""} ${el.id}`);

/** The innermost element holding all of these. */
function commonAncestor(els: HTMLElement[]): HTMLElement | null {
  let a: HTMLElement | null = els[0] ?? null;
  for (const el of els.slice(1)) while (a && !a.contains(el)) a = a.parentElement;
  return a;
}

/** The text blocks of a section beside the article, when it reads as more of the article. */
function prose(section: Element, skip: Element | null): HTMLElement[] {
  if (junk(section) || section.matches(CHROME) || (skip && section.contains(skip))) return [];
  const firstHeading = section.querySelector("h1, h2, h3, h4");
  if (firstHeading && ELSEWHERE.test(clean(firstHeading.textContent ?? ""))) return [];
  const blocks = Array.from(section.querySelectorAll<HTMLElement>("p, li, h2, h3, h4, blockquote")).filter(
    (el) => !el.closest(CHROME) && !Array.from(ancestorsWithin(el, section)).some(junk)
  );
  const paras = blocks.filter((b) => b.tagName === "P");
  let text = 0;
  let links = 0;
  for (const p of paras) {
    const t = clean(p.textContent ?? "");
    text += t.length;
    links += linkShare(p, t) * t.length;
  }
  if (!text || links / text > 0.3) return [];
  const long = paras.filter((p) => clean(p.textContent ?? "").length >= 200).length;
  const fair = paras.filter((p) => clean(p.textContent ?? "").length >= 80).length;
  return long >= 1 || fair >= 2 ? blocks : [];
}

function* ancestorsWithin(el: Element, root: Element) {
  for (let a = el.parentElement; a && a !== root; a = a.parentElement) yield a;
}

/**
 * Readability keeps one element's worth of article. Some pages set more of
 * the story beside it inside <main> (calif.io's comic chapters before its
 * write-up): sections next to the article, at each level up to <main>, come
 * in when they read as prose, never as more than the article itself.
 */
function widen(doc: Document, els: HTMLElement[], skip: Element | null): HTMLElement[] {
  const root = commonAncestor(els);
  if (!root || root === doc.body) return els;
  const stop = root.closest("main") ?? doc.body;
  if (root === stop) return els;
  const words = (list: HTMLElement[]) => list.reduce((a, el) => a + clean(el.textContent ?? "").split(" ").length, 0);
  const budget = words(els);
  const extra: HTMLElement[] = [];
  for (let node: HTMLElement | null = root; node && node !== stop; node = node.parentElement) {
    for (const sib of Array.from(node.parentElement?.children ?? [])) {
      if (sib === node) continue;
      const got = prose(sib, skip);
      if (got.length && words(extra) + words(got) <= budget) extra.push(...got);
    }
  }
  if (!extra.length) return els;
  return [...new Set([...els, ...extra])].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}

/** One paragraph of a block that sets its paragraphs apart only with blank lines, and the mark on that block. */
const RUN = "gloss-run";
const RUNS = "data-gloss-runs";

/**
 * Some pages set a whole essay in one element, its paragraphs apart only by
 * blank lines: <p><font>One...<br><br>Two...</font></p> (paulgraham.com, many
 * older blogs). Each paragraph is wrapped in an element of its own while Gloss
 * is open, so it is rewritten like any other and nothing is cut short.
 */
function splitRuns(el: HTMLElement): HTMLElement[] | null {
  // Down through wrappers that hold everything: <p><font>...</font></p>.
  let box: Element = el;
  for (;;) {
    const kids = Array.from(box.childNodes).filter((n) => !(n.nodeType === 3 && !(n as Text).data.trim()));
    const only = kids.length === 1 && kids[0].nodeType === 1 ? (kids[0] as Element) : null;
    if (only && !only.matches("br, a, code, img")) box = only;
    else break;
  }
  const real = runsOf(box);
  return real.length < 2 ? null : wrapRuns(box, real);
}

const textOf = (nodes: Node[]) => clean(nodes.map((n) => n.textContent ?? "").join(" "));

/** The paragraphs set straight inside an element: a blank line (two breaks or more) or a block of its own ends one. */
function runsOf(box: Element, blocks = NOT_PHRASING): Node[][] {
  const runs: Node[][] = [[]];
  let gap: Node[] = [];
  let brs = 0;
  for (const n of Array.from(box.childNodes)) {
    const el = n.nodeType === 1 ? (n as Element) : null;
    if (el && (SILENT.test(el.tagName) || el.matches(blocks) || el.querySelector(blocks))) {
      runs.push([]);
      gap = [];
      brs = 0;
      continue;
    }
    const isBr = el?.tagName === "BR";
    if (isBr || (gap.length && n.nodeType === 3 && !(n as Text).data.trim())) {
      gap.push(n);
      if (isBr) brs++;
      continue;
    }
    // Two breaks or more make a blank line: a new paragraph. A single one stays inside the paragraph.
    if (brs >= 2) runs.push([]);
    else runs[runs.length - 1].push(...gap);
    gap = [];
    brs = 0;
    runs[runs.length - 1].push(n);
  }
  return runs.filter((r) => textOf(r).length >= 2);
}

function wrapRuns(box: Element, runs: Node[][]): HTMLElement[] {
  box.setAttribute(RUNS, "");
  return runs.map((nodes) => {
    const w = document.createElement(RUN);
    nodes[0].parentNode!.insertBefore(w, nodes[0]);
    w.append(...nodes);
    return w;
  });
}

/** Every paragraph set straight inside an element, and whether it reads as prose rather than a list of links. */
function proseRuns(el: Element): { nodes: Node[]; prose: boolean }[] {
  return runsOf(el, APART).map((nodes) => {
    const n = textOf(nodes).length;
    let links = 0;
    for (const x of nodes) if (x.nodeType === 1) links += (x as Element).matches("a") ? textOf([x]).length : Array.from((x as Element).querySelectorAll("a")).reduce((a, l) => a + textOf([l]).length, 0);
    return { nodes, prose: n >= 200 || links / n <= 0.6 };
  });
}

/** JUNK as whole words, for blocks within the article itself, where "shared" or "commentary" is no sign of a side box. */
const JUNK_WORD = /(^|[-_\s])(related|recommend(ed|ations?)?|promos?|newsletter|subscribe|share|social|comments?|sidebar|avatar|authors?|byline|adverts?|advertisement|sponsor(ed)?|teaser|carousel|menu|breadcrumbs?|cookies?|consent|ads?)([-_\s]|$)/i;

/**
 * An article set straight in its box, read top to bottom: the paragraphs to
 * wrap, and the blocks that already have an element of their own. Each piece
 * of text is visited once, so none is missed and none is taken twice.
 */
function readBox(box: HTMLElement, skip: Element | null, known: Set<HTMLElement>) {
  const wraps: { el: Element; runs: ReturnType<typeof proseRuns> }[] = [];
  const blocks: HTMLElement[] = [];
  const aside = (el: Element) => el.matches(CHROME) || JUNK_WORD.test(`${el.getAttribute("class") ?? ""} ${el.id}`);
  const walk = (el: Element) => {
    // A wrapper with no box of its own (display: contents) shows its text when the element around it does; a hidden one can still hold shown blocks.
    let boxed = el as HTMLElement;
    while (boxed.parentElement && getComputedStyle(boxed).display === "contents") boxed = boxed.parentElement;
    const runs = visible(boxed) && getComputedStyle(el).visibility !== "hidden" ? proseRuns(el) : [];
    if (runs.length) wraps.push({ el, runs });
    for (const c of Array.from(el.children)) if (c.matches(APART) || c.querySelector(APART)) visit(c as HTMLElement);
  };
  const visit = (el: HTMLElement) => {
    if (SILENT.test(el.tagName) || (skip && (el === skip || skip.contains(el)))) return;
    if (known.has(el)) return void blocks.push(el);
    // Not the article's, except what the reader already took for it: a <header> can hold its first lines.
    if (aside(el)) return void blocks.push(...[...known].filter((k) => el.contains(k)));
    if (el.matches("h1, hr, iframe, video, canvas") || (el.tagName === "DT" && !el.querySelector("p"))) return;
    // Cells and captions stay as they are; whole paragraphs inside them are read.
    if (el.matches("table, figure, form")) {
      const inside = Array.from(el.querySelectorAll<HTMLElement>("p, li, h2, h3, h4, h5, h6, blockquote, pre, dd"));
      return void blocks.push(...innermost(inside.filter((b) => known.has(b) || (!(skip && skip.contains(b)) && !aside(b) && !Array.from(ancestorsWithin(b, el)).some(aside)))));
    }
    if (el.matches("ul, ol, dl")) return Array.from(el.children).forEach((c) => visit(c as HTMLElement));
    const whole = el.matches("p, li, dd, blockquote, pre, h2, h3, h4, h5, h6") ? NOT_PHRASING : APART;
    if (el.tagName === "PRE" || !el.querySelector(whole)) return void blocks.push(...innermost([el]));
    walk(el);
  };
  walk(box);
  return { wraps, blocks };
}

/**
 * Elements whose text is set straight inside them, with no <p> at all:
 * <td><font>One...<br><br>Two...</font></td>, as on many older sites. The
 * reader Gloss borrows makes paragraphs of its own for these, which can't be
 * mapped back to the page, so they are looked for here. Only the page's main
 * ones: the longest, and any at least a tenth as long.
 */
type Loose = { el: HTMLElement; runs: ReturnType<typeof proseRuns>; chars: number };

function looseBoxes(doc: Document, skip: Element | null): Loose[] {
  const seen = new Set<HTMLElement>();
  const all: Loose[] = [];
  for (const br of Array.from(doc.body.querySelectorAll("br"))) {
    const el = br.parentElement;
    if (!el || seen.has(el)) continue;
    seen.add(el);
    if ((skip && skip.contains(el)) || el.closest(`${CHROME}, pre, textarea, [contenteditable]`) || junk(el) || Array.from(ancestorsWithin(el, doc.body)).some(junk)) continue;
    const runs = proseRuns(el);
    const read = runs.filter((r) => r.prose);
    const chars = read.reduce((a, r) => a + textOf(r.nodes).length, 0);
    if (read.length >= 3 && chars >= 500 && visible(el)) all.push({ el, runs, chars });
  }
  all.sort((a, b) => b.chars - a.chars);
  const kept: Loose[] = [];
  for (const b of all) if (b.chars >= all[0].chars / 10 && !kept.some((k) => k.el.contains(b.el) || b.el.contains(k.el))) kept.push(b);
  return kept;
}

/** Takes out the wrappers `findArticle` put around blank-line paragraphs: the page's own nodes, exactly where they were. */
export function unwrapRuns(found: Found) {
  for (const w of found.runs ?? []) {
    const box = w.parentElement;
    if (w.isConnected) w.replaceWith(...Array.from(w.childNodes));
    box?.removeAttribute(RUNS);
  }
  found.runs = [];
}

/** The innermost blocks only (a paragraph, not the list item around it), visible, with words. */
function innermost(els: HTMLElement[]): HTMLElement[] {
  const picked = new Set(els);
  return els.filter((el) => {
    if (!el.isConnected || !visible(el)) return false;
    for (const other of picked) if (other !== el && el.contains(other)) return false;
    if (el.tagName !== "PRE" && el.querySelector(NOT_PHRASING)) return false;
    const text = el.tagName === "PRE" ? (el.textContent ?? "").trim() : clean(el.textContent ?? "");
    if (text.length < 2) return false;
    // A list of links (contents, related posts) is not prose to explain.
    if (el.tagName !== "PRE" && text.length < 200 && linkShare(el, text) > 0.6) return false;
    return true;
  });
}

export function findArticle(doc: Document, skip: Element | null): Found | null {
  const r = byReadability(doc, skip);
  let els = r.els;
  if (els.length < 2) els = byParagraphs(doc, skip);
  else els = widen(doc, els, skip);

  let leaves = innermost(els);
  const runs: HTMLElement[] = [];
  const loose = looseBoxes(doc, skip);
  const own: HTMLElement[] = [];
  // Most of the article has no element of its own: its paragraphs are made, and the blocks among them (a quote, a list) kept.
  if (loose.reduce((a, b) => a + b.chars, 0) > leaves.reduce((a, el) => a + clean(el.textContent ?? "").length, 0)) {
    const known = new Set(leaves);
    const read = loose.map((b) => readBox(b.el, skip, known));
    // What was already found beside these boxes stays; an element around one gives way to the paragraphs inside it.
    const beside = leaves.filter((el) => !loose.some((b) => el.contains(b.el) || b.el.contains(el)));
    // The headings between them too: the plain search for paragraphs leaves those out.
    const all = [...beside, ...loose.map((b) => b.el)].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const after = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const heads = beside.length
      ? Array.from(commonAncestor(all)?.querySelectorAll<HTMLElement>("h2, h3, h4") ?? []).filter(
          (h) => after(all[0], h) && after(h, all[all.length - 1]) && !loose.some((b) => b.el.contains(h)) && !(skip && skip.contains(h)) && !h.closest(CHROME) && !Array.from(ancestorsWithin(h, doc.body)).some(junk)
        )
      : [];
    leaves = [...new Set([...beside, ...innermost(heads), ...read.flatMap((x) => x.blocks)])];
    for (const b of read.flatMap((x) => x.wraps)) {
      // A list of links is wrapped too, so it keeps its lines, but not rewritten.
      const made = wrapRuns(b.el, b.runs.map((r) => r.nodes));
      runs.push(...made);
      own.push(...made.filter((_, i) => b.runs[i].prose));
    }
  }
  if (!leaves.length && !own.length) return null;

  const blocks = leaves.flatMap((el) => {
    if (/^(PRE|LI|H[1-6])$/.test(el.tagName)) return [el];
    const split = splitRuns(el);
    if (!split) return [el];
    runs.push(...split);
    return split;
  });
  if (own.length) {
    blocks.push(...own);
    blocks.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
  }

  let n = 0;
  let h = 0;
  const parts: Part[] = blocks.map((el) => {
    const kind = kindOf(el);
    const text = kind === "code" ? (el.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim().slice(0, 12_000) : readText(el).slice(0, 12_000);
    return { k: kind === "h" ? `§${++h}` : `¶${++n}`, kind, el, text };
  });
  const title = clean(r.title || doc.querySelector("h1")?.textContent || doc.title || location.hostname);
  return { title: title.slice(0, 300), author: r.author ? clean(r.author).slice(0, 160) : undefined, parts, runs };
}
