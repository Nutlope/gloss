"use client";

import { Account } from "@/components/account/Account";
import { Lockup } from "@/components/brand/Gloss";
import { GitHubStars } from "@/components/ui/GitHubStars";
import { Dock, useDocked } from "@/components/ui/Dock";
import { ExtensionCta } from "@/components/ui/ExtensionCta";
import { KeyMenu } from "@/components/ui/KeyMenu";
import { SettingsMenu } from "@/components/ui/SettingsMenu";

/**
 * The bar across the top of the home page, the library and the extension's
 * page: who made it on the left, and on the right the repository, the
 * extension and the account. The page's settings wait in the corner dock.
 */
export function TopBar({ dock = true }: { dock?: boolean }) {
  const docked = useDocked();
  return (
    <header className="relative z-20 mx-auto flex h-[var(--topbar-h)] w-full max-w-[1400px] shrink-0 items-center justify-between px-5 max-[380px]:px-4 sm:px-8">
      <Lockup />
      <nav aria-label="Main" className="flex items-center gap-2 max-[380px]:gap-1">
        <GitHubStars />
        <ExtensionCta />
        {dock && !docked && (
          <>
            <SettingsMenu compact />
            <KeyMenu />
          </>
        )}
        <Account />
      </nav>
      {dock && <Dock compact />}
    </header>
  );
}
