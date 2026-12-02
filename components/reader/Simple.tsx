"use client";

import { Show, SignInButton } from "@clerk/nextjs";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, Feather, MessageCirclePlus, RotateCcw, X } from "lucide-react";
import { openKeyMenu, startGloss } from "@/lib/ask";
import { LEVELS, levelHint, levelLabel, nextLevel, type Level, type Term } from "@/lib/simple";
import { retryLevel, retryPrimer, setLevel, setWords, stepLevel, useSimple, useSimpleEntry } from "@/lib/simplify";
import { morph, prefersReduced, type Morphing } from "@/lib/morph";
import { barBtn } from "@/components/ui/Popover";
import { useExtensionInstalled } from "@/lib/extension";
import { useReader } from "./context";

const pen = () => getComputedStyle(document.documentElement).getPropertyValue("--rubric").trim() || "#c1401b";

/* ---------------- the top bar's button ---------------- */

/** Where the dial stands: three pips, the lit one stretched. */
function Pips({ level }: { level: Level }) {
  const at = LEVELS.findIndex((l) => l.key === level);
  return (
    <span className="pips" aria-hidden>
      {LEVELS.map((l, i) => (
        <span key={l.key} className={i === at ? "is-on" : ""} />
      ))}
    </span>
  );
}

/** One press, one stop simpler, round to the original again. The pips show where it stands. */
export function SimpleButton() {
  const { ix, focus } = useReader();
  const level = useSimpleEntry(ix.article.id).level;
  const on = level !== "original";
  const next = nextLevel(level);
  return (
    <button
      type="button"
      className={`${barBtn} !gap-2 !px-3 max-sm:!gap-1.5 max-sm:!px-2.5 ${on ? "bg-rubric-wash !text-rubric-text hover:!bg-rubric-wash-strong" : ""}`}
      onClick={() => stepLevel(ix, 1, focus)}
      aria-label={`Reading level: ${levelLabel(level)}. Switch to ${levelLabel(next)}.`}
      data-tip={next === "original" ? "Back to the original" : `Switch to ${levelLabel(next)}`}
      data-tip-hint={next === "original" ? undefined : levelHint(next)}
      data-tip-kbd="E"
    >
      <Feather size={16} strokeWidth={1.8} aria-hidden />
      <span className="hidden sm:inline">{on ? levelLabel(level) : "Simplify"}</span>
      <Pips level={level} />
    </button>
  );
}

/* ---------------- the dial ---------------- */

/** The three stops as one control. The thumb slides; once the text is rewritten it carries the pen. */
function Dial({ value, onChange }: { value: Level; onChange: (l: Level) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current?.querySelector<HTMLElement>(`[data-level="${value}"]`);
      if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth });
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (ref.current) ro.observe(ref.current);
    return () => ro.disconnect();
  }, [value]);
  return (
    <div ref={ref} role="radiogroup" aria-label="Reading level" className={`dial ${value !== "original" ? "is-simple" : ""}`}>
      {thumb && <span aria-hidden className="dial-thumb" style={{ transform: `translateX(${thumb.left}px)`, width: thumb.width }} />}
      {LEVELS.map((l) => (
        <button key={l.key} type="button" role="radio" aria-checked={value === l.key} data-level={l.key} onClick={() => onChange(l.key)} className="dial-opt">
          {l.label}
        </button>
      ))}
    </div>
  );
}

function WordsSwitch() {
  const words = useSimple((s) => s.words);
  return (
    <button type="button" role="switch" aria-checked={words} onClick={() => setWords(!words)} className="eli5-switch" data-tip={words ? "Hide the underlines" : "Underline them in the text"} data-tip-kbd="W">
      Underline
      <span className="eli5-switch-track" aria-hidden>
        <span />
      </span>
    </button>
  );
}

/**
 * A paragraph that re-sets itself when its words change, with the same morph
 * as the text: the gist turns into its five-year-old telling in place.
 */
function MorphText({ text, className }: { text: string; className: string }) {
  const host = useRef<HTMLDivElement>(null);
  const live = useRef<HTMLParagraphElement>(null);
  const prev = useRef<{ copy: HTMLElement; h: number; text: string } | null>(null);
  const running = useRef<Morphing | null>(null);
  useLayoutEffect(() => {
    const h = host.current;
    const l = live.current;
    if (!h || !l) return;
    const p = prev.current;
    if (p && p.text !== text) {
      running.current?.cancel();
      running.current = morph(h, l, p.copy, p.h, { tint: pen(), reduced: prefersReduced() });
    }
    const copy = l.cloneNode(true) as HTMLElement;
    copy.style.visibility = "";
    prev.current = { copy, h: l.offsetHeight, text };
  }, [text]);
  useEffect(() => () => running.current?.cancel(), []);
  return (
    <div ref={host} className="relative">
      <p ref={live} className={className}>
        {text}
      </p>
    </div>
  );
}

