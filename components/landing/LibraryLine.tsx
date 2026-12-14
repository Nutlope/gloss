"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, Check } from "lucide-react";
import { tidyTitle } from "@/lib/article";
import { useLibraryPrefs } from "@/lib/library-prefs";
import { FEATURED_SAMPLES, SAMPLE_META, shelvedSamples } from "@/lib/sample-meta";
import { useStore } from "@/lib/store";

export type Saved = { id: string; title: string };

/** How far along, as a small ring in the pen's colour. */
function Ring({ pct }: { pct: number }) {
  const r = 5.5;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 14 14" className="size-3.5 shrink-0 -rotate-90" aria-hidden>
      <circle cx="7" cy="7" r={r} fill="none" stroke="var(--rule-strong)" strokeWidth="1.8" />
      <circle cx="7" cy="7" r={r} fill="none" stroke="var(--rubric)" strokeWidth="1.8" strokeLinecap="round" strokeDasharray={`${Math.max(0.08, pct) * c} ${c}`} />
    </svg>
  );
}

/** The bundled samples, one click from reading. */
function Samples({ hidden, guess }: { hidden: string[]; guess?: boolean }) {
  const samples = FEATURED_SAMPLES.filter((a) => !hidden.includes(a.id));
  if (!samples.length) return <div className="lib-line" aria-hidden />;
  return (
    <p className={guess ? "lib-line is-guess" : "lib-line"}>
      <span>No link handy? Try</span>
      {samples.map((a) => (
        <Link key={a.id} href={`/read/${a.id}`} className="lib-sample" data-tip={a.title} data-tip-hint={`${Math.max(1, Math.round(a.words / 230))} min read, with pictures`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={a.thumb} alt="" width={18} height={18} draggable={false} />
          {a.chip}
        </Link>
      ))}
    </p>
  );
}

/**
 * One quiet line under the link bar: what you just saved, what you were in the
 * middle of and the way to the library, or, with nothing of your own yet, the
 * bundled samples. The server draws the samples, so a first visit arrives
 * whole; a returning reader's browser keeps that room unseen until the shelf
 * is read. Its height is kept, so the headline above never moves.
 */
export function LibraryLine({ saved }: { saved: Saved | null }) {
  const hydrated = useStore((s) => s.hydrated);
  const library = useStore((s) => s.library);
  const progress = useStore((s) => s.progress);
  const { hiddenSamples } = useLibraryPrefs();

  const reading = useMemo(() => {
    const samples = SAMPLE_META.filter((a) => !hiddenSamples.includes(a.id));
    const titles = new Map<string, string>([...samples.map((a) => [a.id, a.title] as const), ...library.map((x) => [x.id, x.title] as const)]);
    const cur = Object.entries(progress)
      .filter(([id, p]) => titles.has(id) && p.pct > 0 && p.pct < 1)
      .sort((a, b) => b[1].at - a[1].at)[0];
    return cur ? { id: cur[0], title: tidyTitle(titles.get(cur[0])!), pct: cur[1].pct } : null;
  }, [library, progress, hiddenSamples]);

  // The same count the library shows: your texts and the samples still on the shelf.
  const onShelf = library.length + shelvedSamples(library.length, hiddenSamples, (id) => (progress[id]?.pct ?? 0) > 0).length;

  if (!hydrated) return <Samples hidden={[]} guess />;

  if (saved)
    return (
      <p className="lib-line" key={saved.id}>
        <span className="lib-line-note">
          <Check size={14} className="shrink-0 text-good" />
          <span className="min-w-0 truncate">
            Saved <span className="text-ink">{tidyTitle(saved.title)}</span> to your library
          </span>
        </span>
        <Link href="/library" className="lib-line-go">
          Open <ArrowRight size={13} />
        </Link>
      </p>
    );

  // Nothing of your own yet: the bundled samples, one click from reading.
  if (!reading && !library.length) return <Samples hidden={hiddenSamples} />;

  return (
    <p className="lib-line">
      {reading ? (
        <Link href={`/read/${reading.id}`} className="lib-line-note group transition-colors hover:text-ink">
          <Ring pct={reading.pct} />
          <span className="min-w-0 truncate">
            Continue <span className="text-ink">{reading.title}</span>
          </span>
          <span className="shrink-0 tabular-nums text-ink-4">{Math.round(reading.pct * 100)}%</span>
        </Link>
      ) : (
        <span className="lib-line-note">
          {onShelf} {onShelf === 1 ? "text" : "texts"} on your shelves
        </span>
      )}
      {library.length > 0 && (
        <Link href="/library" className="lib-line-go">
          Your library <ArrowRight size={13} />
        </Link>
      )}
    </p>
  );
}
