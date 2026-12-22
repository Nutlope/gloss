/**
 * Everything Gloss draws over a page, inside one shadow root: the panel, the
 * pill it tucks into, the card a hard word opens, the lens over a selection,
 * and the answer card. Plain DOM; the controller owns the state and calls in.
 */

import { LEVELS, type Level, type Term } from "../../../lib/simple";
import type { Source } from "../../../lib/models";
import { UI_CSS } from "./styles";
import type { Free } from "../shared";
import type { KeyWhy } from "../../../lib/key-need";

/* ---------------- small helpers ---------------- */

type Attrs = Record<string, string | number | boolean | undefined | ((e: Event) => void)>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === "function") el.addEventListener(k.replace(/^on/, "").toLowerCase(), v as EventListener);
    else if (k === "class") el.className = String(v);
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

const ICONS: Record<string, string> = {
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  minus: '<path d="M5 12h14"/>',
  out: '<path d="M7 7h10v10"/><path d="M7 17 17 7"/>',
  up: '<path d="m5 12 7-7 7 7"/><path d="M12 19V5"/>',
  sliders: '<path d="M20 7h-9"/><path d="M14 17H5"/><circle cx="17" cy="17" r="3"/><circle cx="7" cy="7" r="3"/>',
  ask: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/><path d="M8 12h8"/><path d="M12 8v8"/>',
  feather: '<path d="M12.67 19a2 2 0 0 0 1.416-.588l6.154-6.172a6 6 0 0 0-8.49-8.49L5.586 9.914A2 2 0 0 0 5 11.328V18a1 1 0 0 0 1 1z"/><path d="M16 8 2 22"/><path d="M17.5 15H9"/>',
};

export function icon(name: keyof typeof ICONS): SVGSVGElement {
  const t = document.createElement("template");
  t.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name]}</svg>`;
  return t.content.firstChild as SVGSVGElement;
}

/* ---------------- the answer's Markdown, a small subset ---------------- */

const TOKEN = /(\*\*[^*]+\*\*)|(\*[^*\s][^*]*\*)|(`[^`]+`)|(==[^=]+==)|(\[\s*¶[^\]]{0,60}\])|(¶\s?\d+(?:\s?-\s?\d+)?)|(\[\d{1,2}(?:\s*,\s*\d{1,2})*\])/g;

function inline(text: string, onCite: (n: number) => void, sources?: Source[]): Node[] {
  const out: Node[] = [];
  let last = 0;
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(text); m; m = TOKEN.exec(text)) {
    if (m.index > last) out.push(document.createTextNode(text.slice(last, m.index)));
    const tok = m[0];
    if (m[1]) out.push(h("strong", {}, tok.slice(2, -2)));
    else if (m[2]) out.push(h("em", {}, tok.slice(1, -1)));
    else if (m[3]) out.push(h("code", {}, tok.slice(1, -1)));
    else if (m[4]) out.push(h("mark", {}, tok.slice(2, -2)));
    else if (m[5] || m[6]) {
      const nums = [...tok.matchAll(/\d+/g)].map((d) => Number(d[0]));
      const first = nums[0];
      if (first) out.push(h("button", { class: "cite", type: "button", onclick: () => onCite(first), title: "Show it on the page" }, `¶${nums.join("-")}`));
    } else if (m[7]) {
      const found = (tok.match(/\d+/g) ?? []).map((d) => sources?.find((s) => s.n === Number(d)));
      if (found.length && found.every(Boolean)) for (const s of found) out.push(h("a", { class: "cite", href: s!.url, target: "_blank", rel: "noopener noreferrer", title: s!.title }, String(s!.n)));
      else out.push(document.createTextNode(tok));
    }
    last = m.index + tok.length;
  }
  if (last < text.length) out.push(document.createTextNode(text.slice(last)));
  return out;
}

