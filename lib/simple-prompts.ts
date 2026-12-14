import type { Primer, Simpler, SimpleDoc, SimpleItem } from "./simple";

/**
 * Prompts for explaining a text simply. The system message carries the whole
 * text and nothing that varies, so every part of one text that is rewritten
 * afterwards reads it from Together's prefix cache.
 */
export function simpleSystem(doc: SimpleDoc): string {
  const body = doc.items.map(line).join("\n\n");
  return `You are Gloss, a reading companion for people reading outside their field. You explain clearly and warmly without talking down, and you never change what a text says.

THE TEXT: "${doc.title}"${doc.author ? ` by ${doc.author}` : ""}.
Each paragraph is marked [¶n] and each heading [§n].${doc.partial ? "\nOnly part of a long text is included below." : ""}

<text>
${body}
</text>`;
}

function line(it: SimpleItem): string {
  if (it.kind === "h") return `[${it.k}] ## ${it.text}`;
  const tag = it.kind === "code" ? " (code)" : it.kind === "li" ? " (list item)" : it.kind === "quote" ? " (quotation)" : "";
  return `[${it.k}]${tag} ${it.text}`;
}

export const PRIMER_TASK = `Return JSON only, with this shape:
{
  "gist": "2 or 3 sentences",
  "five": "2 or 3 sentences",
  "terms": [{ "term": "as written in the text", "plain": "one sentence", "five": "one sentence" }]
}
Rules:
- gist: for a smart adult outside the field. What the text is about, what happened or what it argues, and why it matters. Everyday words, no jargon. Two or three sentences.
- five: the same for a curious five-year-old: very short sentences and one everyday comparison that makes the main idea click.
- terms: the 8 to 20 words or phrases in the text a reader outside the field would not know: technical terms, acronyms, names of tools, systems or methods, and ordinary words used in a special sense. Copy each term exactly as it is written in the text, in its shortest clear form (for example "use-after-free", not "the use-after-free bugs"). Leave out people's names and everyday words. Order them by where they first appear.
- plain: what the term means in this text, in one sentence under 20 words of everyday language. Do not repeat the term in its own explanation.
- five: one short comparison to everyday life that a five-year-old would get.
- Everything must be true to the text and to the facts. Never use em dashes or en dashes.`;

const LEVEL_RULES: Record<Simpler, string> = {
  plain: `in plain English, for a smart adult who knows nothing about the subject.
- Keep all of the information: every point, name, number, date and result stays.
- Replace jargon with everyday words. When a term has to stay, explain it in a few words the first time it appears in these parts.
- Use shorter sentences and say things directly. Aim for about the same length as the original.`,
  five: `the way you would explain them to a curious five-year-old.
- Very short sentences and everyday words.
- When it helps an idea click, compare it to something from daily life (toys, a kitchen, a library, a playground), and keep the same comparison for the same idea.
- Leave out fine detail like version numbers, function names and settings, but keep who did what and what happened, and never say anything the text does not support.
- About half as long as the original, or shorter.`,
};

export function rewriteTask(level: Simpler, items: SimpleItem[], context: { primer?: Pick<Primer, "gist" | "five">; before?: { k: string; text: string }[] } = {}): string {
  const big = context.primer ? (level === "five" ? context.primer.five : context.primer.gist) : "";
  const before = context.before?.length ? `\n\nThe parts just before these, as you already rewrote them, so this reads on from them:\n${context.before.map((b) => `[${b.k}] ${b.text}`).join("\n")}` : "";
  return `Rewrite these parts of the text ${LEVEL_RULES[level]}

For every part:
- Never change what the text claims, and never add facts, examples or opinions the text does not give (a simple comparison is fine where asked).
- Keep the author's voice: "we" stays "we" and "I" stays "I".
- A heading [§n] becomes a short plain heading of at most 8 words.
- A list item stays a single list item.
- A part marked (code): do not rewrite the code. Instead write one or two plain sentences on what it shows and why it matters at this point.
- Plain text only. No Markdown, no lists inside a part, no em dashes or en dashes.${big ? `\n\nThe big picture you already gave this reader: ${big}` : ""}${before}

Write the parts in the same order, each on its own line starting with its marker exactly as given, and nothing else:
[¶1] ...
[§1] ...

The parts:
${items.map(line).join("\n\n")}`;
}
