// Two servers for the tests: a stand-in for Gloss's, which answers at once and writes down
// everything it is sent, and a site with an article on it, under the strictest page rules.
import { createServer } from "node:http";

const listen = (handler) =>
  new Promise((resolve) => {
    const s = createServer(handler).listen(0, "127.0.0.1", () => resolve({ port: s.address().port, close: () => (s.closeAllConnections(), s.close()) }));
  });
const body = async (req) => {
  let s = "";
  for await (const c of req) s += c;
  return s;
};

/** `mode` is what the server does next: "ok", "spent" (no free reading left) or "down". */
export async function glossServer() {
  const seen = [];
  const state = { mode: "ok", goodKey: "test-key-that-works" };
  const s = await listen(async (req, res) => {
    const raw = await body(req);
    seen.push({ method: req.method, url: req.url, auth: req.headers.authorization ?? null, body: raw, cookie: req.headers.cookie ?? null });
    const json = (status, o, head = {}) => res.writeHead(status, { "Content-Type": "application/json", ...head }).end(JSON.stringify(o));
    const path = req.url.split("?")[0];
    if (path === "/api/key") {
      if (req.method === "POST") return json(200, { ok: JSON.parse(raw).apiKey === state.goodKey });
      return json(200, { house: true, free: { left: state.mode === "spent" ? 0 : 0.8, signedIn: false } });
    }
    if (path.startsWith("/api/")) {
      if (state.mode === "down") return json(502, { error: "The model is having a moment. Try again." });
      if (state.mode === "spent" && !req.headers.authorization) return json(429, { error: "That's today's free reading.", code: "need_key", reason: "reader", signIn: true });
      const j = JSON.parse(raw);
      const free = req.headers.authorization ? {} : { "X-Free-Left": "0.750" };
      if (path === "/api/simple") return json(200, { primer: { gist: "It is about tides.", five: "The sea goes up and down.", terms: [{ term: "syzygy", plain: "When the sun, moon and Earth line up.", five: "All in a row." }] } }, free);
      res.writeHead(200, { "Content-Type": "text/event-stream", ...free });
      const say = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
      if (path === "/api/simplify") for (const k of j.keys) say({ type: "item", k, text: `${j.level === "five" ? "FIVE" : "PLAIN"} version of ${k}, near a syzygy.` });
      else say({ type: "content", text: `ANSWER about ${j.thread.quote.slice(0, 20)}` });
      say({ type: "done" });
      return res.end();
    }
    res.writeHead(200, { "Content-Type": "text/html" }).end(`<!doctype html><title>Gloss site</title><h1>${path}</h1>`);
  });
  return { ...s, seen, state, url: `http://localhost:${s.port}`, asked: () => seen.filter((r) => r.url.startsWith("/api/")) };
}

export const PARAGRAPHS = [
  "The tide is the regular rise and fall of the sea, caused by the gravitational attraction of the moon and, to a lesser extent, of the sun upon the rotating Earth.",
  "When the three bodies stand in a line, an arrangement called syzygy, their pulls combine and the range between high and low water reaches its greatest extent.",
  "At the quarters of the moon the two attractions are at right angles, and the resulting neap tides are correspondingly feeble in their amplitude along most coasts.",
  "Local geography modifies this theoretical picture enormously: funnel-shaped estuaries amplify the wave, whereas nearly enclosed seas scarcely register it at all.",
  "Mariners compiled tables of these movements centuries before the mechanism was understood, relying upon patient observation of particular harbours over many years.",
];

export async function articleSite() {
  const s = await listen((req, res) => {
    if (req.url.startsWith("/file.pdf")) return res.writeHead(200, { "Content-Type": "application/pdf" }).end(PDF);
    const page =
      req.url.startsWith("/list") ? "<ul><li><a href=/a>One</a></li><li><a href=/b>Two</a></li></ul>"
      : `<article><h1>On the tides</h1><p class=by>By A. Mariner</p>${PARAGRAPHS.map((p) => `<p>${p}</p>`).join("")}</article>`;
    res
      .writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'none'; connect-src 'none'; font-src 'none'; require-trusted-types-for 'script'" })
      .end(`<!doctype html><html lang=en><title>On the tides</title><style>body{font:18px/1.6 Georgia,serif;max-width:640px;margin:48px 60px;color:#222;background:#fff}</style>${page}`);
  });
  return { ...s, url: `http://localhost:${s.port}` };
}

const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 300]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF");
