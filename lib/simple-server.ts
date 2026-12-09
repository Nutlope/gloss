import { MARKER, tidyRewrite, type ItemKind, type SimpleDoc } from "./simple";

const KINDS = new Set<ItemKind>(["p", "h", "li", "quote", "code", "note"]);
const MAX_DOC_CHARS = 420_000;

/** A text as sent by the reader or the extension, checked; or what is wrong with it. */
export function validDoc(raw: unknown): SimpleDoc | string {
  const d = raw as Partial<SimpleDoc> | undefined;
  if (!d || typeof d.title !== "string" || !Array.isArray(d.items) || d.items.length === 0) return "doc is required.";
  const items = d.items
    .filter((it) => it && typeof it.k === "string" && /^[¶§]\d{1,5}$/.test(it.k) && typeof it.text === "string" && it.text.trim())
    .map((it) => ({ k: it.k, kind: KINDS.has(it.kind) ? it.kind : "p", text: it.text.slice(0, 12_000) }));
  if (!items.length) return "doc has no text.";
  if (items.reduce((a, it) => a + it.text.length, 0) > MAX_DOC_CHARS) return "This text is too long to send in one piece.";
  return { title: d.title.slice(0, 300), author: typeof d.author === "string" ? d.author.slice(0, 160) : undefined, items, partial: Boolean(d.partial) };
}

/**
 * Reads the model's rewrite as it streams and hands back each part the moment
 * the next marker begins, so the page can change a paragraph at a time.
 * Only the parts that were asked for, each once.
 */
export function itemParser(wanted: Set<string>, emit: (k: string, text: string) => void) {
  let buf = "";
  let cur: string | null = null;
  let start = 0;
  const done = new Set<string>();
  const flush = (end: number) => {
    if (!cur || done.has(cur) || !wanted.has(cur)) return;
    const text = tidyRewrite(buf.slice(start, end));
    if (!text) return;
    done.add(cur);
    emit(cur, text);
  };
  return {
    push(text: string) {
      buf += text;
      const re = new RegExp(MARKER.source, "g");
      re.lastIndex = start;
      let m: RegExpExecArray | null;
      while ((m = re.exec(buf))) {
        flush(m.index);
        cur = `${m[1]}${m[2]}`;
        start = m.index + m[0].length;
      }
    },
    end() {
      // A model that skipped the marker for a single part still answered it.
      if (!cur && wanted.size === 1) {
        cur = [...wanted][0];
        start = 0;
      }
      flush(buf.length);
      return done;
    },
  };
}
