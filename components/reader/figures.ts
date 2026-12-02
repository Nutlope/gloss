"use client";

import { useCallback, useEffect, useLayoutEffect, useState } from "react";
import type { Block } from "@/lib/article";
import type { DocIndex } from "@/lib/doc";

/**
 * Where each picture sits. On a wide screen, a picture that would stand in
 * the text column as a narrow island (a portrait, a diagram smaller than the
 * column) moves into the margin beside its passage, as long as there is text
 * enough to sit beside it. Wide pictures keep the column's full width. Any
 * picture left narrower than the column sits on a mat, so it is framed on
 * purpose rather than floating off-centre in empty paper.
 */

type Size = { w: number; h: number };

/** Margin width beside the text, as the reader grid sets it. */
const marginWidth = () => (window.matchMedia("(min-width: 1260px)").matches ? 340 : 300);
/** A picture in the column is never taller than this share of the window. */
const MAX_H = 0.8;

/** Pictures that stand alone: not part of a run of pictures (a spread), and not a video. */
function loners(blocks: Block[]): Set<string> {
  const out = new Set<string>();
  const pic = (b?: Block) => Boolean(b && b.type === "figure" && b.src && !b.video);
  blocks.forEach((b, i) => {
    if (pic(b) && !pic(blocks[i - 1]) && !pic(blocks[i + 1])) out.add(b.id);
  });
  return out;
}

/** How tall the text after a picture runs, up to the next picture: estimated from its length, so it never depends on the version shown. */
function textAfter(blocks: Block[], from: number, ix: DocIndex, metrics: { cpl: number; lh: number }): number {
  let h = 0;
  for (let i = from + 1; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.type === "figure") break;
    const chars = (ix.texts.get(b.id) ?? "").length;
    if (b.type === "table") h += Math.min(14, b.rows?.length ?? 4) * 34 + 24;
    else if (b.type === "h2" || b.type === "h3") h += metrics.lh * 3;
    else if (b.type === "pre") h += Math.min(30, (ix.texts.get(b.id) ?? "").split("\n").length) * 20 + 40;
    else h += Math.max(1, Math.ceil(chars / metrics.cpl)) * metrics.lh + metrics.lh * 0.9;
  }
  return h;
}

export function useFigures(articleEl: HTMLElement | null, ix: DocIndex, enabled: boolean) {
  const blocks = ix.article.blocks;
  const [sizes, setSizes] = useState<Map<string, Size>>(() => new Map());
  const [asides, setAsides] = useState<Set<string>>(() => new Set());
  const [tick, setTick] = useState(0);

  // Every picture reports its size once it loads.
  useEffect(() => {
    if (!articleEl) return;
    const note = (img: HTMLImageElement) => {
      const id = img.closest<HTMLElement>("[data-block]")?.dataset.block;
      if (!id || !img.naturalWidth) return;
      setSizes((m) => (m.get(id)?.w === img.naturalWidth ? m : new Map(m).set(id, { w: img.naturalWidth, h: img.naturalHeight })));
    };
    articleEl.querySelectorAll<HTMLImageElement>(".fig-img").forEach((img) => img.complete && note(img));
    const onLoad = (e: Event) => {
      if ((e.target as HTMLElement).classList?.contains("fig-img")) note(e.target as HTMLImageElement);
    };
    articleEl.addEventListener("load", onLoad, true);
    return () => articleEl.removeEventListener("load", onLoad, true);
  }, [articleEl, blocks]);

  useEffect(() => {
    const on = () => setTick((t) => t + 1);
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);

  const decide = useCallback(() => {
    if (!articleEl) return;
    const colW = articleEl.clientWidth;
    const p = articleEl.querySelector<HTMLElement>('[data-type="p"] .blk-text');
    const cs = p ? getComputedStyle(p) : null;
    const font = cs ? parseFloat(cs.fontSize) : 19;
    const lh = cs ? parseFloat(cs.lineHeight) || font * 1.7 : 32;
    const metrics = { cpl: colW / (font * 0.47), lh };
    const mw = marginWidth();
    const vh = window.innerHeight;
    const single = loners(blocks);
    const next = new Set<string>();

    blocks.forEach((b, i) => {
      const s = sizes.get(b.id);
      const el = articleEl.querySelector<HTMLElement>(`[data-block="${CSS.escape(b.id)}"]`);
      if (!s || !el) return;
      const ratio = s.w / s.h;
      const wide = s.w >= colW * 0.9 && ratio >= 1.25;
      if (enabled && single.has(b.id) && !wide) {
        const w = Math.min(s.w, mw);
        const h = w / ratio + (b.runs.length ? 44 : 0);
        if (h <= vh * 0.78 && textAfter(blocks, i, ix, metrics) >= h + 24) next.add(b.id);
      }
      // In the column, alone: framed on a mat when it would not fill the width. Spreads crop their tiles to fit.
      const shown = Math.min(s.w, colW, (vh * MAX_H * s.w) / s.h);
      if (single.has(b.id) && shown < colW * 0.92) el.dataset.fit = "mat";
      else delete el.dataset.fit;
    });

    setAsides((prev) => (prev.size === next.size && [...next].every((x) => prev.has(x)) ? prev : next));
  }, [articleEl, blocks, sizes, enabled, ix]);

  useLayoutEffect(() => decide(), [decide, tick]);

  return asides;
}
