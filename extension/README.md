# Gloss for Chrome

The extension rewrites the article you're reading in place, in plain English or as if you were five, and explains any line you select. It talks to the Gloss server (www.usegloss.io by default) through its own service worker, so it works on pages with strict security policies.

## Building it

```bash
npm install
cd extension
npm install
npm run build
```

The first install is the site's, at the root of the repo: the extension shares its Readability and a few files from `lib/`. The build goes to `extension/dist` and also packs `public/gloss-extension.zip`, the file the site's /extension page offers for download. `npm run watch` rebuilds on every save and skips the zip.

## Loading it in Chrome

Open chrome://extensions, turn on Developer mode, click Load unpacked and choose `extension/dist`. After a rebuild, press the reload arrow on Gloss's card.

To point it at a local server, open the extension's options, set the server to http://localhost:3100 and allow the permission Chrome asks for. Or run `npm run local`, which builds a copy named "Gloss (local)" into `extension/dist-local` that talks to http://localhost:3100 from the start; load that folder the same way, beside the real one. It works in any Chromium browser, Dia included (dia://extensions).

## How to use it

Press Alt+Shift+E (Option+Shift+E on a Mac) or click the toolbar button to rewrite the page, and press it again for the author's words. Alt+Shift+X explains the selected text, and the right-click menu does both.

## Publishing it

When the extension is on the Chrome Web Store, set `NEXT_PUBLIC_CHROME_STORE_URL` on the site. The /extension page then shows "Add to Chrome" in place of the download and the install steps.
