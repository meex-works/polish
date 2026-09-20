import { test } from "node:test";
import assert from "node:assert/strict";
import { hygiene, securityTxt, robotsTxt, sitemapXml, MINI_APP_HOSTS } from "../src/serve.mjs";
import { checkHeaders, checkSecurityTxt, checkFiles } from "../src/hygiene.mjs";

const html = () => new Response("<!doctype html>", { headers: { "content-type": "text/html; charset=utf-8" } });
const lower = (res) => Object.fromEntries([...res.headers].map(([k, v]) => [k.toLowerCase(), v]));

test("hygiene(): an HTML response passes every header check the checker runs except csp, and cannot be framed", () => {
  const r = lower(hygiene(html()));
  const byId = Object.fromEntries(checkHeaders(r).map((c) => [c.id, c]));
  for (const id of ["hsts", "framing", "nosniff", "referrer", "permissions", "coop"]) assert.ok(byId[id].ok, `${id}: ${byId[id].detail}`);
  assert.equal(byId.csp.ok, false, "no CSP is emitted without one being passed — a wrong CSP is a blank page");
  assert.equal(r["x-frame-options"], "DENY");
  assert.equal(r["cross-origin-opener-policy"], "same-origin-allow-popups", "🔴 never plain same-origin — wallet popups need window.opener");
});

test("hygiene(): a mini app gets frame-ancestors for its hosts instead of DENY, and still passes 'framing'", () => {
  const r = lower(hygiene(html(), { frameAncestors: MINI_APP_HOSTS }));
  assert.equal(r["x-frame-options"], undefined);
  assert.match(r["content-security-policy"], /^frame-ancestors 'self' https:\/\/farcaster\.xyz /);
  assert.ok(checkHeaders(r).find((c) => c.id === "framing").ok);
});

test("hygiene(): a JSON response gets only HSTS and nosniff; existing headers are never overwritten", () => {
  const res = new Response("{}", { headers: { "content-type": "application/json", "x-content-type-options": "custom" } });
  const r = lower(hygiene(res));
  assert.equal(r["x-content-type-options"], "custom");
  assert.ok(r["strict-transport-security"]);
  assert.equal(r["referrer-policy"], undefined);
  assert.equal(r["x-frame-options"], undefined);
});

test("hygiene(): a full CSP, when given, replaces the frame-ancestors-only policy", () => {
  const r = lower(hygiene(html(), { csp: "default-src 'self'; script-src 'self'; frame-ancestors 'none'" }));
  assert.ok(checkHeaders(r).find((c) => c.id === "csp").ok);
  assert.ok(checkHeaders(r).find((c) => c.id === "framing").ok);
});

test("securityTxt(): passes the checker, expires within a year, mailto: added when missing", () => {
  const now = new Date("2026-09-19T00:00:00Z");
  const t = securityTxt({ contact: "security@meex.work", policy: "https://paired.meex.work/terms", canonical: "https://paired.meex.work/.well-known/security.txt", now });
  const c = checkSecurityTxt(t, now)[0];
  assert.ok(c.ok, c.detail);
  assert.match(t, /^Contact: mailto:security@meex\.work\n/);
  assert.match(t, /Expires: 2027-09-19T00:00:00\.000Z/);
  assert.match(t, /Policy: https:\/\/paired\.meex\.work\/terms/);
  assert.throws(() => securityTxt({}), /contact is required/);
  assert.ok(checkSecurityTxt(securityTxt({ contact: "https://example.com/report", now }), now)[0].ok, "an https: contact is kept as is");
});

test("robotsTxt() and sitemapXml() satisfy checkFiles' shape", () => {
  assert.match(robotsTxt("https://x.y", { disallow: ["/api/"] }), /Disallow: \/api\/\nSitemap: https:\/\/x\.y\/sitemap\.xml\n$/);
  const xml = sitemapXml([{ loc: "https://x.y/", priority: 1 }, { loc: "https://x.y/how", lastmod: "2026-09-19" }]);
  assert.match(xml, /<loc>https:\/\/x\.y\/how<\/loc><lastmod>2026-09-19<\/lastmod>/);
  assert.ok(checkFiles({ robots: 200, sitemap: 200, llms: 200 }).every((c) => c.ok));
});

test("hygiene(): an immutable response (redirect, fetch, assets) is re-wrapped, not thrown on", () => {
  const redirect = Response.redirect("https://x.y/", 301);
  assert.throws(() => redirect.headers.set("a", "b"), "the fixture really is immutable");
  const out = hygiene(redirect);
  assert.notEqual(out, redirect);
  assert.equal(out.status, 301);
  assert.equal(out.headers.get("location"), "https://x.y/");
  assert.ok(out.headers.get("strict-transport-security"));
});
