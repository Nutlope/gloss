/**
 * The text morph: a paragraph re-sets itself into another version of its
 * words. Words the two versions share glide from where they were to where
 * they now sit, words that leave fade line by line, and new words are
 * written in a sweep down the lines in the pen's colour before they settle
 * into the page's ink.
 *
 * Plain DOM, no framework: the reader, the extension page's demo and the
 * browser extension all use it.
 * The element being changed is never touched while it animates. Two copies
 * (before and after) are laid over it, the words in those copies move, and
 * the real element shows again when they are done.
 */

export type MorphOptions = {
  /** The pen colour new words are written in. */
  tint?: string;
  /** Skip the motion: a quick crossfade. */
  reduced?: boolean;
  /** Milliseconds; everything scales with it. */
  duration?: number;
  /** Hold the old words this long first, so paragraphs can change in a wave. */
  delay?: number;
};

export type Morphing = { finished: Promise<void>; cancel: () => void };

const EASE_MOVE = "cubic-bezier(0.22, 1, 0.36, 1)";
const EASE_IN = "cubic-bezier(0.16, 1, 0.3, 1)";
/** Past this many words a paragraph crossfades instead: the motion would be a blur anyway. */
const MAX_WORDS = 700;

/** A word reduced to what matters for matching: letters and digits, lower case. */
const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");

/** Wraps every word of an element's text in its own inline-block span. Only ever used on a copy. */
function wrapWords(root: HTMLElement): HTMLElement[] {
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const texts: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) texts.push(n as Text);
  const out: HTMLElement[] = [];
  for (const t of texts) {
    const parts = (t.data ?? "").split(/(\s+)/);
    if (parts.length === 1 && !parts[0]) continue;
    const frag = doc.createDocumentFragment();
    for (const p of parts) {
      if (!p) continue;
      if (/^\s+$/.test(p)) {
        frag.appendChild(doc.createTextNode(p));
        continue;
      }
      const s = doc.createElement("span");
      s.textContent = p;
      s.style.display = "inline-block";
      s.style.whiteSpace = "pre";
      frag.appendChild(s);
      out.push(s);
    }
    t.parentNode?.replaceChild(frag, t);
  }
  return out;
}

/**
 * The longest common subsequence of two word lists, as index pairs. Words
 * with no letters (a lone dash or bracket) never pair. A table of shorts:
 * paragraphs are hundreds of words at most.
 */
export function matchWords(a: string[], b: string[]): [number, number][] {
  const A = a.map(norm);
  const B = b.map(norm);
  const n = A.length;
  const m = B.length;
  const t = new Uint16Array((n + 1) * (m + 1));
  const at = (i: number, j: number) => i * (m + 1) + j;
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--) t[at(i, j)] = A[i] && A[i] === B[j] ? t[at(i + 1, j + 1)] + 1 : Math.max(t[at(i + 1, j)], t[at(i, j + 1)]);
  const pairs: [number, number][] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (A[i] && A[i] === B[j]) {
      pairs.push([i, j]);
      i++;
      j++;
    } else if (t[at(i + 1, j)] >= t[at(i, j + 1)]) i++;
    else j++;
  }
  return pairs;
}

/**
 * Of the shared words, the ones worth moving: a word in a run of two or more,
 * or one long enough to mean something on its own. "a" or "the" found in two
 * unrelated sentences stays put and is simply written again.
 */
function meaningful(pairs: [number, number][], words: string[]): [number, number][] {
  return pairs.filter(([i, j], k) => {
    const run = (pairs[k - 1]?.[0] === i - 1 && pairs[k - 1]?.[1] === j - 1) || (pairs[k + 1]?.[0] === i + 1 && pairs[k + 1]?.[1] === j + 1);
    return run || norm(words[j]).length >= 4;
  });
}

/** Which line each box sits on, counted from the top. */
function lines(boxes: DOMRect[]): number[] {
  const tops: number[] = [];
  return boxes.map((b) => {
    let k = tops.findIndex((t) => Math.abs(t - b.top) < b.height * 0.5);
    if (k < 0) {
      tops.push(b.top);
      k = tops.length - 1;
    }
    return k;
  });
}

/** A copy of `el` laid exactly over where `el` is now, inside `host`. */
function layer(host: HTMLElement, copy: HTMLElement, at: DOMRect, hostRect: DOMRect): HTMLElement {
  copy.setAttribute("aria-hidden", "true");
  copy.removeAttribute("id");
  // Offsets from the host's padding edge, where an absolute child is placed: the host may have a border.
  Object.assign(copy.style, {
    position: "absolute",
    left: `${at.left - hostRect.left - host.clientLeft}px`,
    top: `${at.top - hostRect.top - host.clientTop}px`,
    width: `${at.width}px`,
    boxSizing: "border-box",
    margin: "0",
    pointerEvents: "none",
    userSelect: "none",
    visibility: "visible",
  });
  host.appendChild(copy);
  return copy;
}

const wait = (a: Animation) => a.finished.then(() => undefined, () => undefined);

/**
 * Morph `live` from `before` (a copy taken before its text changed, with the
 * host's height then) to what it shows now. `host` must be positioned; it
 * holds the overlays while they move, and its height eases between the two.
 */
