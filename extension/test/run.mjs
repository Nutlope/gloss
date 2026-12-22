// The extension in a real browser, start to finish: `npm test` in extension/.
// `HEADED=1 npm test` shows the browser. Nothing here reaches the internet or needs a key.
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { launch, sleep } from "./browser.mjs";
import { articleSite, glossServer, PARAGRAPHS } from "./server.mjs";

const here = fileURLToPath(new URL(".", import.meta.url));
const PARTS = PARAGRAPHS.length + 1; // The byline is a paragraph too.

let bad = 0;

/** Runs one group of checks in a browser and with servers of its own, so the groups can run at once. */
async function group(title, checks) {
  const lines = [];
  const is = (ok, what, more) => {
    if (!ok) bad++;
    lines.push(`${ok ? "ok  " : "FAIL"} ${what}${ok || more === undefined ? "" : `\n     got: ${typeof more === "string" ? more : JSON.stringify(more)}`}`);
  };
  const gloss = await glossServer();
  const site = await articleSite();
  const dir = mkdtempSync(join(tmpdir(), "gloss-ext-"));
  const ext = join(dir, "ext");
  let b;
  try {
    execFileSync("node", [join(here, "..", "build.mjs"), `--server=${gloss.url}`, `--out=${ext}`], { stdio: ["ignore", "ignore", "inherit"] });
    b = await launch({ ext });
    const text = (p) => p.gloss(`g.ui.root.innerText`);
    const words = (p) => p.run(`document.querySelector("article").innerText`);
    const rewritten = (p, tag) => p.until(async () => ((await words(p)).match(new RegExp(`${tag} version of ¶`, "g")) ?? []).length === PARTS);
    const askedFor = (path) => gloss.seen.filter((r) => r.url === path);
    await checks({ b, gloss, site, is, text, words, rewritten, askedFor });
    const noise = b.errors.filter((e) => !/favicon|502|429|ERR_ABORTED/.test(e));
    is(noise.length === 0, "no errors anywhere", noise);
  } catch (err) {
    is(false, "the checks ran to the end", err.stack);
  } finally {
    await b?.close();
    gloss.close();
    site.close();
    rmSync(dir, { recursive: true, force: true });
  }
  console.log(`\n${title}\n${lines.join("\n")}`);
}

