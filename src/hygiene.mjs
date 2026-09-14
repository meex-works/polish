/**
 * hygiene — the checks a wallet's domain scanner and a human reviewer run against a dapp's
 * domain, as pure functions over inputs the CLI gathers. Each check returns
 *   { id, ok, level: "must" | "should" | "info", detail, fix }
 * where `fix` is the exact header, record or file to add — never "improve your security".
 *
 * What this cannot fix: domain age. Blowfish (which Phantom and Solflare both use) scores a
 * new domain down for being new; that clears with time or a review. Everything here is the
 * part that is yours to do.
 */

const has = (headers, name) => headers[name.toLowerCase()] != null;
const val = (headers, name) => headers[name.toLowerCase()] ?? "";

/** Response headers of the site's HTML, lower-cased keys. */
export function checkHeaders(headers) {
  const out = [];
  const hsts = val(headers, "strict-transport-security");
  const maxAge = Number((hsts.match(/max-age=(\d+)/) ?? [])[1] ?? 0);
  out.push({ id: "hsts", level: "must", ok: maxAge >= 15552000, detail: hsts ? `max-age=${maxAge}${/preload/.test(hsts) ? ", preload" : ""}` : "missing",
    fix: `Strict-Transport-Security: max-age=63072000; includeSubDomains; preload` });
  const csp = val(headers, "content-security-policy");
  const cspOk = !!csp && /default-src\s+'(none|self)'/.test(csp) && !/script-src[^;]*'unsafe-inline'/.test(csp) && !/script-src[^;]*\*/.test(csp);
  out.push({ id: "csp", level: "must", ok: cspOk, detail: csp ? (cspOk ? "strict" : "present but loose: script-src allows unsafe-inline or a wildcard, or default-src is open") : "missing",
    fix: `Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self' <your RPC>; font-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests` });
  const frames = /frame-ancestors/.test(csp) || /deny|sameorigin/i.test(val(headers, "x-frame-options"));
  out.push({ id: "framing", level: "must", ok: frames, detail: frames ? "cannot be framed" : "can be framed (clickjacking)", fix: `X-Frame-Options: DENY  (and/or frame-ancestors 'none' in the CSP)` });
  out.push({ id: "nosniff", level: "should", ok: /nosniff/i.test(val(headers, "x-content-type-options")), detail: has(headers, "x-content-type-options") ? "set" : "missing", fix: `X-Content-Type-Options: nosniff` });
  out.push({ id: "referrer", level: "should", ok: has(headers, "referrer-policy"), detail: val(headers, "referrer-policy") || "missing", fix: `Referrer-Policy: strict-origin-when-cross-origin` });
  out.push({ id: "permissions", level: "should", ok: has(headers, "permissions-policy"), detail: has(headers, "permissions-policy") ? "set" : "missing", fix: `Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()` });
  out.push({ id: "coop", level: "info", ok: /same-origin/.test(val(headers, "cross-origin-opener-policy")), detail: val(headers, "cross-origin-opener-policy") || "missing", fix: `Cross-Origin-Opener-Policy: same-origin` });
  return out;
}

/** RFC 9116 security.txt: the text (or null when it 404'd). */
export function checkSecurityTxt(text, now = new Date()) {
  if (text == null) return [{ id: "security.txt", level: "must", ok: false, detail: "missing at /.well-known/security.txt", fix: `/.well-known/security.txt with Contact:, Expires: (within a year) and Policy: — RFC 9116` }];
  const fields = Object.fromEntries(text.split(/\r?\n/).filter((l) => l && !l.startsWith("#") && l.includes(":")).map((l) => { const i = l.indexOf(":"); return [l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim()]; }));
  const contact = !!fields.contact, exp = fields.expires ? new Date(fields.expires) : null;
  const expOk = exp && !isNaN(exp) && exp > now && exp - now <= 366 * 86400e3;
  const ok = contact && expOk;
  return [{ id: "security.txt", level: "must", ok, detail: ok ? `Contact ${fields.contact}; expires ${fields.expires.slice(0, 10)}${fields.policy ? "; policy linked" : "; no Policy: line"}` : !contact ? "no Contact: line" : !exp || isNaN(exp) ? "no valid Expires: line" : exp <= now ? "expired" : "Expires more than a year out (the RFC says at most a year)",
    fix: `Contact: mailto:security@yourdomain\nExpires: ${new Date(now.getTime() + 365 * 86400e3).toISOString()}\nPolicy: https://yourdomain/security` }];
}

