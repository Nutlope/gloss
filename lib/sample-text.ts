"use client";

import type { Article } from "./article";

/**
 * A bundled sample's full text, fetched in the browser only when something
 * needs it (exporting notes). Each text is its own small chunk, so no page
 * carries the samples it is not showing.
 */
const LOADERS: Record<string, () => Promise<{ default: unknown }>> = {
  "ada-lovelace": () => import("@/content/ada-lovelace.json"),
  "great-wave": () => import("@/content/great-wave.json"),
  "voyager-golden-record": () => import("@/content/voyager-golden-record.json"),
  "on-a-piece-of-chalk": () => import("@/content/on-a-piece-of-chalk.json"),
  "on-thinking-for-oneself": () => import("@/content/on-thinking-for-oneself.json"),
  "walden-reading": () => import("@/content/walden-reading.json"),
};

export async function loadSample(id: string): Promise<Article | null> {
  const load = LOADERS[id];
  if (!load) return null;
  try {
    return { ...((await load()).default as Article), origin: "sample" };
  } catch {
    return null;
  }
}
