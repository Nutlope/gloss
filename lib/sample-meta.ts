import type { TopicKey } from "./library";

/**
 * What the pages need to show the bundled samples: titles, bylines, covers and
 * word counts, without their text. The text lives in lib/samples.ts and only
 * reaches the reader page that opens it, so the home page and the library stay
 * light. Words are counted the way wordCount() counts them.
 *
 * The three featured samples are Wikipedia articles with their public-domain
 * pictures, served from /samples. The three older ones (public-domain essays)
 * still open at their links, and stay on the shelf for anyone who started them.
 */
export type SampleMeta = {
  id: string;
  title: string;
  author: string;
  /** The short name on the home page's chips. */
  chip: string;
  published?: string;
  dek: string;
  words: number;
  topic: TopicKey;
  cover: string;
  thumb: string;
  featured: boolean;
};

export const SAMPLE_META: SampleMeta[] = [
  {
    id: "ada-lovelace",
    title: "Ada Lovelace",
    author: "Wikipedia contributors",
    chip: "Ada Lovelace",
    dek: "How the daughter of Lord Byron wrote the first published computer program in 1843, and saw that machines could do more than count.",
    words: 3141,
    topic: "history",
    cover: "/library/covers/ada-lovelace.webp",
    thumb: "/library/covers/thumbs/ada-lovelace.webp",
    featured: true,
  },
  {
    id: "great-wave",
    title: "The Great Wave off Kanagawa",
    author: "Wikipedia contributors",
    chip: "The Great Wave",
    dek: "How a woodblock print of a wave about to break over three fishing boats became one of the most copied pictures in the world.",
    words: 3154,
    topic: "culture",
    cover: "/library/covers/great-wave.webp",
    thumb: "/library/covers/thumbs/great-wave.webp",
    featured: true,
  },
  {
    id: "voyager-golden-record",
    title: "The Voyager Golden Record",
    author: "Wikipedia contributors",
    chip: "Voyager’s record",
    dek: "The gold-plated records NASA sent into space on both Voyager probes in 1977, with sounds and pictures of Earth for anyone who finds them.",
    words: 2584,
    topic: "science",
    cover: "/library/covers/voyager-golden-record.webp",
    thumb: "/library/covers/thumbs/voyager-golden-record.webp",
    featured: true,
  },
  {
    id: "on-a-piece-of-chalk",
    title: "On a Piece of Chalk",
    author: "Thomas Henry Huxley",
    chip: "Huxley",
    published: "1868",
    dek: "A lecture to the working men of Norwich, in which a lump of chalk becomes a history of the earth.",
    words: 8812,
    topic: "science",
    cover: "/library/covers/on-a-piece-of-chalk.webp",
    thumb: "/library/covers/on-a-piece-of-chalk.webp",
    featured: false,
  },
  {
    id: "on-thinking-for-oneself",
    title: "On Thinking for Oneself",
    author: "Arthur Schopenhauer",
    chip: "Schopenhauer",
    published: "1851",
    dek: "Why a mind that only reads becomes a library in disorder, and what it takes to think a thing through yourself.",
    words: 6309,
    topic: "philosophy",
    cover: "/library/covers/on-thinking-for-oneself.webp",
    thumb: "/library/covers/on-thinking-for-oneself.webp",
    featured: false,
  },
  {
    id: "walden-reading",
    title: "Reading",
    author: "Henry David Thoreau",
    chip: "Thoreau",
    published: "1854",
    dek: "From Walden: a case for reading the hardest books slowly, in the language they were written, as the noblest exercise a reader can take.",
    words: 3784,
    topic: "learning",
    cover: "/library/covers/walden-reading.webp",
    thumb: "/library/covers/walden-reading.webp",
    featured: false,
  },
];

export const FEATURED_SAMPLES = SAMPLE_META.filter((s) => s.featured);

export const sampleMeta = (id: string) => SAMPLE_META.find((s) => s.id === id) ?? null;

/** Samples stay on the shelf until it has this many texts of your own, or for good once opened, unless taken off. */
export const SAMPLES_UNTIL = 6;

/** The samples a shelf shows: the featured ones while it is still bare, and any the reader has started. */
export const shelvedSamples = (own: number, hidden: string[], started: (id: string) => boolean) =>
  SAMPLE_META.filter((a) => !hidden.includes(a.id) && ((a.featured && own < SAMPLES_UNTIL) || started(a.id)));

/** Starter questions per sample. */
export const SAMPLE_QUESTIONS: Record<string, string[]> = {
  "ada-lovelace": ["What did she actually write in Note G?", "Was she really the first programmer?", "What did she see that Babbage missed?"],
  "great-wave": ["Why is this print so famous?", "What is Prussian blue and why did it matter?", "Is the wave a tsunami?"],
  "voyager-golden-record": ["What is on the record?", "How would anyone know how to play it?", "Where is Voyager 1 now?"],
  "on-a-piece-of-chalk": ["What is the core argument, in three sentences?", "What has science learned since 1868?", "Why lecture this to working men?"],
  "on-thinking-for-oneself": ["What is the core argument, in three sentences?", "Is he against reading?", "How would he see the internet?"],
  "walden-reading": ["What is the core argument, in three sentences?", "What does he mean by heroic books?", "Is he being elitist?"],
};
