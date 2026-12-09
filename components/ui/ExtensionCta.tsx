"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Puzzle } from "lucide-react";

/**
 * The extension, one click away in every top bar on a computer: it goes to
 * the extension's page, where it downloads. CSS hides it on phones and
 * tablets (they can't add extensions) and once the extension is installed
 * (it marks the site's pages). `compact` is the reader's quieter version.
 */
export function ExtensionCta({ compact = false }: { compact?: boolean }) {
  const path = usePathname();
  if (path === "/extension") return null;
  return (
    <Link
      href="/extension"
      className={`ext-nav ${compact ? "is-compact" : ""}`}
      data-tip={compact ? "Get the extension" : undefined}
      data-tip-hint="Gloss on any website, for Chrome"
    >
      <Puzzle size={15} strokeWidth={1.9} aria-hidden />
      <span className="ext-nav-label">Get the extension</span>
    </Link>
  );
}
