"use client";

import { useEffect, useState } from "react";
import { BRAND } from "@/lib/brand";

const KEY = "gloss:stars";

/** 338, 1.2k, 12k: the way GitHub writes it. */
export function starLabel(n: number): string {
  if (n < 1000) return String(n);
  if (n < 10_000) return `${(n / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  return `${Math.round(n / 1000)}k`;
}

/** The GitHub mark (Octicons, MIT). */
export function GitHubMark({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="currentColor" aria-hidden>
      <path d="M8 0c4.42 0 8 3.58 8 8a8.013 8.013 0 0 1-5.45 7.59c-.4.08-.55-.17-.55-.38 0-.27.01-1.13.01-2.2 0-.75-.25-1.23-.54-1.48 1.78-.2 3.65-.88 3.65-3.95 0-.88-.31-1.59-.82-2.15.08-.2.36-1.02-.08-2.12 0 0-.67-.22-2.2.82-.64-.18-1.32-.27-2-.27-.68 0-1.36.09-2 .27-1.53-1.03-2.2-.82-2.2-.82-.44 1.1-.16 1.92-.08 2.12-.51.56-.82 1.28-.82 2.15 0 3.06 1.86 3.75 3.64 3.95-.23.2-.44.55-.51 1.07-.46.21-1.61.55-2.33-.66-.15-.24-.6-.83-1.23-.82-.67.01-.27.38.01.53.34.19.73.9.82 1.13.16.45.68 1.31 2.69.94 0 .67.01 1.3.01 1.49 0 .21-.15.45-.55.38A7.995 7.995 0 0 1 0 8c0-4.42 3.58-8 8-8Z" />
    </svg>
  );
}

/** Each digit rolls up into place from zero, a little after the one before it. */
function Rolling({ text, roll }: { text: string; roll: boolean }) {
  const [on, setOn] = useState(!roll);
  useEffect(() => {
    if (!roll) return;
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setOn(true)));
    return () => cancelAnimationFrame(id);
  }, [roll]);
  return (
    <span className="roll" aria-hidden>
      {[...text].map((c, i) =>
        /\d/.test(c) ? (
          <span key={i} className="roll-digit">
            <span
              className="roll-col"
              style={{
                transform: `translateY(-${on ? Number(c) * 10 : 0}%)`,
                transitionDelay: `${i * 70}ms`,
              }}
            >
              {"0123456789".split("").map((d) => (
                <span key={d}>{d}</span>
              ))}
            </span>
          </span>
        ) : (
          <span key={i}>{c}</span>
        ),
      )}
    </span>
  );
}

/**
 * Gloss is open source: the repository, with its star count. The count is
 * fetched once a session and rolls in the first time it shows.
 */
export function GitHubStars() {
  // Undefined while it loads, null when GitHub couldn't be reached.
  const [stars, setStars] = useState<{ n: number; roll: boolean } | null | undefined>(undefined);
  useEffect(() => {
    const kept = Number(sessionStorage.getItem(KEY));
    if (kept > 0) return setStars({ n: kept, roll: false });
    let live = true;
    fetch("/api/stars")
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { stars: number | null } | null) => {
        if (!live) return;
        if (typeof d?.stars !== "number") return setStars(null);
        sessionStorage.setItem(KEY, String(d.stars));
        setStars({
          n: d.stars,
          roll: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
        });
      })
      .catch(() => live && setStars(null));
    return () => {
      live = false;
    };
  }, []);

  const label = stars ? starLabel(stars.n) : null;
  return (
    <a
      href={BRAND.repoUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="group mr-1 inline-flex h-9 items-center gap-2 rounded-full pl-3 pr-1.5 text-[14px] font-medium text-ink-2 transition-colors hover:bg-sunk hover:text-ink max-sm:mr-0 max-sm:gap-1.5 max-sm:pl-2 max-sm:pr-1 max-[440px]:w-9 max-[440px]:justify-center max-[440px]:px-0 max-[350px]:hidden"
      aria-label={stars ? `Gloss on GitHub, ${stars.n} stars` : "Gloss on GitHub"}
      data-tip="Gloss is open source"
      data-tip-hint="Star it on GitHub"
    >
      <GitHubMark size={16} />
      <span className="max-sm:hidden">Star</span>
      {stars !== null && (
        <span
          className={`inline-flex h-6 min-w-[2.6rem] items-center justify-center rounded-full bg-sunk px-2 max-sm:min-w-[2.2rem] max-sm:px-1.5 max-[440px]:hidden text-[12.5px] tabular-nums text-ink-2 transition-[background-color,opacity] duration-300 group-hover:bg-raised group-hover:text-ink ${label ? "opacity-100" : "opacity-0"}`}
        >
          {stars && label && <Rolling text={label} roll={stars.roll} />}
        </span>
      )}
    </a>
  );
}
