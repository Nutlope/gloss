"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { blockText } from "@/lib/article";
import { useReader } from "./context";

/**
 * Every picture in the text, full size. Click one and it grows out of its
 * place on the page; the arrows walk through the rest in reading order, and
 * Esc puts it back.
 */
export function Lightbox({ rootEl }: { rootEl: HTMLElement | null }) {
  const { ix } = useReader();
  const pictures = useMemo(() => ix.article.blocks.filter((b) => b.type === "figure" && b.src && !b.video), [ix]);
  const [at, setAt] = useState<number | null>(null);
  const from = useRef<DOMRect | null>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  useEffect(() => {
    if (!rootEl) return;
    const onClick = (e: MouseEvent) => {
      const img = (e.target as HTMLElement).closest<HTMLImageElement>(".fig-img");
      const id = img?.closest<HTMLElement>("[data-block]")?.dataset.block;
      if (!img || !id) return;
      const i = pictures.findIndex((b) => b.id === id);
      if (i < 0) return;
      from.current = img.getBoundingClientRect();
      setAt(i);
    };
    rootEl.addEventListener("click", onClick);
    return () => rootEl.removeEventListener("click", onClick);
  }, [rootEl, pictures]);

  const close = useCallback(() => {
    from.current = null;
    setAt(null);
  }, []);
  const step = useCallback((d: number) => setAt((i) => (i === null ? i : (i + d + pictures.length) % pictures.length)), [pictures.length]);

  useEffect(() => {
    if (at === null) return;
    // Captured first, so the reader's own keys (J, K, E...) wait while a picture is open.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") step(1);
      else if (e.key === "ArrowLeft") step(-1);
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey, true);
      document.body.style.overflow = prev;
    };
  }, [at, close, step]);

  // Grows out of the picture that was clicked, the first time only.
  useLayoutEffect(() => {
    const img = imgRef.current;
    const r = from.current;
    if (at === null || !img || !r) return;
    from.current = null;
    const go = () => {
      const t = img.getBoundingClientRect();
      if (!t.width) return;
      img.animate(
        [{ transform: `translate(${r.left + r.width / 2 - (t.left + t.width / 2)}px, ${r.top + r.height / 2 - (t.top + t.height / 2)}px) scale(${r.width / t.width})`, opacity: 0.6 }, { transform: "none", opacity: 1 }],
        { duration: 420, easing: "cubic-bezier(0.22, 1, 0.36, 1)" }
      );
    };
    if (img.complete) go();
    else img.addEventListener("load", go, { once: true });
  }, [at]);

  if (at === null) return null;
  const b = pictures[at];
  const caption = blockText(b).trim() || b.alt;
  return (
    <div role="dialog" aria-modal aria-label="Picture" className="lightbox" onClick={close}>
      <figure className="lightbox-fig" onClick={(e) => e.stopPropagation()}>
        <img ref={imgRef} key={b.id} src={b.src} alt={b.alt ?? ""} referrerPolicy="no-referrer" draggable={false} />
        {(caption || pictures.length > 1) && (
          <figcaption>
            {caption && <span className="min-w-0 flex-1">{caption}</span>}
            {pictures.length > 1 && <span className="shrink-0 tabular-nums text-white/55">{`${at + 1} of ${pictures.length}`}</span>}
          </figcaption>
        )}
      </figure>
      <button type="button" aria-label="Close" className="lightbox-btn right-4 top-4" onClick={close}>
        <X size={18} />
      </button>
      {pictures.length > 1 && (
        <>
          <button type="button" aria-label="Previous picture" className="lightbox-btn left-4 top-1/2 -translate-y-1/2" onClick={(e) => (e.stopPropagation(), step(-1))}>
            <ChevronLeft size={20} />
          </button>
          <button type="button" aria-label="Next picture" className="lightbox-btn right-4 top-1/2 -translate-y-1/2" onClick={(e) => (e.stopPropagation(), step(1))}>
            <ChevronRight size={20} />
          </button>
        </>
      )}
    </div>
  );
}
