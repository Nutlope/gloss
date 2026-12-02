"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { findTerms, LEVELS, nextLevel, type Level, type Term } from "@/lib/simple";
import { morph, prefersReduced, type Morphing } from "@/lib/morph";

/**
 * The extension at work, in a browser window that stands in for any
 * technical blog: the same morph and the same three stops as the real thing.
 * Once it is in view it walks the dial by itself, Original to Plain English
 * to Like I'm 5 and back, until the visitor takes over.
 */

const DEMO: { heading: Record<Level, string>; body: Record<Level, string>; terms: Term[] } = {
  heading: {
    original: "Interruptible cleanup in the request allocator",
    plain: "When PHP stops halfway through tidying up",
    five: "When PHP drops everything",
  },
  body: {
    original:
      "When a request exceeds memory_limit mid-allocation, the engine bails out through a fatal error before its cleanup handlers run, leaving dangling pointers in structures that request shutdown later frees a second time.",
    plain:
      "PHP caps how much memory one request may use. If a request hits that cap halfway through a task, PHP stops on the spot with a fatal error, before it can tidy up. Some of its notes still point at memory it is about to give back, so when it cleans up later it frees that memory twice.",
    five: "PHP gets a small box of memory for each visitor. If the box fills up in the middle of a job, PHP drops everything and leaves a mess. Later it tidies the same mess twice, and a sneaky person can use that moment to slip something in.",
  },
  terms: [
    { term: "memory_limit", plain: "A setting that caps how much memory PHP may use for one request.", five: "A rule that each visitor only gets one small box." },
    { term: "fatal error", plain: "An error so serious that the program stops right away.", five: "When the helper has to stop everything at once." },
    { term: "dangling pointers", plain: "References to memory that has already been given back.", five: "A note saying your toy is in a box someone already emptied." },
  ],
};

/** How long each stop holds while the demo plays by itself. */
const HOLD = 3400;

function Marked({ text, onTerm }: { text: string; onTerm: (t: Term | null, el?: HTMLElement) => void }) {
  const hits = findTerms(text, DEMO.terms);
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const h of hits) {
    if (h.from > at) out.push(text.slice(at, h.from));
    const t = DEMO.terms[h.i];
    out.push(
      <span key={h.from} className="m-term" tabIndex={0} onMouseEnter={(e) => onTerm(t, e.currentTarget)} onMouseLeave={() => onTerm(null)} onFocus={(e) => onTerm(t, e.currentTarget)} onBlur={() => onTerm(null)}>
        {text.slice(h.from, h.to)}
      </span>
    );
    at = h.to;
  }
  if (at < text.length) out.push(text.slice(at));
  return <>{out}</>;
}

