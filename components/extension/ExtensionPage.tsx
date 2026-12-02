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
      {done ? <Check size={13} /> : <Copy size={13} />}
    </button>
  );
}

/**
 * The extension's page: what it does, shown working, and one way to get it.
 * The extension opens it with ?installed=1 the first time, and marks the
 * site's pages, so the page knows when it is already there.
 */
export function ExtensionPage() {
  const installed = useExtensionInstalled();
  const keys = useShortcut();
  const [welcome, setWelcome] = useState(false);
  const [chromium, setChromium] = useState(true);
  // Phones and tablets can't add extensions: the page offers the link for later instead.
  const [phone, setPhone] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    setWelcome(new URLSearchParams(location.search).has("installed"));
    setChromium(/Chrome|Chromium|Edg\//.test(navigator.userAgent));
    setPhone(matchMedia("(pointer: coarse)").matches && /Android|iPhone|iPad|Mobile/.test(navigator.userAgent));
  }, []);
  const store = EXTENSION.storeUrl;
  const ready = installed || welcome;

  return (
    <div className="relative z-[1] flex min-h-dvh flex-col">
      <TopBar here="extension" />
      <main className="ext-main">
        <section className="ext-hero">
          <div className="ext-copyside">
            <p className="ext-kicker">
              <span className="ext-dot" aria-hidden />
              {ready ? "Gloss is installed" : "Gloss for Chrome"}
            </p>
            <h1 className="ext-title">{ready ? "Open an article and press the shortcut" : "Explain any article in plain words without leaving the page"}</h1>
            <p className="ext-lede">
              {ready ? (
                <>
                  Press <Keys keys={keys} /> on anything you're reading and Gloss rewrites it where it stands. Press it again for the author's own words, and select any line to have it explained.
                </>
              ) : (
                <>
                  Press <Keys keys={keys} /> on an article and Gloss rewrites it where it stands, paragraph by paragraph, in plain English or as if you were five. Press it again for the author's own words. Select any line to have it explained.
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
                <a className="ext-btn" href={EXTENSION.zip} download>
                  <Download size={16} /> Download for Chrome
                </a>
              )}
              <p className="ext-note">
                {ready
                  ? "The PHP2Shell write-up is a good first test."
                  : phone
                    ? "Extensions run on computers. Open this page there, in Chrome, Edge, Arc or Brave."
                    : chromium
                      ? "It's free, and it works in Chrome, Edge, Arc and Brave."
                      : "It works in Chrome, Edge, Arc and Brave. Gloss on the web works everywhere."}
              </p>
            </div>
          </div>
          <div className="ext-demoside">
            <Demo />
            <p className="ext-demo-hint">Hover a dotted word to see what it means, or press E to switch back.</p>
          </div>
        </section>

        {!ready && !store && !phone && (
          <section className="ext-steps" aria-label="Install it">
            <h2 className="ext-h2">Install it in a minute</h2>
            <ol>
              <li>
                <span className="ext-n">1</span>
                <p>
                  <b>Unzip</b> the download. You'll get a folder called gloss-extension.
                </p>
              </li>
              <li>
                <span className="ext-n">2</span>
                <p>
                  <b>Open</b> <CopyChip text="chrome://extensions" /> in a new tab and turn on Developer mode, top right.
                </p>
              </li>
              <li>
                <span className="ext-n">3</span>
                <p>
                  <b>Click Load unpacked</b> and choose the folder. Pin Gloss to your toolbar so it's one click away.
                </p>
              </li>
            </ol>
          </section>
        )}

        <p className="ext-privacy">Gloss reads a page only when you click its button, press the shortcut or choose it from the right-click menu. It never sees the other sites you visit.</p>
      </main>
    </div>
  );
}
