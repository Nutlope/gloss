/**
 * The request's address, and a small per-instance counter. The daily free
 * allowance lives in lib/quota.ts and uses this only when there is no database.
 */
const buckets = new Map<string, { count: number; reset: number }>();

export function clientId(req: Request): string {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "local";
  // An IPv6 address counts by its /64: one home or one server usually has the whole block.
  return ip.includes(":") && !ip.includes(".") ? (prefix64(ip) ?? ip) : ip;
}

/** The first half of an IPv6 address, written out in full ("2001:db8::1" and "2001:db8:0:0:9::" share one). */
function prefix64(ip: string): string | null {
  const bare = ip.toLowerCase().replace(/^\[|\].*$/g, "").split("%")[0];
  const [head, tail] = bare.split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const groups = tail === undefined ? a : [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return `${groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(":")}::/64`;
}

export function allow(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const b = buckets.get(key);
  if (!b || b.reset < now) {
    buckets.set(key, { count: 1, reset: now + windowMs });
    if (buckets.size > 5000) for (const [k, v] of buckets) if (v.reset < now) buckets.delete(k);
    return true;
  }
  if (b.count >= limit) return false;
  b.count++;
  return true;
}
