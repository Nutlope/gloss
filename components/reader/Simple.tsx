"use client";

import { Show, SignInButton } from "@clerk/nextjs";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUpRight, Feather, MessageCirclePlus, RotateCcw } from "lucide-react";
import { openKeyMenu, startGloss } from "@/lib/ask";
import { LEVELS, levelLabel, type Level, type Term } from "@/lib/simple";
import { flipLevel, retryLevel, retryPrimer, setLevel, setWords, useSimple, useSimpleEntry } from "@/lib/simplify";
import { barBtn } from "@/components/ui/Popover";
import { useExtensionInstalled } from "@/lib/extension";
import { useReader } from "./context";

/* ---------------- the top bar's switch ---------------- */

/** On and off for explaining the text simply. The card in the margin holds the finer choices. */
export function SimpleButton() {
  const { ix, focus } = useReader();
  const e = useSimpleEntry(ix.article.id);
  const on = e.level !== "original";
  return (
    <button
      type="button"
      className={`${barBtn} !px-3 ${on ? "bg-rubric-wash !text-rubric-text hover:!bg-rubric-wash-strong" : ""}`}
      onClick={() => flipLevel(ix, focus)}
      aria-pressed={on}
      aria-label={on ? `Reading ${levelLabel(e.level)}. Show the text as written.` : "Explain this text simply"}
      data-tip={on ? "Show it as written" : "Explain it simply"}
      data-tip-hint={on ? undefined : "Rewrites the text in plain words, in place"}
      data-tip-kbd="E"
    >
      <Feather size={16} strokeWidth={1.8} />
      <span className="hidden sm:inline">{on ? levelLabel(e.level) : "Simple"}</span>
    </button>
  );
}

/* ---------------- the level, as a segmented control ---------------- */

function Levels({ value, onChange, size = "md" }: { value: Level; onChange: (l: Level) => void; size?: "md" | "sm" }) {
  const ref = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ left: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current?.querySelector<HTMLElement>(`[data-level="${value}"]`);
    if (el) setThumb({ left: el.offsetLeft, width: el.offsetWidth });
  }, [value]);
  return (
    <div ref={ref} role="radiogroup" aria-label="Reading level" className={`levels relative grid grid-cols-3 rounded-[11px] bg-sunk p-[3px] ${size === "sm" ? "text-[12px]" : "text-[12.5px]"}`}>
      {thumb && <span aria-hidden className="levels-thumb" style={{ transform: `translateX(${thumb.left - 3}px)`, width: thumb.width }} />}
      {LEVELS.map((l) => (
        <button
          key={l.key}
          type="button"
          role="radio"
          aria-checked={value === l.key}
          data-level={l.key}
          onClick={() => onChange(l.key)}
          data-tip={l.hint}
          className={`relative z-[1] inline-flex h-7 items-center justify-center whitespace-nowrap rounded-[8px] px-2 font-medium transition-colors duration-200 ${value === l.key ? "text-ink" : "text-ink-3 hover:text-ink"}`}
        >
          <span className="translate-y-px">{l.short}</span>
        </button>
      ))}
    </div>
  );
}

function WordsSwitch() {
  const words = useSimple((s) => s.words);
  return (
    <button type="button" role="switch" aria-checked={words} onClick={() => setWords(!words)} className="group flex items-center gap-2 text-[12.5px] text-ink-3 hover:text-ink" data-tip="Hover one to see what it means" data-tip-kbd="W">
      <span className={`relative h-[18px] w-[30px] shrink-0 rounded-full transition-colors ${words ? "bg-[var(--rubric)]" : "bg-rule-strong"}`}>
        <span className={`absolute left-[2px] top-[2px] size-[14px] rounded-full bg-raised shadow transition-transform duration-200 ${words ? "translate-x-3" : ""}`} />
      </span>
      Underline hard words
    </button>
  );
}

/* ---------------- the plain-words card ---------------- */

/** Words to know shown before "All N words": fewer under the byline, where they push the text down. */
const SHOWN_TERMS = { margin: 6, inline: 4 };

/**
 * What the text is about in plain words, and the words to know before you
 * start, with the level switch on top. In the margin beside the title on a
 * wide screen, under the byline otherwise.
 */
