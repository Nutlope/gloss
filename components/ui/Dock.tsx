"use client";

import { useEffect, useState } from "react";
import { Keyboard } from "lucide-react";
import { useStore } from "@/lib/store";
import { KeyMenu } from "./KeyMenu";
import { dockBtn } from "./Popover";
import { SettingsMenu } from "./SettingsMenu";

/** Wide enough for the corner dock; below this its controls sit in the top bar instead. */
export function useDocked() {
  const [docked, setDocked] = useState(true);
  useEffect(() => {
    const m = window.matchMedia("(min-width: 640px)");
    const on = () => setDocked(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, []);
  return docked;
}

/**
 * The settings a reader reaches for now and then (how the page looks, the
 * keys, the Together key) kept small in the bottom right corner, out of the
 * way of the page and of the bar, which keeps to what moves you around.
 */
export function Dock({ shortcuts = false, compact = false }: { shortcuts?: boolean; compact?: boolean }) {
  const docked = useDocked();
  const setUI = useStore((s) => s.setUI);
  if (!docked) return null;
  return (
    <div className="dock focus-hide" role="toolbar" aria-label="Settings">
      {shortcuts && (
        <button type="button" className={dockBtn} onClick={() => setUI({ shortcutsOpen: true })} aria-label="Keyboard shortcuts" data-tip="Shortcuts" data-tip-kbd="?">
          <Keyboard size={15} strokeWidth={1.8} />
        </button>
      )}
      <SettingsMenu compact={compact} side="above" triggerClass={dockBtn} glyph={15} />
      <KeyMenu side="above" triggerClass={dockBtn} />
    </div>
  );
}