/* ---------------- the card ---------------- */

/** Words to know shown before "Show all": fewer under the byline, where they push the text down. */
const SHOWN_TERMS = { margin: 5, inline: 3 };

/**
 * The dial, what the text is about, and the words to know before you start.
 * In the margin beside the title on a wide screen, under the byline otherwise.
 */
export function PrimerCard({ variant, onTerm }: { variant: "margin" | "inline"; onTerm: (i: number) => void }) {
  const { ix, focus } = useReader();
  const e = useSimpleEntry(ix.article.id);
  const [all, setAll] = useState(false);
  const p = e.primer;
  const five = e.level === "five";
  const shown = SHOWN_TERMS[variant];
  return (
    <section aria-label="Reading level" className={`eli5 ${variant === "inline" ? "is-inline" : ""}`}>
      <Dial value={e.level} onChange={(l) => setLevel(ix, l, focus)} />
      <p key={e.level} className="eli5-hint">
        {levelHint(e.level)}
      </p>

      <div className="eli5-body">
        {(!p || p.status === "loading") && (
          <div className="mt-5 space-y-2" aria-busy>
            {[94, 88, 96, 58].map((w, i) => (
              <div key={i} className="shimmer h-3.5" style={{ width: `${w}%`, animationDelay: `${i * 0.08}s` }} />
            ))}
            <p className="pt-1 text-[12px] text-ink-4">Reading it for you</p>
          </div>
        )}

        {p?.status === "error" && <Trouble text={p.error} needKey={p.needKey} onRetry={() => retryPrimer(ix)} />}

        {p?.status === "ready" && (
          <>
            <h3 className="eli5-label">The gist</h3>
            <MorphText text={five ? p.data.five || p.data.gist : p.data.gist} className="eli5-gist" />
            {p.data.terms.length > 0 && (
              <>
                <div className="eli5-row">
                  <h3 className="eli5-label !mt-0">Words to know</h3>
                  <WordsSwitch />
                </div>
                <ul key={five ? "five" : "plain"} className="eli5-terms">
                  {(all ? p.data.terms : p.data.terms.slice(0, shown)).map((t, i) => (
                    <li key={t.term} style={{ ["--i" as string]: Math.min(i, 8) }}>
                      <button type="button" onClick={() => onTerm(i)} className="eli5-term" data-tip="Find it in the text">
                        <span className="eli5-term-word">{t.term}</span>
                        <span className="eli5-term-def">{five && t.five ? t.five : t.plain}</span>
                      </button>
                    </li>
                  ))}
                </ul>
                {p.data.terms.length > shown && (
                  <button type="button" onClick={() => setAll(!all)} className="eli5-more">
                    {all ? "Show fewer" : `Show all ${p.data.terms.length}`}
                  </button>
                )}
              </>
            )}
          </>
        )}

        {e.error && e.level !== "original" && <Trouble text={e.error.text} needKey={e.error.needKey} onRetry={() => retryLevel(ix, focus)} />}
      </div>
    </section>
  );
}

function Trouble({ text, needKey, onRetry }: { text: string; needKey?: boolean; onRetry: () => void }) {
  return (
    <div className="mt-4 rounded-[12px] bg-rubric-wash px-3.5 py-3 text-[13px] leading-snug">
      <p className="text-rubric-text">{text}</p>
      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
        {needKey && (
          <>
            <button type="button" onClick={openKeyMenu} className="font-medium text-ink underline decoration-rule-strong underline-offset-4">
              Add your Together key
            </button>
            <Show when="signed-out">
              <SignInButton mode="modal">
                <button type="button" className="font-medium text-ink underline decoration-rule-strong underline-offset-4">
                  Sign in
                </button>
              </SignInButton>
            </Show>
          </>
        )}
        <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 font-medium text-ink underline decoration-rule-strong underline-offset-4">
          <RotateCcw size={12} /> Try again
        </button>
      </div>
    </div>
  );
}

/* ---------------- a glimpse of the dial ---------------- */

/**
 * After E (or the bar's button) the dial shows for a moment above the
 * question box, so the reader always knows which version is on the page,
 * even with the margin out of sight.
 */
