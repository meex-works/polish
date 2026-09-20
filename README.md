<p align="center"><img src="docs/hero.png" alt="polish — the small things people feel, and a check for the hygiene that keeps wallets from flagging your domain" width="100%"></p>

<p align="center">
<a href="#qol--the-primitives"><b>qol</b> — seven quality-of-life primitives for a web app, one module, no dependencies</a><br>
<a href="#polish-check--the-hygiene"><b>polish check</b> — a report on what a wallet's scanner and a human reviewer see when they look at your domain</a>
</p>

<p align="center">
<img alt="tests" src="https://img.shields.io/badge/tests-13%20passing-C8F31E?style=flat-square&labelColor=140A0D">
<img alt="mutants" src="https://img.shields.io/badge/mutants-12%2F12%20caught-C8F31E?style=flat-square&labelColor=140A0D">
<img alt="deps" src="https://img.shields.io/badge/dependencies-0-C8F31E?style=flat-square&labelColor=140A0D">
<img alt="license" src="https://img.shields.io/badge/license-MIT-F4F1E8?style=flat-square&labelColor=140A0D">
</p>

---

Two halves, one reason: a web app that handles money is judged in seconds, by a person and by a program. The person feels whether the app *tells them what just happened*. The program — the domain scanner inside Phantom and Solflare — scores what your origin publishes. This repo is the checklist for both, as code that runs.

It came out of doing the same pass on three live Solana sites in two days and finding the same gaps each time. Everything here was verified by tapping the real control on the public host, not by reading the source.

## qol · the primitives

<p align="center"><img src="docs/primitives.png" alt="the seven primitives" width="100%"></p>

```html
<link rel="stylesheet" href="qol.css">
<script type="module">
  import { install } from "./qol.js";
  const qol = install();           // delegates on; window.qol if you want it
</script>
```

Or `npm i github:meex-works/polish` and `import { install, toast, since, urlState } from "@meex-works/polish"`.

### 1 · Toasts at the moment

```js
toast("Saved 2025 Mega Charizard X EX · PSA 9", { key: "save" });
toast("Removed from saved", { key: "rm", action: { label: "Undo", run: putBack } });
toast("Could not reach the feed", { kind: "alert", action: { label: "Retry", run: reload } });
```

A plain store, not framework context, so a fetch callback or a service worker's message handler can raise one. Keyed repeats collapse (`Saved … (×3)`) instead of stacking. Hover pauses the clock. Escape closes the newest. Three at most, and one with an action is never evicted. `role=status`, or `alert` for a failure. Motion only under `prefers-reduced-motion: no-preference`.

Rules worth keeping: a removal gets a toast *because* it gets an Undo. A toast never replaces an inline state that has to persist — a form error, a "denied" explanation. A wallet that rejected a signature is "Nothing was signed", never red.

### 2 · Since your last visit

```js
since("seen:pool:charizard", { cards: 4, spot: 102 }, (prev, now) => [
  now.cards > prev.cards && `${now.cards - prev.cards} weighed in`,
  now.spot !== prev.spot && `spot ${prev.spot} → ${now.spot}`,
]);
// → toast: "Since your last visit: 1 weighed in · spot 100 → 102"
```

A snapshot in the browser, compared on the next load. **The first visit says nothing** — there is no last time to be newer than — and nothing moving says nothing either, rather than "0 changes".

### 3 · Copy and share

```html
<button data-copy="7eajtBtVm7HAY4Y6XKDWF1YuBx1WPgYNkPWDEpuBtYrW" data-copy-what="the program address">⧉</button>
<button data-share data-share-title="Charizard · PSA 9">Share</button>
```

Two attributes, delegated once. A 44-character address is never retyped: base58 has no `0`, `O`, `I` or `l`, so a transposition does not look wrong — it looks like an address. Share opens the platform sheet where there is one (phones) and copies the link everywhere else; a dismissed sheet is not an error and says nothing.

### 4 · Recent lookups