export function PrimerCard({ variant, onTerm }: { variant: "margin" | "inline"; onTerm: (i: number) => void }) {
  const { ix, focus } = useReader();
  const e = useSimpleEntry(ix.article.id);
  const [all, setAll] = useState(false);
  const p = e.primer;
  const five = e.level === "five";
  const shown = SHOWN_TERMS[variant];
  return (
    <section aria-label="In plain words" className={`primer ${variant === "inline" ? "is-inline" : ""}`}>
      <div className="flex items-center gap-2">
        <Feather size={14} className="text-rubric-text" aria-hidden />
        <h2 className="text-[13px] font-medium text-ink">In plain words</h2>
      </div>
      <div className="mt-3">
        <Levels value={e.level} onChange={(l) => setLevel(ix, l, focus)} />
      </div>

      {(!p || p.status === "loading") && (
        <div className="mt-4 space-y-2" aria-busy>
          {[94, 88, 96, 58].map((w, i) => (
            <div key={i} className="shimmer h-3.5" style={{ width: `${w}%`, animationDelay: `${i * 0.08}s` }} />
          ))}
          <p className="pt-1 text-[12px] text-ink-4">Reading it for you</p>
        </div>
      )}

      {p?.status === "error" && <Trouble text={p.error} needKey={p.needKey} onRetry={() => retryPrimer(ix)} />}

      {p?.status === "ready" && (
        <>
          <p key={five ? "five" : "gist"} className="primer-gist rise" style={{ animationDuration: "0.5s" }}>
            {five ? p.data.five || p.data.gist : p.data.gist}
          </p>
          {p.data.terms.length > 0 && (
            <>
              <div className="mt-5 flex items-center justify-between gap-3">
                <h3 className="text-[12.5px] font-medium text-ink-3">Words to know</h3>
                <WordsSwitch />
              </div>
              <ul className="mt-3 space-y-2.5">
                {(all ? p.data.terms : p.data.terms.slice(0, shown)).map((t, i) => (
                  <li key={t.term} className="rise" style={{ animationDuration: "0.45s", animationDelay: `${Math.min(i, 8) * 40}ms` }}>
                    <button type="button" onClick={() => onTerm(i)} className="primer-term" data-tip="Find it in the text">
                      <span className="font-medium text-ink">{t.term}</span>
                      <span className="mt-0.5 block text-ink-2">{five && t.five ? t.five : t.plain}</span>
                    </button>
                  </li>
                ))}
              </ul>
              {p.data.terms.length > shown && (
                <button type="button" onClick={() => setAll(!all)} className="mt-2.5 text-[12.5px] font-medium text-ink-3 underline decoration-rule-strong underline-offset-4 hover:text-ink">
                  {all ? "Fewer" : `All ${p.data.terms.length} words`}
                </button>
              )}
            </>
          )}
        </>
      )}

      {e.error && e.level !== "original" && <Trouble text={e.error.text} needKey={e.error.needKey} onRetry={() => retryLevel(ix, focus)} />}
      {p?.status === "ready" && <ExtensionLine />}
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
      {t.five && (
        <p className="mt-2.5 border-l-2 border-[var(--rubric-line)] pl-3 text-[13px] italic leading-[1.5] text-ink-2">{t.five}</p>
      )}
      <button type="button" onClick={ask} className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-rubric-text hover:underline hover:underline-offset-4">
        <MessageCirclePlus size={13} /> Ask more about it here
      </button>
    </div>
  );
}

/* ---------------- the composer's reminder ---------------- */

/** While a simpler version shows, a chip by the question box says so, and flips back. */
export function LevelChip() {
  const { ix, focus } = useReader();
  const e = useSimpleEntry(ix.article.id);
  if (e.level === "original") return null;
  return (
    <button
      type="button"
      onClick={() => flipLevel(ix, focus)}
      onMouseDown={(ev) => ev.preventDefault()}
      className="level-chip"
      data-tip="Show it as written"
      data-tip-kbd="E"
      aria-label={`Reading ${levelLabel(e.level)}. Show the text as written.`}
    >
      <Feather size={13} strokeWidth={2} aria-hidden />
      {levelLabel(e.level)}
    </button>
  );
}

/** The extension, offered once the reader has seen what simple mode does, unless they have it. */
export function ExtensionLine() {
  const installed = useExtensionInstalled();
  if (installed) return null;
  return (
    <a href="/extension" className="mt-4 inline-flex items-center gap-1 text-[12.5px] text-ink-3 transition-colors hover:text-ink">
      Do this on any website with the Chrome extension <ArrowUpRight size={13} />
    </a>
  );
}
