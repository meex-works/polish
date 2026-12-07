<p align="center">
  <a href="https://github.com/meex-works"><img src=".github/assets/banner.png" alt="polish: quality-of-life primitives for small web apps, and a domain hygiene check, wallet blocklists included" width="100%"></a>
</p>

<p align="center">
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-2E5E8C?labelColor=1A1917" alt="MIT license"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/node-20%2B-2E5E8C?labelColor=1A1917" alt="Node 20 or later"></a>
  <a href="package.json"><img src="https://img.shields.io/badge/dependencies-0-2E5E8C?labelColor=1A1917" alt="No dependencies"></a>
  <a href="#tests"><img src="https://img.shields.io/badge/tests-20_passing-2E5E8C?labelColor=1A1917" alt="20 tests passing"></a>
  <a href="#tests"><img src="https://img.shields.io/badge/mutants-12%2F12_caught-2E5E8C?labelColor=1A1917" alt="12 of 12 mutants caught"></a>
</p>

<p align="center">
  <a href="#install"><b>Install</b></a> ·
  <a href="#api"><b>API</b></a> ·
  <a href="#good-to-know"><b>Good to know</b></a> ·
  <a href="https://gitlab.com/meexworks/polish"><b>GitLab</b></a> ·
  <a href="https://codeberg.org/meexworks/polish"><b>Codeberg</b></a> ·
  <a href="https://github.com/meex-works"><b>meex-works</b></a>
</p>

# polish

Two halves for a small web app that handles money. `qol` is seven browser primitives people feel: a note at the
moment something happens, what changed since their last visit, one tap to copy or share, their recent lookups, an
input that takes whatever they paste, a URL that survives a reload, and the camera as an input. `polish check` reads
what your domain publishes (headers, `security.txt`, DNS records) and whether it's on the blocklists Phantom and
Solflare publish, then prints the exact fix for each gap. `serve` produces those headers and files from a Worker or
any `fetch` handler. Plain JavaScript modules, no dependencies.

| Path | What's in it |
|---|---|
| [`src/qol.js`](src/qol.js), [`src/qol.css`](src/qol.css) | The seven browser primitives and their toast styles (`@meex-works/polish`, `@meex-works/polish/qol.css`) |
| [`src/pure.js`](src/pure.js) | The parts with no DOM: recent list, since, address parsing, URL state (`@meex-works/polish/pure`) |
| [`src/hygiene.mjs`](src/hygiene.mjs) | Every check as a pure function over inputs you gather (`@meex-works/polish/hygiene`) |
| [`src/serve.mjs`](src/serve.mjs) | The headers, `security.txt`, `robots.txt` and sitemap a site should send (`@meex-works/polish/serve`) |
| [`bin/polish.mjs`](bin/polish.mjs) | The `polish check` CLI |
| [`demo/index.html`](demo/index.html) | All seven primitives wired on one page; open it over any static server |
| [`test/`](test/), [`scripts/mutate.mjs`](scripts/mutate.mjs) | `node:test` suites on fixtures, and the mutation gate |

## Install

Check a domain, nothing to install (Node 20 or later):

```sh
npx github:meex-works/polish check example.com
```

Use the modules in an app. The package isn't on npm; install it from GitHub:

```sh
npm i github:meex-works/polish
```

```js
import { install, toast, since, urlState, addressIn } from "@meex-works/polish";   // browser
import { hygiene, securityTxt } from "@meex-works/polish/serve";                   // Worker or server
```

Without a bundler, copy `src/qol.js`, `src/pure.js` and `src/qol.css` into one folder (`qol.js` imports `./pure.js`):

```html
<link rel="stylesheet" href="qol.css">
<script type="module">
  import { install } from "./qol.js";
  const qol = install();   // the copy/share delegates on, and window.qol
</script>
```

## polish check

<p align="center">
  <img src=".github/assets/polish-check.png" alt="polish check example.com: 18 checks with marks, 4 of 15 must/should checks passing, then the exact fix for each gap" width="100%">
  <br><sub>A run against example.com, 6 December 2026 (excerpt: the fixes go on for every failing check).</sub>
</p>

