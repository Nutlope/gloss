import { PRIMER_TASK, simpleSystem } from "@/lib/simple-prompts";
import { completeJSON, DEFAULT_MODEL } from "@/lib/together";
import { termIn, tidyRewrite, type Primer, type SimpleDoc } from "@/lib/simple";
import { chargeFree, checkFree, estimateUsd, holdFree, needKey } from "@/lib/quota";
import { MODELS } from "@/lib/models";
import { validDoc } from "@/lib/simple-server";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * The plain-words opening for a text: what it is about, for an adult and for
 * a five-year-old, and the words a newcomer would trip on. Terms the model
 * names but the text never uses are dropped, so every one can be found.
 */
export async function POST(req: Request) {
  let body: { apiKey?: string; doc?: SimpleDoc };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Body must be JSON." }, { status: 400 });
  }
  const doc = validDoc(body.doc);
  if (typeof doc === "string") return Response.json({ error: doc }, { status: 400 });

  const apiKey = body.apiKey?.trim() || req.headers.get("Authorization")?.replace(/^Bearer\s+/i, "").trim() || undefined;
  let free: Awaited<ReturnType<typeof checkFree>> | null = null;
  if (!apiKey) {
    if (!process.env.TOGETHER_API_KEY) return needKey(null);
    free = await checkFree(req);
    if (!free.ok) return needKey(free);
  }

  const release = free ? holdFree(free.subject) : () => {};
  if (!release) return needKey({ ...free!, ok: false, reason: "burst" });
  let result: Awaited<ReturnType<typeof completeJSON<Primer>>>;
  try {
    result = await completeJSON<Primer>({
      model: DEFAULT_MODEL,
      apiKey,
      signal: req.signal,
      maxTokens: 3000,
      messages: [
        { role: "system", content: simpleSystem(doc) },
        { role: "user", content: PRIMER_TASK },
      ],
    });
    if (free) {
      const chars = doc.items.reduce((a, it) => a + it.text.length, 0);
      // Together turned the request away before reading it, so it costs nothing.
      await chargeFree(free.subject, result.ok ? result.usage.costUsd : result.refused ? 0 : estimateUsd(chars, MODELS[DEFAULT_MODEL].inPerM));
    }
  } finally {
    release();
  }
  if (!result.ok && result.code && free) return needKey({ ...free, ok: false, reason: "everyone" });
  // Together asking to slow down is a 503 with `busy`, which the clients wait out and ask again.
  if (!result.ok) return Response.json({ error: result.error, ...(result.busy ? { busy: true } : {}) }, { status: result.busy ? 503 : 502 });

  const all = [doc.title, ...doc.items.map((it) => it.text)].join("\n");
  const seen = new Set<string>();
  const d = result.data;
  const terms = (Array.isArray(d.terms) ? d.terms : [])
    .filter((t) => t && typeof t.term === "string" && typeof t.plain === "string")
    .map((t) => ({ term: t.term.trim().replace(/^["“]|["”]$/g, ""), plain: tidyRewrite(t.plain), five: typeof t.five === "string" ? tidyRewrite(t.five) : undefined }))
    .filter((t) => t.term.length >= 2 && t.term.length <= 48 && t.plain && termIn(all, t.term))
    .filter((t) => {
      const k = t.term.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .slice(0, 24);
  const primer: Primer = { gist: tidyRewrite(String(d.gist ?? "")), five: tidyRewrite(String(d.five ?? "")), terms };
  if (!primer.gist) return Response.json({ error: "The model returned an empty explanation. Try again." }, { status: 502 });
  return Response.json({ primer, usage: result.usage }, { headers: free ? { "X-Free-Left": free.left.toFixed(3) } : undefined });
}