export function Demo() {
  const [level, setLevelState] = useState<Level>("original");
  const [card, setCard] = useState<{ t: Term; left: number; top: number } | null>(null);
  const touched = useRef(false);
  // Held still while the pointer is over it: nobody wants the words to change under them as they read.
  const held = useRef(false);
  const root = useRef<HTMLDivElement>(null);
  const page = useRef<HTMLDivElement>(null);
  const heads = useRef<HTMLDivElement>(null);
  const bodies = useRef<HTMLDivElement>(null);
  const running = useRef<Morphing[]>([]);
  const dial = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);
  const levelRef = useRef(level);
  levelRef.current = level;

  const setLevel = useCallback((next: Level, byHand = true) => {
    if (byHand) touched.current = true;
    const pairs = [heads.current, bodies.current].map((host) => {
      const live = host?.querySelector<HTMLElement>("[data-live]");
      return host && live ? { host, live, before: live.cloneNode(true) as HTMLElement, h: host.offsetHeight } : null;
    });
    for (const m of running.current) m.cancel();
    setCard(null);
    flushSync(() => setLevelState(next));
    const reduced = prefersReduced();
    const tint = getComputedStyle(document.documentElement).getPropertyValue("--rubric").trim() || "#c1401b";
    running.current = pairs.flatMap((p, i) => (p ? [morph(p.host, p.live, p.before, p.h, { tint: next === "original" ? undefined : tint, reduced, delay: i * 90 })] : []));
  }, []);

  // Walks the dial by itself while it is in view, until the visitor does anything.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let timer = 0;
    const tick = (wait: number) => {
      timer = window.setTimeout(() => {
        if (touched.current) return;
        if (held.current) return tick(700);
        setLevel(nextLevel(levelRef.current), false);
        tick(HOLD);
      }, wait);
    };
    const io = new IntersectionObserver(
      ([e]) => {
        clearTimeout(timer);
        if (e.isIntersecting && !touched.current) tick(levelRef.current === "original" ? 1100 : HOLD);
      },
      { threshold: 0.6 }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      clearTimeout(timer);
    };
  }, [setLevel]);

  // E, as in Gloss: one stop along the dial (Shift+E, one back).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "e" || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.("input, textarea, [contenteditable]")) return;
      setLevel(nextLevel(levelRef.current, e.shiftKey ? -1 : 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [setLevel]);

  useLayoutEffect(() => {
    const el = dial.current?.querySelector<HTMLElement>(`[data-level="${level}"]`);
    if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth });
  }, [level]);

  const onTerm = useCallback((t: Term | null, el?: HTMLElement) => {
    const box = page.current?.getBoundingClientRect();
    if (!t || !el || !box) return setCard(null);
    const r = el.getBoundingClientRect();
    setCard({ t, left: Math.max(12, Math.min(box.width - 272, r.left - box.left + r.width / 2 - 130)), top: r.bottom - box.top + 10 });
  }, []);

  return (
    <div
      ref={root}
      className="ext-window"
      onPointerDown={() => (touched.current = true)}
      onPointerEnter={(e) => e.pointerType === "mouse" && (held.current = true)}
      onPointerLeave={() => (held.current = false)}
    >
      <div className="ext-window-bar" aria-hidden>
        <span className="ext-lights">
          <span />
          <span />
          <span />
        </span>
        <span className="ext-url">engineering.example.com/request-allocator</span>
      </div>
      <div ref={page} className="ext-page">
        {/* The extension's own control, floating over the page it rewrites. */}
        <div ref={dial} role="radiogroup" aria-label="Reading level" className={`dial ext-dial ${level !== "original" ? "is-simple" : ""}`}>
          {thumb && <span aria-hidden className="dial-thumb" style={{ transform: `translateX(${thumb.left}px)`, width: thumb.width }} />}
          {LEVELS.map((l) => (
            <button key={l.key} type="button" role="radio" aria-checked={level === l.key} data-level={l.key} onClick={() => setLevel(l.key)} className="dial-opt" data-tip={l.hint}>
              {l.label}
            </button>
          ))}
        </div>
        <p className="ext-page-kicker" aria-hidden>
          Engineering
        </p>
        <div ref={heads} className={`ext-demo-host ${level !== "original" ? "is-simple" : ""}`}>
          <h3 data-live className="ext-demo-h">
            {DEMO.heading[level]}
          </h3>
        </div>
        <div ref={bodies} className={`ext-demo-host ${level !== "original" ? "is-simple" : ""}`}>
          <p data-live className="ext-demo-p">
            <Marked text={DEMO.body[level]} onTerm={onTerm} />
          </p>
        </div>
        <div className="ext-demo-ghost" aria-hidden>
          <span style={{ width: "94%" }} />
          <span style={{ width: "88%" }} />
          <span style={{ width: "52%" }} />
        </div>
        {card && (
          <div className="pop ext-demo-card" role="tooltip" style={{ left: card.left, top: card.top }}>
            <p className="font-serif text-[17px] leading-tight text-ink">{card.t.term}</p>
            <p className="mt-1.5 text-[13.5px] leading-[1.5] text-ink">{level === "five" && card.t.five ? card.t.five : card.t.plain}</p>
          </div>
        )}
      </div>
    </div>
  );
}
