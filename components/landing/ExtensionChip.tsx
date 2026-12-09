"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";

/**
 * Above the headline, the one new thing: Gloss on any website. Drawn by the
 * server; the extension marks the page before it paints, and CSS hides the
 * chip for anyone who has it. Its room is kept, so the headline never moves.
 */
export function ExtensionChip() {
  return (
    <div className="hero-chip-slot">
      <Link href="/extension" className="hero-chip">
        <span className="hero-chip-new">New</span>
        Use Gloss on any website
        <ArrowRight size={13} aria-hidden className="hero-chip-go" />
      </Link>
    </div>
  );
}
