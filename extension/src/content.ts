/**
 * Gloss on any page. Put here by the service worker when the reader asks (the
 * toolbar button, the shortcut, the right-click menu), never before.
 *
 * The page's own paragraphs are never edited. A paragraph that shows a
 * rewrite is hidden, and a copy of it (same tag, same classes, so the site's
 * styles apply) holds the new words beside it. Closing Gloss removes the
 * copies and the page is exactly as it was.
 */

import { morph, prefersReduced, type Morphing } from "../../lib/morph";
import { eventReader, findTerms, inReach, nextLevel, nextPiece, piecesFor, windowFor, windowItems, type Level, type Piece, type Primer, type SimpleEvent, type Simpler } from "../../lib/simple";
import type { Source, StreamEvent } from "../../lib/models";
import { findArticle, unwrapRuns, type Found, type Part } from "./content/article";
import { freeListeners, gone, post, postJson, problem } from "./content/api";
import { fontsCss, pageCss, PEN } from "./content/styles";
import { Ui, type AnswerView, type PanelState, type PrimerView, type Trouble } from "./content/ui";
import type { Free, Kept, PageSettings, ToBackground, ToContent } from "./shared";

/** How a part of the page shows right now. */
type View = {
  /** The copy that holds the words while the page's own element is hidden. */
  shell?: HTMLElement;
  live?: HTMLElement;
  shown: Level;
  /** The term indices underlined in it, as a key. */
  terms: string;
  morph?: Morphing;
  /** A code block's plain caption. */
  note?: HTMLElement;
};

const PARALLEL = 3;
const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Light or dark, to match the page: light text means a dark page, whatever paints the background. */
function pageTheme(from: Element | null): "light" | "dark" {
  const lum = (css: string) => {
    const m = css.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?/);
    if (!m) return null;
    const [r, g, b] = [m[1], m[2], m[3]].map((x) => Number(x) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return { l: 0.2126 * r + 0.7152 * g + 0.0722 * b, a: m[4] === undefined ? 1 : Number(m[4]) };
  };
  const el = from ?? document.body;
  const text = lum(getComputedStyle(el).color);
  if (text && text.a > 0.5) return text.l > 0.45 ? "dark" : "light";
  for (let e: Element | null = el; e; e = e.parentElement) {
    const bg = lum(getComputedStyle(e).backgroundColor);
    if (bg && bg.a >= 0.5) return bg.l < 0.3 ? "dark" : "light";
  }
  return "light";
}

/** "⌥⇧E" on a Mac, "Alt+Shift+E" elsewhere, from the browser's own spelling. */
function prettyKeys(s: string): string {
  if (!s || !isMac) return s;
  return s.replace(/Alt\+|Option\+|⌥/g, "⌥").replace(/Shift\+|⇧/g, "⇧").replace(/Command\+|Cmd\+|⌘/g, "⌘").replace(/Ctrl\+|MacCtrl\+|⌃/g, "⌃").replace(/\+/g, "");
}

class Gloss {
  private active = false;
  private href = location.href;
  /** The opening parts' words as they were found, to tell when a single-page site has put another page in their place. */
  private snap: string[] = [];
  /** Opening, or waiting for the reader to allow it: a second press must not start another. */
  private opening = false;
  private found: Found | null = null;
  private level: Level = "original";
  private last: Simpler = "plain";
  private words = true;
  private shortcut = "";
  private theme: "light" | "dark" = "light";

  /** Today's free reading on the shared key, or the reader's own key. */
  private credit: Free | null = null;

  private primer: PrimerView = { status: "idle" };
  private primerData: Primer | null = null;
  private texts: Record<Simpler, Record<string, string>> = { plain: {}, five: {} };
  private pending: Record<Simpler, Record<string, true>> = { plain: {}, five: {} };
  private error: (Trouble & { level: Simpler }) | null = null;
  private queue: Piece[] = [];
  private running = 0;
  private restUntil = 0;
  private stopped = false;
  private stops = new Set<() => void>();
  private views = new Map<string, View>();
  private marks = new Map<string, number[]>();
  private cacheKey = "";
  private cacheSig = "";
  private saveTimer = 0;
  private style: HTMLStyleElement | null = null;
  private ui: Ui;

  /** The panel covers part of the article: it tucks away once the reader starts reading. */
  private overlaps = false;
  private keepOpen = false;
  private scrolled = 0;

  private termTimer = 0;
  private termAt: HTMLElement | null = null;
  private keepTerm = false;

  private answerView: AnswerView | null = null;
  private answerStop: (() => void) | null = null;
  private answerCtx: { thread: Record<string, unknown>; history: { role: "user" | "assistant"; content: string }[] } | null = null;

  constructor() {
    this.ui = new Ui({
      level: (l) => this.setLevel(l),
      words: (on) => this.setWords(on),
      term: (i) => this.jumpToTerm(i),
      close: () => this.close(),
      retry: () => this.retry(),
      options: () => void send({ type: "options" }),
      key: () => void send({ type: "key" }),
      signIn: () => {
        void send({ type: "open", path: "/library" });
        // Back on this page after signing in: the doubled free reading picks up where Gloss stopped.
        const back = () => {
          if (document.visibilityState !== "visible") return;
          document.removeEventListener("visibilitychange", back);
          this.recover();
        };
        document.addEventListener("visibilitychange", back);
      },
      openInGloss: () => this.openInGloss(),
      expanded: () => (this.keepOpen = true),
    });
    // Every request on the shared key says what is left of today's free reading.
    freeListeners.add((left) => {
      if (this.credit?.own) return;
      this.credit = { own: false, house: true, signedIn: this.credit?.signedIn ?? false, left };
      this.renderPanel();
    });
  }

