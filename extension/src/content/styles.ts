/**
 * Two stylesheets. PAGE_CSS goes into the page itself and only ever names
 * Gloss's own elements (gloss-text, gloss-term...) and attributes, so the
 * site's styles are untouched. UI_CSS lives inside Gloss's shadow root, where
 * the site's styles can't reach it.
 */

export const PEN = { light: "#c1401b", dark: "#ef7a50" };
export const PEN_TEXT = { light: "#a9361a", dark: "#f28b65" };

export const pageCss = (pen: string) => `
:root {
  --gloss-pen: ${pen};
  --gloss-pen-line: color-mix(in oklab, ${pen} 60%, transparent);
  --gloss-pen-wash: color-mix(in oklab, ${pen} 13%, transparent);
}
gloss-text { display: block; }
/* A paragraph Gloss wrapped where the page sets them apart only with blank lines: the blank line becomes its margin. */
gloss-run { display: block; margin: 0 0 1lh; }
[data-gloss-runs] > br { display: none; }
gloss-term {
  text-decoration-line: underline;
  text-decoration-style: dotted;
  text-decoration-color: var(--gloss-pen-line);
  text-decoration-thickness: 1.5px;
  text-underline-offset: 0.24em;
  text-decoration-skip-ink: none;
  border-radius: 3px;
  cursor: help;
  transition: background-color 0.15s ease;
}
gloss-term:hover, gloss-term[data-on] { background-color: var(--gloss-pen-wash); }
gloss-term[data-found] { animation: gloss-found 1.8s ease-out; }
gloss-bar {
  position: absolute;
  left: -16px;
  top: 0.35em;
  bottom: 0.35em;
  width: 2px;
  border-radius: 2px;
  background: var(--gloss-pen);
  opacity: 0.5;
  pointer-events: none;
  animation: gloss-bar-in 0.7s cubic-bezier(0.22, 1, 0.36, 1) both;
  transform-origin: top;
}
gloss-note {
  display: block;
  position: relative;
  margin: 0 0 0.75em;
  padding-left: 16px;
  font-style: italic;
  font-size: 0.94em;
  line-height: 1.5;
  opacity: 0.88;
  animation: gloss-note-in 0.6s cubic-bezier(0.16, 1, 0.3, 1) both;
}
gloss-note::before {
  content: "";
  position: absolute;
  left: 2px;
  top: 0.62em;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--gloss-pen);
}
[data-gloss-hidden] { display: none !important; }
[data-gloss-reading] {
  -webkit-mask-image: linear-gradient(100deg, #000 38%, rgb(0 0 0 / 0.32) 50%, #000 62%);
  mask-image: linear-gradient(100deg, #000 38%, rgb(0 0 0 / 0.32) 50%, #000 62%);
  -webkit-mask-size: 300% 100%;
  mask-size: 300% 100%;
  animation: gloss-reread 1.7s linear infinite;
}
[data-gloss-flash] { animation: gloss-flash 1.8s ease-out; border-radius: 4px; }
@keyframes gloss-reread {
  from { -webkit-mask-position: 100% 0; mask-position: 100% 0; }
  to { -webkit-mask-position: 0 0; mask-position: 0 0; }
}
@keyframes gloss-bar-in { from { transform: scaleY(0); opacity: 0; } }
@keyframes gloss-note-in { from { opacity: 0; transform: translateY(-4px); filter: blur(3px); } }
@keyframes gloss-found { 0%, 35% { background-color: color-mix(in oklab, var(--gloss-pen) 28%, transparent); } }
@keyframes gloss-flash { 0%, 30% { background-color: var(--gloss-pen-wash); } 100% { background-color: transparent; } }
@media (prefers-reduced-motion: reduce) {
  [data-gloss-reading] { animation: none; -webkit-mask-image: none; mask-image: none; opacity: 0.6; }
  gloss-bar, gloss-note, gloss-term[data-found], [data-gloss-flash] { animation: none; }
}
`;

export const fontsCss = (url: (p: string) => string) => `
@font-face { font-family: "Gloss Serif"; font-style: normal; font-weight: 400 500; font-display: swap; src: url(${url("fonts/newsreader.woff2")}) format("woff2"); }
@font-face { font-family: "Gloss Serif"; font-style: italic; font-weight: 400; font-display: swap; src: url(${url("fonts/newsreader-italic.woff2")}) format("woff2"); }
@font-face { font-family: "Gloss Sans"; font-style: normal; font-weight: 400 600; font-display: swap; src: url(${url("fonts/schibsted.woff2")}) format("woff2"); }
`;