```sh
npx github:meex-works/polish check yourdapp.xyz          # the report, and the exact fix for each gap
npx github:meex-works/polish check yourdapp.xyz --json   # the same as JSON, for CI
```

Read-only. It sends GET requests to `https://<domain>/` and `https://www.<domain>/`, then to `/`,
`/.well-known/security.txt`, `/robots.txt`, `/sitemap.xml` and `/llms.txt` on whichever of the two answered 200
(the apex if both or neither did); DNS queries for TXT, `_dmarc` TXT, MX and CAA; and two GETs to `raw.githubusercontent.com` for
the wallets' published blocklists. Nothing else. Each request gives up after 12 seconds.

| Check | Level | What it reads |
|---|---|---|
| `blocklist:phantom`, `blocklist:solflare` | must | Whether the domain, its `www.`, or a subdomain of it is on [Phantom's list](https://github.com/phantom/blocklist) or [Solflare's own list](https://github.com/solflare-wallet/blocklist) (Solflare ships both). A list that couldn't be fetched shows `?` and isn't scored, never "clean". |
| `canonical` | should | Exactly one of apex and `www` answers 200 and the other redirects. |
| `hsts` | must | `Strict-Transport-Security` with `max-age` of at least 180 days; `preload` is noted. |
| `csp` | must | Present, `default-src 'none'` or `'self'`, and no `'unsafe-inline'` or wildcard in `script-src`. A loose policy is reported as loose, not as present. |
| `framing` | must | `X-Frame-Options: DENY`/`SAMEORIGIN`, or `frame-ancestors` in the CSP. |
| `nosniff`, `referrer`, `permissions` | should | `X-Content-Type-Options: nosniff`, a `Referrer-Policy`, a `Permissions-Policy`. |
| `coop` | info | A `Cross-Origin-Opener-Policy` containing `same-origin`. |
| `security.txt` | must | RFC 9116: a `Contact:` and an `Expires:` in the future and at most a year out. A `Policy:` line is noted. |
| `robots.txt`, `sitemap.xml` | should | Each answers 200. |
| `llms.txt` | info | Answers 200. |
| `spf`, `dmarc`, `caa` | should | SPF ending in `-all` (`~all` is soft: a spoofed mail passes), DMARC `p=reject` or `p=quarantine`, at least one CAA record. |
| `mx` | info | Whether there's an MX record, and notes a null MX (RFC 7505), which says the domain takes no mail. |

The score counts must and should checks only: 6 must and 9 should, so a clean domain is 15 of 15. Every failing check
prints the header, record or file to add, word for word.

With `--json` you get the whole report:

```json
{
  "domain": "example.com",
  "checks": [
    { "id": "csp", "level": "must", "ok": false, "detail": "missing",
      "fix": "Content-Security-Policy: default-src 'none'; script-src 'self'; …" }
  ],
  "score": { "passed": 4, "of": 15 },
  "fixes": [ … ]
}
```

`checks` has all 18 in the order above (`ok` is `null` for an unfetched list); `fixes` is the failing ones. Exit code
1 when any must check fails, 0 otherwise, 2 for a usage error.

## API

### qol, in the browser

**Toasts at the moment**

```js
toast("Saved", { key: "save" });
toast("Removed from saved", { key: "rm", action: { label: "Undo", run: putBack } });
toast("Could not reach the feed", { kind: "alert", action: { label: "Retry", run: reload } });
```

`toast(text, { key, kind = "status", action, ms = 5200, body })` returns a handle for `dismiss(handle)`. A plain store,
not framework context, so a fetch callback or a service worker's message handler can raise one. A repeat with the same
`key` updates the one on screen (`Saved (×3)`) instead of stacking. Hover pauses it (it closes 1.8 s after the pointer
leaves); Escape closes the newest. At most
three show; when a fourth arrives, the oldest one without an action goes first. `role="status"`, or `role="alert"`
for `kind: "alert"`. Motion only under `prefers-reduced-motion: no-preference`. Restyle it with the custom properties
at the top of `qol.css` (`--qol-bg`, `--qol-ink`, `--qol-accent` and five more).

A removal gets a toast because it gets an Undo. A toast never replaces an inline state that has to stay, like a form
error.

**Since your last visit**

```js
since("seen:pool", { cards: 4, spot: 102 }, (prev, now) => [
  now.cards > prev.cards && `${now.cards - prev.cards} weighed in`,
  now.spot !== prev.spot && `spot ${prev.spot} → ${now.spot}`,
]);
// with { cards: 3, spot: 100 } stored last time → toast: "Since your last visit: 1 weighed in · spot 100 → 102"
```

`since(key, now, describe, { store, ms = 9000 })` keeps `now` in `localStorage` and returns the lines `describe(prev,
now)` produced, falsy ones dropped. The first visit returns `null` and says nothing (there's no last time to be newer
than); a visit where nothing moved returns `[]` and says nothing either.

**Copy and share**

```html
<button data-copy="TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA" data-copy-what="the token program">Copy</button>
<button data-share data-share-title="This page">Share</button>
```

Two attributes, one delegated click listener (`install()` adds it, or call `delegate()`). `data-copy` copies its value,
or the element's own text if empty, and the toast says what was copied (`data-copy-what`, or the value shortened).
`data-share` opens the platform share sheet where there is one and copies the link everywhere else; it shares
`data-share`'s URL, or the page. A dismissed sheet isn't an error and says nothing.

**Recent lookups**

```js
recent.add("certs", "62423762");   // newest first, no duplicates, five at most
recent.get("certs");                // ["62423762", …]
recent.clear("certs");
```

`localStorage` that throws (private windows, blocked site data) reads as an empty list and never throws out. Render the
list after mount: it lives in the browser, and a server render has a different one.

**Paste anything**

```js
addressIn("https://solscan.io/account/TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA?cluster=devnet");
// → "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA"   (the last match: explorer URLs end with the address)
evmAddressIn("burned at 0x000000000000000000000000000000000000dEaD");
// → "0x000000000000000000000000000000000000dEaD"
```

For an input that takes what the person has, an address on its own or a link that carries one, and tells them what
it read out of it.

**URLs that survive**

```js
const state = urlState({ q: { default: "" }, sort: { default: "new", allow: ["new", "old"] }, under: { default: false } });
state.write({ q: "charizard", sort: "old", under: true });   // ?q=charizard&sort=old&under=1, by replaceState
state.read();                                               // on ?sort=evil → { q: "", sort: "new", under: false }
```

Values equal to their default are left out, so a clean search has a clean URL. A value outside `allow` falls back to
the default rather than reaching your API as a filter it has never heard of. Booleans are written `1`; numbers that
don't parse fall back too. `replaceState`, never `pushState`: typing doesn't fill the back button.

**The camera as an input**

```js
const address = await scanQr(video, {
  accept: addressIn,                                                      // clean the text, or null to keep looking
  loadDecoder: () => import("/vendor/jsqr.js").then(() => window.jsQR),   // only used without BarcodeDetector
  signal: controller.signal,
});
```

For a long code that would otherwise be typed from a physical thing, like a label or another phone's screen. It uses
the browser's `BarcodeDetector` where there is one, otherwise the decoder you load (jsQR's shape: `(data, width,
height, options) → { data }`), and checks a frame every 200 ms. It rejects with `no camera`, `no decoder` or
`aborted`, or with the browser's own error if the camera is refused, so you can fall back to
`<input type="file" accept="image/*" capture="environment">` and `decodeQrFile(file, jsQR, addressIn)`.

