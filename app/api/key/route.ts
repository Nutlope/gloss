import { peekFree } from "@/lib/quota";
import { allow, clientId } from "@/lib/ratelimit";
import { APP_UA } from "@/lib/together";

export const runtime = "nodejs";

/** Validates a pasted key with a zero-cost model listing. The key is never stored or logged. */
export async function POST(req: Request) {
  // A few tries a minute is plenty for a person, and keeps the route from checking keys in bulk.
  if (!allow(`key:${clientId(req)}`, 10, 60_000)) return Response.json({ ok: false, busy: true }, { status: 429 });
  let body: { apiKey?: string } = {};
  try {
    body = await req.json();
  } catch {}
  const key = body.apiKey?.trim();
  if (!key) return Response.json({ ok: false });
  try {
    const res = await fetch("https://api.together.xyz/v1/models", {
      headers: { Authorization: `Bearer ${key}`, "User-Agent": APP_UA },
      signal: AbortSignal.timeout(10_000),
    });
    // Only a 401 or 403 says the key is wrong; anything else is Together having a moment.
    const wrong = res.status === 401 || res.status === 403;
    return Response.json({ ok: res.ok, ...(res.ok || wrong ? {} : { lost: true }) });
  } catch {
    return Response.json({ ok: false, lost: true });
  }
}

/** Whether there is a shared key, and how much of today's free allowance is left on it. */
export async function GET(req: Request) {
  const house = Boolean(process.env.TOGETHER_API_KEY);
  return Response.json({ house, free: house ? await peekFree(req) : null });
}