/** Paragraphs and lists, with the house style's dashes taken out. */
export function markdown(text: string, streaming: boolean, onCite: (n: number) => void, sources?: Source[]): HTMLElement {
  const root = h("div", { class: "text" });
  const clean = text.replace(/\s*\u2014\s*/g, ", ").replace(/(\d)\s*\u2013\s*(\d)/g, "$1-$2").replace(/\u2013/g, "-");
  const blocks = clean.split(/\n{2,}/).map((c) => c.split("\n").filter((l) => l.trim())).filter((l) => l.length);
  const bullet = /^\s*([-*•]|\d+[.)])\s+/;
  blocks.forEach((lines) => {
    const items = lines.every((l) => bullet.test(l));
    if (items) {
      const list = h(/^\s*\d/.test(lines[0]) ? "ol" : "ul");
      for (const l of lines) list.append(h("li", {}, ...inline(l.replace(bullet, ""), onCite, sources)));
      root.append(list);
    } else root.append(h("p", {}, ...inline(lines.join(" "), onCite, sources)));
  });
  if (streaming) {
    let at: Element | null = root.lastElementChild;
    if (at && (at.tagName === "UL" || at.tagName === "OL")) at = at.lastElementChild;
    (at ?? root.appendChild(h("p"))).append(h("span", { class: "caret", "aria-hidden": "true" }));
  }
  return root;
}

/* ---------------- state the panel shows ---------------- */

export type PrimerView = { status: "idle" | "loading" | "ready" | "error"; gist?: string; five?: string; terms?: Term[]; error?: Trouble };
export type Trouble = { text: string; needKey: boolean; signIn: boolean; why?: KeyWhy };
export type PanelState = {
  level: Level;
  found: boolean;
  primer: PrimerView;
  words: boolean;
  progress: { done: number; total: number } | null;
  error: Trouble | null;
  shortcut: string;
  /** Today's free reading on the shared key, or the reader's own key: the line above the foot. */
  credit: Free | null;
};
export type PanelActions = {
  level: (l: Level) => void;
  words: (on: boolean) => void;
  term: (i: number) => void;
  close: () => void;
  retry: () => void;
  options: () => void;
  /** The small window where the reader adds their Together key. */
  key: () => void;
  signIn: () => void;
  openInGloss: () => void;
  /** The reader opened the panel from the pill themselves. */
  expanded: () => void;
};

export type AnswerTurn = { question?: string; text: string; streaming: boolean; error?: Trouble; sources?: Source[] };
export type AnswerView = { title: string; quote?: string; turns: AnswerTurn[] };

/* ---------------- the UI ---------------- */

export class Ui {
  readonly host: HTMLElement;
  private root: HTMLElement;
  private panel: HTMLElement | null = null;
  private pill: HTMLElement | null = null;
  private sections = new Map<string, { sig: string; el: HTMLElement }>();
  private collapsed = false;
  private allTerms = false;
  private termCard: HTMLElement | null = null;
  private lens: HTMLElement | null = null;
  private answer: HTMLElement | null = null;
  private state: PanelState | null = null;

  constructor(private act: PanelActions) {
    this.host = document.createElement("gloss-ui");
    this.host.setAttribute("style", "all: initial; position: fixed; inset: 0 auto auto 0; width: 0; height: 0; z-index: 2147483646;");
    // Closed, so the page's own scripts can't reach in and press Gloss's buttons.
    const shadow = this.host.attachShadow({ mode: "closed" });
    shadow.append(h("style", {}, UI_CSS));
    this.root = h("div", { class: "root" });
    shadow.append(this.root);
  }

  mount(theme: "light" | "dark") {
    this.root.dataset.theme = theme;
    if (!this.host.isConnected) document.documentElement.append(this.host);
  }

  unmount() {
    this.panel = this.pill = this.termCard = this.lens = this.answer = null;
    this.sections.clear();
    this.permission?.done(false);
    this.root.replaceChildren();
    this.host.remove();
  }

