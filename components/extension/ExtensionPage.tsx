"use client";

import { useEffect, useState } from "react";
import { ArrowUpRight, Check, Copy, Download } from "lucide-react";
import { TopBar } from "@/components/ui/TopBar";
import { EXTENSION, useExtensionInstalled, useShortcut } from "@/lib/extension";
import { Demo } from "./Demo";

/** A keycap, the way the shortcut is pressed. */
function Keys({ keys }: { keys: string }) {
  return <kbd className="ext-kbd">{keys || "⌥⇧E"}</kbd>;
}

function CopyChip({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="ext-copy"
      onClick={() => {
        void navigator.clipboard.writeText(text).then(() => {
          setDone(true);
          setTimeout(() => setDone(false), 1400);
        });
      }}
      aria-label={`Copy ${text}`}
    >
      {text}
      {done ? <Check size={12} /> : <Copy size={12} />}
    </button>
  );
}

/**
 * The extension's page, on one screen: a line on what it does, the button to
 * get it, and the rewrite itself working beside them. The install steps for
 * the zip show only once it is downloaded. The extension opens this page with
 * ?installed=1 the first time, and marks the site's pages, so the page knows
 * when it is already there.
 */
export function ExtensionPage() {
  const installed = useExtensionInstalled();
  const keys = useShortcut();
  const [welcome, setWelcome] = useState(false);
  const [chromium, setChromium] = useState(true);
  // Phones and tablets can't add extensions: the page offers the link for later instead.
  const [phone, setPhone] = useState(false);
  const [copied, setCopied] = useState(false);
  const [downloaded, setDownloaded] = useState(false);
  useEffect(() => {
    setWelcome(new URLSearchParams(location.search).has("installed"));
    setChromium(/Chrome|Chromium|Edg\//.test(navigator.userAgent));
    setPhone(matchMedia("(pointer: coarse)").matches && /Android|iPhone|iPad|Mobile/.test(navigator.userAgent));
  }, []);
  const store = EXTENSION.storeUrl;
  const ready = installed || welcome;

  return (
    <div className="relative z-[1] flex min-h-dvh flex-col">
      <TopBar dock={false} />
      <main className="ext-main">
        <section className="ext-copyside">
          <p className="ext-kicker">
            <span className="ext-dot" aria-hidden />
            {ready ? "Gloss is installed" : "Gloss for Chrome"}
          </p>
          <h1 className="ext-title">{ready ? "Open an article and press the shortcut" : "Explain any article right on the page"}</h1>
          <p className="ext-lede">
            {ready ? (
              <>
                Press <Keys keys={keys} /> to read it in plain English, again for like you&apos;re five, and once more for the original.
              </>
            ) : (
              <>
                Press <Keys keys={keys} /> on anything you read and Gloss rewrites it in place, in plain English or like you&apos;re five.
              </>
            )}
          </p>

          <div className="ext-cta">
            {ready ? (
              <a className="ext-btn" href="https://calif.io/php2shell/" target="_blank" rel="noopener noreferrer">
                Try it on a hard article <ArrowUpRight size={16} />
              </a>
            ) : phone ? (
              <button
                type="button"
                className="ext-btn"
                onClick={() => {
                  void navigator.clipboard.writeText(location.origin + "/extension").then(() => {
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1600);
                  });
                }}
              >
                {copied ? <Check size={16} /> : <Copy size={16} />} {copied ? "Copied" : "Copy the link for your computer"}
              </button>
            ) : store ? (
              <a className="ext-btn" href={store} target="_blank" rel="noopener noreferrer">
                Add to Chrome <ArrowUpRight size={16} />
              </a>
            ) : (
              <a className="ext-btn" href={EXTENSION.zip} download onClick={() => setDownloaded(true)}>
                <Download size={16} /> Download for Chrome
              </a>
            )}
            {!ready && !store && !phone && !downloaded && (
              <button type="button" className="ext-how" onClick={() => setDownloaded(true)}>
                How to install it
              </button>
            )}
          </div>

          {!ready && !store && !phone && downloaded ? (
            <ol className="ext-steps" aria-label="Install it">
              <li>
                <span className="ext-n">1</span>
                <span>Unzip the download.</span>
              </li>
              <li>
                <span className="ext-n">2</span>
                <span>
                  Open <CopyChip text="chrome://extensions" /> and turn on Developer mode.
                </span>
              </li>
              <li>
                <span className="ext-n">3</span>
                <span>Click Load unpacked and pick the folder.</span>
              </li>
            </ol>
          ) : (
            <p className="ext-note">
              {ready
                ? "The PHP2Shell write-up is a good first test."
                : phone
                  ? "Extensions run on computers. Open this page there, in Chrome, Edge, Arc or Brave."
                  : chromium
                    ? "Free, for Chrome, Edge, Arc and Brave."
                    : "For Chrome, Edge, Arc and Brave. Gloss on the web works everywhere."}
            </p>
          )}
        </section>

        <section className="ext-demoside" aria-label="What it does">
          <Demo />
        </section>
      </main>
      <p className="ext-privacy">Gloss reads a page only when you ask it to.</p>
    </div>
  );
}
