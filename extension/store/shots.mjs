// The store's five screenshots, 1280x800, from the real extension with real answers.
// Start the site (`npm run dev` at the root), then `npm run local && npm run shots` here.
import { createServer } from "node:http";
import { mkdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "../test/browser.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = `${here}images/`;
mkdirSync(out, { recursive: true });
const site = createServer((_q, r) => r.writeHead(200, { "Content-Type": "text/html" }).end(readFileSync(`${here}article.html`)));
await new Promise((r) => site.listen(0, "127.0.0.1", r));
const url = `http://localhost:${site.address().port}/why-wind-shakes-bridges`;

// A 1024x640 window drawn a quarter larger, so the words still read at the size the store shows.
const b = await launch({ ext: `${here}../dist-local`, w: 1024, h: 640, dpr: 1.25 });
const open = async () => {
  const p = await b.open(url);
  await b.pressButton(p);
  return p;
};
const text = (p) => p.gloss("g.ui.root.innerText");
const settled = async (p) => {
  const done = await p.until(async () => /Words to know/.test(await text(p)) && !(await p.gloss(`Boolean(g.ui.root.querySelector(".progress:not([hidden]), .mark.is-busy, .trouble, .line"))`)), 60000);
  if (!done) throw new Error(`Gloss never finished: ${await text(p)}`);
  // The words finish changing after the last one arrives.
  await sleep(4000);
};

try {
  await b.worker();
  const p = await open();
  await p.until(async () => /Can Gloss/.test(await text(p)));
  await sleep(700);
  await p.shot(`${out}5-permission.png`);
  await p.press("text:Allow and continue");
  await settled(p);
  await p.shot(`${out}1-plain-english.png`);

  // A hard word, explained where it stands.
  const word = await p.run(`(() => { const all = [...document.querySelectorAll("gloss-term")].filter((e) => { const r = e.getBoundingClientRect(); return r.top > 330 && r.bottom < 560; }); const r = all[0]?.getBoundingClientRect(); return r && [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  if (!word) throw new Error("No hard word in view");
  await p.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: word[0], y: word[1] });
  await sleep(900);
  await p.shot(`${out}3-hard-words.png`);
  await p.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 600 });
  await b.pressButton(p);
  await settled(p);
  await p.shot(`${out}2-like-im-5.png`);

  // Back to the author's words, and one sentence of them explained.
  await b.pressButton(p);
  await sleep(1500);
  await p.press(`[aria-label^="Close Gloss"]`);
  await sleep(900);
  await p.run(`(() => { const t = document.querySelectorAll("article p")[2].firstChild; const r = document.createRange(); r.setStart(t, 0); r.setEnd(t, t.data.indexOf(":")); getSelection().removeAllRanges(); getSelection().addRange(r); })()`);
  await p.gloss("g.explain()");
  const over = await p.until(async () => /\w{4}/.test(await p.gloss(`g.ui.root.querySelector(".answer .text")?.innerText ?? ""`)) && !(await p.gloss(`Boolean(g.ui.root.querySelector(".answer .caret"))`)), 45000);
  if (!over) throw new Error("The answer never finished");
  await sleep(900);
  await p.shot(`${out}4-explain-a-line.png`);
} finally {
  await b.close();
  site.close();
}
