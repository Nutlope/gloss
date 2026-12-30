import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { TopBar } from "@/components/ui/TopBar";
import { BRAND } from "@/lib/brand";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: "What Gloss and its Chrome extension read, where that text goes, what is kept, and how to delete it.",
  alternates: { canonical: "/privacy" },
};

/** Change this whenever the words below change, and `CONSENT` in extension/src/shared.ts if the extension sends anything new. */
const UPDATED = "December 22, 2026";

function Out({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

/** What Gloss does with a reader's data. The Chrome Web Store listing links here, so it has to match what the code does. */
export default function Privacy() {
  const issues = `https://github.com/${BRAND.repo}/issues`;
  return (
    <div className="relative z-[1] flex min-h-dvh flex-col">
      <TopBar dock={false} />
      <main className="policy">
        <h1>Privacy policy</h1>
        <p className="policy-date">Last updated {UPDATED}</p>
        <p>
          Gloss explains what you&apos;re reading, on <Link href="/">usegloss.io</Link> and through its Chrome extension. To do that it has to send the text to an AI model. This page says what is sent, who gets it, what is kept and how to
          delete it. We don&apos;t sell your data, show ads or use what you read to build a profile of you.
        </p>

        <h2>The Chrome extension</h2>
        <p>
          The extension reads a page only when you ask it to, by clicking its button, pressing a shortcut or choosing it from the right-click menu. The first time, it tells you what it sends and waits for you to allow it. It doesn&apos;t
          follow which pages you visit.
        </p>
        <p>When you use it on a page, it sends these to the Gloss server over an encrypted connection:</p>
        <ul>
          <li>the article&apos;s title, author and text, so it can be rewritten and its hard words explained</li>
          <li>any passage you select and any question you type about it</li>
          <li>your own Together AI key, if you added one</li>
        </ul>
        <p>
          The address of the page is not sent, unless you press &quot;Open in Gloss&quot;, which opens the same article on this site. It skips form fields and
          anything you&apos;re writing, unless you select that text and ask about it. It never reads passwords or the rest of your browsing.
        </p>
        <p>
          In your browser, the extension keeps your settings, the rewrites of up to 40 pages so they open quickly next time, and your key in encrypted form. Its settings page can clear the pages, remove the key and take back your
          permission. Removing the extension deletes all of it.
        </p>

        <h2>The website</h2>
        <p>
          Without an account, your library, highlights, notes and settings stay in your browser. The text of what you&apos;re reading is sent to our server when you ask for something that needs it, such as an answer, a summary, a simpler
          version, a cover picture or a PDF page that your browser can&apos;t read alone. When you paste a link, our server fetches that page for you.
        </p>
        <p>
          If you sign in, your library is also saved to your account so it&apos;s there on your other devices: the texts, highlights, notes, summaries, reading progress and covers. Removing a text from your library deletes its contents
          from the account as well.
        </p>

        <h2>What our server keeps</h2>
        <p>
          The server passes your text along to be answered and does not store or log it. The exception is the library of a signed-in reader, described above. Your Together AI key is used for the request it came with and is never saved.
        </p>
        <p>
          To share the free daily reading fairly, we count how much of it each account or connection has used. For readers without an account we store a scrambled form of the IP address (a hash), with the date and the amount used. Our host
          keeps ordinary request logs, such as IP addresses and times, for a limited period.
        </p>

        <h2>Who else handles your data</h2>
        <p>These companies process data for us so that Gloss can work, and for no other purpose of ours:</p>
        <ul>
          <li>
            <Out href="https://www.together.ai/privacy">Together AI</Out> runs the AI models. It receives the text, your questions and your key if you added one.
          </li>
          <li>
            <Out href="https://exa.ai/privacy-policy">Exa</Out> searches the web when a question needs it. It receives a short search query.
          </li>
          <li>
            <Out href="https://www.llamaindex.ai/privacy-notice">LlamaIndex</Out> reads a PDF again when you press &quot;Read it more carefully&quot;. It receives that file.
          </li>
          <li>
            <Out href="https://clerk.com/legal/privacy">Clerk</Out> handles signing in. It receives your email address and the profile details you sign in with.
          </li>
          <li>
            <Out href="https://neon.com/privacy-policy">Neon</Out> hosts the database with synced libraries and the free reading counts.
          </li>
          <li>
            <Out href="https://vercel.com/legal/privacy-policy">Vercel</Out> hosts the website and the server.
          </li>
          <li>
            <Out href="https://plausible.io/data-policy">Plausible</Out> counts visits to the website without cookies. The extension has no analytics.
          </li>
        </ul>
        <p>Beyond that, we share data only if the law requires it. Nobody at Gloss reads your texts, unless you ask us for help with one or we have to for security or the law.</p>

        <h2>Chrome Web Store user data</h2>
        <p>
          The use of information received from Google APIs will adhere to the <Out href="https://developer.chrome.com/docs/webstore/program-policies/user-data-faq">Chrome Web Store User Data Policy</Out>, including the Limited Use
          requirements. The extension uses the content of a page only to explain that page to you. It is never sold, used for advertising or used to judge anyone&apos;s credit.
        </p>

        <h2>Deleting your data</h2>
        <p>
          Clearing this site&apos;s data in your browser deletes everything kept there. If you have an account, remove texts from your library to delete them from it, or ask us to delete the whole account.
        </p>

        <h2>Questions and changes</h2>
        <p>
          Gloss is <Out href={`https://github.com/${BRAND.repo}`}>open source</Out>, so you can check all of this in the code. For a question or a deletion request, <Out href={issues}>open an issue on GitHub</Out> and leave personal details
          out of it, since issues are public. If this policy changes, the date at the top changes too, and the extension asks for your permission again before it sends anything new.
        </p>
      </main>
    </div>
  );
}
