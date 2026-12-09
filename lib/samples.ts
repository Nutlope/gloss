import ada from "@/content/ada-lovelace.json";
import wave from "@/content/great-wave.json";
import voyager from "@/content/voyager-golden-record.json";
import chalk from "@/content/on-a-piece-of-chalk.json";
import thinking from "@/content/on-thinking-for-oneself.json";
import walden from "@/content/walden-reading.json";
import "server-only";
import type { Article } from "./article";

/**
 * The bundled texts, in full. Only server code imports this (the reader page
 * hands one text to the page that opens it, and the sitemap lists them); pages
 * that only show the samples use lib/sample-meta.ts.
 */
export const SAMPLES: Article[] = [ada, wave, voyager, chalk, thinking, walden].map((a) => ({ ...(a as Article), origin: "sample" as const }));

export const sampleById = (id: string) => SAMPLES.find((a) => a.id === id) ?? null;
