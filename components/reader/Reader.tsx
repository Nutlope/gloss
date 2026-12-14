"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, X } from "lucide-react";
import { blockEl, selectBlock, spanIn } from "@/lib/anchor";
import { displayArticle, inlineMd, isHeading, readingMinutes, titleClass, type Article, type Run } from "@/lib/article";
import { ARTICLE_QUESTIONS } from "@/lib/actions";
import { SAMPLE_QUESTIONS } from "@/lib/sample-meta";
import { fetchBrief, LOW_FREE, openKeyMenu, readApiKey, resumeAfterKey } from "@/lib/ask";
import { useAuth } from "@clerk/nextjs";
import { BRAND } from "@/lib/brand";
import { indexArticle } from "@/lib/doc";
import { fetchText } from "@/lib/sync";
import { loadDoc, useGlosses, useHighlights, useStore, type Anchor } from "@/lib/store";
import { applySettings } from "@/lib/settings";
import { GlossWordmark } from "@/components/brand/Gloss";
import { Block, type Mark } from "./Block";
import { Brief } from "./Brief";
import { CarefulRead } from "./CarefulRead";
import { Composer, type ComposerHandle } from "./Composer";
import { ReaderContext, useMedia, useReader, type ReaderApi } from "./context";
import { GlossCard } from "./GlossCard";
import { Lens, type OpenHighlight } from "./Lens";
import { ListenBar } from "./Listen";
import { SignInNudge } from "@/components/account/SignInNudge";
import { Margin } from "./Margin";
import { Notebook } from "./Notebook";
import { Peek, Shortcuts, Toast } from "./Overlays";
import { Rail } from "./Rail";
import { TopBar } from "./TopBar";
import { ExtensionLine, PrimerCard, TermCard, type TermAt } from "./Simple";
import { Lightbox } from "./Lightbox";
import { Dock } from "@/components/ui/Dock";
import { useFigures } from "./figures";
import { findTerms, type Simpler } from "@/lib/simple";
import { loadSimple, nudge, partsOf, pause, resume, retryLevel, retryPrimer, setLevel, setWords, stepLevel, useSimple, useSimpleEntry, useTerms } from "@/lib/simplify";

export function Reader({ id, initial }: { id: string; initial: Article | null }) {
  const [article, setArticle] = useState<Article | null>(initial);
  const [missing, setMissing] = useState(false);
  const hydrate = useStore((s) => s.hydrate);
  // A text renamed on the shelf keeps its new name here too.
  const renamed = useStore((s) => s.library.find((x) => x.id === id)?.title);
  const shown = useMemo(() => (article ? displayArticle(renamed && renamed !== article.title ? { ...article, title: renamed } : article) : null), [article, renamed]);

  useEffect(() => {
    hydrate();
    applySettings(useStore.getState().settings);
    if (!initial) {
      // Not on this device: it may be in the reader's account, fetched now that it is opened.
      void loadDoc(id)
        .then((a) => a ?? fetchText(id))
        .then((a) => (a ? setArticle(a) : setMissing(true)));
    }
  }, [hydrate, id, initial]);

  // The text was read again (more carefully, or a page in the background): show the new reading in
  // place. Scroll anchoring alone did not hold when a page above the reader was swapped, so the
  // first block on screen that survives the swap is kept exactly where it was.
  const keep = useRef<{ id: string; top: number } | null>(null);
  useEffect(() => {
    const replaced = (e: Event) => {
      const next = (e as CustomEvent<Article>).detail;
      if (next?.id !== id) return;
      const survives = new Set(next.blocks.map((b) => b.id));
      const el = Array.from(document.querySelectorAll<HTMLElement>(".prose-read [data-block]")).find(
        (x) => x.getBoundingClientRect().bottom > 0 && survives.has(x.dataset.block ?? "")
      );
      keep.current = el ? { id: el.dataset.block!, top: el.getBoundingClientRect().top } : null;
      setArticle(next);
    };
    window.addEventListener("gloss:text-replaced", replaced);
    return () => window.removeEventListener("gloss:text-replaced", replaced);
  }, [id]);
  useLayoutEffect(() => {
    const k = keep.current;
    keep.current = null;
    if (!k) return;
    const el = document.querySelector<HTMLElement>(`.prose-read [data-block="${CSS.escape(k.id)}"]`);
    if (el) window.scrollBy({ top: el.getBoundingClientRect().top - k.top, behavior: "instant" });
  }, [article]);

  if (missing)
    return (
      <main className="grid min-h-dvh place-items-center px-6 text-center">
        <div className="max-w-[30rem]">
          <span className="inline-flex justify-center">
            <GlossWordmark />
          </span>
          <p className="mt-6 font-serif text-[26px] text-ink">This text is not on this device.</p>
          <p className="mt-2 text-[14px] text-ink-3">Imported texts live in the browser that imported them, or in your account when you are signed in.</p>
          <Link href="/library" className="mt-6 inline-flex h-10 items-center rounded-full bg-ink px-5 text-[14px] font-medium text-bg">
            Back to the library
          </Link>
        </div>
      </main>
    );
  if (!shown)
    return (
      <main aria-busy className="mx-auto max-w-[44rem] px-6 pt-[calc(var(--topbar-h)+64px)]" style={{ animation: "fade 0.4s 0.15s var(--ease-out) both" }}>
        <div className="shimmer h-12 w-[78%] rounded-[10px]" />
        <div className="shimmer mt-4 h-12 w-[46%] rounded-[10px]" />
        <div className="shimmer mt-8 h-4 w-[60%]" />
        <div className="mt-14 space-y-3">
          {[96, 92, 98, 88, 94, 60].map((w, i) => (
            <div key={i} className="shimmer h-4" style={{ width: `${w}%`, animationDelay: `${i * 0.06}s` }} />
          ))}
        </div>
      </main>
    );
  return <ReaderInner article={shown} />;
}

