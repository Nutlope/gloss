// The store's icon and promo tiles, drawn from the same mark, colors and type as the site: `npm run tiles`.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "../test/browser.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const mark = (bg) => `${bg ? '<rect width="32" height="32" rx="8" fill="#f6f3ec"/>' : ""}<path d="M6 10.5h12M6 16h12M6 21.5h7.5" stroke="#1d1b18" stroke-width="2.2" stroke-linecap="round" fill="none"/><path d="M24 6v20" stroke="#1d1b18" stroke-width="1.3" stroke-linecap="round" opacity="0.3"/><circle cx="24" cy="16" r="3.6" fill="#c1401b"/>`;

const HARD = "Flutter arises under a <u>uniform wind</u>, once the net damping of the <u>coupled modes</u> becomes negative.";
const EASY = "A steady wind can make a bridge sway a little more each time, until it breaks.";

const css = `
  @font-face { font-family: "Gloss Serif"; src: url(/newsreader.woff2); font-weight: 200 800; }
  @font-face { font-family: "Gloss Sans"; src: url(/schibsted.woff2); font-weight: 400 900; }
  * { box-sizing: border-box; margin: 0; }
  body { overflow: hidden; background: #f6f3ec; color: #1d1b18; font-family: "Gloss Sans"; -webkit-font-smoothing: antialiased; }
  .id { display: flex; align-items: center; gap: .3em; font-family: "Gloss Serif"; font-weight: 440; letter-spacing: -.02em; line-height: 1; }
  .id svg { width: 1.24em; height: 1.24em; margin-left: -.2em; }
  .id span { transform: translateY(.08em); }
  h1 { font-family: "Gloss Serif"; font-weight: 360; letter-spacing: -.032em; line-height: 1.02; }
  .paper { background: #fcfaf6; border: 1px solid #e5dfd2; box-shadow: 0 24px 60px -24px rgb(40 30 20 / .34), 0 2px 6px rgb(40 30 20 / .05); }
  .hard { font-family: "Gloss Serif"; color: #857e72; }
  .hard u { text-decoration: underline dotted #c1401b; text-decoration-thickness: 1.5px; text-underline-offset: .24em; }
  .easy { font-family: "Gloss Serif"; color: #1d1b18; border-left: 3px solid #c1401b; }
  .dial { display: inline-flex; padding: 4px; border-radius: 12px; background: #ede8dd; color: #857e72; font-weight: 500; white-space: nowrap; }
  .dial b { font-weight: 500; border-radius: 9px; background: #fcfaf6; color: #1d1b18; box-shadow: 0 1px 2px rgb(0 0 0 / .08), 0 0 0 1px #e5dfd2; }
`;
const id = `<div class="id"><svg viewBox="0 0 32 32">${mark(false)}</svg><span>Gloss</span></div>`;
const pages = {
  small: `<style>${css} .id { position: absolute; left: 34px; top: 32px; font-size: 27px; } h1 { position: absolute; left: 34px; top: 92px; width: 372px; font-size: 46px; } .easy { position: absolute; left: 34px; top: 206px; width: 340px; padding-left: 14px; font-size: 17px; line-height: 1.4; color: #4b463f; }</style>${id}<h1>Read hard articles in plain English</h1><p class="easy">Gloss rewrites the page you're on, right where you're reading it.</p>`,
  marquee: `<style>${css} .id { position: absolute; left: 96px; top: 98px; font-size: 38px; } h1 { position: absolute; left: 96px; top: 176px; width: 580px; font-size: 78px; } .sub { position: absolute; left: 96px; top: 362px; width: 480px; font-size: 21px; line-height: 1.5; color: #4b463f; }
    .paper { position: absolute; left: 744px; top: 50%; transform: translateY(-50%); width: 560px; padding: 40px 42px 44px; border-radius: 22px; } .hard { font-size: 23px; line-height: 1.5; } .dial { margin: 28px 0; font-size: 16px; } .dial > * { padding: 8px 16px; } .easy { padding-left: 20px; font-size: 27px; line-height: 1.42; }</style>
    ${id}<h1>Read hard articles in plain English</h1><p class="sub">Gloss rewrites the page you're on, right where you're reading it, and explains any line you select.</p>
    <div class="paper"><p class="hard">${HARD}</p><div class="dial"><span>Original</span><span>Plain English</span><b>Like I'm 5</b></div><p class="easy">${EASY}</p></div>`,
  // 96px of icon in the middle of 128, as the store asks, so it sits level with its neighbors.
  icon: `<style>body { margin: 0; background: transparent; }</style><svg style="position:absolute;left:16px;top:16px" width="96" height="96" viewBox="0 0 32 32">${mark(true)}<rect x=".25" y=".25" width="31.5" height="31.5" rx="7.75" fill="none" stroke="#d3cab8" stroke-width=".5"/></svg>`,
};
const site = createServer((q, r) => {
  const name = q.url.slice(1);
  if (name.endsWith(".woff2")) return r.end(readFileSync(`${here}../static/fonts/${name}`));
  r.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(`<!doctype html>${pages[name] ?? ""}`);
});
await new Promise((r) => site.listen(0, "127.0.0.1", r));
mkdirSync(`${here}images`, { recursive: true });
const b = await launch({ ext: `${here}../dist` });
try {
  for (const [name, file, width, height] of [
    ["small", "images/promo-small-440x280.png", 440, 280],
    ["marquee", "images/promo-marquee-1400x560.png", 1400, 560],
    ["icon", "../static/icons/128.png", 128, 128],
  ]) {
    const p = await b.open();
    await p.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    if (name === "icon") await p.send("Emulation.setDefaultBackgroundColorOverride", { color: { r: 0, g: 0, b: 0, a: 0 } });
    await p.goto(`http://localhost:${site.address().port}/${name}`);
    await p.run("document.fonts.ready.then(() => 1)");
    await sleep(300);
    const { data } = await p.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(`${here}${file}`, Buffer.from(data, "base64"));
  }
} finally {
  await b.close();
  site.close();
}
