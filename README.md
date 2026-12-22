<p align="center">
  <a href="https://www.usegloss.io"><img alt="Gloss" src="./public/og.png"></a>
</p>

<h1 align="center">Gloss</h1>

<p align="center">
  An open source AI reader for articles and PDFs: select any line, ask a question and get a cited answer in the margin, or read the whole text in plain English or like you're five, on the site or on any page with the Chrome extension. <a href="https://www.usegloss.io">usegloss.io</a>
</p>

## Tech stack

- [DeepSeek V4.1 Flash](https://togetherai.link/?utm_source=gloss&utm_medium=referral&utm_campaign=example-app) and Kimi K3 for the LLMs
- [Together AI](https://togetherai.link/?utm_source=gloss&utm_medium=referral&utm_campaign=example-app) for LLM inference
- [Exa](https://exa.ai) for web search
- [LiteParse](https://github.com/run-llama/liteparse) for in-browser PDF parsing, with Qwen on Together for scanned pages
- [Clerk](https://clerk.com) for optional auth and [Neon](https://neon.tech) for syncing your library
- Next.js app router with Tailwind, and a Manifest V3 Chrome extension in `extension/` that shares the site's rewrite code

## Cloning & running

1. Clone the repo: `git clone https://github.com/Nutlope/gloss`
2. Create a `.env.local` file (use `.env.example` for reference) and add your API keys:
   - **[Together AI API key](https://togetherai.link/?utm_source=gloss&utm_medium=referral&utm_campaign=example-app)**: `TOGETHER_API_KEY=`
   - **Database URL** from [Neon](https://neon.tech): `DATABASE_URL=`
   - **Clerk keys** from [Clerk](https://clerk.com): `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=` and `CLERK_SECRET_KEY=`
   - **Exa API key** (optional, for web search): `EXA_API_KEY=`
3. Run `npm install` and `npm run db:migrate` to install dependencies and create the tables
4. Run `npm run dev` and open http://localhost:3100
5. For the extension: `cd extension && npm install && npm run local`, then load `extension/dist-local` at `chrome://extensions` with Developer mode on and press Alt+Shift+E on any article. `npm run build` packs the zip the site offers at `/extension`.

## Roadmap

- [ ] Get the extension listed in the Chrome Web Store so it installs in one click (the package and listing are ready in `extension/store`)
- [ ] Let a gloss compare two passages you pick at once
- [ ] Move the shared-key rate limit to a store like Upstash so it holds across instances
- A Firefox build is skipped for now: the extension is only tested on Chromium browsers (Chrome, Edge, Arc, Brave and Dia).

## Security

`TOGETHER_API_KEY` stays on the server. A reader's own key lives in their browser (encrypted, in the extension), goes along only with their own requests and is never saved on the server. The extension reads a page only when you ask it to, after you have allowed it once. The [privacy policy](https://www.usegloss.io/privacy) says what is sent where.