  /** A key saved in the key window: pick up where Gloss stopped, without a click. */
  keyChanged(added: boolean) {
    if (!this.active && !this.answerView) return;
    void this.loadCredit();
    if (added) this.recover();
  }

  private async loadCredit() {
    const c = await send<Free>({ type: "free" });
    if (!c) return;
    this.credit = c;
    this.renderPanel();
  }

  /* ---------------- the reader's permission ---------------- */

  /**
   * The reader's settings, once they have allowed Gloss to send the page's
   * text. The first time ever, a card says what is sent and where, and nothing
   * is read until they agree. Null when they would rather not.
   */
  private async allowed(near: Element | null): Promise<PageSettings | null> {
    const s = await send<PageSettings>({ type: "settings" });
    if (!s || s.agreed) return s;
    this.theme = pageTheme(near ?? document.body);
    this.injectStyle();
    this.ui.mount(this.theme);
    const yes = await this.ui.askPermission(() => void send({ type: "open", path: "/privacy" }));
    if (!yes) {
      this.ui.unmount();
      this.style?.remove();
      this.style = null;
      return null;
    }
    await send({ type: "agree" });
    return { ...s, agreed: true };
  }

  /** After a key arrives: whatever stopped for want of one starts again. */
  private recover() {
    if (this.active && (this.error?.needKey || (this.primer.status === "error" && this.primer.error?.needKey))) {
      this.stopped = false;
      this.retry();
    }
    const view = this.answerView;
    const last = view?.turns[view.turns.length - 1];
    if (view && last?.error?.needKey && this.answerCtx) {
      last.error = undefined;
      last.text = "";
      last.streaming = true;
      this.ui.updateAnswer(view, this.answerHandlers().cite);
      this.stream((this.answerCtx.thread.from as number | undefined) ?? undefined);
    }
  }

  /* ---------------- turning on and off ---------------- */

  async toggle(shortcut?: string) {
    if (shortcut !== undefined) this.shortcut = prettyKeys(shortcut);
    if (this.opening) return;
    if (this.active && !this.samePage()) this.reset();
    if (!this.active) {
      this.opening = true;
      try {
        const s = await this.allowed(null);
        if (!s) return;
        await this.open(s);
      } finally {
        this.opening = false;
      }
      // Closed again before it had opened: leave the page alone.
      if (this.active && this.found) this.setLevel(this.last);
      return;
    }
    // Each press after that is one stop along the dial, as E is in Gloss: Plain English, Like I'm 5, the original.
    this.setLevel(nextLevel(this.level));
  }

  private async open(settings: PageSettings) {
    if (!this.samePage()) this.reset();
    void this.loadCredit();
    this.last = settings.level;
    this.words = settings.words;
    if (!this.found) this.find();
    const column = this.columnRect();
    this.theme = pageTheme(this.found?.parts[Math.min(2, (this.found?.parts.length ?? 1) - 1)]?.el ?? document.body);
    this.injectStyle();
    this.ui.mount(this.theme);
    this.overlaps = Boolean(column && column.right > innerWidth - 372);
    this.scrolled = 0;
    this.ui.setCollapsed(false);
    this.active = true;
    this.listen(true);
    if (this.found) {
      await this.loadCache();
      if (!this.active) return;
      this.ensurePrimer();
    }
    this.renderPanel();
  }

  close() {
    if (!this.active) return;
    this.active = false;
    clearTimeout(this.navTimer);
    this.listen(false);
    for (const stop of this.stops) stop();
    this.stops.clear();
    this.queue = [];
    this.running = 0;
    this.pending = { plain: {}, five: {} };
    // A summary stopped halfway is asked for again on the next open, not left loading.
    if (this.primer.status === "loading") this.primer = { status: "idle" };
    this.answerStop?.();
    for (const [k, v] of this.views) this.restore(k, v);
    this.views.clear();
    // Paragraphs Gloss had to wrap go back to the page's own markup; the next open finds them again.
    if (this.found?.runs?.length) {
      unwrapRuns(this.found);
      this.found = null;
    }
    this.level = "original";
    this.ui.unmount();
    this.style?.remove();
    this.style = null;
  }

  /** Everything of Gloss off the page, whatever was open. */
  leave() {
    if (this.answerView) this.closeAnswer();
    this.close();
    this.ui.unmount();
  }

