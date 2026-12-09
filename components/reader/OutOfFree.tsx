"use client";

import { Show, SignInButton } from "@clerk/nextjs";
import { openKeyMenu } from "@/lib/ask";
import type { KeyWhy } from "@/lib/key-need";

const COPY: Record<KeyWhy, { title: string; line: string }> = {
  reader: { title: "You've used today's free reading", line: "Add your Together key to keep going" },
  everyone: { title: "Free reading is resting for today", line: "Add your Together key to keep going" },
  start: { title: "Add your Together key to start", line: "Gloss here runs on your own key" },
};

/**
 * Out of free reading on the shared key, or there is none: what happened and
 * the one way on. Saving a key in the menu, or signing in, picks everything
 * up again by itself.
 */
export function OutOfFree({ why = "reader", className = "" }: { why?: KeyWhy; className?: string }) {
  const c = COPY[why];
  // Signing in only helps a reader who used their own share.
  const signIn = why === "reader";
  return (
    <div className={`rounded-[12px] bg-sunk px-3.5 py-3 text-[13px] leading-snug text-ink-2 ${className}`}>
      <p className="font-medium text-ink">{c.title}</p>
      <p className="mt-0.5">
        {c.line}
        {signIn ? <Show when="signed-out">, or sign in for more</Show> : null}.
      </p>
      <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <button
          type="button"
          onClick={openKeyMenu}
          className="inline-flex h-8 items-center rounded-[9px] bg-[var(--rubric)] px-3.5 text-[12.5px] font-medium text-white transition-[filter,transform] hover:brightness-105 active:scale-[0.97]"
        >
          Add your key
        </button>
        {signIn && (
          <Show when="signed-out">
            <SignInButton mode="modal">
              <button type="button" className="font-medium text-ink underline decoration-rule-strong underline-offset-4">
                Sign in
              </button>
            </SignInButton>
          </Show>
        )}
      </div>
    </div>
  );
}
