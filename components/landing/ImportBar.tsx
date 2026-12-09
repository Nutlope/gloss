"use client";

import { forwardRef } from "react";
import { ArrowRight, BookmarkPlus, ClipboardPaste, FileUp, Link2 } from "lucide-react";
import { openKeyMenu } from "@/lib/ask";

export type Busy = null | { label: string; pct?: number };

type Props = {
  url: string;
  setUrl: (v: string) => void;
  busy: Busy;
  error: string | null;
  /** The error is fixed by the reader's own Together key: offer the key menu. */
  errorNeedsKey?: boolean;
  onSubmit: (url: string) => void;
  /** Keep it in the library for later, instead of reading it now. */
  onSave: (url: string) => void;
  onPickFile: () => void;
  onPasteText: () => void;
  /** A page of text pasted into the field itself: read it as it is. */
  onPasteBlock?: (text: string) => void;
};

/**
 * The one thing to do on the landing page: give it something to read. A link
 * goes in the field; a PDF or a page of text goes in by the two quiet buttons
 * at its end, which step aside for the save button once a link is typed.
 */
export const ImportBar = forwardRef<HTMLInputElement, Props>(function ImportBar({ url, setUrl, busy, error, errorNeedsKey, onSubmit, onSave, onPickFile, onPasteText, onPasteBlock }, ref) {
  const typed = Boolean(url.trim());
  return (
    <div className="mt-10 w-full max-w-[600px] text-left sm:mt-12">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit(url);
        }}
        className={`import-bar relative flex items-center gap-2 overflow-hidden rounded-[18px] border bg-raised p-1.5 pl-[18px] shadow-card transition-[border-color,box-shadow] duration-300 focus-within:border-rule-strong focus-within:shadow-pop ${
          busy ? "border-rule-strong" : "border-rule"
        }`}
      >
        <Link2 size={18} className="shrink-0 text-ink-3" aria-hidden />
        <div className="relative min-w-0 flex-1">
          <input
            ref={ref}
            value={busy ? busy.label + (busy.pct !== undefined ? ` ${Math.round(busy.pct * 100)}%` : "") : url}
            onChange={(e) => setUrl(e.target.value)}
            onPaste={(e) => {
              // A page of text, not a link: read it, rather than fill the field with it.
              const t = e.clipboardData.getData("text");
              if (onPasteBlock && !url.trim() && !/^\s*\S+\s*$/.test(t) && t.trim().split(/\s+/).length >= 40) {
                e.preventDefault();
                onPasteBlock(t);
              }
            }}
            disabled={!!busy}
            placeholder="Paste a link to any article"
            aria-label="Article link"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            className="import-input h-12 w-full bg-transparent text-[16px] text-ink outline-none focus-visible:outline-none disabled:text-ink-2"
          />
          {/* A phone has room for the short version only. */}
          <span aria-hidden className="import-ph">
            Paste a link
          </span>
        </div>
        {!typed && !busy && (
          <div className="flex shrink-0 items-center">
            <button type="button" onClick={onPickFile} aria-label="Open a PDF" data-tip="Open a PDF" data-tip-hint="Or drop one anywhere on the page" className="import-tool">
              <FileUp size={18} />
            </button>
            <button type="button" onClick={onPasteText} aria-label="Paste text" data-tip="Paste text" data-tip-hint="Or paste it anywhere on the page" className="import-tool">
              <ClipboardPaste size={18} />
            </button>
          </div>
        )}
        {typed && !busy && (
          <button
            type="button"
            onClick={() => onSave(url)}
            aria-label="Save to your library"
            data-tip="Save for later"
            data-tip-hint="Into your library, sorted by topic"
            className="import-tool"
          >
            <BookmarkPlus size={18} />
          </button>
        )}
        <button
          type="submit"
          disabled={!typed || !!busy}
          aria-label="Read"
          className="inline-flex h-12 shrink-0 items-center gap-2 rounded-[13px] bg-ink px-4 text-[14.5px] font-medium text-bg transition-[opacity,transform] focus-visible:outline-offset-[-4px] focus-visible:outline-bg active:scale-[0.97] disabled:opacity-30 sm:px-5"
        >
          <span className="hidden sm:inline">Read</span> <ArrowRight size={16} />
        </button>
        {busy && <span aria-hidden className="import-progress" style={busy.pct !== undefined ? { ["--p" as string]: busy.pct } : undefined} />}
      </form>

      {error && (
        <p className="mx-auto mt-4 max-w-[34rem] text-center text-[13.5px] leading-snug text-rubric-text" role="alert">
          {error}
          {errorNeedsKey && (
            <>
              {" "}
              <button type="button" onClick={openKeyMenu} className="font-medium text-ink underline decoration-rule-strong underline-offset-4">
                Add your Together key
              </button>
            </>
          )}
        </p>
      )}
    </div>
  );
});