**Everything at once**

`install({ global = true })` turns the copy/share delegates on and returns `{ toast, dismiss, since, recent, urlState,
scanQr, decodeQrFile, addressIn, evmAddressIn, shorten }`, also set as `window.qol` unless `global: false`.
`@meex-works/polish/pure` has the DOM-free versions that take a store you pass in: `readRecent`, `pushRecent`,
`clearRecent`, `since(store, key, now, describe)`, `serializeState`, `parseState`, `memoryStore`, `shorten`.

### serve, on the server

The other side of `polish check`: what a Worker or `fetch` handler should send.

```js
import { hygiene, securityTxt, robotsTxt, sitemapXml, MINI_APP_HOSTS } from "@meex-works/polish/serve";

// Hono
app.use("*", async (c, next) => { await next(); c.res = hygiene(c.res); });
app.get("/.well-known/security.txt", (c) => c.text(securityTxt({ contact: "security@example.com", policy: "https://example.com/security" })));

// any fetch handler
export default { fetch: async (req) => hygiene(await handle(req)) };
```

`hygiene(new Response("…", { headers: { "content-type": "text/html" } }))` comes back with:

```
cross-origin-opener-policy: same-origin-allow-popups
permissions-policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
referrer-policy: strict-origin-when-cross-origin
strict-transport-security: max-age=63072000; includeSubDomains; preload
x-content-type-options: nosniff
x-frame-options: DENY
```