  /**
   * Whether the article Gloss found is still the page's. A single-page site can
   * move to another page without loading one: new words in the same paragraphs,
   * or new paragraphs in their place. A site that only changes its address as
   * the reader scrolls keeps them, and so does a jump to a heading (#part).
   */
  private samePage(): boolean {
    const parts = this.found?.parts.slice(0, 12) ?? [];
    if (this.href.replace(/#.*$/, "") === location.href.replace(/#.*$/, "") && (!parts.length || parts[0].el.isConnected)) return true;
    if (!parts.length) return false;
    const changed = parts.filter((p, i) => !p.el.isConnected || (p.el.textContent ?? "") !== this.snap[i]).length;
    return changed <= parts.length / 2;
  }

  /** The address changed while open: once the site has drawn its new page (some take a while), close if the article is gone. */
  private onNav = () => {
    clearTimeout(this.navTimer);
    const check = (later: number[]) => {
      if (!this.active) return;
      if (!this.samePage()) return this.reset();
      if (later.length) this.navTimer = window.setTimeout(() => check(later.slice(1)), later[0]);
    };
    this.navTimer = window.setTimeout(() => check([1900, 4000]), 600);
  };
  private navTimer = 0;
  private pumpFrame = 0;

  /**
   * Finds the article. Found again after a close (wrapped paragraphs are given
   * back each time), its parts may have changed, and the rewrites kept for the
   * old ones would land on the wrong paragraphs: they are kept only if the
   * parts read exactly as before.
   */
  private find() {
    this.found = findArticle(document, this.ui.host);
    this.snap = this.found?.parts.slice(0, 12).map((p) => p.el.textContent ?? "") ?? [];
    if (this.cacheKey && (!this.found || hash(this.found.parts.map((p) => p.text).join("\n")) !== this.cacheSig)) {
      this.texts = { plain: {}, five: {} };
      this.primer = { status: "idle" };
      this.primerData = null;
      this.error = null;
      this.cacheKey = "";
    }
  }

  /** A new page in the same tab (a single-page site moved on): start over. */
  private reset() {
    this.close();
    this.found = null;
    this.primer = { status: "idle" };
    this.primerData = null;
    this.texts = { plain: {}, five: {} };
    this.error = null;
    this.cacheKey = "";
    this.href = location.href;
  }

  private injectStyle() {
    if (this.style?.isConnected) return;
    this.style = document.createElement("style");
    this.style.id = "gloss-extension-style";
    this.style.textContent = fontsCss((p) => chrome.runtime.getURL(p)) + pageCss(PEN[this.theme]);
    (document.head ?? document.documentElement).append(this.style);
  }

  private columnRect(): DOMRect | null {
    const parts = this.found?.parts;
    if (!parts?.length) return null;
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (const p of parts.slice(0, 40)) {
      const r = this.elOf(p).getBoundingClientRect();
      if (!r.width) continue;
      left = Math.min(left, r.left);
      right = Math.max(right, r.right);
      top = Math.min(top, r.top);
      bottom = Math.max(bottom, r.bottom);
    }
    return Number.isFinite(left) ? new DOMRect(left, top, right - left, bottom - top) : null;
  }

  /* ---------------- the level ---------------- */

  setLevel(l: Level) {
    if (!this.found) return;
    const from = this.level;
    this.level = l;
    // Pieces still waiting for the level the reader left are dropped: they come back if the reader does.
    this.queue = this.queue.filter((p) => p.level === l);
    if (l !== "original") {
      this.last = l;
      void send({ type: "set", level: l });
      if (this.error?.level === l && !this.error.needKey) this.error = null;
      if (from === "original") {
        const col = this.columnRect();
        if (col) this.ui.scan(col);
      }
      this.ensure(l);
    }
    this.render(true);
    this.renderPanel();
  }

  private setWords(on: boolean) {
    this.words = on;
    void send({ type: "set", words: on });
    this.render(false);
    this.renderPanel();
  }

  private retry() {
    if (this.primer.status === "error") this.ensurePrimer(true);
    if (this.level !== "original") {
      this.error = null;
      this.stopped = false;
      this.ensure(this.level);
      this.render(false);
    }
    this.renderPanel();
  }

  /* ---------------- asking the server ---------------- */

  private items() {
    return this.found!.parts.map((p) => ({ k: p.k, kind: p.kind, text: p.text }));
  }

  /** The page as sent: the window around a piece for a rewrite, or the opening for the summary. */
  private docAround(at: number, summary = false) {
    const w = summary ? windowItems(this.items(), 0) : windowFor(this.items(), at);
    return { title: this.found!.title, author: this.found!.author, items: w.items, partial: w.partial };
  }

  private ensurePrimer(again = false, tries = 0) {
    if (!this.found || (!again && this.primer.status !== "idle")) return;
    this.primer = { status: "loading" };
    const { done, stop } = postJson<{ primer?: Primer; error?: string; busy?: boolean; code?: string }>("/api/simple", { doc: this.docAround(0, true) });
    this.stops.add(stop);
    void done.then((r) => {
      this.stops.delete(stop);
      if (!this.active) return;
      // Together, or Gloss's own limit, asked to slow down: wait a little and ask again, twice at most.
      if ((r.data?.busy || (r.status === 429 && r.data?.code !== "need_key")) && tries < 2) {
        const wait = window.setTimeout(() => {
          this.stops.delete(cancel);
          if (this.active && this.primer.status === "loading") this.ensurePrimer(true, tries + 1);
        }, 4000 * (tries + 1));
        const cancel = () => clearTimeout(wait);
        this.stops.add(cancel);
        return;
      }
      if (r.ok && r.data?.primer) {
        this.primerData = r.data.primer;
        this.primer = { status: "ready", ...r.data.primer };
        this.saveSoon();
        this.render(false);
      } else {
        let raw: unknown = r.data;
        try {
          raw ??= JSON.parse(r.text);
        } catch {}
        this.primer = { status: "error", error: problem(r.status, raw) };
      }
      this.renderPanel();
    });
  }

  /** Makes sure every part is (being) rewritten at this level, nearest the reader first. */
  private ensure(level: Simpler) {
    if (!this.found) return;
    this.stopped = false;
    const queued = Object.fromEntries(this.queue.filter((p) => p.level === level).flatMap((p) => p.items.map((it) => [it.k, true])));
    this.queue.push(...piecesFor(this.items(), level, this.texts[level], { ...this.pending[level], ...queued }));
    this.pump();
  }

  private focusIndex(): number {
    const parts = this.found?.parts ?? [];
    const line = innerHeight * 0.3;
    for (let i = 0; i < parts.length; i++) if (this.elOf(parts[i]).getBoundingClientRect().bottom > line) return i;
    return Math.max(0, parts.length - 1);
  }

  private pump() {
    const rest = this.restUntil - Date.now();
    if (rest > 0) {
      // Resting after "too many at once": come back once it is over.
      if (!this.running) setTimeout(() => this.pump(), rest + 50);
      return;
    }
    while (!this.stopped && this.running < PARALLEL && this.queue.length) {
      // The rest of a long page waits until the reader scrolls nearer.
      const i = nextPiece(this.queue, this.focusIndex());
      if (i < 0) break;
      const [piece] = this.queue.splice(i, 1);
      this.running++;
      this.run(piece);
    }
  }

  private run(piece: Piece) {
    const keys = piece.items.map((it) => it.k);
    for (const k of keys) this.pending[piece.level][k] = true;
    this.paintReading();
    const parts = this.found!.parts;
    const before = parts
      .slice(Math.max(0, piece.at - 2), piece.at)
      .filter((p) => this.texts[piece.level][p.k])
      .map((p) => ({ k: p.k, text: this.texts[piece.level][p.k] }));
    const got = new Set<string>();
    let status = 0;
    let ok = false;
    let raw = "";
    let busy = false;
    const read = eventReader<SimpleEvent>((ev) => {
      if (ev.type === "item") {
        got.add(ev.k);
        this.arrive(piece.level, ev.k, ev.text);
      } else if (ev.type === "error") {
        // Together asked to slow down before writing anything: rest and ask again, as for Gloss's own limit.
        if (ev.busy && !got.size && (piece.tries ?? 0) < 6) busy = true;
        else this.fail(piece.level, problem(0, { error: ev.text, code: ev.code, reason: ev.reason }));
      }
    });
    const finish = () => {
      this.stops.delete(stop);
      for (const k of keys) delete this.pending[piece.level][k];
      this.running--;
      if (!this.active) return;
      if (!ok) {
        let j: unknown = null;
        try {
          j = JSON.parse(raw);
        } catch {}
        const t = problem(status, j);
        // Too many at once: rest a moment and ask again, without an error.
        if (status === 429 && !t.needKey && (piece.tries ?? 0) < 6) {
          // Longer each time, past the server's one-minute window: 5, 10, then 20 seconds.
          this.restUntil = Math.max(this.restUntil, Date.now() + Math.min(20_000, 5000 * 2 ** (piece.tries ?? 0)));
          if (this.level === piece.level) this.queue.push({ ...piece, tries: (piece.tries ?? 0) + 1 });
        } else this.fail(piece.level, t);
      } else if (busy) {
        this.restUntil = Math.max(this.restUntil, Date.now() + Math.min(20_000, 5000 * 2 ** (piece.tries ?? 0)));
        if (this.level === piece.level) this.queue.push({ ...piece, tries: (piece.tries ?? 0) + 1 });
      } else {
        const missed = piece.items.filter((it) => !got.has(it.k));
        if (missed.length && this.error?.level !== piece.level && this.level === piece.level) {
          // Parts the model skipped go back in the queue as a piece of their own.
          if (missed.length < piece.items.length) this.queue.push({ level: piece.level, items: missed, at: parts.findIndex((p) => p.k === missed[0].k) });
          // Nothing came back at all: ask once more before saying so.
          else if (!piece.retried) this.queue.push({ ...piece, retried: true });
          // Still nothing: say so, or those paragraphs would show as rewriting forever.
          else this.fail(piece.level, { text: "Part of the page came back without a rewrite.", needKey: false, signIn: false });
        }
      }
      this.paintReading();
      this.renderPanel();
      this.pump();
    };
    const stop = post(
      "/api/simplify",
      {
        doc: this.docAround(piece.at),
        level: piece.level,
        keys,
        primer: this.primerData ? { gist: this.primerData.gist, five: this.primerData.five } : undefined,
        before,
      },
      {
        head: (s, o) => ((status = s), (ok = o)),
        chunk: (t) => (ok ? read(t) : (raw += t)),
        end: finish,
        fail: (text) => {
          status = 0;
          ok = false;
          raw = JSON.stringify({ error: text });
          finish();
        },
      }
    );
    this.stops.add(stop);
  }

  private fail(level: Simpler, t: Trouble) {
    this.error = { ...t, level };
    // Out of free reading: stop asking until the reader does something.
    if (t.needKey) {
      this.stopped = true;
      this.queue = [];
    }
    this.renderPanel();
  }

  private arrive(level: Simpler, k: string, text: string) {
    this.texts[level][k] = text;
    delete this.pending[level][k];
    this.saveSoon();
    if (!this.active || this.level !== level) return;
    this.render(true);
    this.renderPanel();
  }

  /* ---------------- what the page shows ---------------- */

  private elOf(p: Part): HTMLElement {
    return this.views.get(p.k)?.shell ?? p.el;
  }

  private near(p: Part): boolean {
    const r = this.elOf(p).getBoundingClientRect();
    return r.bottom > -160 && r.top < innerHeight + 160;
  }

  /** The version a part should show at the current level: the rewrite once it has come. */
  private target(p: Part): Level {
    if (this.level === "original") return "original";
    if (this.texts[this.level][p.k]) return this.level;
    return this.views.get(p.k)?.shown ?? "original";
  }

  private textAt(p: Part, v: Level): string {
    return v === "original" ? p.text : this.texts[v][p.k] ?? p.text;
  }

  /** Which hard words to underline where: the first time each appears in a section, never in code. */
  private computeMarks() {
    this.marks.clear();
    const terms = this.primerData?.terms ?? [];
    if (!this.words || !terms.length || !this.found) return;
    let seen = new Set<number>();
    for (const p of this.found.parts) {
      if (p.kind === "h") {
        seen = new Set();
        continue;
      }
      if (p.kind === "code") continue;
      const hits = findTerms(this.textAt(p, this.target(p)), terms, seen);
      for (const hit of hits) seen.add(hit.i);
      if (hits.length) this.marks.set(p.k, hits.map((x) => x.i));
    }
  }

  /** Brings every part to what it should show; the ones on screen re-set themselves in a wave. */
  private render(animate: boolean) {
    if (!this.found) return;
    this.computeMarks();
    const reduced = prefersReduced();
    let wave = 0;
    for (const p of this.found.parts) {
      const v = this.target(p);
      const delay = animate && this.near(p) ? Math.min(wave, 8) * 70 : null;
      if (this.show(p, v, delay, reduced) && delay !== null) wave++;
    }
    this.paintReading();
  }

  /** Returns true when something changed. */
  private show(p: Part, version: Level, delay: number | null, reduced: boolean): boolean {
    const v: View = this.views.get(p.k) ?? { shown: "original", terms: "" };
    this.views.set(p.k, v);

    if (p.kind === "code") {
      const caption = version !== "original" ? this.texts[version][p.k] : undefined;
      if (v.shown === version && (v.note?.textContent ?? undefined) === caption) return false;
      v.note?.remove();
      v.note = undefined;
      if (caption) {
        v.note = document.createElement("gloss-note");
        v.note.textContent = caption;
        p.el.before(v.note);
      }
      v.shown = version;
      return true;
    }

    const marks = this.marks.get(p.k) ?? [];
    const termsKey = marks.join(",");
    const needShell = version !== "original" || marks.length > 0;
    if (v.shown === version && v.terms === termsKey && Boolean(v.shell) === needShell) return false;
    v.morph?.cancel();
    v.morph = undefined;
    if (!needShell) {
      v.shown = version;
      v.terms = "";
      if (v.shell && delay !== null && v.live) {
        // Back to the author's words: morph inside the copy, then give the page its paragraph back.
        const before = v.live.cloneNode(true) as HTMLElement;
        const h0 = v.shell.offsetHeight;
        this.fill(p, v, "original", []);
        v.morph = morph(v.shell, v.live, before, h0, { tint: undefined, reduced, delay });
        const m = v.morph;
        void m.finished.then(() => {
          if (v.morph === m && v.shown === "original" && !v.terms) this.restore(p.k, v);
        });
      } else this.restore(p.k, v);
      return true;
    }
    if (!v.shell) this.makeShell(p, v);
    const before = delay !== null ? (v.live!.cloneNode(true) as HTMLElement) : null;
    const h0 = v.shell!.offsetHeight;
    const changed = v.shown !== version;
    this.fill(p, v, version, marks);
    v.shown = version;
    v.terms = termsKey;
    if (before && changed) v.morph = morph(v.shell!, v.live!, before, h0, { tint: version === "original" ? undefined : PEN[this.theme], reduced, delay: delay ?? 0 });
    return changed;
  }

  /** A copy of the paragraph beside it, holding the words; the page's own is hidden. */
  private makeShell(p: Part, v: View) {
    const shell = p.el.cloneNode(false) as HTMLElement;
    shell.removeAttribute("id");
    shell.setAttribute("data-gloss-shell", "");
    if (getComputedStyle(p.el).position === "static") shell.style.position = "relative";
    const live = document.createElement("gloss-text");
    shell.append(live);
    p.el.after(shell);
    p.el.setAttribute("data-gloss-hidden", "");
    v.shell = shell;
    v.live = live;
    this.fill(p, v, "original", []);
  }

  private fill(p: Part, v: View, version: Level, marks: number[]) {
    const live = v.live!;
    if (version === "original") live.replaceChildren(...Array.from(p.el.childNodes, (n) => n.cloneNode(true)));
    else live.textContent = this.texts[version][p.k] ?? p.text;
    if (marks.length) this.wrapTerms(live, marks);
    const bar = v.shell!.querySelector(":scope > gloss-bar");
    if (version !== "original" && !bar) v.shell!.append(document.createElement("gloss-bar"));
    else if (version === "original") bar?.remove();
  }

  /** Underlines these terms where they first appear in the element's text. */
  private wrapTerms(root: HTMLElement, marks: number[]) {
    const terms = this.primerData?.terms ?? [];
    const allowed = new Set(marks);
    const skip = new Set(terms.map((_, i) => i).filter((i) => !allowed.has(i)));
    const nodes: { node: Text; at: number }[] = [];
    let full = "";
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      nodes.push({ node: n as Text, at: full.length });
      full += (n as Text).data;
    }
    const hits = findTerms(full, terms, skip).sort((a, b) => b.from - a.from);
    for (const hit of hits) {
      const host = nodes.find((x) => x.at <= hit.from && hit.to <= x.at + x.node.data.length);
      if (!host) continue;
      const mid = host.node.splitText(hit.from - host.at);
      mid.splitText(hit.to - hit.from);
      const t = document.createElement("gloss-term");
      t.dataset.t = String(hit.i);
      mid.replaceWith(t);
      t.append(mid);
    }
  }

  /** The page's own paragraph back, exactly as it was. */
  private restore(k: string, v: View) {
    v.morph?.cancel();
    v.morph = undefined;
    v.note?.remove();
    v.note = undefined;
    v.shell?.remove();
    v.shell = v.live = undefined;
    const p = this.found?.parts.find((x) => x.k === k);
    p?.el.removeAttribute("data-gloss-hidden");
    p?.el.removeAttribute("data-gloss-reading");
  }

  /** The shimmer on parts being rewritten at the level the reader is on. */
  private paintReading() {
    if (!this.found) return;
    const lv = this.level;
    for (const p of this.found.parts) {
      const reading = lv !== "original" && Boolean(this.pending[lv][p.k]) && !this.texts[lv][p.k];
      const el = this.elOf(p);
      if (reading) el.setAttribute("data-gloss-reading", "");
      else el.removeAttribute("data-gloss-reading");
      if (el !== p.el) p.el.removeAttribute("data-gloss-reading");
    }
  }

  /* ---------------- the panel ---------------- */

  private renderPanel() {
    if (!this.active) return;
    const lv = this.level;
    const parts = this.found?.parts ?? [];
    let progress: PanelState["progress"] = null;
    if (lv !== "original" && parts.length) {
      const done = parts.filter((p) => this.texts[lv][p.k]).length;
      const focus = this.focusIndex();
      const busy = this.running > 0 || this.queue.some((p) => inReach(p, focus));
      progress = busy ? { done, total: parts.length } : null;
    }
    this.ui.render({
      level: lv,
      found: Boolean(this.found),
      primer: this.primer,
      words: this.words,
      progress,
      error: this.error && this.error.level === lv ? this.error : null,
      shortcut: this.shortcut,
      credit: this.credit,
    });
  }

  private jumpToTerm(i: number) {
    const el = document.querySelector<HTMLElement>(`gloss-term[data-t="${i}"]`);
    if (el) {
      el.scrollIntoView({ behavior: prefersReduced() ? "auto" : "smooth", block: "center" });
      el.removeAttribute("data-found");
      void el.offsetWidth;
      el.setAttribute("data-found", "");
      return;
    }
    // Not underlined (the switch is off): find the words in the text and show the paragraph.
    const term = this.primerData?.terms[i];
    const p = term && this.found?.parts.find((x) => findTerms(this.textAt(x, this.target(x)), [term]).length);
    if (p) this.flash(this.elOf(p));
  }

  private flash(el: HTMLElement) {
    el.scrollIntoView({ behavior: prefersReduced() ? "auto" : "smooth", block: "center" });
    el.removeAttribute("data-gloss-flash");
    void el.offsetWidth;
    el.setAttribute("data-gloss-flash", "");
    setTimeout(() => el.removeAttribute("data-gloss-flash"), 1900);
  }

  private openInGloss() {
    const q = new URLSearchParams({ url: location.href });
    if (this.level !== "original") q.set("simple", this.level);
    // After the #, so the address of what the reader is reading stays out of server logs.
    void send({ type: "open", path: `/#${q}` });
  }

  /* ---------------- listening to the page ---------------- */

  private listen(on: boolean) {
    const pairs: [EventTarget, string, EventListener, AddEventListenerOptions | boolean][] = [
      [document, "mouseover", this.onOver, true],
      [document, "mouseout", this.onOut, true],
      [document, "click", this.onClick as EventListener, true],
      [document, "mouseup", this.onUp, true],
      [document, "keyup", this.onKeyUp as EventListener, true],
      [document, "keydown", this.onKey as EventListener, true],
      [document, "selectionchange", this.onSelectionChange, false],
      [window, "scroll", this.onScroll, { passive: true, capture: true }],
      [window, "wheel", this.onWheel as EventListener, { passive: true }],
    ];
    // A single-page site moving to another page (pushState) changes the current entry without a load.
    const nav = (window as unknown as { navigation?: EventTarget }).navigation;
    if (nav) pairs.push([nav, "currententrychange", this.onNav, false]);
    for (const [target, type, fn, opts] of pairs) {
      if (on) target.addEventListener(type, fn, opts);
      else target.removeEventListener(type, fn, opts);
    }
  }

  private onOver = (e: Event) => {
    if (this.ui.owns(e)) return;
    const t = (e.target as Element | null)?.closest?.("gloss-term") as HTMLElement | null;
    // While the reader drags over a passage, or the lens is up for one, words keep quiet: their card would cover it.
    if (!t || (e as MouseEvent).buttons || this.ui.lensOpen) return;
    clearTimeout(this.termTimer);
    this.termTimer = window.setTimeout(() => this.openTerm(t), 140);
  };

  private onOut = (e: Event) => {
    const t = (e.target as Element | null)?.closest?.("gloss-term");
    if (!t) return;
    clearTimeout(this.termTimer);
    this.termTimer = window.setTimeout(() => {
      if (!this.keepTerm) this.closeTerm();
    }, 180);
  };

  private onClick = (e: MouseEvent) => {
    if (!e.isTrusted || this.ui.owns(e)) return;
    const t = (e.target as Element | null)?.closest?.("gloss-term") as HTMLElement | null;
    if (getSelection()?.isCollapsed === false) return;
    // A hard word inside a link still follows the link; elsewhere a click opens its card (touch screens).
    if (t && !t.closest("a")) this.openTerm(t);
  };

  private openTerm(t: HTMLElement) {
    const term = this.primerData?.terms[Number(t.dataset.t)];
    if (!term || !t.isConnected) return;
    this.termAt?.removeAttribute("data-on");
    this.termAt = t;
    t.setAttribute("data-on", "");
    this.ui.showTerm(
      term,
      t.getBoundingClientRect(),
      this.level,
      () => {
        const rect = t.getBoundingClientRect();
        this.closeTerm();
        this.ask("define", t.textContent ?? term.term, rect, t);
      },
      (on) => {
        this.keepTerm = on;
        if (!on) this.termTimer = window.setTimeout(() => this.closeTerm(), 180);
        else clearTimeout(this.termTimer);
      }
    );
  }

  private closeTerm() {
    this.keepTerm = false;
    this.termAt?.removeAttribute("data-on");
    this.termAt = null;
    this.ui.hideTerm();
  }

  private onUp = (e: Event) => {
    if (!e.isTrusted || this.ui.owns(e)) return;
    setTimeout(() => this.checkSelection(), 0);
  };

  private onKeyUp = (e: KeyboardEvent) => {
    if (e.isTrusted && e.shiftKey && !this.ui.owns(e)) this.checkSelection();
  };

  private onSelectionChange = () => {
    const s = getSelection();
    if (s && !s.isCollapsed) {
      // Selecting puts a word's card away, and one about to open: the lens takes its place.
      clearTimeout(this.termTimer);
      if (this.termAt) this.closeTerm();
    } else if (this.ui.lensOpen) this.ui.hideLens();
  };

  private onScroll = (e: Event) => {
    if (this.ui.owns(e)) return;
    if (this.termAt) this.closeTerm();
    if (this.ui.lensOpen) this.checkSelection();

    // The reader moved: what is now on screen is asked for first, once a frame at most.
    if (this.level !== "original" && this.queue.length && !this.pumpFrame)
      this.pumpFrame = requestAnimationFrame(() => {
        this.pumpFrame = 0;
        this.pump();
      });
  };

  /**
   * Over the article, the panel tucks into its pill once the reader scrolls on
   * from it. Counted from the wheel and the keys, not from scroll events: a
   * rewrite above the screen moves the page too.
   */
  private onWheel = (e: WheelEvent) => {
    if (this.ui.owns(e)) return;
    this.read(Math.abs(e.deltaY));
  };

  private read(px: number) {
    if (!this.overlaps || this.keepOpen || this.ui.isCollapsed) return;
    this.scrolled += px;
    if (this.scrolled > 360) this.ui.setCollapsed(true);
  }

  private onKey = (e: KeyboardEvent) => {
    if (!e.isTrusted) return;
    if (!this.ui.owns(e) && /^(PageDown|PageUp|ArrowDown|ArrowUp| |Space)$/.test(e.key) && !(e.target as Element | null)?.closest?.("input, textarea, [contenteditable]")) this.read(e.key.startsWith("Page") || e.key === " " ? 600 : 120);
    if (e.key !== "Escape" || this.ui.owns(e)) return;
    if (this.ui.answerOpen) this.closeAnswer();
    else if (this.ui.lensOpen) this.ui.hideLens();
    else if (this.termAt) this.closeTerm();
  };

  private selection(): { text: string; rect: DOMRect; node: Node } | null {
    const s = getSelection();
    if (!s || s.isCollapsed || !s.rangeCount) return null;
    const text = s.toString().replace(/\s+/g, " ").trim();
    if (text.length < 2 || text.length > 4000) return null;
    const node = s.anchorNode;
    const el = node instanceof Element ? node : node?.parentElement;
    if (!node || !el || el.closest("input, textarea, [contenteditable=''], [contenteditable='true']")) return null;
    const rect = s.getRangeAt(0).getBoundingClientRect();
    if (!rect.width && !rect.height) return null;
    return { text, rect, node };
  }

  private checkSelection() {
    const sel = this.selection();
    if (!sel) return this.ui.hideLens();
    this.ui.showLens(sel.rect, {
      explain: () => this.ask("explain", sel.text, sel.rect, sel.node),
      simplify: () => this.ask("simplify", sel.text, sel.rect, sel.node),
      ask: () => this.ask("ask", sel.text, sel.rect, sel.node),
    });
  }

  /* ---------------- answers ---------------- */

  /** The paragraph a node sits in, and which version of it the reader saw. */
  private partOf(node: Node | null): { n?: number; view?: Simpler } {
    if (!node || !this.found) return {};
    for (const p of this.found.parts) {
      const v = this.views.get(p.k);
      const inShell = v?.shell?.contains(node);
      if (!inShell && !p.el.contains(node)) continue;
      const n = p.k.startsWith("¶") ? Number(p.k.slice(1)) : undefined;
      return { n, view: inShell && v && v.shown !== "original" ? (v.shown as Simpler) : undefined };
    }
    return {};
  }

  private paras(at?: number) {
    const parts = this.found?.parts.filter((p) => p.k.startsWith("¶")) ?? [];
    let paras = parts.map((p) => ({ n: Number(p.k.slice(1)), text: p.text }));
    const total = paras.reduce((a, p) => a + p.text.length, 0);
    let partial = false;
    if (total > 300_000) {
      const c = Math.max(0, paras.findIndex((p) => p.n === (at ?? 1)));
      let lo = c;
      let hi = c;
      let used = paras[c]?.text.length ?? 0;
      while ((lo > 0 || hi < paras.length - 1) && used < 300_000) {
        if (hi < paras.length - 1) used += paras[++hi].text.length;
        if (lo > 0) used += paras[--lo].text.length;
      }
      paras = paras.slice(lo, hi + 1);
      partial = true;
    }
    return { paras, partial };
  }

  /** Explain, put plainly, define or answer a question about the selected words. */
  private ask(action: "explain" | "simplify" | "define" | "ask", quote: string, rect: DOMRect | null, node: Node | null) {
    this.ui.hideLens();
    this.answerStop?.();
    if (!this.found) this.find();
    if (!this.style) {
      this.theme = pageTheme(node instanceof Element ? node : node?.parentElement ?? document.body);
      this.injectStyle();
    }
    this.ui.mount(this.theme);
    if (!this.active) this.listen(true);
    const where = this.partOf(node);
    const thread: Record<string, unknown> = { action, quote, from: where.n, to: where.n, ...(where.view ? { view: where.view } : {}) };
    this.answerCtx = { thread, history: [] };
    const titles = { explain: "Explained", simplify: "In plain words", define: "What it means here", ask: "Ask about it" };
    this.answerView = { title: titles[action], quote, turns: [] };
    if (action === "ask") {
      this.ui.showAnswer(rect, this.answerView, this.answerHandlers(), true);
      return;
    }
    this.answerView.turns.push({ text: "", streaming: true });
    this.ui.showAnswer(rect, this.answerView, this.answerHandlers());
    this.stream(where.n);
  }

  private answerHandlers() {
    return {
      close: () => this.closeAnswer(),
      cite: (n: number) => {
        const p = this.found?.parts.find((x) => x.k === `¶${n}`);
        if (p) this.flash(this.elOf(p));
      },
      follow: (q: string) => {
        const ctx = this.answerCtx;
        const view = this.answerView;
        if (!ctx || !view) return;
        const prev = view.turns.filter((t) => !t.error && t.text);
        if (!prev.length) {
          // The first question about the selection is the thread itself.
          ctx.thread = { ...ctx.thread, action: "ask", question: q };
          ctx.history = [];
        } else {
          ctx.history = [];
          view.turns.forEach((t, i) => {
            if (t.error || !t.text) return;
            if (i > 0 && t.question) ctx.history.push({ role: "user", content: t.question });
            ctx.history.push({ role: "assistant", content: t.text });
          });
          ctx.history.push({ role: "user", content: q });
        }
        view.turns.push({ question: q, text: "", streaming: true });
        this.ui.updateAnswer(view, this.answerHandlers().cite);
        this.stream((ctx.thread.from as number | undefined) ?? undefined);
      },
    };
  }

  private stream(at?: number) {
    const ctx = this.answerCtx;
    const view = this.answerView;
    if (!ctx || !view) return;
    const turn = view.turns[view.turns.length - 1];
    const { paras, partial } = this.found ? this.paras(at) : { paras: [], partial: false };
    // Without an article (a selection on a page with none), the words around the selection stand in.
    const doc = paras.length ? { title: this.found!.title, author: this.found!.author, paras, partial } : { title: document.title || location.hostname, paras: [{ n: 1, text: String(ctx.thread.quote ?? "") }] };
    let ok = false;
    let status = 0;
    let raw = "";
    let frame = 0;
    const paint = () => {
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (this.answerView === view) this.ui.updateAnswer(view, this.answerHandlers().cite);
      });
    };
    const read = eventReader<StreamEvent>((ev) => {
      if (ev.type === "content") turn.text += ev.text;
      else if (ev.type === "reset") turn.text = "";
      else if (ev.type === "sources") turn.sources = ev.sources as Source[];
      else if (ev.type === "error") turn.error = problem(0, { error: ev.text, code: ev.code, reason: ev.reason });
      paint();
    });
    const action = String(ctx.thread.action);
    const stop = post(
      "/api/ask",
      { doc, thread: ctx.thread, history: ctx.history, search: action === "ask" ? undefined : false },
      {
        head: (s, o) => ((status = s), (ok = o)),
        chunk: (t) => (ok ? read(t) : (raw += t)),
        end: () => {
          turn.streaming = false;
          if (!ok) {
            let j: unknown = null;
            try {
              j = JSON.parse(raw);
            } catch {}
            turn.error = problem(status, j);
          }
          paint();
        },
        fail: (text) => {
          turn.streaming = false;
          turn.error = { text, needKey: false, signIn: false };
          paint();
        },
      }
    );
    this.answerStop = stop;
  }

  private closeAnswer() {
    this.answerStop?.();
    this.answerStop = null;
    this.answerView = null;
    this.answerCtx = null;
    this.ui.hideAnswer();
    if (!this.active) {
      this.listen(false);
      this.ui.unmount();
      // An answer opened without the panel leaves nothing behind either.
      if (this.found?.runs?.length) {
        unwrapRuns(this.found);
        this.found = null;
      }
      this.style?.remove();
      this.style = null;
    }
  }

  /** From the right-click menu or the shortcut: explain what is selected, or say how. */
  async explain(text?: string) {
    const sel = this.selection();
    const quote = (sel?.text ?? text ?? "").trim();
    if (!quote) {
      // Nothing selected: the panel says what Gloss can do here.
      if (!this.active) await this.toggle();
      return;
    }
    if (!this.active) {
      if (this.opening) return;
      this.opening = true;
      try {
        if (!(await this.allowed(sel?.node.parentElement ?? null))) return;
      } finally {
        this.opening = false;
      }
    }
    this.ask("explain", quote, sel?.rect ?? null, sel?.node ?? null);
  }

  /* ---------------- remembered between visits ---------------- */

  private async loadCache() {
    if (!this.found || this.cacheKey) return;
    this.cacheKey = location.pathname + location.search;
    this.cacheSig = hash(this.found.parts.map((p) => p.text).join("\n"));
    const got = await send<Kept>({ type: "pageGet", path: this.cacheKey });
    if (got?.sig !== this.cacheSig) return;
    this.texts = { plain: got.plain ?? {}, five: got.five ?? {} };
    if (got.primer) {
      this.primerData = got.primer;
      this.primer = { status: "ready", ...got.primer };
    }
  }

  private saveSoon() {
    if (!this.cacheKey) return;
    clearTimeout(this.saveTimer);
    const path = this.cacheKey;
    this.saveTimer = window.setTimeout(() => {
      void send({ type: "pagePut", path, kept: { sig: this.cacheSig, primer: this.primerData ?? undefined, plain: this.texts.plain, five: this.texts.five, t: Date.now() } });
    }, 800);
  }
}