  /** True for an event from inside Gloss's own UI. */
  owns(e: Event): boolean {
    return e.composedPath().includes(this.host);
  }

  get isCollapsed() {
    return this.collapsed;
  }

  setCollapsed(on: boolean) {
    if (on === this.collapsed) return;
    this.collapsed = on;
    if (this.state) this.render(this.state);
  }

  /* ---------- permission, the first time ---------- */

  private permission: { card: HTMLElement; done: (yes: boolean) => void } | null = null;

  /** Says what Gloss sends and where, and waits for the reader's answer. */
  askPermission(policy: () => void): Promise<boolean> {
    return new Promise((resolve) => {
      const before = document.activeElement as HTMLElement | null;
      const done = (yes: boolean) => {
        if (!this.permission) return;
        this.permission.card.remove();
        this.permission = null;
        before?.focus?.({ preventScroll: true });
        resolve(yes);
      };
      // A real press only: a page must not be able to answer for the reader.
      const press = (yes: boolean) => (e: Event) => e.isTrusted && done(yes);
      const card = h(
        "section",
        { class: "card panel permission", role: "dialog", tabindex: -1, "aria-labelledby": "gloss-permission", "aria-describedby": "gloss-permission-text" },
        h("div", { class: "head" }, h("span", { class: "brand" }, h("span", { class: "mark" }), "Gloss")),
        h("h2", { id: "gloss-permission" }, "Can Gloss read this page?"),
        h(
          "div",
          { id: "gloss-permission-text" },
          h("p", {}, "To explain a page, Gloss sends its text to the Gloss server, and Together AI's models write the simpler version."),
          h("p", {}, "Questions you ask go there too, and some are looked up on the web through Exa."),
          h("p", {}, "It only happens on pages where you open Gloss. We don't keep the text or sell it.")
        ),
        h("div", { class: "acts" }, h("button", { class: "allow", type: "button", onclick: press(true) }, "Allow and continue"), h("button", { type: "button", onclick: press(false) }, "Not now")),
        h("button", { class: "policy", type: "button", onclick: policy }, "Privacy policy")
      );
      card.addEventListener("keydown", (e) => {
        if (e.key === "Escape") done(false);
        e.stopPropagation();
      });
      this.permission = { card, done };
      this.root.append(card);
      // The card and not the button: a space meant to scroll the page must not agree to anything.
      card.focus({ preventScroll: true });
    });
  }

  /* ---------- the panel ---------- */