export function LevelHud() {
  const { ix } = useReader();
  const at = useSimple((s) => s.hud);
  const level = useSimpleEntry(ix.article.id).level;
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!at) return;
    setOn(true);
    const t = setTimeout(() => setOn(false), 1500);
    return () => clearTimeout(t);
  }, [at]);
  const i = LEVELS.findIndex((l) => l.key === level);
  return (
    <div role="status" aria-live="polite" className={`level-hud ${on ? "is-on" : ""}`}>
      <span className="level-hud-thumb" style={{ transform: `translateX(${i * 100}%)` }} aria-hidden />
      {LEVELS.map((l) => (
        <span key={l.key} className={l.key === level ? "is-at" : ""}>
          {l.label}
        </span>
      ))}
      <span className="sr-only">{on ? `Reading level: ${levelLabel(level)}` : ""}</span>
    </div>
  );
}

/* ---------------- a hard word, explained where it stands ---------------- */

export type TermAt = { i: number; el: HTMLElement };

/** The card a hard word opens on hover: what it means here, and as a comparison. */
export function TermCard({ at, terms, onEnter, onLeave }: { at: TermAt | null; terms: Term[]; onEnter: () => void; onLeave: () => void }) {
  const { ix } = useReader();
  const level = useSimpleEntry(ix.article.id).level;
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; below: boolean } | null>(null);
  const t = at ? terms[at.i] : null;
  useLayoutEffect(() => {
    if (!at) return setPos(null);
    const r = at.el.getBoundingClientRect();
    const w = 320;
    const left = Math.max(12, Math.min(window.innerWidth - w - 12, r.left + r.width / 2 - w / 2));
    const below = r.top < 230;
    setPos(below ? { left, top: r.bottom + 10, below } : { left, bottom: window.innerHeight - r.top + 10, below });
  }, [at]);
  useEffect(() => {
    if (!at) return;
    const off = () => onLeave();
    window.addEventListener("scroll", off, { passive: true });
    return () => window.removeEventListener("scroll", off);
  }, [at, onLeave]);
  if (!t || !pos || !at) return null;

  const ask = () => {
    const blk = at.el.closest<HTMLElement>("[data-block]");
    const text = blk?.querySelector(".blk-text");
    if (!blk || !text) return;
    const r = document.createRange();
    r.selectNodeContents(text);
    r.setEnd(at.el.firstChild ?? at.el, 0);
    const from = r.toString().length;
    const b = blk.dataset.block!;
    const quote = at.el.textContent ?? t.term;
    const view = level !== "original" && blk.classList.contains("is-simple") ? level : undefined;
    startGloss(ix, { anchor: { start: { b, o: from }, end: { b, o: from + quote.length }, quote, ...(view ? { view } : {}) }, action: "define" });
    onLeave();
  };

  return (
    <div
      role="tooltip"
      className="pop term-card fixed z-[70] p-4"
      style={{ left: pos.left, top: pos.top, bottom: pos.bottom, width: 320, ["--origin" as string]: pos.below ? "top center" : "bottom center" }}
      onMouseEnter={onEnter}
      onMouseLeave={onLeave}
    >
      <p className="font-serif text-[19px] leading-tight text-ink [font-variation-settings:'opsz'_24]">{t.term}</p>
      <p className="mt-2 text-[14px] leading-[1.5] text-ink">{t.plain}</p>
      {t.five && <p className="mt-2.5 border-l-2 border-[var(--rubric-line)] pl-3 text-[13px] italic leading-[1.5] text-ink-2">{t.five}</p>}
      <button type="button" onClick={ask} className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-rubric-text hover:underline hover:underline-offset-4">
        <MessageCirclePlus size={13} /> Ask more about it here
      </button>
    </div>
  );
}

/* ---------------- the composer's reminder ---------------- */

/** While a simpler version shows, a chip by the question box says which, and goes back to the original. */
export function LevelChip() {
  const { ix, focus } = useReader();
  const e = useSimpleEntry(ix.article.id);
  if (e.level === "original") return null;
  return (
    <button
      type="button"
      onClick={() => setLevel(ix, "original", focus)}
      onMouseDown={(ev) => ev.preventDefault()}
      className="level-chip group"
      data-tip="Back to the original"
      aria-label={`Reading ${levelLabel(e.level)}. Back to the original.`}
    >
      <Feather size={13} strokeWidth={2} aria-hidden className="group-hover:hidden" />
      <X size={13} strokeWidth={2.2} aria-hidden className="hidden group-hover:block" />
      {levelLabel(e.level)}
    </button>
  );
}

/** The extension, offered at the end of a text, unless the reader has it. */
export function ExtensionLine() {
  const installed = useExtensionInstalled();
  if (installed) return null;
  return (
    <a href="/extension" className="inline-flex items-center gap-1 text-ink-2 underline decoration-rule-strong underline-offset-4 transition-colors hover:text-ink">
      Gloss for Chrome <ArrowUpRight size={13} />
    </a>
  );
}