/** Asks the service worker. Null when there is no answer, or no worker any more (Gloss was updated under this page). */
async function send<T>(msg: ToBackground): Promise<T | null> {
  try {
    return ((await chrome.runtime.sendMessage(msg)) as T | null) ?? null;
  } catch {
    return null;
  }
}

/** Said by a new copy as it starts, so one left over from before an update puts the page back and steps aside. */
const TAKEOVER = "gloss-extension-takeover";

declare global {
  interface Window {
    __glossExtension?: Gloss;
  }
}

if (!window.__glossExtension) {
  document.dispatchEvent(new Event(TAKEOVER));
  const gloss = new Gloss();
  window.__glossExtension = gloss;
  document.addEventListener(TAKEOVER, function left() {
    // The page could say this too: only a copy that really is cut off listens.
    if (!gone()) return;
    document.removeEventListener(TAKEOVER, left);
    gloss.leave();
  });
  chrome.runtime.onMessage.addListener((msg: ToContent, _sender, reply) => {
    if (msg.type === "ping") reply(true);
    else if (msg.type === "toggle") void gloss.toggle(msg.shortcut);
    else if (msg.type === "explain") void gloss.explain(msg.text);
    else if (msg.type === "key") gloss.keyChanged(msg.added);
    return false;
  });
}