  render(s: PanelState) {
    this.state = s;
    if (this.collapsed) {
      this.panel?.remove();
      this.panel = null;
      this.sections.clear();
      if (!this.pill) {
        this.pill = h("button", { class: "card pill", type: "button", onclick: () => (this.setCollapsed(false), this.act.expanded()), "aria-label": "Show Gloss" }, h("span", { class: "mark" }), h("span", { class: "pill-label" }));
        this.root.append(this.pill);
      }
      this.pill.querySelector(".mark")!.classList.toggle("is-busy", Boolean(s.progress && s.progress.done < s.progress.total));
      this.pill.querySelector(".pill-label")!.textContent = LEVELS.find((l) => l.key === s.level)!.label;
      return;
    }
    this.pill?.remove();
    this.pill = null;
    if (!this.panel) {
      this.panel = h("section", { class: "card panel", "aria-label": "Gloss" });
      this.root.append(this.panel);
    }
    const busy = Boolean(s.progress && s.progress.done < s.progress.total) || s.primer.status === "loading";
    this.section("head", `${busy}`, () =>
      h(
        "div",
        { class: "head" },
        h("span", { class: "brand" }, h("span", { class: `mark${busy ? " is-busy" : ""}` }), "Gloss"),
        h("span", { class: "grow" }),
        h("button", { class: "icon-btn", type: "button", "aria-label": "Tuck Gloss away", title: "Tuck away", onclick: () => this.setCollapsed(true) }, icon("minus")),
        h("button", { class: "icon-btn", type: "button", "aria-label": "Close Gloss and restore the page", title: "Close and restore the page", onclick: () => this.act.close() }, icon("x"))
      )
    );
    this.section("levels", `${s.found}`, () => (s.found ? this.levels() : h("div")));
    this.moveThumb(s.level);
    // Stopped for want of a key: nothing more is coming, so no bar beside the card that says so.
    const p = s.error?.needKey ? null : s.progress;
    this.section("progress", p && p.done < p.total ? `${p.done}/${p.total}` : "", () =>
      p && p.done < p.total
        ? h(
            "div",
            {},
            h("div", { class: "progress", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": p.total, "aria-valuenow": p.done }, h("span", { style: `width:${Math.max(4, (p.done / p.total) * 100)}%` })),
            h("p", { class: "status" }, p.done ? `Rewriting: ${p.done} of ${p.total} done` : "Reading the page")
          )
        : h("div")
    );
    this.section("body", this.bodySig(s), () => this.body(s));
    const c = s.credit;
    // Out of free reading, the card in the body says so: the line would only repeat it.
    const out = Boolean(s.error?.needKey || s.primer.error?.needKey);
    this.section("credit", c && !c.own && c.left !== null && !out ? `${c.left.toFixed(2)}` : "", () => (out ? h("div") : this.credit(s)));
    this.section("foot", s.shortcut, () => this.foot(s));
  }

  private section(key: string, sig: string, make: () => HTMLElement) {
    const had = this.sections.get(key);
    if (had && had.sig === sig) return;
    const el = make();
    if (had) had.el.replaceWith(el);
    else this.panel!.append(el);
    this.sections.set(key, { sig, el });
  }

  private levels(): HTMLElement {
    const wrap = h("div", { class: "levels", role: "radiogroup", "aria-label": "Reading level" }, h("span", { class: "thumb", "aria-hidden": "true" }));
    for (const l of LEVELS) wrap.append(h("button", { type: "button", role: "radio", "data-level": l.key, title: l.hint, onclick: () => this.act.level(l.key) }, l.label));
    return wrap;
  }

  private moveThumb(level: Level) {
    const wrap = this.sections.get("levels")?.el;
    if (!wrap || !wrap.classList.contains("levels")) return;
    wrap.querySelectorAll<HTMLElement>("[data-level]").forEach((b) => b.setAttribute("aria-checked", String(b.dataset.level === level)));
    const place = () => {
      const b = wrap.querySelector<HTMLElement>(`[data-level="${level}"]`);
      const thumb = wrap.querySelector<HTMLElement>(".thumb");
      if (!b || !thumb || !b.offsetWidth) return;
      thumb.style.width = `${b.offsetWidth}px`;
      thumb.style.transform = `translateX(${b.offsetLeft}px)`;
    };
    place();
    requestAnimationFrame(place);
  }

  private bodySig(s: PanelState): string {
    const p = s.primer;
    return JSON.stringify([s.found, s.level === "five", p.status, p.gist, p.terms?.length, p.error?.text, s.words, this.allTerms, s.error?.text]);
  }

  private body(s: PanelState): HTMLElement {
    const body = h("div", { class: "body" });
    if (!s.found && document.contentType === "application/pdf") {
      body.append(h("p", { class: "empty" }, "This is a PDF, which Gloss reads on its own site. ", h("b", {}, "Open in Gloss"), " below takes you there with it."));
      return body;
    }
    if (!s.found) {
      body.append(
        h(
          "p",
          { class: "empty" },
          "Gloss didn't find an article on this page. ",
          h("b", {}, "Select any words"),
          " and Gloss will explain them."
        )
      );
      return body;
    }
    const p = s.primer;
    // Trouble with the rewrite comes first, above the summary, so its way on is never below the fold.
    if (s.error && s.level !== "original") body.append(this.trouble(s.error));
    // Only a summary gets the heading: a card saying the free reading is used up stands on its own.
    if (p.status !== "error") body.append(h("p", { class: "label" }, "Summary"));
    if (p.status === "loading" || p.status === "idle") {
      const lines = h("div", { class: "lines", "aria-busy": "true" });
      for (const w of [94, 88, 97, 60]) lines.append(h("div", { class: "line", style: `width:${w}%` }));
      body.append(lines, h("p", { class: "reading" }, "Reading it for you"));
    } else if (p.status === "error" && p.error && !(s.error && s.level !== "original" && (s.error.text === p.error.text || (s.error.needKey && p.error.needKey)))) body.append(this.trouble(p.error));
    else if (p.status === "ready") {
      body.append(h("p", { class: "gist" }, (s.level === "five" && p.five) || p.gist || ""));
      const terms = p.terms ?? [];
      if (terms.length) {
        body.append(
          h(
            "div",
            { class: "terms-head" },
            h("p", { class: "label" }, "Words to know"),
            h(
              "button",
              { class: "switch", type: "button", role: "switch", "aria-checked": String(s.words), title: "Hover one on the page to see what it means", onclick: () => this.act.words(!s.words) },
              h("span", { class: "track" }, h("span")),
              "Underline them"
            )
          )
        );
        const shown = this.allTerms ? terms : terms.slice(0, 5);
        const list = h("ul", { class: "terms" });
        shown.forEach((t, i) =>
          list.append(
            h(
              "li",
              {},
              h(
                "button",
                { class: "term", type: "button", style: `animation-delay:${Math.min(i, 8) * 40}ms`, title: "Find it on the page", onclick: () => this.act.term(i) },
                h("b", {}, t.term),
                h("span", {}, s.level === "five" && t.five ? t.five : t.plain)
              )
            )
          )
        );
        body.append(list);
        if (terms.length > 5)
          body.append(
            h(
              "button",
              {
                class: "more",
                type: "button",
                onclick: () => {
                  this.allTerms = !this.allTerms;
                  if (this.state) this.render(this.state);
                },
              },
              this.allTerms ? "Fewer" : `All ${terms.length} words`
            )
          );
      }
    }
    return body;
  }

  /** What is left of today's free reading, and the way to more. Nothing once the reader has their own key. */
  private credit(s: PanelState): HTMLElement {
    const c = s.credit;
    if (!c || c.own || c.left === null) return h("div");
    const pct = Math.round(Math.max(0, Math.min(1, c.left)) * 100);
    return h(
      "div",
      { class: `credit${c.left <= 0.25 ? " is-low" : ""}` },
      h(
        "div",
        { class: "credit-row" },
        h("span", {}, c.left > 0 ? `Free reading today: ${Math.max(1, pct)}% left` : "Today's free reading is used up"),
        h("button", { class: "credit-add", type: "button", onclick: () => this.act.key() }, "Add your key")
      ),
      h("span", { class: "meter", "aria-hidden": "true" }, h("span", { style: `width:${pct}%` }))
    );
  }

  private trouble(t: Trouble): HTMLElement {
    // Out of free reading: one clear way on. Gloss starts again by itself once the key is in.
    if (t.needKey)
      return h(
        "div",
        { class: "trouble is-key", role: "alert" },
        h("p", { class: "key-title" }, t.why === "everyone" ? "Free reading is resting right now" : t.why === "start" ? "Add your Together key to start" : "You've used today's free reading"),
        h("p", {}, t.why === "start" ? "Gloss runs on your own Together key here." : t.signIn ? "Add your Together key to keep going, or sign in to Gloss for more." : "Add your Together key to keep going."),
        h(
          "div",
          { class: "acts" },
          h("button", { class: "key-add", type: "button", onclick: () => this.act.key() }, "Add your key"),
          t.signIn ? h("button", { type: "button", onclick: () => this.act.signIn() }, "Sign in") : null
        )
      );
    const acts = h("div", { class: "acts" }, h("button", { type: "button", onclick: () => this.act.retry() }, "Try again"));
    return h("div", { class: "trouble", role: "alert" }, h("p", {}, t.text), acts);
  }

  private foot(s: PanelState): HTMLElement {
    return h(
      "div",
      { class: "foot" },
      h("a", { class: "link", href: "#", onclick: (e: Event) => (e.preventDefault(), this.act.openInGloss()), title: "Open this page in the Gloss reader" }, "Open in Gloss", icon("out")),
      h("span", { class: "grow" }),
      s.shortcut ? h("span", { title: "Switches between the rewrite and the author's words" }, h("kbd", {}, s.shortcut)) : null,
      h("button", { class: "icon-btn", type: "button", "aria-label": "Gloss settings", title: "Settings", onclick: () => this.act.options() }, icon("sliders"))
    );
  }

  /* ---------- the card a hard word opens ---------- */

  showTerm(t: Term, at: DOMRect, level: Level, onAsk: () => void, keep: (on: boolean) => void) {
    this.hideTerm();
    const w = 320;
    const left = Math.max(12, Math.min(innerWidth - w - 12, at.left + at.width / 2 - w / 2));
    const below = at.top < 240;
    const card = h(
      "div",
      { class: "card term-card", role: "tooltip", style: `left:${left}px;${below ? `top:${at.bottom + 10}px` : `bottom:${innerHeight - at.top + 10}px`};--origin:${below ? "top" : "bottom"} center` },
      h("p", { class: "t" }, t.term),
      h("p", { class: "p" }, level === "five" && t.five ? t.five : t.plain),
      level !== "five" && t.five ? h("p", { class: "five" }, t.five) : null,
      h("button", { class: "ask", type: "button", onclick: onAsk }, icon("ask"), "Ask more about it")
    );
    card.addEventListener("mouseenter", () => keep(true));
    card.addEventListener("mouseleave", () => keep(false));
    this.root.append(card);
    this.termCard = card;
  }

  hideTerm() {
    this.termCard?.remove();
    this.termCard = null;
  }

  /* ---------- the lens over a selection ---------- */

  showLens(at: DOMRect, on: { explain: () => void; simplify: () => void; ask: () => void }) {
    this.hideLens();
    const lens = h(
      "div",
      { class: "lens", role: "toolbar", "aria-label": "Gloss" },
      h("button", { type: "button", onclick: on.explain }, "Explain"),
      h("button", { type: "button", onclick: on.simplify }, "In plain words"),
      h("span", { class: "sep" }),
      h("button", { type: "button", onclick: on.ask }, "Ask")
    );
    // A click on the lens must not clear the selection it is about.
    lens.addEventListener("mousedown", (e) => e.preventDefault());
    this.root.append(lens);
    const r = lens.getBoundingClientRect();
    const above = at.top > r.height + 18;
    const left = Math.max(10, Math.min(innerWidth - r.width - 10, at.left + at.width / 2 - r.width / 2));
    lens.style.left = `${left}px`;
    lens.style.top = `${above ? at.top - r.height - 10 : at.bottom + 10}px`;
    lens.style.setProperty("--origin", `${above ? "bottom" : "top"} center`);
    this.lens = lens;
  }

  hideLens() {
    this.lens?.remove();
    this.lens = null;
  }

  get lensOpen() {
    return Boolean(this.lens);
  }

  /* ---------- an answer ---------- */

  private answerPlace: { left: number; top?: number; bottom?: number; origin: string } | null = null;

  showAnswer(at: DOMRect | null, view: AnswerView, on: { close: () => void; follow: (q: string) => void; cite: (n: number) => void }, focusInput = false) {
    this.hideAnswer();
    const w = 392;
    if (at) {
      const left = Math.max(12, Math.min(innerWidth - w - 12, at.left + at.width / 2 - w / 2));
      const below = innerHeight - at.bottom > 300 || at.top < 300;
      this.answerPlace = below ? { left, top: Math.min(at.bottom + 12, innerHeight - 220), origin: "top center" } : { left, bottom: innerHeight - at.top + 12, origin: "bottom center" };
    } else this.answerPlace = { left: innerWidth - w - 16, top: 16, origin: "top right" };
    const pl = this.answerPlace;
    const card = h("section", {
      class: "card answer",
      "aria-label": view.title,
      style: `left:${pl.left}px;${pl.top !== undefined ? `top:${pl.top}px` : `bottom:${pl.bottom}px`};--origin:${pl.origin}`,
    });
    const input = h("input", { type: "text", placeholder: "Ask a follow-up", "aria-label": "Ask a follow-up" }) as HTMLInputElement;
    const send = h("button", { type: "submit", "aria-label": "Ask", disabled: true }, icon("up")) as HTMLButtonElement;
    input.addEventListener("input", () => (send.disabled = !input.value.trim()));
    const form = h("form", { class: "follow" }, input, send);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const q = input.value.trim();
      if (!q) return;
      input.value = "";
      send.disabled = true;
      on.follow(q);
    });
    card.append(
      h(
        "div",
        { class: "top" },
        h("div", { style: "flex:1;min-width:0" }, h("p", { class: "what" }, h("span", { class: "mark", style: "width:7px;height:7px" }), view.title), view.quote ? h("p", { class: "quote" }, view.quote) : null),
        h("button", { class: "icon-btn", type: "button", "aria-label": "Close", onclick: on.close }, icon("x"))
      ),
      h("div", { class: "scroll" }),
      form
    );
    card.addEventListener("keydown", (e) => {
      if (e.key === "Escape") on.close();
      e.stopPropagation();
    });
    this.root.append(card);
    this.answer = card;
    this.updateAnswer(view, on.cite);
    if (focusInput) input.focus();
  }