/** DNS: TXT at the apex, TXT at _dmarc, MX, CAA — each an array (empty when absent). */
export function checkDns({ txt = [], dmarc = [], mx = [], caa = [] }) {
  const out = [];
  const spf = txt.find((t) => /^v=spf1/i.test(t)) ?? "";
  const spfStrict = /-all\s*$/.test(spf);
  out.push({ id: "spf", level: "should", ok: !!spf && spfStrict, detail: spf ? (spfStrict ? spf : `${spf} — soft (~all/?all); a spoofed mail passes`) : "no SPF record", fix: `TXT @  "v=spf1 -all"   (if the domain sends no mail; otherwise list your sender and end in -all)` });
  const d = dmarc.find((t) => /^v=DMARC1/i.test(t)) ?? "";
  const p = (d.match(/;\s*p=(\w+)/) ?? [])[1] ?? "";
  out.push({ id: "dmarc", level: "should", ok: p === "reject" || p === "quarantine", detail: d ? `p=${p || "none"}` : "no DMARC record", fix: `TXT _dmarc  "v=DMARC1; p=reject; rua=mailto:you@yourdomain"` });
  const nullMx = mx.length === 1 && (mx[0].exchange === "." || mx[0].exchange === "");
  out.push({ id: "mx", level: "info", ok: mx.length === 0 ? false : true, detail: nullMx ? "null MX: the domain receives no mail, and says so" : mx.length ? `${mx.length} MX` : "no MX (a spoofer can still claim to be you; a null MX says the domain never mails)", fix: `MX @  0 .   (a null MX, RFC 7505, when the domain never receives mail)` });
  out.push({ id: "caa", level: "should", ok: caa.length > 0, detail: caa.length ? caa.map((c) => `${c.issue ?? c.issuewild ?? "?"}`).join(", ") : "no CAA: any CA may issue for this name", fix: `CAA @  0 issue "letsencrypt.org"   (whichever CA your host uses)` });
  return out;
}

/** Which of apex / www is canonical, from the two status+location pairs. A site that answers
 *  200 on both has two canonicals and every social card that names the other is a redirect. */
export function checkCanonical(apex, www) {
  const redirects = (r) => r && r.status >= 300 && r.status < 400;
  const one = (apex?.status === 200 && redirects(www)) || (www?.status === 200 && redirects(apex));
  return [{ id: "canonical", level: "should", ok: one, detail: `apex ${apex?.status ?? "—"}${apex?.location ? ` → ${apex.location}` : ""} · www ${www?.status ?? "—"}${www?.location ? ` → ${www.location}` : ""}`, fix: `Redirect one host to the other (301/308) so there is exactly one canonical origin; put that origin in og:url and <link rel="canonical">` }];
}

/** The files reviewers and crawlers look for. Each is a status code. */
export function checkFiles({ robots, sitemap, llms }) {
  const ok = (s) => s === 200;
  return [
    { id: "robots.txt", level: "should", ok: ok(robots), detail: ok(robots) ? "present" : `${robots ?? "—"}`, fix: `/robots.txt with a Sitemap: line` },
    { id: "sitemap.xml", level: "should", ok: ok(sitemap), detail: ok(sitemap) ? "present" : `${sitemap ?? "—"}`, fix: `/sitemap.xml listing every route` },
    { id: "llms.txt", level: "info", ok: ok(llms), detail: ok(llms) ? "present" : `${llms ?? "—"}`, fix: `/llms.txt — what the site is, what it is not, where things are` },
  ];
}

/** Phantom's and Solflare's public blocklists: YAML with `- url: domain` lines. */
export function parseBlocklist(yaml) {
  return new Set([...String(yaml ?? "").matchAll(/^\s*-\s*url:\s*"?([^"\s]+)"?/gm)].map((m) => m[1].toLowerCase()));
}
export function checkBlocklists(domain, lists) {
  const d = domain.toLowerCase().replace(/^www\./, "");
  return Object.entries(lists).map(([name, set]) => {
    const hit = set === null ? null : [...set].find((u) => u === d || u === `www.${d}` || u.endsWith(`.${d}`));
    return { id: `blocklist:${name}`, level: "must", ok: set === null ? null : !hit, detail: set === null ? "could not fetch the list" : hit ? `LISTED as ${hit}` : `not on ${name}'s published list (${set.size} domains)`, fix: hit ? `Appeal: Phantom → review@phantom.com with the domain, what it does, the program id, the operator and a public source repo; Solflare mirrors Phantom's list` : "" };
  });
}

/** One report: the checks in order, a score, and the fixes for what failed. */
export function report(domain, inputs) {
  const checks = [
    ...checkBlocklists(domain, inputs.lists),
    ...checkCanonical(inputs.apex, inputs.www),
    ...checkHeaders(inputs.headers),
    ...checkSecurityTxt(inputs.securityTxt, inputs.now),
    ...checkFiles(inputs.files),
    ...checkDns(inputs.dns),
  ];
  const scored = checks.filter((c) => c.ok !== null && c.level !== "info");
  const passed = scored.filter((c) => c.ok).length;
  return { domain, checks, score: { passed, of: scored.length }, fixes: checks.filter((c) => c.ok === false && c.fix) };
}