export function morph(host: HTMLElement, live: HTMLElement, before: HTMLElement, beforeHeight: number, opts: MorphOptions = {}): Morphing {
  const D = opts.duration ?? 700;
  const t0 = opts.delay ?? 0;
  const hostRect = host.getBoundingClientRect();
  const liveRect = live.getBoundingClientRect();
  const afterHeight = host.offsetHeight;
  const anims: Animation[] = [];
  const layers: HTMLElement[] = [];
  let done = false;

  const cleanup = () => {
    if (done) return;
    done = true;
    for (const a of anims) a.cancel();
    for (const l of layers) l.remove();
    live.style.visibility = "";
  };

  const oldLayer = layer(host, before, liveRect, hostRect);
  layers.push(oldLayer);
  const height = host.animate([{ height: `${beforeHeight}px` }, { height: `${afterHeight}px` }], { duration: D * 0.85, delay: t0, easing: EASE_MOVE, fill: "backwards" });
  anims.push(height);

  const oldWords = opts.reduced ? [] : wrapWords(oldLayer);
  const newLayer = opts.reduced ? null : layer(host, live.cloneNode(true) as HTMLElement, liveRect, hostRect);
  // One line stays one line: word by word, a heading sized to its text can be a hair wider and wrap.
  const cs = getComputedStyle(live);
  const lineHeight = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.3;
  if (newLayer && liveRect.height < lineHeight * 1.6) newLayer.style.whiteSpace = "nowrap";
  const newWords = newLayer ? wrapWords(newLayer) : [];

  // Crossfade: asked for, or too many words for the motion to read as anything.
  if (!newLayer || oldWords.length > MAX_WORDS || newWords.length > MAX_WORDS || !newWords.length) {
    newLayer?.remove();
    anims.push(oldLayer.animate([{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(3px)" }], { duration: D * 0.45, delay: t0, easing: "ease-out", fill: "forwards" }));
    anims.push(live.animate([{ opacity: 0, filter: "blur(3px)" }, { opacity: 1, filter: "blur(0)" }], { duration: D * 0.7, delay: t0 + D * 0.15, easing: EASE_IN, fill: "backwards" }));
    return { finished: Promise.all(anims.map(wait)).then(cleanup), cancel: cleanup };
  }
  layers.push(newLayer);
  live.style.visibility = "hidden";

  const box = (el: HTMLElement) => el.getBoundingClientRect();
  const oldBoxes = oldWords.map(box);
  const newBoxes = newWords.map(box);
  const pairs = meaningful(
    matchWords(
      oldWords.map((w) => w.textContent ?? ""),
      newWords.map((w) => w.textContent ?? "")
    ),
    newWords.map((w) => w.textContent ?? "")
  );
  // A rewrite that shares little with what it replaces is written afresh: a few words flying across it read as noise.
  const glide = pairs.length >= Math.max(3, newWords.length * 0.25);
  const kept = new Map(glide ? pairs.map(([i, j]) => [j, i]) : []);
  const keptOld = new Set(glide ? pairs.map(([i]) => i) : []);
  const oldLine = lines(oldBoxes);
  const newLine = lines(newBoxes);
  const width = Math.max(1, liveRect.width);

  // Leaving: the old words let go line by line, a soft fade with no movement.
  oldWords.forEach((w, i) => {
    if (keptOld.has(i)) {
      w.style.opacity = "0";
      return;
    }
    anims.push(
      w.animate([{ opacity: 1, filter: "blur(0)" }, { opacity: 0, filter: "blur(3px)" }], {
        duration: D * 0.3,
        delay: t0 + oldLine[i] * 22,
        easing: "cubic-bezier(0.4, 0, 1, 1)",
        fill: "forwards",
      })
    );
  });

  // Staying: glide from the old place to the new one. Arriving: written in a sweep down the
  // lines, the way a pen moves, in the pen's colour before it dries to the page's ink.
  const ink = getComputedStyle(newLayer).color;
  newWords.forEach((w, j) => {
    const i = kept.get(j);
    if (i !== undefined) {
      const dx = oldBoxes[i].left - newBoxes[j].left;
      const dy = oldBoxes[i].top - newBoxes[j].top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return;
      anims.push(
        w.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
          duration: D * (Math.abs(dy) > 4 ? 1 : 0.8),
          delay: t0 + D * 0.1 + Math.min(D * 0.2, newLine[j] * 18),
          easing: EASE_MOVE,
          fill: "backwards",
        })
      );
      return;
    }
    const x = (newBoxes[j].left - liveRect.left) / width;
    const delay = t0 + D * 0.2 + Math.min(newLine[j], 14) * 52 + x * 110;
    anims.push(
      w.animate([{ opacity: 0, filter: "blur(3px)", transform: "translateY(0.14em)" }, { opacity: 1, filter: "blur(0)", transform: "none" }], {
        duration: D * 0.6,
        delay,
        easing: EASE_IN,
        fill: "backwards",
      })
    );
    if (opts.tint) anims.push(w.animate([{ color: opts.tint }, { color: opts.tint, offset: 0.3 }, { color: ink }], { duration: D * 1.35, delay, easing: "ease-out", fill: "backwards" }));
  });

  // The real paragraph takes over without a seam: its own text is laid out the same way.
  const finished = Promise.all(anims.map(wait)).then(() => {
    if (done) return;
    live.style.visibility = "";
    const fade = newLayer.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, easing: "linear", fill: "forwards" });
    return wait(fade).then(cleanup);
  });
  return { finished, cancel: cleanup };
}

/** True when the reader asked the system for less motion. */
export const prefersReduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
