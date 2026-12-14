"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@clerk/nextjs";
import { KeyRound } from "lucide-react";
import { LOW_FREE, validateKey } from "@/lib/ask";
import { BRAND } from "@/lib/brand";
import { Popover, barBtn } from "./Popover";

const STORAGE_KEY = "together:api-key";

/** Today's free use of the shared key, as the share still unspent (0 to 1). */
type Free = { left: number; signedIn: boolean };

type KeyState = "own" | "free" | "low" | "out";

/** When today's free use comes back: the server counts days in UTC, so this is local time at the next UTC midnight. */
function resetsAt(): string {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  if (next.getTime() - now.getTime() < 3_600_000) return "within the hour";
  const time = !next.getHours() && !next.getMinutes() ? "midnight" : next.toLocaleTimeString([], next.getMinutes() ? { hour: "numeric", minute: "2-digit" } : { hour: "numeric" });
  return `at ${time}${next.getDate() !== now.getDate() && time !== "midnight" ? " tomorrow" : ""}`;
}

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

  const refresh = useCallback(() => {
    fetch("/api/key")
      .then((r) => r.json())
      .then((j: { house?: boolean; free?: Free | null }) => {
        setHouse(Boolean(j.house));
        setFree(j.free ?? null);
      })
      .catch(() => setHouse(false));
  }, []);

  // Asked again when the reader signs in or out, since a signed-in reader gets more free reading.
  const { isSignedIn } = useAuth();
  const seen = useRef(isSignedIn);
  useEffect(() => {
    if (isSignedIn === undefined) return;
    if (seen.current !== undefined && seen.current !== isSignedIn) refresh();
    seen.current = isSignedIn;
  }, [isSignedIn, refresh]);

  useEffect(() => {
    try {
      setKey(localStorage.getItem(STORAGE_KEY) ?? "");
    } catch {}
    refresh();
    // Every answer on the shared key reports what is left.
    const onFree = (e: Event) => setFree((f) => (f ? { ...f, left: (e as CustomEvent<number>).detail } : f));
    window.addEventListener("gloss:free", onFree);
    return () => window.removeEventListener("gloss:free", onFree);
  }, [refresh]);

  const state: KeyState = key ? "own" : house === false || free?.left === 0 ? "out" : free && free.left <= LOW_FREE ? "low" : "free";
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

/** Why a key was not saved. */
const KEY_TROUBLE = {
  bad: "Together rejected that key. Check it and try again.",
  busy: "That's a few tries in a row. Wait a minute, then try again.",
  lost: "Couldn't check the key just now. Try again in a moment.",
};

function KeyPanel({ current, house, free, onSave, close }: { current: string; house: boolean | null; free: Free | null; onSave: (v: string) => void; close: () => void }) {
  const [draft, setDraft] = useState(current);
  const [state, setState] = useState<"idle" | "checking" | keyof typeof KEY_TROUBLE>("idle");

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
    const said = await validateKey(v);
    if (said !== "ok") {
      setState(said);
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, v);
    } catch {}
    onSave(v);
    close();
    // Whatever stopped for want of a key starts again by itself.
    window.dispatchEvent(new Event("gloss:key-saved"));
  };

  const pct = free ? (free.left > 0 ? Math.max(1, Math.round(free.left * 100)) : 0) : 0;
  return (
    <div>
      {current ? (
        <p className="flex items-center gap-2 text-[13.5px] font-medium text-ink">
          <span className="size-1.5 rounded-full bg-good" aria-hidden />
          Using your Together key, with no daily limit
        </p>
      ) : house && free ? (
        <div>
          <div className="flex items-baseline justify-between gap-3">
            <p className="text-[13.5px] font-medium text-ink">Free reading today</p>
            <p className={`text-[12.5px] tabular-nums ${free.left > LOW_FREE ? "text-ink-3" : "text-rubric-text"}`}>{free.left > 0 ? `${pct}% left` : "Used up"}</p>
          </div>
          <span className="mt-2 block h-[4px] overflow-hidden rounded-full bg-rule" aria-hidden>
            <span className="block h-full rounded-full bg-[var(--rubric)] transition-[width] duration-500" style={{ width: `${pct}%` }} />
          </span>
          <p className="mt-2 text-[12px] leading-snug text-ink-3">
            {free.left > 0 ? `Resets ${resetsAt()}. ` : `Back ${resetsAt()}, or add your key now. `}
            {free.signedIn ? "" : "Signed in, you get twice as much."}
          </p>
        </div>
      ) : (
        <p className="text-[13.5px] font-medium text-ink">Add your Together key to start</p>
      )}
      <p className="mt-4 text-[12.5px] font-medium text-ink-2">{current ? "Your key" : "Your Together key, for no limit"}</p>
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
        className="mt-1.5 h-9 w-full rounded-lg border border-rule bg-bg px-3 text-[13px] tracking-wide text-ink outline-none focus-visible:outline-none placeholder:text-ink-4 focus:border-rule-strong"
      />
      {state !== "idle" && state !== "checking" && <p className="mt-2 text-[12.5px] text-rubric-text">{KEY_TROUBLE[state]}</p>}
      <p className="mt-2 text-[11.5px] leading-snug text-ink-4">Saved in this browser only. Reading aloud always needs your own key.</p>
      <div className="mt-3 flex items-center justify-between">
        <a href={BRAND.keysUrl} target="_blank" rel="noopener noreferrer" className="text-[12.5px] text-rubric-text underline decoration-rule-strong underline-offset-4">
          Get a key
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
