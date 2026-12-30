# The Chrome Web Store listing

Everything the developer dashboard asks for, in the order it asks. Copy each block as it is. The images are in `store/images/`, and the package is `public/gloss-extension.zip`.

## Before the first upload

These need a person, with the Google account that will own the extension:

1. Turn on 2-Step Verification for that account.
2. Register as a developer at https://chrome.google.com/webstore/devconsole, accept the agreement and pay the one-time fee.
3. On the Account page, set the publisher name and verify a contact email. The email is shown on the listing, so a shared address is better than a personal one.
4. Answer the trader question. It decides whether contact details are shown to people in the EU.
5. Deploy the site first, so https://www.usegloss.io/privacy is live when the reviewer opens it.

## Package

Upload `public/gloss-extension.zip`. The name, the summary and the icon come from it.

## Store listing

**Description**

```
Gloss rewrites the article you're reading in plain English, right on the page. The layout, the pictures and the links stay where they are, and one click brings the author's words back.

Open an article and click the Gloss button, or press Alt+Shift+E (Option+Shift+E on a Mac). Each press moves one step along: Plain English, which keeps every point and drops the jargon, then Like I'm 5, which uses short sentences and everyday comparisons, then the original.

While you read:
- A short summary sits in the corner, so you know what the article says before you start.
- Hard words are underlined. Hover over one to see what it means here.
- Select any line and press Alt+Shift+X to have it explained, then ask a follow-up question. Answers point to the paragraph they came from.
- Questions the article can't answer are looked up on the web, with links to the sources.

Gloss is free to use every day, without an account. If you read a lot, add your own Together AI key in the settings and the daily limit goes away.

About your privacy: Gloss reads a page only when you ask it to, and it asks for your permission the first time. The article's text is sent to the Gloss server and to Together AI, whose models write the simpler version. The text isn't stored on our server and is never sold. Pages you've opened are kept in your browser so they load quickly next time, and you can clear them in the settings. The full policy is at https://www.usegloss.io/privacy

Gloss is open source: https://github.com/Nutlope/gloss
```

**Category**: Education, or the closest one offered
**Language**: English

**Images**

| Field | File |
| --- | --- |
| Store icon | `extension/static/icons/128.png` |
| Screenshots, in this order | `1-plain-english.png`, `2-like-im-5.png`, `3-hard-words.png`, `4-explain-a-line.png`, `5-permission.png` |
| Small promo tile | `promo-small-440x280.png` |
| Marquee promo tile | `promo-marquee-1400x560.png` |

**Homepage URL**: https://www.usegloss.io/extension
**Support URL**: https://github.com/Nutlope/gloss/issues
**Official URL**: leave empty, unless usegloss.io is verified in Google Search Console with the same account
**Mature content**: no

## Privacy

**Single purpose**

```
Gloss helps people understand the article they are reading. When the user asks, it rewrites the article on the page in simpler words and explains the words and passages they choose.
```

**Why it needs activeTab**

```
Gives Gloss access to the current page only after the user clicks its button, presses its shortcut or picks it from the right-click menu. Gloss needs that access to read the article and to show the simpler version in place. It has no access to any other page.
```

**Why it needs scripting**

```
Puts Gloss's own packaged script into the current tab at the moment the user asks for it, so nothing runs on pages where Gloss isn't used. No code is loaded from the web.
```

**Why it needs storage**

```
Keeps the user's settings, whether they have given permission, the rewrites of recently opened pages so they open again quickly, and the user's own Together AI key in encrypted form if they add one. It stays in this browser and is not synced.
```

**Why it needs contextMenus**

```
Adds "Explain" to the right-click menu for selected text, and an item that opens Gloss on the page.
```

**Why it needs access to https://www.usegloss.io/***

```
This is Gloss's own server. The extension's service worker sends the article's text there to be rewritten and explained. A small script also tells the Gloss site that the extension is installed and which shortcut it uses, so the site can show the right instructions.
```

**Remote code**: No, I am not using remote code

**Data usage**: tick these

- **Website content**: the title, author and text of an article the user opens Gloss on, and the passages they select
- **Authentication information**: only if the user adds their own Together AI key, which goes along with their own requests
- **Web history**: leave it unticked. The page's address is not collected. It is passed to usegloss.io only when the user presses "Open in Gloss" to open that article there.

Then tick all three statements: the data is not sold, it is not used for anything unrelated to the single purpose, and it is not used to judge credit.

**Privacy policy URL**: https://www.usegloss.io/privacy

## Distribution

Free, public, all regions.

## Test instructions

```
No account is needed.

1. Open any article, for example https://en.wikipedia.org/wiki/Aeroelasticity
2. Click the Gloss button in the toolbar. A card explains what is sent and asks for permission. Nothing is read or sent before you choose "Allow and continue".
3. The article is rewritten in plain English on the page. Click the button again for "Like I'm 5", and again for the original.
4. Hover over an underlined word to see its meaning.
5. Select a sentence and press Alt+Shift+X (Option+Shift+X on a Mac) to have it explained.
6. The settings icon in the panel opens the settings, where saved pages can be cleared and the permission taken back.

Each connection has a free daily allowance, which is enough for several articles.
```

## After it is approved

1. Set `NEXT_PUBLIC_CHROME_STORE_URL` in Vercel to the listing's address and redeploy. The site then offers "Add to Chrome" in place of the download, and asks people who installed it by hand to switch.
2. For each update, raise `version` in `static/manifest.json`, run `npm test` and `npm run build`, and upload the new zip. If the extension starts sending anything new, change the privacy policy, the answers above and `CONSENT` in `src/shared.ts`, which makes it ask people again.
