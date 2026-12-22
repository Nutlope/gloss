# Gloss for Chrome

The extension rewrites the article you're reading in place, in plain English or as if you were five, and explains any line you select. It talks to the Gloss server (www.usegloss.io by default) through its own service worker, so it works on pages with strict security policies.

## Building it

```bash
npm install
cd extension
npm install
npm run build
```

The first install is the site's, at the root of the repo: the extension shares its Readability and a few files from `lib/`. The build goes to `extension/dist`, is checked against the Chrome Web Store's rules (`check.mjs`), and is packed into `public/gloss-extension.zip`: the file to upload to the store, and what the site's /extension page offers until the store has it. `npm run watch` rebuilds on every save and skips the zip.

`npm test` runs the extension in a real Chrome against a stand-in server, start to finish, in a few seconds. It needs no key and no internet.

## Loading it in Chrome

Open chrome://extensions, turn on Developer mode, click Load unpacked and choose `extension/dist`. After a rebuild, press the reload arrow on Gloss's card.

To work against a local site, run `npm run local`: it builds a copy named "Gloss (local)" into `extension/dist-local` that talks to http://localhost:3100. Load that folder the same way, beside the real one. If you host Gloss yourself, `npm run build -- --server=https://your.site` does the same for your server, into `extension/dist-own`. It works in any Chromium browser, Dia included (dia://extensions).

## How to use it

Press Alt+Shift+E (Option+Shift+E on a Mac) or click the toolbar button to rewrite the page, and press it again for the author's words. Alt+Shift+X explains the selected text, and the right-click menu does both.

## What it can reach

The extension gets into a page only when the reader clicks its button, presses a shortcut or uses the right-click menu, and it sends nothing until they have allowed it once. Page scripts can't read its storage, and a reader's own key is kept encrypted.

## Publishing it

`store/listing.md` has every answer the Chrome Web Store asks for, and `store/images/` the pictures, which `npm run shots` and `npm run tiles` make again. Once it is listed, set `NEXT_PUBLIC_CHROME_STORE_URL` on the site: the /extension page then shows "Add to Chrome" in place of the download and the install steps.