const GUTTER_WIDE = 64;
const GUTTER_MID = 52;

function ReaderInner({ article }: { article: Article }) {
  const ix = useMemo(() => indexArticle(article), [article]);
  const articleId = article.id;
  const [articleEl, setArticleEl] = useState<HTMLDivElement | null>(null);
  const composerRef = useRef<ComposerHandle>(null);
  const [peek, setPeekState] = useState<{ n: number; rect: DOMRect } | null>(null);
  const peekTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [pastTitle, setPastTitle] = useState(false);
  const [openHl, setOpenHl] = useState<OpenHighlight | null>(null);
  const [toast, setToast] = useState<null | { kind: "resume"; n: number } | { kind: "hint" } | { kind: "extension" } | { kind: "low" }>(null);

  const glosses = useGlosses(articleId);
  const highlights = useHighlights(articleId);
  const activeGloss = useStore((s) => s.activeGloss);
  const hoverGloss = useStore((s) => s.hoverGloss);
  const activeHighlight = useStore((s) => s.activeHighlight);
  const enteringGloss = useStore((s) => s.enteringGloss);
  const enteringHighlight = useStore((s) => s.enteringHighlight);
  const pending = useStore((s) => s.pending);
  const cursor = useStore((s) => s.cursor);
  const focusMode = useStore((s) => s.focusMode);
  const notebookOpen = useStore((s) => s.notebookOpen);
  const showNumbers = useStore((s) => s.settings.numbers);
  const showRail = useStore((s) => s.settings.rail);
  const hydrated = useStore((s) => s.hydrated);
  const setUI = useStore((s) => s.setUI);
  const setProgress = useStore((s) => s.setProgress);

  const wide = useMedia("(min-width: 1080px)", true);
  const withRail = useMedia("(min-width: 1260px)", true);

  /* ---------------- explained simply ---------------- */

  // Read from this device before the first paint, so a text left in plain English opens that way.
  useLayoutEffect(() => void loadSimple(articleId), [articleId]);
  const simple = useSimpleEntry(articleId);
  const words = useSimple((s) => s.words);
  const terms = useTerms(articleId);
  const level = simple.level;
  const showPrimer = level !== "original" || simple.primer !== undefined;

  /** What each block shows when the text is read simply: its rewritten words, or a plain line over code. */
  const shown = useMemo(() => {
    const out = new Map<string, { runs?: Run[]; caption?: string; rewriting?: boolean; text?: string }>();
    if (level === "original") return out;
    const { keyOf } = partsOf(ix);
    const texts = simple.text[level];
    for (const b of article.blocks) {
      const k = keyOf.get(b.id);
      if (!k) continue;
      const t = texts[k];
      if (!t) {
        // An error at another level says nothing about this one.
        if (simple.error?.level !== level) out.set(b.id, { rewriting: true });
        continue;
      }
      if (b.type === "pre") out.set(b.id, { caption: t });
      else {
        const runs = inlineMd(t);
        out.set(b.id, { runs, text: runs.map((r) => r.text).join("") });
      }
    }
    return out;
  }, [level, simple.text, simple.error, ix, article.blocks]);

  /** The text each block shows, and the level it shows it at: what a selection is measured against. */
  const viewRef = useRef({ texts: ix.texts, shownAs: (_: string): Simpler | undefined => undefined });
  viewRef.current = {
    texts: shown.size ? new Map([...ix.texts].map(([id, t]) => [id, shown.get(id)?.text ?? t])) : ix.texts,
    shownAs: (id: string) => (level !== "original" && shown.get(id)?.text !== undefined ? level : undefined),
  };

  // Reset per-article UI when the article changes.
  useEffect(() => {
    setUI({ activeGloss: null, hoverGloss: null, activeHighlight: null, pending: null, cursor: null, notebookOpen: false });
  }, [articleId, setUI]);

  const currentRef = useRef<string | null>(null);

  /* ---------------- navigation ---------------- */

  const jumpToBlock = useCallback((blockId: string, opts?: { flash?: boolean }) => {
    const el = blockEl(blockId);
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.28;
    window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    if (opts?.flash !== false) {
      el.classList.remove("is-flash");
      void el.offsetWidth;
      el.classList.add("is-flash");
      setTimeout(() => el.classList.remove("is-flash"), 1900);
    }
  }, []);

  const api = useMemo<ReaderApi>(
    () => ({
      ix,
      jumpToBlock,
      jumpTo: (n, opts) => {
        const id = ix.byNumber.get(n);
        if (id) jumpToBlock(id, opts);
      },
      peek: (n, rect) => {
        if (peekTimer.current) clearTimeout(peekTimer.current);
        if (n === null || !rect) {
          setPeekState(null);
          return;
        }
        peekTimer.current = setTimeout(() => setPeekState({ n, rect }), 220);
      },
      view: () => viewRef.current,
      focus: () => currentRef.current,
    }),
    [ix, jumpToBlock]
  );

  /* ---------------- marks per block ---------------- */

  const firstPara = useMemo(() => article.blocks.find((b) => b.type === "p" && (ix.texts.get(b.id)?.length ?? 0) >= 180)?.id, [article.blocks, ix]);
  const marksByBlock = useMemo(() => {
    const map = new Map<string, Mark[]>();
    const add = (blockId: string, m: Mark) => {
      const list = map.get(blockId) ?? [];
      list.push(m);
      map.set(blockId, list);
    };
    // An anchor counts the words of the version it was made on, so it is marked only where that version shows.
    const version = (blockId: string) => (shown.get(blockId)?.text !== undefined ? level : undefined);
    const textOf = (blockId: string) => shown.get(blockId)?.text ?? ix.texts.get(blockId) ?? "";
    // A rewrite can come back worded differently (on another device, or after this one let it go):
    // an anchor made on one is found again by its words, and left out when they are gone.
    const fit = (a: Anchor): Anchor | null => {
      if (!a.view) return a;
      const si = ix.order.get(a.start.b);
      const ei = ix.order.get(a.end.b);
      if (si === undefined || ei === undefined) return null;
      const parts: string[] = [];
      for (let i = si; i <= ei; i++) {
        const t = textOf(article.blocks[i].id);
        parts.push(t.slice(i === si ? a.start.o : 0, i === ei ? a.end.o : t.length));
      }
      const quote = a.quote.trim();
      if (parts.join("\n\n").trim() === quote) return a;
      if (a.start.b !== a.end.b || !quote) return null;
      // The copy nearest where it was, when the words come up more than once.
      const t = textOf(a.start.b);
      let at = -1;
      for (let i = t.indexOf(quote); i >= 0; i = t.indexOf(quote, i + 1)) if (at < 0 || Math.abs(i - a.start.o) < Math.abs(at - a.start.o)) at = i;
      return at < 0 ? null : { ...a, start: { b: a.start.b, o: at }, end: { b: a.end.b, o: at + quote.length } };
    };
    const place = (anchor: Anchor, kind: Mark["kind"], id: string, color?: string, note?: boolean) => {
      const a = fit(anchor);
      if (!a) return;
      const si = ix.order.get(a.start.b) ?? 0;
      const ei = ix.order.get(a.end.b) ?? si;
      for (let i = si; i <= ei; i++) {
        const b = article.blocks[i];
        if (version(b.id) !== a.view) continue;
        const span = spanIn(a, b.id, textOf(b.id).length, ix.order);
        if (span) add(b.id, { from: span[0], to: span[1], kind, id, color, ...(note && b.id === a.end.b ? { note } : {}) });
      }
    };
    for (const h of highlights) place(h.anchor, "hl", h.id, h.color, Boolean(h.note));
    for (const g of glosses) if (g.anchor) place(g.anchor, "gloss", g.id);
    if (pending) place(pending, "pending", "pending");
    // Hard words: each one underlined where it first appears in a section, never in code.
    if (words && terms.length) {
      let seen = new Set<number>();
      for (const b of article.blocks) {
        if (isHeading(b)) {
          seen = new Set();
          continue;
        }
        if (b.type === "pre" || b.type === "table" || (b.type === "figure" && !b.runs.length)) continue;
        // The drop cap sets the first letter apart: a word starting there would be underlined without it.
        for (const hit of findTerms(textOf(b.id), terms, seen, b.id === firstPara ? 1 : 0)) {
          seen.add(hit.i);
          add(b.id, { from: hit.from, to: hit.to, kind: "term", id: `t${hit.i}` });
        }
      }
    }
    for (const list of map.values()) list.sort((x, y) => x.from - y.from);
    return map;
  }, [glosses, highlights, pending, ix, article.blocks, shown, level, words, terms, firstPara]);

  const notes = useMemo(() => highlights.filter((h) => h.note), [highlights]);
  const openNote = useCallback((h: { id: string; anchor: Anchor }) => setOpenHl({ id: h.id, anchor: h.anchor, at: Date.now(), note: true }), []);
  const atBlocks = useMemo(() => new Set(glosses.filter((g) => !g.anchor && g.at).map((g) => g.at!)), [glosses]);
  // The drop cap goes on the first real paragraph, not a one-line caption or credit.

  const onAskBlock = useCallback(
    (blockId: string) => {
      setUI({ cursor: blockId });
      selectBlock(blockId);
    },
    [setUI]
  );

  /* ---------------- reading position ---------------- */

  // Whole-text answers sit beside the first paragraph that starts on screen, so they open in view.
  const askAnchor = useCallback(() => {
    if (articleEl) {
      for (const el of Array.from(articleEl.querySelectorAll<HTMLElement>("[data-block]:not([data-type=h2]):not([data-type=h3])"))) {
        const top = el.getBoundingClientRect().top;
        if (top >= 72 && top < window.innerHeight * 0.7) return el.dataset.block ?? null;
      }
    }
    return currentRef.current;
  }, [articleEl]);

  useEffect(() => {
    if (!articleEl) return;
    let raf = 0;
    let saveT: ReturnType<typeof setTimeout> | null = null;
    const blocks = () => Array.from(articleEl.querySelectorAll<HTMLElement>("[data-block]"));
    const measure = () => {
      raf = 0;
      const line = window.innerHeight * 0.32;
      // Focus mode keeps the whole screen in full ink and lets a paragraph recede once it is
      // read: once its last line has scrolled up into the top fifth of the window.
      const readLine = focusMode ? window.innerHeight * 0.2 : -Infinity;
      const all = blocks();
      let cur: HTMLElement | null = null;
      for (const el of all) {
        const r = el.getBoundingClientRect();
        if (r.top <= line) cur = el;
        // A data attribute rather than a class, so a re-render of the block leaves it alone.
        if (r.bottom < readLine) el.dataset.read = "";
        else delete el.dataset.read;
        if (r.top > window.innerHeight) {
          if (focusMode) continue;
          break;
        }
      }
      const id = (cur ?? all[0])?.dataset.block ?? null;
      setPastTitle(articleEl.getBoundingClientRect().top < 120);
      if (id !== currentRef.current) {
        currentRef.current = id;
        setCurrent(id);
        // A long text is rewritten as it is read: what is now near gets asked for.
        nudge(articleId);
        if (useStore.getState().focusMode && id) setUI({ cursor: id });
      }
      if (saveT) clearTimeout(saveT);
      saveT = setTimeout(() => {
        const id2 = currentRef.current;
        if (!id2) return;
        const atEnd = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 40;
        const pct = window.scrollY < 160 ? 0 : atEnd ? 1 : ((ix.order.get(id2) ?? 0) + 1) / article.blocks.length;
        setProgress(articleId, { block: id2, pct, at: Date.now() });
      }, 800);
    };
    const on = () => {
      if (!raf) raf = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", on, { passive: true });
    window.addEventListener("resize", on);
    return () => {
      window.removeEventListener("scroll", on);
      window.removeEventListener("resize", on);
      if (raf) cancelAnimationFrame(raf);
      if (saveT) clearTimeout(saveT);
    };
  }, [articleEl, articleId, setProgress, setUI, ix, article.blocks.length, focusMode]);

  // Pick up where you left off, once, after hydration.
  const resumed = useRef(false);
  useEffect(() => {
    if (!hydrated || !articleEl || resumed.current) return;
    resumed.current = true;
    // Opened from a link to one highlight (the home page's daily one): go there, not to where you left off.
    const hlId = new URLSearchParams(window.location.search).get("hl");
    const hl = hlId ? (useStore.getState().highlights[articleId] ?? []).find((h) => h.id === hlId) : undefined;
    if (hlId) window.history.replaceState(null, "", window.location.pathname);
    if (hl) {
      requestAnimationFrame(() => {
        jumpToBlock(hl.anchor.start.b, { flash: false });
        setUI({ activeHighlight: hl.id });
      });
      return;
    }
    const p = useStore.getState().progress[articleId];
    const n = p ? ix.numbers.get(p.block) : undefined;
    if (p && n && n > 2 && p.pct < 0.98) {
      requestAnimationFrame(() => {
        const el = blockEl(p.block);
        if (el) window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.28, behavior: "instant" });
        setToast({ kind: "resume", n });
      });
    } else {
      try {
        // Wide screens already carry the hint in the empty margin.
        if (!localStorage.getItem("gloss:hinted") && !window.matchMedia("(min-width: 1080px)").matches)
          setTimeout(() => setToast((t) => t ?? { kind: "hint" }), 1400);
      } catch {}
    }
  }, [hydrated, articleEl, articleId, ix, jumpToBlock, setUI]);

  // A text last read simply picks up where its rewriting left off; /read/x?simple=five opens it that way.
  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get("simple");
    let frame = 0;
    if (q === "plain" || q === "five") {
      // The address keeps the level until it is applied, so leaving before that loses nothing.
      frame = requestAnimationFrame(() => {
        window.history.replaceState(null, "", window.location.pathname);
        setLevel(ix, q, () => currentRef.current);
        // Already at that level when it was last read: carry on with what is left of it.
        resume(ix, () => currentRef.current);
      });
    } else resume(ix, () => currentRef.current);
    return () => {
      cancelAnimationFrame(frame);
      pause(ix.article.id);
    };
  }, [ix]);

  /* ---------------- hard words on hover ---------------- */

  const [termAt, setTermAt] = useState<TermAt | null>(null);
  const termTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const holdTerm = useCallback(() => termTimer.current && clearTimeout(termTimer.current), []);
  const leaveTerm = useCallback(() => {
    if (termTimer.current) clearTimeout(termTimer.current);
    termTimer.current = setTimeout(() => setTermAt(null), 160);
  }, []);
  const jumpToTerm = useCallback(
    (i: number) => {
      const el = articleEl?.querySelector<HTMLElement>(`[data-t="${i}"]`);
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY - window.innerHeight * 0.32;
      window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
      el.classList.remove("is-found");
      void el.offsetWidth;
      el.classList.add("is-found");
      setTimeout(() => el.classList.remove("is-found"), 1800);
      // Once the page has come to rest, the word's meaning opens beside it: on a phone there is no hover to show it.
      let shown = false;
      const show = () => {
        if (shown) return;
        shown = true;
        holdTerm();
        setTermAt({ i, el });
      };
      if (Math.abs(window.scrollY - Math.max(0, top)) < 4) show();
      else {
        window.addEventListener("scrollend", show, { once: true });
        setTimeout(() => {
          window.removeEventListener("scrollend", show);
          show();
        }, 900);
      }
    },
    [articleEl, holdTerm]
  );

  // Selecting puts an open card away, and one about to open: the lens takes its place.
  useEffect(() => {
    const onSelect = () => {
      if (window.getSelection()?.isCollapsed !== false) return;
      holdTerm();
      setTermAt(null);
    };
    document.addEventListener("selectionchange", onSelect);
    return () => document.removeEventListener("selectionchange", onSelect);
  }, [holdTerm]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.kind === "resume" ? 6000 : 9000);
    return () => clearTimeout(t);
  }, [toast]);

  // The first time someone reads a text more simply here, on a computer without the extension: it does this on any website.
  useEffect(() => {
    if (level === "original") return;
    try {
      if (localStorage.getItem("gloss:extension-tip") || document.documentElement.dataset.glossExtension) return;
      if (!matchMedia("(hover: hover) and (min-width: 768px)").matches) return;
    } catch {
      return;
    }
    const t = setTimeout(() => {
      // Not while something went wrong, such as the free reading running out.
      if (useSimple.getState().by[ix.article.id]?.error) return;
      setToast((now) => now ?? { kind: "extension" });
      try {
        localStorage.setItem("gloss:extension-tip", "1");
      } catch {}
    }, 6000);
    return () => clearTimeout(t);
  }, [level, ix]);

  // A key saved in the key menu, or signing in (which doubles the free reading): what stopped for want of one starts again.
  const resumeStopped = useCallback(() => {
    setToast((t) => (t?.kind === "low" ? null : t));
    resumeAfterKey(ix);
    const e = useSimple.getState().by[ix.article.id];
    if (e?.primer?.status === "error" && e.primer.needKey) retryPrimer(ix);
    if (e?.error?.needKey) retryLevel(ix, () => currentRef.current);
  }, [ix]);
  useEffect(() => {
    window.addEventListener("gloss:key-saved", resumeStopped);
    return () => window.removeEventListener("gloss:key-saved", resumeStopped);
  }, [resumeStopped]);
  const { isSignedIn } = useAuth();
  const wasSignedIn = useRef(isSignedIn);
  useEffect(() => {
    if (wasSignedIn.current === false && isSignedIn) resumeStopped();
    wasSignedIn.current = isSignedIn;
  }, [isSignedIn, resumeStopped]);

  // Once a day, when the free reading on the shared key is nearly spent: before it runs out, not after.
  useEffect(() => {
    const onFree = (e: Event) => {
      const left = (e as CustomEvent<number>).detail;
      if (!(left > 0 && left <= LOW_FREE) || readApiKey()) return;
      const day = new Date().toISOString().slice(0, 10);
      try {
        if (localStorage.getItem("gloss:low-note") === day) return;
        localStorage.setItem("gloss:low-note", day);
      } catch {}
      setToast((now) => now ?? { kind: "low" });
    };
    window.addEventListener("gloss:free", onFree);
    return () => window.removeEventListener("gloss:free", onFree);
  }, []);

  const dismissHint = () => {
    try {
      localStorage.setItem("gloss:hinted", "1");
    } catch {}
    setToast(null);
  };

  /* ---------------- pointer: marks in the text ---------------- */

  const onTextClick = (e: React.MouseEvent) => {
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    const t = e.target as HTMLElement;
    const term = t.closest<HTMLElement>("[data-t]");
    if (term && !t.closest("[data-g], [data-h]")) {
      holdTerm();
      setTermAt({ i: Number(term.dataset.t), el: term });
      return;
    }
    const g = t.closest<HTMLElement>("[data-g]");
    if (g?.dataset.g) {
      const ids = g.dataset.g.split(" ");
      const next = ids.includes(activeGloss ?? "") && ids.length > 1 ? ids[(ids.indexOf(activeGloss!) + 1) % ids.length] : ids[ids.length - 1];
      setUI({ activeGloss: next, activeHighlight: null });
      return;
    }
    const h = t.closest<HTMLElement>("[data-h]");
    if (h?.dataset.h) {
      const id = h.dataset.h.split(" ").pop()!;
      const hl = highlights.find((x) => x.id === id);
      if (hl) setOpenHl({ id, anchor: hl.anchor, at: Date.now() });
    }
  };

  // Off the word before its card opened: it stays shut.
  const offTerm = () => {
    holdTerm();
    if (termAt) leaveTerm();
  };

  const onTextOver = (e: React.MouseEvent) => {
    const t = (e.target as HTMLElement).closest<HTMLElement>("[data-t]");
    // While the reader drags over a passage, or has one selected, the words in it keep quiet: their card would cover the lens.
    if (t && !e.buttons && window.getSelection()?.isCollapsed !== false) {
      holdTerm();
      const i = Number(t.dataset.t);
      if (termAt?.el !== t) termTimer.current = setTimeout(() => setTermAt({ i, el: t }), termAt ? 0 : 140);
    } else offTerm();
    const g = (e.target as HTMLElement).closest<HTMLElement>("[data-g]");
    const id = g?.dataset.g?.split(" ").pop() ?? null;
    if (id !== useStore.getState().hoverGloss) setUI({ hoverGloss: id });
  };

  // Clicking empty paper puts the active gloss down.
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest(".gloss, [data-g], .lens, .pop, header, aside, [role=dialog], .cite, .sheet")) return;
      if (useStore.getState().activeGloss) setUI({ activeGloss: null });
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [setUI]);

  /* ---------------- keyboard ---------------- */

  useEffect(() => {
    const paraIds = article.blocks.filter((b) => ix.numbers.has(b.id)).map((b) => b.id);
    const orderedGlosses = () =>
      [...useStore.getState().glosses[articleId] ?? []].sort((a, b) => {
        const pa = ix.order.get(a.anchor?.start.b ?? a.at ?? "") ?? 0;
        const pb = ix.order.get(b.anchor?.start.b ?? b.at ?? "") ?? 0;
        return pa - pb || (a.anchor?.start.o ?? 0) - (b.anchor?.start.o ?? 0);
      });

    const moveCursor = (dir: 1 | -1) => {
      const st = useStore.getState();
      const from = st.cursor ?? currentRef.current;
      let i = from ? paraIds.indexOf(from) : -1;
      if (i < 0) i = dir === 1 ? -1 : paraIds.length;
      const next = paraIds[Math.max(0, Math.min(paraIds.length - 1, i + dir))];
      setUI({ cursor: next });
      const el = blockEl(next);
      if (el) {
        const r = el.getBoundingClientRect();
        if (r.top < 90 || r.bottom > window.innerHeight - 110) jumpToBlock(next, { flash: false });
      }
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
          e.preventDefault();
          composerRef.current?.focus();
        }
        return;
      }
      const t = e.target as HTMLElement;
      if (t.closest("input, textarea, select, [contenteditable]")) return;
      const sel = window.getSelection();
      const hasSel = sel && !sel.isCollapsed;
      const st = useStore.getState();
      switch (e.key) {
        case "j":
          e.preventDefault();
          moveCursor(1);
          break;
        case "k":
          e.preventDefault();
          moveCursor(-1);
          break;
        case "Enter":
          if (!hasSel && st.cursor) {
            e.preventDefault();
            selectBlock(st.cursor);
          }
          break;
        case "/":
          e.preventDefault();
          composerRef.current?.focus();
          break;
        case "b":
        case "B": {
          const b = st.briefs[articleId];
          if (!b || b.status === "error") fetchBrief(ix);
          else setUI({ briefOpen: !st.briefOpen });
          if (window.scrollY > 400) window.scrollTo({ top: 0, behavior: "smooth" });
          break;
        }
        case "n":
          setUI({ notebookOpen: !st.notebookOpen });
          break;
        case "e":
        case "E":
          stepLevel(ix, e.shiftKey ? -1 : 1, () => currentRef.current);
          break;
        case "w":
        case "W":
          setWords(!useSimple.getState().words);
          break;
        case "f":
          setUI({ focusMode: !st.focusMode, cursor: st.cursor ?? currentRef.current });
          break;
        case "?":
          setUI({ shortcutsOpen: true });
          break;
        case "[":
        case "]": {
          const list = orderedGlosses();
          if (!list.length) break;
          const i = list.findIndex((g) => g.id === st.activeGloss);
          const next = e.key === "]" ? list[i < 0 ? 0 : Math.min(list.length - 1, i + 1)] : list[i < 0 ? list.length - 1 : Math.max(0, i - 1)];
          setUI({ activeGloss: next.id });
          const bid = next.anchor?.start.b ?? next.at;
          if (bid) jumpToBlock(bid, { flash: false });
          break;
        }
        case "Escape":
          if (st.shortcutsOpen) setUI({ shortcutsOpen: false });
          else if (st.activeGloss) setUI({ activeGloss: null });
          else if (st.notebookOpen) setUI({ notebookOpen: false });
          else if (st.focusMode) setUI({ focusMode: false });
          else if (st.cursor) setUI({ cursor: null });
          break;
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [article.blocks, articleId, ix, jumpToBlock, setUI]);

  /* ---------------- layout ---------------- */

  const gutter = withRail ? GUTTER_WIDE : GUTTER_MID;
  // Pictures move beside their passage while the margin is there to hold them.
  const asides = useFigures(articleEl, ix, wide && !focusMode);

  const paraCount = ix.byNumber.size;
  // A short line above the title: where this came from.
  const kicker = article.source ? article.source.split(/,|\(/)[0].trim() : article.origin === "paste" ? "Pasted text" : undefined;

  return (
    <ReaderContext.Provider value={api}>
      <title>{`${article.title}, glossed`}</title>
      <div className={`${focusMode ? "focus-mode" : ""} ${showNumbers ? "" : "hide-nums"} ${notebookOpen ? "nb-open" : ""}`}>
        <TopBar currentN={current ? ix.numbers.get(current) ?? null : null} pastTitle={pastTitle} listenFrom={askAnchor} />

        <main className="reader-main relative z-[1] px-4 pb-10 pt-[calc(var(--topbar-h)+64px)] sm:px-6">
          <div className="reader-grid">
            <div className="rg-rail relative">
              <div className="sticky top-[calc(var(--topbar-h)+28px)] h-[calc(100dvh-var(--topbar-h)-64px)]">{withRail && showRail && <Rail articleEl={articleEl} />}</div>
            </div>
            <div className="rg-numgap" aria-hidden />

            <div className="min-w-0">
              <header className="mb-14">
                <h1 className={`font-serif font-[380] tracking-[-0.022em] text-ink text-balance [font-variation-settings:'opsz'_72] ${titleClass(article.title)}`}>
                  {article.title}
                </h1>
                {article.dek && (
                  <p className="focus-hide mt-5 max-w-[38rem] text-[clamp(1.05rem,1.7vw,1.19rem)] leading-[1.55] text-ink-2 text-pretty">
                    {article.dek}
                  </p>
                )}

                {/* Byline: who and when on one line, how long underneath, the original on the right. */}
                <div className="focus-hide mt-8 flex items-center gap-4 border-t border-rule pt-5">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14.5px] leading-snug text-ink">
                      {article.author ? <span className="font-medium">{article.author}</span> : <span className="font-medium">{kicker ?? "Untitled source"}</span>}
                      {article.author && kicker && !article.author.includes(kicker) && <span className="text-ink-3">{`  \u00b7  ${kicker}`}</span>}
                      {article.published && <span className="text-ink-3">{`  \u00b7  ${article.published}`}</span>}
                    </p>
                    <p className="mt-1 text-[13px] leading-snug text-ink-3">
                      {readingMinutes(ix.words)} min read <span className="text-ink-4">{"\u00b7"}</span> {paraCount} paragraphs
                    </p>
                  </div>
                  {article.sourceUrl && (
                    <a
                      href={article.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-full border border-rule px-3.5 text-[13px] font-medium text-ink-2 transition-[border-color,color,transform] hover:border-rule-strong hover:text-ink active:scale-[0.97]"
                    >
                      Original <ArrowUpRight size={14} strokeWidth={2} />
                    </a>
                  )}
                </div>
                <CarefulRead article={article} />
                {showPrimer && (
                  <div className="focus-hide mt-5">
                    <PrimerCard onTerm={jumpToTerm} />
                  </div>
                )}
                <div className="focus-hide">
                  <Brief />
                </div>
              </header>

              <div ref={setArticleEl} className="prose-read" onClick={onTextClick} onMouseOver={onTextOver} onMouseLeave={() => (offTerm(), setUI({ hoverGloss: null }))}>
                {pictureRuns(article.blocks).map((run) => {
                  const one = (b: (typeof run)[number]) => (
                    <Block
                      key={b.id}
                      block={b}
                      n={ix.numbers.get(b.id)}
                      first={b.id === firstPara}
                      marks={marksByBlock.get(b.id) ?? EMPTY}
                      activeGloss={activeGloss}
                      hoverGloss={hoverGloss}
                      activeHighlight={activeHighlight}
                      fresh={enteringHighlight ?? enteringGloss}
                      cursor={cursor === b.id}
                      hasAt={atBlocks.has(b.id)}
                      onAsk={onAskBlock}
                      runs={shown.get(b.id)?.runs}
                      caption={shown.get(b.id)?.caption}
                      rewriting={shown.get(b.id)?.rewriting}
                      aside={asides.has(b.id)}
                    />
                  );
                  // Pictures that follow one another become one spread: the first large, the rest beside it.
                  return run.length > 1 ? (
                    <div key={`run-${run[0].id}`} className="fig-run" data-count={Math.min(run.length, 5)}>
                      {run.map(one)}
                    </div>
                  ) : (
                    one(run[0])
                  );
                })}
              </div>

              <footer className="focus-hide mt-16 border-t border-rule pt-10 text-[13.5px] leading-relaxed text-ink-3">
                <p aria-hidden className="mb-8 text-center font-serif text-[26px] leading-none text-[var(--rubric)]">
                  ❦
                </p>
                {article.source && <p>From {article.source}.</p>}
                <ExtensionLine className="mt-1" />
                <p className="mt-1">
                  Glosses are powered by DeepSeek V4.1 Flash, served by{" "}
                  <a href={BRAND.togetherUrl} target="_blank" rel="noopener noreferrer" className="text-ink-2 underline decoration-rule-strong underline-offset-4 hover:text-ink">
                    Together AI
                  </a>
                  .
                </p>
                <div className="mt-6 flex flex-wrap gap-2">
                  <button type="button" onClick={() => setUI({ notebookOpen: true })} className="h-9 rounded-full border border-rule px-4 text-[13px] font-medium text-ink-2 hover:border-rule-strong hover:text-ink">
                    Open your notebook
                  </button>
                  <Link href="/" className="inline-flex h-9 items-center rounded-full border border-rule px-4 text-[13px] font-medium text-ink-2 hover:border-rule-strong hover:text-ink">
                    Back to the library
                  </Link>
                </div>
              </footer>

              <Composer ref={composerRef} currentBlock={askAnchor} suggestions={SAMPLE_QUESTIONS[article.id] ?? ARTICLE_QUESTIONS} />
            </div>

            <div className="rg-gutter" aria-hidden />
            <div className="rg-margin min-w-0">
              {wide && (
                <Margin
                  glosses={glosses}
                  notes={notes}
                  articleEl={articleEl}
                  gutter={gutter}
                  onOpenNote={openNote}
                  asides={asides}
                />
              )}
            </div>
          </div>
        </main>

        {focusMode && (
          <p
            role="status"
            className="focus-hint pointer-events-none fixed bottom-[calc(env(safe-area-inset-bottom)+32px)] left-1/2 z-40 whitespace-nowrap rounded-full bg-lens px-4 py-2 text-[13px] text-lens-fg shadow-pop"
          >
            {window.matchMedia("(pointer: coarse)").matches ? "Focus mode. Scroll up for the menu." : "Focus mode. Press F or Esc to leave."}
          </p>
        )}

        <Lens rootEl={articleEl} openHighlight={openHl} />
        <Lightbox rootEl={articleEl} />
        <ListenBar />
        <SignInNudge />
        <Notebook />
        <Peek peek={peek} />
        <TermCard at={termAt} terms={terms} onEnter={holdTerm} onLeave={leaveTerm} />
        <Shortcuts />
        <Dock shortcuts />
        {!wide && <GlossSheet />}

        {toast?.kind === "resume" && (
          <Toast onClose={() => setToast(null)}>
            <span>Picked up where you left off, at ¶{toast.n}.</span>
            <button
              type="button"
              onClick={() => {
                window.scrollTo({ top: 0, behavior: "smooth" });
                setToast(null);
              }}
              className="font-medium underline decoration-lens-mute underline-offset-4"
            >
              Start over
            </button>
          </Toast>
        )}
        {toast?.kind === "low" && (
          <Toast onClose={() => setToast(null)}>
            <span>Today&apos;s free reading is almost used up.</span>
            <button
              type="button"
              onClick={() => {
                setToast(null);
                openKeyMenu();
              }}
              className="font-medium underline decoration-lens-mute underline-offset-4"
            >
              Add your key
            </button>
          </Toast>
        )}
        {toast?.kind === "extension" && (
          <Toast onClose={() => setToast(null)}>
            <span>Gloss for Chrome does this on any website.</span>
            <Link href="/extension" className="font-medium underline decoration-lens-mute underline-offset-4">
              Get the extension
            </Link>
          </Toast>
        )}
        {toast?.kind === "hint" && (
          <Toast onClose={dismissHint}>
            {window.matchMedia("(pointer: coarse)").matches ? (
              <span>Select any passage to ask about it, explain it or highlight it.</span>
            ) : (
              <span>
                Select any passage, then <span className="font-medium">just start typing</span> to ask about it.
              </span>
            )}
          </Toast>
        )}
      </div>
    </ReaderContext.Provider>
  );
}

const EMPTY: Mark[] = [];

/** Blocks in reading order, with pictures that follow one another (no words between them) held together. */
function pictureRuns(blocks: Article["blocks"]): Article["blocks"][] {
  const out: Article["blocks"][] = [];
  const isPic = (b: Article["blocks"][number]) => b.type === "figure" && !b.video && Boolean(b.src);
  for (const b of blocks) {
    const last = out[out.length - 1];
    if (last && isPic(b) && isPic(last[last.length - 1])) last.push(b);
    else out.push([b]);
  }
  return out;
}

/** Under 1080px there is no margin, so the active gloss rises as a sheet. */
function GlossSheet() {
  const { ix } = useReader();
  const glosses = useGlosses(ix.article.id);
  const active = useStore((s) => s.activeGloss);
  const notebookOpen = useStore((s) => s.notebookOpen);
  const setUI = useStore((s) => s.setUI);
  const g = glosses.find((x) => x.id === active);
  if (!g || notebookOpen) return null;
  return (
    <div
      className="sheet scroll-thin fixed inset-x-0 bottom-0 z-[52] mx-auto max-h-[64dvh] max-w-[680px] overflow-y-auto rounded-t-[20px] border border-b-0 border-rule bg-raised pb-[max(12px,env(safe-area-inset-bottom))] shadow-pop"
      style={{ animation: "sheet-up 0.38s var(--ease-out)" }}
    >
      <div className="sticky top-0 z-10 flex items-center justify-center bg-raised/95 pb-1 pt-2.5 backdrop-blur">
        <span className="h-1 w-9 rounded-full bg-rule-strong" aria-hidden />
        <button type="button" aria-label="Close" onClick={() => setUI({ activeGloss: null })} className="absolute right-3 top-2 grid size-8 place-items-center rounded-lg text-ink-3 hover:bg-sunk">
          <X size={16} />
        </button>
      </div>
      <div className="px-3">
        <GlossCard gloss={g} variant="sheet" active hover={false} entering={false} onActivate={() => {}} />
      </div>
    </div>
  );
}