- `hygiene(res, { frameAncestors, csp, hsts })` returns a Response, which may be a new one: a Response from `fetch()`,
  an assets binding or `Response.redirect()` has immutable headers, so it's re-wrapped. Always use the return value.
  It never overwrites a header you already set. Non-HTML responses get only HSTS and `nosniff`.
- `Cross-Origin-Opener-Policy` is `same-origin-allow-popups`, not `same-origin`: wallet and sign-in popups need
  `window.opener`.
- Framing: `X-Frame-Options: DENY` by default. A mini app is framed by its host on purpose, so pass
  `frameAncestors: MINI_APP_HOSTS` (the Farcaster and Base hosts) or your own list, and it sends a CSP
  `frame-ancestors 'self' …` instead.
- No full Content-Security-Policy unless you pass `csp`. A CSP is per app, and a wrong one is a blank page.
- `securityTxt({ contact, policy, canonical, languages = "en", expires, now })` writes RFC 9116 text; `mailto:` is
  added to a bare address, and `Expires` defaults to a year from now, the most the RFC allows.
- `robotsTxt(origin, { disallow })` and `sitemapXml([{ loc, lastmod, priority }])` write files that pass `polish check`.

### hygiene, as pure functions

`@meex-works/polish/hygiene` is the checker without the network: `checkHeaders(headers)`, `checkSecurityTxt(text, now)`,
`checkDns({ txt, dmarc, mx, caa })`, `checkCanonical(apex, www)`, `checkFiles({ robots, sitemap, llms })`,
`parseBlocklist(yaml)`, `checkBlocklists(domain, lists)`, and `report(domain, inputs)`, which runs them all and scores
them. Each check is `{ id, level, ok, detail, fix }`.

## Good to know

- **Not checked: domain age or history.** Nothing you publish changes either one, and this tool doesn't look.
- **How you sign matters too, and it can't be seen from outside.** Phantom's docs recommend `signAndSendTransaction`
  over signing and sending the transaction yourself ([Phantom docs](https://docs.phantom.com/solana/sending-a-transaction)).
- The `coop` fix line suggests `same-origin`; for a site that opens wallet popups, send `same-origin-allow-popups` as
  `serve` does. The check passes either.
- `serve` alone won't reach 15 of 15: the `csp` check wants a full policy, which you write and pass as `csp`.
- `addressIn` doesn't validate. Any 32 to 44 character base58 run counts, so a pasted 88-character transaction
  signature returns its last 44 characters. `evmAddressIn` doesn't check the checksum.
- `scanQr` stops the camera on every exit once it's scanning. If `video.play()` or your `loadDecoder()` throws first,
  it rejects without stopping it; stop the tracks on `video.srcObject` yourself in that case.
- `delegate()` installs once per page, on the first root it's given.
- The CLI's requests identify as `polish-check/0.1 (+https://github.com/meex-works/polish)`.

## Tests

```sh
npm test          # 20 tests on fixtures: the pure primitives, every check, and serve against the checker's rules
npm run mutate    # 12 mutants, each breaking one guard; the suite has to fail for every one
```

The mutants break the recent-list dedupe and cap, the first-visit rule, the last-address rule, the unknown-URL-value
fallback, the `unsafe-inline` test, the HSTS floor, the `security.txt` expiry, the soft-SPF test, the two-canonicals
test, the unfetched-list-is-unknown rule and the subdomain hit. A green suite proves nothing on its own.

## License

MIT © 2026 meex-works. See [LICENSE](LICENSE).
