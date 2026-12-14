import { rewriteTask, simpleSystem } from "@/lib/simple-prompts";
import { itemParser, validDoc } from "@/lib/simple-server";
import { DEFAULT_MODEL, streamChat } from "@/lib/together";
import { chargeFree, checkFree, estimateUsd, holdFree, needKey } from "@/lib/quota";
import { MODELS, type Usage } from "@/lib/models";
import { tidyRewrite, type Primer, type SimpleDoc, type SimpleEvent, type Simpler } from "@/lib/simple";

export const runtime = "nodejs";
export const maxDuration = 120;

/** At most this much text is rewritten in one call: the reader asks for a text in pieces, nearest first. */
const MAX_PART_CHARS = 9_000;

type Body = {
  apiKey?: string;
  doc?: SimpleDoc;
  level?: string;
  /** The parts to rewrite, by marker (¶12, §3). */
  keys?: string[];
  /** The opening already shown, so every piece tells the same story. */
  primer?: Pick<Primer, "gist" | "five">;
  /** The rewritten parts just before these, so a piece reads on from the last. */
  before?: { k: string; text: string }[];
};

/**
 * Rewrites parts of a text at a reading level, streamed back one part at a
 * time as server-sent events: {type:"item", k, text}, then usage and done.
 */
export async function POST(req: Request) {
  let body: Body;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const doc = validDoc(body.doc);
  if (typeof doc === "string") return Response.json({ error: doc }, { status: 400 });
  const level: Simpler | null = body.level === "plain" || body.level === "five" ? body.level : null;
  if (!level) return Response.json({ error: "level must be plain or five." }, { status: 400 });
  const wanted = new Set((body.keys ?? []).filter((k) => typeof k === "string"));
  const items = doc.items.filter((it) => wanted.has(it.k));
  if (!items.length) return Response.json({ error: "keys must name parts of the text." }, { status: 400 });
  if (items.reduce((a, it) => a + it.text.length, 0) > MAX_PART_CHARS * 1.5) return Response.json({ error: "Ask for fewer parts at once." }, { status: 413 });

  const apiKey = body.apiKey?.trim() || req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "").trim() || undefined;
  let free: Awaited<ReturnType<typeof checkFree>> | null = null;
  if (!apiKey) {
    if (!process.env.TOGETHER_API_KEY) return needKey(null);
    free = await checkFree(req, 40);
    if (!free.ok) return needKey(free);
  }

  // The summary only steers the tone: a few sentences, never a way to send a long prompt on the shared key.
  const primer = body.primer && typeof body.primer.gist === "string" ? { gist: tidyRewrite(body.primer.gist.slice(0, 1500)), five: tidyRewrite(String(body.primer.five ?? "").slice(0, 1500)) } : undefined;
  const before = (Array.isArray(body.before) ? body.before : [])
    .filter((b) => b && typeof b.k === "string" && typeof b.text === "string")
    .slice(-2)
    .map((b) => ({ k: b.k, text: b.text.slice(0, 1200) }));

  // Roughly what the rewrite needs, with room: a five-year-old's version is shorter, code becomes a sentence.
  const outChars = items.reduce((a, it) => a + (it.kind === "code" ? 260 : it.text.length * (level === "five" ? 0.8 : 1.4)), 0);
  const maxTokens = Math.min(4000, Math.max(500, Math.round(outChars / 3.2) + 200));

  const encoder = new TextEncoder();
  const send = (e: SimpleEvent) => encoder.encode(`data: ${JSON.stringify(e)}\n\n`);

  const release = free ? holdFree(free.subject) : () => {};
  if (!release) return needKey({ ...free!, ok: false, reason: "burst" });
  const stream = new ReadableStream({
    async start(controller) {
      let usage: Usage | null = null;
      // Together turned the request away before reading anything: nothing to charge.
      let refused = false;
      const parser = itemParser(wanted, (k, text) => controller.enqueue(send({ type: "item", k, text })));
      try {
        for await (const ev of streamChat({
          model: DEFAULT_MODEL,
          apiKey,
          maxTokens,
          temperature: 0.3,
          signal: req.signal,
          messages: [
            { role: "system", content: simpleSystem(doc) },
            { role: "user", content: rewriteTask(level, items, { primer, before }) },
          ],
        })) {
          if (ev.type === "content") parser.push(ev.text);
          else if (ev.type === "usage") usage = ev.usage;
          else if (ev.type === "error") {
            refused ||= Boolean(ev.refused);
            controller.enqueue(send({ type: "error", text: ev.text, busy: ev.busy, code: ev.code, reason: ev.reason }));
          }
        }
        parser.end();
        if (usage) controller.enqueue(send({ type: "usage", usage }));
        controller.enqueue(send({ type: "done" }));
      } catch (e) {
        if (!req.signal.aborted) controller.enqueue(send({ type: "error", text: `Stream failed: ${String(e)}` }));
      } finally {
        // Charged before closing: when the reader has gone, closing throws and nothing after it runs.
        try {
          if (free) {
            const chars = doc.items.reduce((a, it) => a + it.text.length, 0);
            await chargeFree(free.subject, (usage as Usage | null)?.costUsd ?? (refused ? 0 : estimateUsd(chars, MODELS[DEFAULT_MODEL].inPerM)));
          }
        } finally {
          release();
          try {
            controller.close();
          } catch {}
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      ...(free ? { "X-Free-Left": free.left.toFixed(3) } : {}),
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