export const UI_CSS = `
:host { all: initial; }
.root {
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-spring: cubic-bezier(0.34, 1.4, 0.64, 1);
  --serif: "Gloss Serif", "Iowan Old Style", Georgia, serif;
  --sans: "Gloss Sans", ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --bg: #f6f3ec; --raised: #fcfaf6; --sunk: #ede8dd;
  --ink: #1d1b18; --ink-2: #4b463f; --ink-3: #857e72; --ink-4: #aba394;
  --rule: #e5dfd2; --rule-strong: #d3cab8;
  --hl: rgb(242 196 56 / 0.46);
  --lens-bg: #1d1b18; --lens-fg: #f3efe6; --lens-mute: #9a9285; --lens-hover: #34312c;
  --shadow: 0 1px 1px rgb(40 30 20 / 0.04), 0 18px 44px -16px rgb(40 30 20 / 0.34), 0 3px 8px -3px rgb(40 30 20 / 0.1);
  --pen: ${PEN.light}; --pen-text: ${PEN_TEXT.light};
  font-family: var(--sans);
  font-size: 14px;
  line-height: 1.45;
  color: var(--ink);
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  text-align: left;
}
.root[data-theme="dark"] {
  --bg: #151412; --raised: #1d1b18; --sunk: #2a2723;
  --ink: #e9e3d6; --ink-2: #b6ae9e; --ink-3: #878073; --ink-4: #5b564d;
  --rule: #2f2c28; --rule-strong: #3e3a34;
  --hl: rgb(240 196 70 / 0.24);
  --lens-bg: #ece6d9; --lens-fg: #191714; --lens-mute: #7d766a; --lens-hover: #d6cfbf;
  --shadow: 0 1px 1px rgb(0 0 0 / 0.3), 0 20px 48px -14px rgb(0 0 0 / 0.7), 0 3px 8px -3px rgb(0 0 0 / 0.4);
  --pen: ${PEN.dark}; --pen-text: ${PEN_TEXT.dark};
}
.root { --pen-line: color-mix(in oklab, var(--pen) 55%, transparent); --pen-wash: color-mix(in oklab, var(--pen) 11%, transparent); }
*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
button { font: inherit; color: inherit; background: none; border: 0; cursor: pointer; text-align: inherit; }
a { color: inherit; }
[hidden] { display: none !important; }
:focus-visible { outline: 2px solid var(--pen-line); outline-offset: 2px; border-radius: 6px; }

.card {
  background: var(--raised);
  border: 1px solid var(--rule);
  border-radius: 16px;
  box-shadow: var(--shadow);
}

/* ---------------- the panel ---------------- */
.panel {
  position: fixed;
  top: 16px;
  right: 16px;
  width: 340px;
  max-height: calc(100vh - 32px);
  display: flex;
  flex-direction: column;
  overflow: hidden;
  animation: panel-in 0.5s var(--ease-out) both;
}
.panel.is-leaving { animation: panel-out 0.22s ease-in both; }
@keyframes panel-in { from { opacity: 0; transform: translateY(-10px) scale(0.98); filter: blur(6px); } }
@keyframes panel-out { to { opacity: 0; transform: translateY(-6px) scale(0.98); filter: blur(4px); } }
.head { display: flex; align-items: center; gap: 8px; padding: 12px 10px 0 16px; }
.brand { display: inline-flex; align-items: center; gap: 9px; font-family: var(--serif); font-size: 19px; line-height: 1; letter-spacing: -0.01em; color: var(--ink); }
.mark { width: 9px; height: 9px; border-radius: 50%; background: var(--pen); flex: none; }
.mark.is-busy { animation: breathe 1.4s ease-in-out infinite; }
@keyframes breathe { 50% { transform: scale(0.7); opacity: 0.55; } }
.head .grow { flex: 1; }
.icon-btn { width: 30px; height: 30px; border-radius: 9px; display: inline-grid; place-items: center; color: var(--ink-3); transition: background-color 0.15s, color 0.15s; }
.icon-btn:hover { background: var(--sunk); color: var(--ink); }
.icon-btn svg { width: 16px; height: 16px; }

.levels { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); margin: 12px 12px 0; padding: 3px; border-radius: 11px; background: var(--sunk); }
.levels button { position: relative; z-index: 1; height: 30px; border-radius: 8px; font-size: 12.5px; font-weight: 500; text-align: center; color: var(--ink-3); white-space: nowrap; transition: color 0.2s; }
.levels button:hover { color: var(--ink); }
.levels button[aria-checked="true"] { color: var(--ink); }
.thumb { position: absolute; top: 3px; bottom: 3px; left: 0; border-radius: 8px; background: var(--raised); box-shadow: 0 1px 2px rgb(0 0 0 / 0.08), 0 0 0 1px var(--rule); transition: transform 0.36s var(--ease-out), width 0.36s var(--ease-out); }

.progress { margin: 12px 16px 0; height: 2px; border-radius: 2px; background: var(--sunk); overflow: hidden; }
.progress > span { display: block; height: 100%; width: 0; background: var(--pen); border-radius: 2px; transition: width 0.6s var(--ease-out); }
.status { margin: 7px 16px 0; font-size: 12px; color: var(--ink-3); }

.body { padding: 16px 16px 18px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.label { font-size: 12.5px; font-weight: 500; color: var(--ink-3); }
.gist { margin-top: 6px; font-family: var(--serif); font-size: 16px; line-height: 1.56; color: var(--ink); text-wrap: pretty; animation: rise 0.5s var(--ease-out) both; }
@keyframes rise { from { opacity: 0; transform: translateY(4px); } }
.lines { margin-top: 10px; display: grid; gap: 8px; }
.line { height: 13px; border-radius: 6px; background: linear-gradient(90deg, var(--sunk) 30%, color-mix(in oklab, var(--sunk) 40%, var(--raised)) 50%, var(--sunk) 70%) 0 0 / 300% 100%; animation: sheen 1.5s linear infinite; }
@keyframes sheen { from { background-position: 100% 0; } to { background-position: 0 0; } }
.reading { margin-top: 10px; font-size: 12px; color: var(--ink-4); }

.terms-head { margin-top: 20px; display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.switch { display: inline-flex; align-items: center; gap: 8px; font-size: 12.5px; color: var(--ink-3); }
.switch:hover { color: var(--ink); }
.track { position: relative; width: 30px; height: 18px; border-radius: 999px; background: var(--rule-strong); transition: background-color 0.2s; flex: none; }
.track > span { position: absolute; left: 2px; top: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--raised); box-shadow: 0 1px 2px rgb(0 0 0 / 0.2); transition: transform 0.22s var(--ease-out); }
.switch[aria-checked="true"] .track { background: var(--pen); }
.switch[aria-checked="true"] .track > span { transform: translateX(12px); }
.terms { list-style: none; margin-top: 10px; display: grid; gap: 4px; }
.term { display: block; width: 100%; padding: 6px 8px; margin: 0 -8px; width: calc(100% + 16px); border-radius: 9px; font-size: 13.5px; line-height: 1.45; transition: background-color 0.15s; animation: rise 0.45s var(--ease-out) both; }
.term:hover { background: var(--sunk); }
.term b { font-weight: 500; color: var(--ink); text-decoration: underline dotted var(--pen-line); text-decoration-thickness: 1.5px; text-underline-offset: 3px; }
.term span { display: block; margin-top: 1px; color: var(--ink-2); }
.more { margin-top: 8px; font-size: 12.5px; font-weight: 500; color: var(--ink-3); text-decoration: underline; text-decoration-color: var(--rule-strong); text-underline-offset: 4px; }
.more:hover { color: var(--ink); }

.trouble { margin-top: 14px; padding: 12px 14px; border-radius: 12px; background: var(--pen-wash); font-size: 13px; line-height: 1.45; color: var(--pen-text); }
.body > .trouble:first-child { margin-top: 0; }
.body > .trouble:first-child + * { margin-top: 16px; }
.trouble .acts { margin-top: 8px; display: flex; flex-wrap: wrap; gap: 4px 14px; }
.trouble button { font-weight: 500; color: var(--ink); text-decoration: underline; text-decoration-color: var(--rule-strong); text-underline-offset: 4px; }
.trouble.is-key { color: var(--ink-2); background: var(--sunk); }
.trouble .key-title { margin-bottom: 2px; font-weight: 500; color: var(--ink); }
.trouble.is-key .acts { margin-top: 10px; align-items: center; gap: 4px 16px; }
.trouble .key-add { height: 32px; padding: 0 14px; border-radius: 9px; background: var(--pen); color: #fff; text-decoration: none; }
.trouble .key-add:hover { filter: brightness(1.06); }
.empty { font-size: 14px; line-height: 1.5; color: var(--ink-2); }
.empty b { font-weight: 500; color: var(--ink); }

.credit { padding: 10px 16px 12px; border-top: 1px solid var(--rule); font-size: 12px; line-height: 1.3; color: var(--ink-3); }
.credit-row { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; }
.credit-add { flex: none; font-weight: 500; color: var(--ink-2); text-decoration: underline; text-decoration-color: var(--rule-strong); text-underline-offset: 3px; }
.credit-add:hover { color: var(--ink); }
.credit .meter { display: block; margin-top: 7px; height: 3px; border-radius: 3px; background: var(--sunk); overflow: hidden; }
.credit .meter > span { display: block; height: 100%; border-radius: 3px; background: var(--ink-4); transition: width 0.6s var(--ease-out); }
.credit.is-low { color: var(--pen-text); }
.credit.is-low .meter > span { background: var(--pen); }

.foot { display: flex; align-items: center; gap: 6px; padding: 9px 10px 9px 16px; border-top: 1px solid var(--rule); font-size: 12.5px; color: var(--ink-3); }
.foot .link { display: inline-flex; align-items: center; gap: 4px; color: var(--ink-2); text-decoration: none; font-weight: 500; }
.foot .link:hover { color: var(--ink); }
.foot .link svg { width: 13px; height: 13px; }
.foot .grow { flex: 1; }
kbd { font: inherit; font-size: 11.5px; padding: 1px 6px; border-radius: 6px; background: var(--sunk); color: var(--ink-2); }

/* ---------------- permission, asked once ---------------- */
.permission { padding-bottom: 18px; overflow-y: auto; outline: none; }
.permission h2 { margin: 16px 16px 0; font-family: var(--serif); font-size: 21px; font-weight: 500; line-height: 1.2; letter-spacing: -0.01em; }
.permission p { margin: 10px 16px 0; font-size: 13.5px; line-height: 1.5; color: var(--ink-2); text-wrap: pretty; }
.permission .acts { display: flex; gap: 8px; margin: 18px 16px 0; }
.permission .acts button { height: 38px; padding: 0 16px; border-radius: 10px; font-size: 13.5px; font-weight: 500; background: var(--sunk); transition: filter 0.15s; }
.permission .acts .allow { flex: 1; text-align: center; background: var(--ink); color: var(--raised); }
.permission .acts button:hover { filter: brightness(0.96); }
.permission .acts .allow:hover { filter: brightness(1.15); }
.permission .policy { align-self: flex-start; margin: 14px 16px 0; font-size: 12.5px; color: var(--ink-3); text-decoration: underline; text-decoration-color: var(--rule-strong); text-underline-offset: 4px; }
.permission .policy:hover { color: var(--ink); }

/* ---------------- tucked away: a pill in the corner ---------------- */
.pill { position: fixed; top: 16px; right: 16px; height: 38px; padding: 0 14px 0 13px; border-radius: 999px; display: inline-flex; align-items: center; gap: 9px; font-size: 13px; font-weight: 500; animation: panel-in 0.4s var(--ease-out) both; }
.pill:hover { background: var(--bg); }

/* ---------------- a hard word, explained ---------------- */
.term-card { position: fixed; width: 320px; padding: 16px; border-radius: 14px; animation: pop-in 0.18s var(--ease-out) both; transform-origin: var(--origin, bottom center); }
@keyframes pop-in { from { opacity: 0; transform: scale(0.97); } }
.term-card .t { font-family: var(--serif); font-size: 19px; line-height: 1.2; color: var(--ink); }
.term-card .p { margin-top: 8px; font-size: 14px; line-height: 1.5; }
.term-card .five { margin-top: 10px; padding-left: 12px; border-left: 2px solid var(--pen-line); font-size: 13px; line-height: 1.5; font-style: italic; color: var(--ink-2); }
.term-card .ask { margin-top: 12px; display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 500; color: var(--pen-text); }
.term-card .ask:hover { text-decoration: underline; text-underline-offset: 4px; }
.term-card .ask svg { width: 13px; height: 13px; }

/* ---------------- the lens over a selection ---------------- */
.lens { position: fixed; display: flex; align-items: center; gap: 2px; padding: 4px; border-radius: 12px; background: var(--lens-bg); color: var(--lens-fg); box-shadow: var(--shadow); animation: lens-in 0.24s var(--ease-spring) both; transform-origin: var(--origin, bottom center); }
@keyframes lens-in { from { opacity: 0; transform: translateY(4px) scale(0.94); } }
.lens button { height: 30px; padding: 0 10px; border-radius: 8px; display: inline-flex; align-items: center; gap: 7px; font-size: 13px; font-weight: 500; white-space: nowrap; transition: background-color 0.12s; }
.lens button:hover { background: var(--lens-hover); }
.lens .sep { width: 1px; height: 16px; background: color-mix(in oklab, var(--lens-fg) 18%, transparent); margin: 0 2px; }

/* ---------------- an answer ---------------- */
.answer { position: fixed; width: 392px; max-height: min(64vh, 560px); display: flex; flex-direction: column; overflow: hidden; animation: pop-in 0.22s var(--ease-out) both; transform-origin: var(--origin, top center); }
.answer .top { display: flex; align-items: flex-start; gap: 10px; padding: 14px 10px 0 16px; }
.answer .what { font-size: 12.5px; font-weight: 500; color: var(--pen-text); display: inline-flex; align-items: center; gap: 7px; }
.answer .quote { margin-top: 6px; padding-left: 10px; border-left: 2px solid var(--pen-line); font-family: var(--serif); font-style: italic; font-size: 14px; line-height: 1.45; color: var(--ink-2); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.answer .scroll { padding: 12px 16px 16px; overflow-y: auto; overscroll-behavior: contain; scrollbar-width: thin; }
.answer .turn + .turn { margin-top: 14px; padding-top: 14px; border-top: 1px solid var(--rule); }
.answer .q { font-size: 13px; font-weight: 500; color: var(--ink-2); margin-bottom: 6px; }
.text { font-family: var(--serif); font-size: 15.5px; line-height: 1.56; color: var(--ink); text-wrap: pretty; }
.text p + p, .text p + ul, .text p + ol, .text ul + p, .text ol + p { margin-top: 0.6em; }
.text ul, .text ol { padding-left: 1.25em; }
.text li + li { margin-top: 0.25em; }
.text strong { font-weight: 500; }
.text mark { background: var(--hl); color: inherit; border-radius: 3px; padding: 0 1px; }
.text code { font: inherit; font-size: 0.92em; padding: 0 4px; border-radius: 5px; background: var(--sunk); }
.cite { display: inline-block; margin: 0 1px; padding: 0 5px; border-radius: 6px; background: var(--pen-wash); color: var(--pen-text); font-family: var(--sans); font-size: 11px; font-weight: 500; line-height: 17px; vertical-align: 1px; cursor: pointer; }
.cite:hover { background: color-mix(in oklab, var(--pen) 22%, transparent); }
.caret { display: inline-block; width: 7px; height: 7px; margin-left: 5px; border-radius: 50%; background: var(--pen); vertical-align: 1px; animation: breathe 1.1s ease-in-out infinite; }
.sources { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--rule); list-style: none; display: grid; gap: 4px; font-size: 12.5px; }
.sources a { color: var(--ink-2); text-decoration: none; }
.sources a:hover { color: var(--ink); text-decoration: underline; text-underline-offset: 3px; }
.follow { display: flex; gap: 6px; padding: 8px; border-top: 1px solid var(--rule); }
.follow input { flex: 1; min-width: 0; height: 36px; padding: 0 12px; border: 0; border-radius: 10px; background: var(--sunk); font: inherit; font-size: 13.5px; color: var(--ink); outline: none; }
.follow input::placeholder { color: var(--ink-4); }
.follow button { width: 36px; height: 36px; border-radius: 10px; display: grid; place-items: center; background: var(--ink); color: var(--raised); transition: opacity 0.15s; }
.follow button:disabled { opacity: 0.3; cursor: default; }
.follow button svg { width: 16px; height: 16px; }

/* ---------------- the reading line that passes over the article ---------------- */
.scan { position: fixed; height: 2px; border-radius: 2px; pointer-events: none; background: linear-gradient(90deg, transparent, var(--pen) 20%, var(--pen) 80%, transparent); box-shadow: 0 0 14px 1px var(--pen-line); opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .panel, .pill, .term-card, .lens, .answer, .gist, .term, .mark.is-busy, .line { animation: none !important; }
}
`;