await Promise.all([
  group("Installing, permission and reading", async ({ b, gloss, site, is, text, words, rewritten, askedFor }) => {
  /* ---- installing ---- */
  const sw = await b.worker();
  const welcome = await sw.until(async () => (await b.targets()).find((t) => t.url === `${gloss.url}/extension?installed=1`));
  is(welcome, "installing opens the welcome page");
  const home = await b.attach(welcome.targetId);
  is((await home.until("document.documentElement.dataset.glossExtension")) === "1.1.0", "the site can tell it is installed");
  is((await home.run("document.documentElement.dataset.glossFrom")) === "hand", "and that this copy was loaded by hand");

  /* ---- nothing before permission ---- */
  const p = await b.open(`${site.url}/tides`);
  const before = await p.run("document.body.innerHTML");
  await sleep(300);
  is(p.worlds.length === 0, "Gloss is not on a page nobody asked it to read");
  await b.pressButton(p);
  is(/Can Gloss read this page\?/.test((await p.until(() => text(p))) ?? ""), "the first press asks for permission", await text(p));
  await sleep(500);
  is(gloss.asked().length === 0, "nothing is sent before the reader answers", gloss.asked().map((r) => r.url));
  is((await p.run("document.body.innerHTML")) === before, "and the page is untouched");
  await b.pressButton(p);
  await sleep(300);
  is(((await text(p)).match(/Can Gloss read/g) ?? []).length === 1, "a second press does not ask twice");
  await p.gloss(`g.ui.root.querySelector(".allow").click()`);
  await sleep(300);
  is(gloss.asked().length === 0 && /Can Gloss read/.test(await text(p)), "a press no person made doesn't count");
  await p.press("text:Not now");
  await sleep(400);
  is(!(await p.run(`Boolean(document.querySelector("gloss-ui, #gloss-extension-style"))`)) && gloss.asked().length === 0, "Not now closes it, with nothing sent or left behind");
  const forced = await p.run(
    `new Promise((r) => { const port = chrome.runtime.connect({ name: "gloss-api" }); port.onMessage.addListener(r); port.postMessage({ path: "/api/simplify", body: {} }); })`,
    p.worlds.at(-1).id
  );
  is(forced.type === "fail" && gloss.asked().length === 0, "the worker refuses to send anything too, whatever a page asks", forced);

  /* ---- allowing, both levels, back again ---- */
  await b.pressButton(p);
  await p.until(async () => /Can Gloss/.test(await text(p)));
  await p.press("text:Allow and continue");
  is(await rewritten(p, "PLAIN"), "allowing it rewrites every paragraph", await words(p));
  const sent = JSON.parse(askedFor("/api/simplify")[0].body);
  is(sent.doc.items.some((i) => i.text === PARAGRAPHS[0]) && !JSON.stringify(gloss.asked()).includes(site.url), "what goes out is the article's text, without the page's address");
  is(await p.until(async () => /It is about tides\./.test(await text(p))), "the panel shows the summary");
  is(/Free reading today: 75% left/.test(await text(p)), "and what is left of the free reading", await text(p));
  const face = await p.until(async () => ((await p.run(`[...document.fonts].filter((f) => /Gloss/.test(f.family) && f.status === "loaded").length`)) >= 2 ? "yes" : ""));
  is(face === "yes", "Gloss's own type loads, even on a page that allows none", await p.run(`[...document.fonts].map((f) => f.family + " " + f.status)`));
  is(!(await p.run(`document.querySelector("#gloss-extension-style").textContent`)).includes(b.id), "a page can't learn the extension's id from it");
  await b.pressButton(p);
  is(await rewritten(p, "FIVE"), "the next press is Like I'm 5");
  await b.pressButton(p);
  is(await p.until(async () => (await words(p)).includes(PARAGRAPHS[4])), "and the next the author's words");

  /* ---- a selection ---- */
  await sleep(900);
  await p.run(`(() => { const r = document.createRange(); r.selectNodeContents([...document.querySelectorAll("article p")].filter((e) => e.offsetHeight)[2]); getSelection().removeAllRanges(); getSelection().addRange(r); document.dispatchEvent(new KeyboardEvent("keyup")); })()`);
  await p.key("Shift", "ShiftLeft", 16);
  const w = await b.worker();
  await p.gloss(`g.explain()`);
  is(await p.until(async () => /ANSWER about/.test(await text(p))), "a selection is explained", await text(p));
  await p.key("Escape", "Escape", 27);

  /* ---- keeping, and coming back ---- */
  await p.press(`[aria-label="Close Gloss and restore the page"]`);
  await sleep(900);
  is((await p.run("document.body.innerHTML")) === before, "closing gives the page back exactly");
  await p.until(async () => (await w.run(`chrome.storage.local.get("pages").then((x) => x.pages?.length ?? 0)`)) === 1);
  let n = askedFor("/api/simplify").length;
  await p.goto(`${site.url}/tides`);
  await b.pressButton(p);
  is((await rewritten(p, "FIVE")) && askedFor("/api/simplify").length === n, "coming back opens at the same level, from what was kept");

  /* ---- storage is closed to pages ---- */
  const peek = await p.run(`chrome.storage.local.get(null).then((x) => "read " + Object.keys(x), (e) => "refused")`, p.worlds.at(-1).id);
  is(peek === "refused", "a page's script can't read the extension's storage", peek);
  const steal = await p.run(`Promise.all([chrome.runtime.sendMessage({ type: "saveKey", key: "" }), chrome.runtime.sendMessage({ type: "keptCount" }), chrome.runtime.sendMessage({ type: "pageGet", path: "@evil/../tides" })]).then(JSON.stringify)`, p.worlds.at(-1).id);
  is(steal === "[null,null,null]", "nor use what only the settings page may", steal);
  const tabs = (await b.targets()).length;
  await p.run(`chrome.runtime.sendMessage({ type: "open", path: "https://example.com/" })`, p.worlds.at(-1).id);
  await sleep(300);
  is((await b.targets()).length === tabs, "nor open anything but the Gloss site");

  }),
  group("The reader's key and settings", async ({ b, gloss, site, is, text, rewritten }) => {
  /** Past the permission, as for anyone who has used Gloss before. */
  const w = await b.worker();
  await w.run(`chrome.storage.local.set({ agreed: 1 })`);
  const p = await b.open();
  /* ---- out of free reading, then a key ---- */
  gloss.state.mode = "spent";
  await p.goto(`${site.url}/tides?again`);
  await b.pressButton(p);
  is(await p.until(async () => /You've used today's free reading/.test(await text(p))), "out of free reading, it says so", await text(p));
  await p.press("text:Add your key");
  const keyT = await p.until(async () => (await b.targets()).find((t) => t.url.endsWith("/key.html")));
  is(keyT, "Add your key opens the key window");
  const keyW = await b.attach(keyT.targetId);
  await keyW.until(`document.activeElement?.id === "key"`);
  const submit = (k) => keyW.run(`(() => { document.getElementById("key").value = ${JSON.stringify(k)}; document.getElementById("form").requestSubmit(); })()`);
  await submit("nope");
  is(await keyW.until(`/didn't accept/.test(document.getElementById("msg").textContent)`), "a wrong key is turned away");
  is((await w.run(`chrome.storage.local.get(null).then((x) => "key" in x)`)) === false, "and not kept");
  await submit(gloss.state.goodKey);
  is(await rewritten(p, "PLAIN"), "a good key picks up where Gloss stopped, by itself", await text(p));
  is(gloss.asked().at(-1).auth === `Bearer ${gloss.state.goodKey}`, "and goes along with the requests");
  const stored = await w.run(`chrome.storage.local.get(null).then(JSON.stringify)`);
  is(!stored.includes(gloss.state.goodKey) && JSON.parse(stored).key?.data, "it is stored encrypted");

  /* ---- a key from version 1.0 ---- */
  await w.run(`chrome.storage.local.remove("key").then(() => chrome.storage.local.set({ apiKey: "${gloss.state.goodKey}", server: "https://old.example" }))`);
  await p.goto(`${site.url}/tides?moved`);
  await b.pressButton(p);
  await rewritten(p, "PLAIN");
  const moved = JSON.parse(await w.run(`chrome.storage.local.get(null).then(JSON.stringify)`));
  is(gloss.asked().at(-1).auth === `Bearer ${gloss.state.goodKey}` && !("apiKey" in moved) && moved.key?.data, "a key kept by version 1.0 still works, and is encrypted from then on");

  /* ---- settings ---- */
  const o = await b.open(`chrome-extension://${b.id}/options.html`);
  is(await o.until(`!document.getElementById("own").hidden && /(pages|one page) are kept/.test(document.getElementById("kept").textContent)`), "settings show the key is there and what is kept", await o.run("document.body.innerText"));
  is(!(await o.run("document.documentElement.outerHTML + [...document.querySelectorAll('input')].map((i) => i.value)")).includes(gloss.state.goodKey), "without showing the key");
  await o.run(`document.getElementById("removeKey").click()`);
  is(await o.until(`document.getElementById("own").hidden && !document.getElementById("own").offsetHeight`), "the key can be removed");
  await o.run(`document.getElementById("forget").click()`);
  is(await o.until(`document.getElementById("forget").hidden`), "kept pages can be cleared");
  is(!Object.keys(JSON.parse(await w.run(`chrome.storage.local.get(null).then(JSON.stringify)`))).some((k) => /^(page|key|apiKey)/.test(k)), "and both are gone from storage");
  await o.run(`document.getElementById("disagree").click()`);
  await o.until(`document.getElementById("disagree").hidden`);
  gloss.state.mode = "ok";
  const n = gloss.seen.length;
  await p.goto(`${site.url}/tides?asked`);
  await b.pressButton(p);
  is((await p.until(async () => /Can Gloss read/.test(await text(p)))) && !gloss.seen.slice(n).some((r) => /simpl|ask/.test(r.url)), "taking permission back makes Gloss ask again", await text(p));
  await p.press("text:Allow and continue");
  await rewritten(p, "PLAIN");

  }),
  group("Trouble, odd pages and updates", async ({ b, gloss, site, is, text, words, rewritten }) => {
  /** Past the permission, as for anyone who has used Gloss before. */
  const w = await b.worker();
  await w.run(`chrome.storage.local.set({ agreed: 1 })`);
  const p = await b.open();
  /* ---- trouble ---- */
  gloss.state.mode = "down";
  await p.goto(`${site.url}/tides?down`);
  await b.pressButton(p);
  is(await p.until(async () => /having a moment/.test(await text(p))), "when the server fails, it says so");
  gloss.state.mode = "ok";
  await p.press("text:Try again");
  is(await rewritten(p, "PLAIN"), "and Try again works");

  /* ---- closed while it is still opening ---- */
  await p.press(`[aria-label="Close Gloss and restore the page"]`);
  await sleep(600);
  const calm = await p.run("document.body.innerHTML");
  await p.gloss(`(void g.toggle(), new Promise((r) => { const t = setInterval(() => g.active && (clearInterval(t), g.close(), r()), 0); }))`);
  await sleep(900);
  is((await p.run("document.body.innerHTML")) === calm, "closed before it has opened, it leaves the page alone");

  /* ---- pages without an article ---- */
  await p.goto(`${site.url}/list`);
  await b.pressButton(p);
  is(await p.until(async () => /didn't find an article/.test(await text(p))), "a page without an article says what to do instead", await text(p));
  await p.goto(`${site.url}/file.pdf`);
  await b.pressButton(p);
  is(await p.until(async () => /This is a PDF/.test(await text(p))), "a PDF points to the site, which can read it", await text(p));
  await p.goto("chrome://version/");
  await b.pressButton(p);
  is(await p.until(async () => (await b.targets()).some((t) => t.url.endsWith("/cannot-read.html"))), "a page of the browser's own says why it can't be read");

  /* ---- an update while a page is open ---- */
  await p.goto(`${site.url}/tides?update`);
  const fresh = await p.run("document.body.innerHTML");
  await b.pressButton(p);
  await rewritten(p, "PLAIN");
  await b.reload();
  await sleep(1500);
  await p.gloss(`g.setLevel("five")`).catch(() => {});
  is(await p.until(async () => /Gloss was just updated/.test((await p.run(`(() => window.__glossExtension.ui.root.innerText)()`, p.worlds[0].id)) ?? "")), "after an update, the copy left on a page says so");
  await b.pressButton(p);
  // The old copy's words are still on the page for a moment: wait for the new one to take over.
  await p.until(async () => p.worlds.length > 1 && (await p.gloss("g.active && !g.opening")));
  is(await p.until(async () => /(PLAIN|FIVE) version of ¶6/.test(await words(p)) && (await p.gloss("g.views.size"))), "the button works there again");
  is((await p.run(`document.querySelectorAll("gloss-ui").length`)) === 1, "with one Gloss on the page, not two", await p.run(`document.querySelectorAll("gloss-ui").length`));
  await p.press(`[aria-label="Close Gloss and restore the page"]`);
  await sleep(900);
  is((await p.run("document.body.innerHTML")) === fresh, "and closing still gives the page back exactly", await p.run("document.body.innerHTML"));

  }),
]);
console.log(bad ? `\n${bad} failed` : "\nAll good");
process.exit(bad ? 1 : 0);
