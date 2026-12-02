"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { findTerms, LEVELS, type Level, type Term } from "@/lib/simple";
import { morph, prefersReduced, type Morphing } from "@/lib/morph";

/**
 * The extension's rewrite, on a page that stands in for any technical blog:
 * the same morph the extension runs, between the same three versions. It
 * plays once by itself when it comes into view, then it's the visitor's.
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
  const last = useRef<Level>("plain");
  const root = useRef<HTMLDivElement>(null);
  const heads = useRef<HTMLDivElement>(null);
  const bodies = useRef<HTMLDivElement>(null);
  const running = useRef<Morphing[]>([]);
  const thumb = useRef<HTMLSpanElement>(null);

  const setLevel = useCallback((next: Level, byHand = true) => {
    if (byHand) touched.current = true;
    if (next !== "original") last.current = next;
    const pairs = [heads.current, bodies.current].map((host) => {
      const live = host?.querySelector<HTMLElement>("[data-live]");
      return host && live ? { host, live, before: live.cloneNode(true) as HTMLElement, h: host.offsetHeight } : null;
    });
    for (const m of running.current) m.cancel();
    flushSync(() => setLevelState(next));
    const reduced = prefersReduced();
    const tint = getComputedStyle(document.documentElement).getPropertyValue("--rubric").trim() || "#c1401b";
    running.current = pairs.flatMap((p, i) => (p ? [morph(p.host, p.live, p.before, p.h, { tint: next === "original" ? undefined : tint, reduced, delay: i * 90 })] : []));
  }, []);

  // Plays once by itself, the first time it is seen.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    let timer = 0;
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting || touched.current) return;
        timer = window.setTimeout(() => !touched.current && setLevel("plain", false), 1100);
        io.disconnect();
      },
      { threshold: 0.6 }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      clearTimeout(timer);
    };
  }, [setLevel]);

  // E, as in the extension: between the rewrite and the author's words.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "e" || e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).closest?.("input, textarea, [contenteditable]")) return;
      setLevel(level === "original" ? last.current : "original");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [level, setLevel]);

  useLayoutEffect(() => {
    const el = root.current?.querySelector<HTMLElement>(`[data-level="${level}"]`);
    if (el && thumb.current) {
      thumb.current.style.width = `${el.offsetWidth}px`;
      thumb.current.style.transform = `translateX(${el.offsetLeft - 3}px)`;
    }
  }, [level]);

  const onTerm = useCallback((t: Term | null, el?: HTMLElement) => {
    const box = root.current?.getBoundingClientRect();
    if (!t || !el || !box) return setCard(null);
    const r = el.getBoundingClientRect();
    setCard({ t, left: Math.max(12, Math.min(box.width - 292, r.left - box.left + r.width / 2 - 140)), top: r.bottom - box.top + 10 });
  }, []);

  return (
    <div ref={root} className="ext-demo">
      <div className="ext-demo-bar">
        <span className="ext-demo-site">engineering blog</span>
        <div role="radiogroup" aria-label="Reading level" className="levels relative grid grid-cols-3 rounded-[11px] bg-sunk p-[3px] text-[12.5px]">
          <span ref={thumb} aria-hidden className="levels-thumb" />
          {LEVELS.map((l) => (
            <button
              key={l.key}
              type="button"
              role="radio"
              aria-checked={level === l.key}
              data-level={l.key}
              data-tip={l.hint}
              onClick={() => setLevel(l.key)}
              className={`relative z-[1] inline-flex h-7 items-center justify-center whitespace-nowrap rounded-[8px] px-2.5 font-medium transition-colors duration-200 ${level === l.key ? "text-ink" : "text-ink-3 hover:text-ink"}`}
            >
              <span className="translate-y-px">{l.short}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="ext-demo-page">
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
          <span style={{ width: "92%" }} />
          <span style={{ width: "86%" }} />
          <span style={{ width: "54%" }} />
        </div>
      </div>
      {card && (
        <div className="pop ext-demo-card" role="tooltip" style={{ left: card.left, top: card.top }}>
          <p className="font-serif text-[17px] leading-tight text-ink">{card.t.term}</p>
          <p className="mt-1.5 text-[13.5px] leading-[1.5] text-ink">{level === "five" && card.t.five ? card.t.five : card.t.plain}</p>
        </div>
      )}
    </div>
  );
}
