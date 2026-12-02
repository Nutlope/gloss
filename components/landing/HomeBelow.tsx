"use client";

import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight } from "lucide-react";
import { tidyTitle } from "@/lib/article";
import { SAMPLE_META } from "@/lib/sample-meta";
import { useStore } from "@/lib/store";
import { todaysReview } from "@/lib/review";
import { DailyHighlight } from "./DailyHighlight";
import { Desk, DeskLink } from "./Desk";

const RECENT = 3;

const STEPS = [
  { title: "Paste a link", body: "An article, a chapter or a PDF." },
  { title: "Select any line", body: "A word, a sentence, a passage." },
  { title: "Ask it anything", body: "The answer lands in the margin, citing the text." },
];

/** Hassan's three steps, for first-timers and anyone signed out. */
function HowItWorks({ guess }: { guess?: boolean }) {
  return (
    <Desk label="How it works" className={guess ? "is-guess" : undefined}>
      <ol className="desk-tiles">
        {STEPS.map((s, i) => (
          <li key={s.title} className="desk-tile is-step">
            <span className="desk-step-n">{i + 1}</span>
            <p className="text-[14.5px] font-medium text-ink">{s.title}</p>
            <p className="mt-1 text-[13.5px] leading-[1.42] text-ink-3">{s.body}</p>
          </li>
        ))}
      </ol>
    </Desk>
  );
}

/**
 * What lies on the desk. With highlights, they are yours: today's review while
 * one is due, otherwise the lines you marked last. Before that, how it works,
 * which the server draws too, so a first visit arrives whole.
 */
export function HomeBelow() {
  const hydrated = useStore((s) => s.hydrated);
  const highlights = useStore((s) => s.highlights);
  const library = useStore((s) => s.library);
  const setUI = useStore((s) => s.setUI);

  const titleOf = useMemo(() => {
    const m = new Map<string, string>();
    for (const a of SAMPLE_META) m.set(a.id, a.title);
    for (const x of library) m.set(x.id, x.title);
    return m;
  }, [library]);

  const all = useMemo(
    () =>
      Object.values(highlights)
        .flat()
        .filter((h) => titleOf.has(h.articleId))
        .sort((a, b) => b.createdAt - a.createdAt),
    [highlights, titleOf]
  );

  // Until the store is read, a first visit's desk; a returning reader's browser keeps its room unseen.
  if (!hydrated) return <HowItWorks guess />;

  if (!all.length) return <HowItWorks />;

  if (todaysReview(all).deck.length > 0) return <DailyHighlight />;

  return (
    <Desk label="Your latest highlights" aside={<DeskLink onClick={() => setUI({ shelf: "highlights" })}>{`All ${all.length}`}</DeskLink>}>
      <ol className="desk-tiles">
        {all.slice(0, RECENT).map((h) => (
          <li key={h.id}>
            <Link href={`/read/${h.articleId}?hl=${h.id}`} className="desk-tile is-quote">
              <p className="line-clamp-3 font-serif text-[15.5px] leading-[1.5] text-ink [font-variation-settings:'opsz'_20]">
                <span className="m-hl" data-c={h.color && h.color !== "yellow" ? h.color : undefined}>
                  {h.anchor.quote.trim()}
                </span>
              </p>
              <p className="desk-source">
                <span className="truncate">{tidyTitle(titleOf.get(h.articleId)!)}</span>
                <ArrowRight size={13} className="desk-source-go" aria-hidden />
              </p>
            </Link>
          </li>
        ))}
        {/* Fewer than three: the room left keeps the row's shape. */}
        {all.length < RECENT && (
          <li className="desk-tile is-room" style={{ gridColumn: `span ${RECENT - all.length}` }}>
            Select a line in anything you read, and it waits for you here.
          </li>
        )}
      </ol>
    </Desk>
  );
}