  updateAnswer(view: AnswerView, cite: (n: number) => void) {
    const scroll = this.answer?.querySelector<HTMLElement>(".scroll");
    if (!scroll) return;
    const stick = scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 24;
    scroll.replaceChildren(
      ...view.turns.map((t) => {
        const turn = h("div", { class: "turn" });
        if (t.question) turn.append(h("p", { class: "q" }, t.question));
        if (t.error) turn.append(this.trouble(t.error));
        else turn.append(markdown(t.text, t.streaming, cite, t.sources));
        if (!t.streaming && t.sources?.length) {
          const list = h("ol", { class: "sources" });
          for (const s of t.sources) list.append(h("li", {}, h("a", { href: s.url, target: "_blank", rel: "noopener noreferrer" }, `${s.n}. ${s.title}`)));
          turn.append(list);
        }
        return turn;
      })
    );
    if (stick) scroll.scrollTop = scroll.scrollHeight;
  }

  hideAnswer() {
    this.answer?.remove();
    this.answer = null;
  }

  get answerOpen() {
    return Boolean(this.answer);
  }

  /** A pen line passes down over the article once, as Gloss starts reading it. */
  scan(column: DOMRect) {
    const top = Math.max(0, column.top);
    const bottom = Math.min(innerHeight, column.bottom);
    if (bottom - top < 80 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const line = h("div", { class: "scan", style: `left:${column.left - 12}px;width:${column.width + 24}px;top:${top}px` });
    this.root.append(line);
    line
      .animate(
        [
          { transform: "translateY(0)", opacity: 0 },
          { opacity: 0.9, offset: 0.12 },
          { opacity: 0.9, offset: 0.8 },
          { transform: `translateY(${bottom - top}px)`, opacity: 0 },
        ],
        { duration: 1100, easing: "cubic-bezier(0.45, 0, 0.25, 1)" }
      )
      .finished.finally(() => line.remove());
  }
}
