"use client";

import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { useExtensionInstalled } from "@/lib/extension";

/**
 * Above the headline, the one new thing: Gloss on any website. Its room is
 * kept once the extension is installed, so the headline never moves.
 */
export function ExtensionChip() {
  const installed = useExtensionInstalled();
  return (
    <div className="hero-chip-slot">
      {!installed && (
        <Link href="/extension" className="hero-chip">
          <span className="hero-chip-new">New</span>
          Use Gloss on any website
          <ArrowRight size={13} aria-hidden className="hero-chip-go" />
        </Link>
      )}
    </div>
  );
}
