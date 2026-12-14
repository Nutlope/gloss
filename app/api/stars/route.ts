import { BRAND } from "@/lib/brand";

/** GitHub allows 60 unauthenticated calls an hour, so the count is fetched at most once an hour. */
export const revalidate = 3600;

/** The repository's star count, for the button in the top bar. Null when GitHub can't be reached. */
export async function GET() {
  let stars: number | null = null;
  try {
    const res = await fetch(`https://api.github.com/repos/${BRAND.repo}`, {
      headers: {
        Accept: "application/vnd.github+json",
        "User-Agent": "gloss-reader",
        ...(process.env.GITHUB_TOKEN ? { Authorization: `Bearer ${process.env.GITHUB_TOKEN}` } : {}),
      },
      next: { revalidate: 3600 },
    });
    if (res.ok) {
      const n = (await res.json())?.stargazers_count;
      if (typeof n === "number" && n >= 0) stars = n;
    }
  } catch {
    // Offline or rate limited: the button shows without a count.
  }
  return Response.json({ stars }, { headers: { "Cache-Control": "public, s-maxage=3600, stale-while-revalidate=86400" } });
}
