"use client";

import { useEffect, useState } from "react";
import { KeyRound } from "lucide-react";
import { validateKey } from "@/lib/ask";
import { BRAND } from "@/lib/brand";
import { Popover, barBtn } from "./Popover";

const STORAGE_KEY = "together:api-key";

/** Today's free use of the shared key, as the share still unspent (0 to 1). */
type Free = { left: number; signedIn: boolean };

type KeyState = "own" | "free" | "low" | "out";

/**
 * The key, and how much of today's free use is left as a thin ring around it
 * that empties as it is spent (in the pen's colour once it runs low). With the
 * reader's own key there is no limit to show: the key is lit instead.
 */
function KeyGlyph({ state, left }: { state: KeyState; left: number | null }) {
  const r = 11.6;
  const c = 2 * Math.PI * r;
  return (
    <span className={`key-glyph is-${state}`} aria-hidden>
      {state !== "own" && left !== null && (
        <svg viewBox="0 0 32 32" className="key-ring">
          <circle cx="16" cy="16" r={r} className="key-ring-track" />
          <circle cx="16" cy="16" r={r} className="key-ring-fill" strokeDasharray={`${Math.max(0, Math.min(1, left)) * c} ${c}`} />
        </svg>
      )}
      <KeyRound size={14.5} strokeWidth={1.9} />
    </span>
  );
}

/** Bring your own Together key. Stored in this browser only. A little reading a day is free without one. */
export function KeyMenu({ side, triggerClass = barBtn }: { side?: "below" | "above"; triggerClass?: string }) {
  const [key, setKey] = useState("");
  const [house, setHouse] = useState<boolean | null>(null);
  const [free, setFree] = useState<Free | null>(null);

  useEffect(() => {
    try {
      setKey(localStorage.getItem(STORAGE_KEY) ?? "");
    } catch {}
    fetch("/api/key")
      .then((r) => r.json())
      .then((j: { house?: boolean; free?: Free | null }) => {
        setHouse(Boolean(j.house));
        setFree(j.free ?? null);
      })
      .catch(() => setHouse(false));
    // Every answer on the shared key reports what is left.
    const onFree = (e: Event) => setFree((f) => (f ? { ...f, left: (e as CustomEvent<number>).detail } : f));
    window.addEventListener("gloss:free", onFree);
    return () => window.removeEventListener("gloss:free", onFree);
  }, []);

  const state: KeyState = key ? "own" : house === false || free?.left === 0 ? "out" : free && free.left <= 0.25 ? "low" : "free";
  const left = key ? null : house === false ? 0 : free ? free.left : null;
  const pct = free ? Math.max(1, Math.round(free.left * 100)) : null;
  const tip =
    state === "own" ? "Using your Together key" : state === "out" ? (house === false ? "Add your Together key" : "Today's free use is spent") : pct !== null ? `${pct}% of today's free use left` : "Your Together key";
  const hint = state === "own" ? "No daily limit" : state === "out" ? "Add your key to keep going" : "Add your key for no limit";

  return (
    <Popover label="Together API key" tip={tip} tipHint={hint} width={320} side={side} triggerClass={triggerClass} openOn="gloss:key" trigger={<KeyGlyph state={state} left={left} />}>
      {(close) => <KeyPanel current={key} house={house} free={free} onSave={(v) => setKey(v)} close={close} />}
    </Popover>
  );
}

function KeyPanel({ current, house, free, onSave, close }: { current: string; house: boolean | null; free: Free | null; onSave: (v: string) => void; close: () => void }) {
  const [draft, setDraft] = useState(current);
  const [state, setState] = useState<"idle" | "checking" | "bad">("idle");

  const save = async () => {
    const v = draft.trim();
    if (!v) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {}
      onSave("");
      close();
      return;
    }
    setState("checking");
    const ok = await validateKey(v);
    if (!ok) {
      setState("bad");
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, v);
    } catch {}
    onSave(v);
    close();
  };

  return (
    <div>
      <p className="text-[13.5px] font-medium text-ink">Your Together API key</p>
      <p className="mt-1 text-[12.5px] leading-snug text-ink-3">
        {current
          ? "Answers and reading aloud use your key, with no daily limit."
          : house && free
            ? `Free use resets each day${free.signedIn ? "" : ", and signing in doubles it"}. After that, answers need your key. Reading aloud always does.`
            : "Add your key to start asking."}
      </p>
      {!current && house && free && (
        <div className="mt-3">
          <div className="flex items-baseline justify-between text-[11.5px] text-ink-3">
            <span>Free today</span>
            <span className="tabular-nums">{free.left > 0 ? `${Math.max(1, Math.round(free.left * 100))}% left` : "Used up"}</span>
          </div>
          <span className="mt-1.5 block h-[3px] overflow-hidden rounded-full bg-rule" aria-hidden>
            <span className="block h-full rounded-full bg-[var(--rubric)] transition-[width] duration-500" style={{ width: `${Math.round(free.left * 100)}%` }} />
          </span>
        </div>
      )}
      <input
        autoFocus
        type="password"
        value={draft}
        onChange={(e) => {
          setDraft(e.target.value);
          setState("idle");
        }}
        onKeyDown={(e) => e.key === "Enter" && save()}
        placeholder="tgp_v1_..."
        autoComplete="off"
        spellCheck={false}
        aria-label="Together API key"
        className="mt-3 h-9 w-full rounded-lg border border-rule bg-bg px-3 text-[13px] tracking-wide text-ink outline-none focus-visible:outline-none placeholder:text-ink-4 focus:border-rule-strong"
      />
      {state === "bad" && <p className="mt-2 text-[12.5px] text-rubric-text">Together rejected that key. Check it and try again.</p>}
      <p className="mt-2 text-[11.5px] leading-snug text-ink-4">Sent with your requests only. Stored in this browser, never on a server, never logged.</p>
      <div className="mt-3 flex items-center justify-between">
        <a href={BRAND.keysUrl} target="_blank" rel="noopener noreferrer" className="text-[12.5px] text-rubric-text underline decoration-rule-strong underline-offset-4">
          Get a key on Together
        </a>
        <div className="flex gap-1.5">
          {current && (
            <button
              type="button"
              onClick={() => {
                setDraft("");
                try {
                  localStorage.removeItem(STORAGE_KEY);
                } catch {}
                onSave("");
              }}
              className="h-8 rounded-lg px-3 text-[12.5px] font-medium text-ink-2 hover:bg-sunk"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={save}
            disabled={state === "checking"}
            className="h-8 rounded-lg bg-ink px-3.5 text-[12.5px] font-medium text-bg disabled:opacity-60"
          >
            {state === "checking" ? "Checking" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