```js
recent.add("certs", "62423762");     // newest first, deduped, five at most
recent.get("certs");                  // ["62423762", …]
recent.clear("certs");
```

Pure over an injected store (`src/pure.js`), so a `localStorage` that throws — private windows, blocked site data — reads as an empty list and never throws out. Render the chips after mount: the list lives in the browser, and the server has a different one.

### 5 · Paste anything

```js
addressIn("https://solscan.io/account/BsqgzLhSLifw9EV9RwcCevZjEMb4gDYjFuD2m5s62yas?cluster=devnet");
// → "BsqgzLhSLifw9EV9RwcCevZjEMb4gDYjFuD2m5s62yas"   (the last address in the text; explorer URLs end with it)
evmAddressIn("see 0x000000000000000000000000000000000000dEaD");
```

An input that takes what the person has — an address on its own, or inside a link that carries one — and tells them what it read out of it.

### 6 · URLs that survive

```js
const state = urlState({ q: { default: "" }, sort: { default: "new", allow: ["new", "old"] }, under: { default: false } });
state.read();                          // from the address bar; unknown `sort` falls to "new"
state.write({ q: "charizard", sort: "old", under: true });   // ?q=charizard&sort=old&under=1, via replaceState
```

Defaults are omitted so a clean search has a clean URL. **An unknown value falls to the default** — a typo'd `?sort=evil` must not be forwarded to an API as a filter it has never heard of, because a search that returns nothing for it looks exactly like "no results". `replaceState`, never `pushState`: typing must not fill the back button.

### 7 · The camera as an input

```js
const address = await scanQr(video, {
  accept: addressIn,                                       // clean the text, or return null to keep looking
  loadDecoder: () => import("/vendor/jsqr.js").then(() => window.jsQR),   // only if BarcodeDetector is missing
  signal: controller.signal,
});
```

Where a long code would otherwise be typed from a physical thing — a grading label, a wallet's QR on another phone. The platform's `BarcodeDetector` first (Android Chrome, desktop Chromium); a decoder you supply on the frames if it is missing (jsQR, vendored under your own origin — a strict CSP allows no CDN); and `decodeQrFile(file, jsQR, addressIn)` behind a `<input type="file" accept="image/*" capture="environment">` that opens the phone's camera directly for the one-off case. The camera is released on every exit.

`demo/index.html` wires all seven. Open it over any static server.

## serve · the hygiene, produced

The server half of `polish check`: what a Worker or fetch handler should emit, as code.

```js
import { hygiene, securityTxt, robotsTxt, sitemapXml, MINI_APP_HOSTS } from "@meex-works/polish/serve";

app.use("*", async (c, next) => { await next(); c.res = hygiene(c.res, { frameAncestors: MINI_APP_HOSTS }); });
app.get("/.well-known/security.txt", (c) => c.text(securityTxt({ contact: "security@meex.work", policy: `${ORIGIN}/terms`, canonical: `${ORIGIN}/.well-known/security.txt` })));
```

`hygiene()` sets HSTS, nosniff, Referrer-Policy, Permissions-Policy and `Cross-Origin-Opener-Policy:
same-origin-allow-popups` (never plain `same-origin` — wallet popups need `window.opener`), and
governs framing: `X-Frame-Options: DENY` for a site, a CSP `frame-ancestors` list for a mini app
that its host must frame. It deliberately emits no full Content-Security-Policy unless you pass
one — a CSP is per app, and a wrong one is a blank page. `securityTxt()` is RFC 9116 with the
one-year expiry the RFC caps at. Tested against the checker's own rules in `test/serve.test.mjs`.

## polish check · the hygiene

<p align="center"><img src="docs/report.png" alt="polish check: a site after the pass at 15 of 15, a site before it at 8 of 15 with the fixes printed" width="100%"></p>

```
npx github:meex-works/polish check yourdapp.xyz          # a report, and the exact fix for each gap
npx github:meex-works/polish check yourdapp.xyz --json   # for CI; exit 1 when a must-check fails
```

Read-only. It sends GET requests to the domain, DNS queries, and two GETs to GitHub for the wallets' published blocklists. Nothing else.

