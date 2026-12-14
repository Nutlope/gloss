"use client";

import { Show, SignInButton, UserButton } from "@clerk/nextjs";
import { UserRound } from "lucide-react";
import { useStore } from "@/lib/store";

/**
 * Signed out: "Sign in" in a hairline pill, a step up from the bar's other
 * words without asking to be clicked. Its tip says what signing in would
 * keep: the reader's own highlights and notes, counted, once there are some.
 * On a phone's crowded reading bar it is the same ring around a figure.
 * Signed in: the avatar, with Clerk's account menu, in the same place.
 */
export function Account({ compact = false }: { compact?: boolean }) {
  const kept = useStore((s) => Object.values(s.highlights).reduce((a, l) => a + l.length, 0) + Object.values(s.glosses).reduce((a, l) => a + l.length, 0));
  const tip = kept ? "Your highlights and notes live in this browser only" : "Keep your highlights and notes on every device";
  return (
    <>
      <Show when="signed-out">
        <SignInButton mode="modal">
          <button
            type="button"
            className={`sign-in ${compact ? "is-compact" : ""}`}
            aria-label="Sign in"
            data-tip={compact ? "Sign in" : tip}
            data-tip-hint={kept ? `Sign in to keep ${kept === 1 ? "it" : `all ${kept}`} on every device` : compact ? tip : undefined}
          >
            {compact ? <UserRound size={15} strokeWidth={1.9} /> : "Sign in"}
          </button>
        </SignInButton>
      </Show>
      <Show when="signed-in">
        <span className="grid size-9 place-items-center">
          <UserButton appearance={{ elements: { avatarBox: "size-7" } }} />
        </span>
      </Show>
    </>
  );
}