### What it checks, and why a wallet cares

| check | level | what a scanner or reviewer reads into it |
|---|---|---|
| `blocklist:phantom`, `blocklist:solflare` | must | Whether the domain is on the lists the wallets actually ship ([Phantom's](https://github.com/phantom/blocklist), which [Solflare's](https://github.com/solflare-wallet/blocklist) is built from). A subdomain hit counts. A list that could not be fetched reads as *unknown*, never as clean. |
| `canonical` | should | Exactly one of apex/www answers 200 and the other redirects. Two canonicals means every social card that names the other one points at a redirect, and several scrapers do not follow one. |
| `hsts` | must | ≥ 180 days; `preload` noted. |
| `csp` | must | Present, `default-src 'none'` or `'self'`, and `script-src` without `'unsafe-inline'` or a wildcard. A loose CSP is reported as loose, not as present. |
| `framing` | must | `X-Frame-Options` or `frame-ancestors`. A dapp that can be framed can be clickjacked into a signature. |
| `nosniff` · `referrer` · `permissions` · `coop` | should / info | The headers a scanner expects to find on a site that is looked after. |
| `security.txt` | must | RFC 9116: `Contact:`, an `Expires:` that is in the future and within a year, a `Policy:` link noted. |
| `robots.txt` · `sitemap.xml` · `llms.txt` | should / info | Crawlable, listed, and described in words for the models that will summarise your site whether you like it or not. |
| `spf` · `dmarc` · `mx` · `caa` | should / info | `v=spf1 … -all` (a `~all` is soft: a spoofed mail passes), DMARC `p=reject` or `quarantine`, a null MX when the domain never mails, and a CAA so only your CA can issue for the name. **Phishing sent "from" your domain feeds the reputation scanners** — closing that costs three DNS records. |

Every failing check prints the header, record or file to add — the exact text, not "improve your security".

### What it cannot check

**Domain age.** Phantom and Solflare both run every domain through Blowfish, whose automated score weighs age and history heavily; a domain registered this week is flagged for being new, whatever it publishes. That clears with time, or sooner with a review — Phantom's staff point developers at `review@phantom.com`, and Blowfish has said a vouch from someone known in the Solana community speeds it. This tool tells you what is yours to fix; age is not.

**Signing shape.** When your app signs, use Wallet Standard / `signAndSendTransaction`, never `signTransaction` plus your own send — the sign-only shape is the one simulation treats as drainer-like. Not observable from outside; on you.

### Measured

Three live Solana sites, the same operator, the day this was written: **6 of 15**, **8 of 15**, and — after the pass this repo encodes — **15 of 15**. The two that scored low had the headers a framework gives you and nothing a reviewer looks for: no CSP, no `security.txt`, a soft SPF, no DMARC, no CAA. None of the three was on either wallet's blocklist; the warning one of them showed was age.

## Tests

```
npm test          # 13 tests: the pure primitives and every check, on fixtures
npm run mutate    # 12 mutants, each breaking one guard; the suite must go red for every one
```

A green suite proves nothing on its own. The gate breaks the dedupe, the cap, the first-visit rule, the last-address rule, the unknown-URL-value fallback, the `unsafe-inline` test, the HSTS floor, the security.txt expiry, the soft-SPF test, the two-canonicals test, the unfetched-list-is-unknown rule and the subdomain hit — and checks that a test fails for each. Two of those mutants survived the first run; the tests that catch them now were written because of it.

## Layout

```
src/pure.js       recent · since · addressIn · urlState — no DOM, tested directly
src/qol.js        toasts · copy/share delegates · scanQr · install()
src/qol.css       the toast styles; override the custom properties
src/hygiene.mjs   every check as a pure function over gathered inputs
bin/polish.mjs    the CLI: gathers, reports, exits 1 on a failed must
test/             node:test, fixtures only
scripts/mutate.mjs
demo/index.html   the seven primitives, wired
```

MIT. Built by [meex-works](https://github.com/meex-works).
