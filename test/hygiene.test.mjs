import { test } from "node:test";
import assert from "node:assert/strict";
import { checkHeaders, checkSecurityTxt, checkDns, checkCanonical, checkFiles, parseBlocklist, checkBlocklists, report } from "../src/hygiene.mjs";

const byId = (arr) => Object.fromEntries(arr.map((c) => [c.id, c]));

test("headers: a strict CSP passes; unsafe-inline, a wildcard, or an open default-src is loose; HSTS needs 180 days", () => {
  const strict = byId(checkHeaders({ "strict-transport-security": "max-age=63072000; preload", "content-security-policy": "default-src 'none'; script-src 'self'", "x-frame-options": "DENY", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "permissions-policy": "camera=()" }));
  assert.ok(strict.csp.ok && strict.hsts.ok && strict.framing.ok && strict.nosniff.ok);
  assert.equal(byId(checkHeaders({ "content-security-policy": "default-src 'self'; script-src 'self' 'unsafe-inline'" })).csp.ok, false);
  assert.equal(byId(checkHeaders({ "content-security-policy": "default-src *; script-src *" })).csp.ok, false);
  assert.equal(byId(checkHeaders({ "strict-transport-security": "max-age=300" })).hsts.ok, false);
  assert.equal(byId(checkHeaders({ "content-security-policy": "default-src 'self'; frame-ancestors 'none'" })).framing.ok, true, "frame-ancestors counts");
  assert.equal(byId(checkHeaders({})).framing.ok, false);
});
test("security.txt: contact + expires within a year passes; missing, expired, or a year out fails", () => {
  const now = new Date("2026-09-14T00:00:00Z");
  assert.equal(checkSecurityTxt(null, now)[0].ok, false);
  assert.equal(checkSecurityTxt("Contact: mailto:a@b\nExpires: 2027-09-01T00:00:00.000Z\nPolicy: https://x/s", now)[0].ok, true);
  assert.equal(checkSecurityTxt("Expires: 2027-09-01T00:00:00.000Z", now)[0].ok, false, "no contact");
  assert.equal(checkSecurityTxt("Contact: mailto:a@b\nExpires: 2026-01-01T00:00:00.000Z", now)[0].ok, false, "expired");
  assert.equal(checkSecurityTxt("Contact: mailto:a@b\nExpires: 2030-01-01T00:00:00.000Z", now)[0].ok, false, "too far out");
  assert.equal(checkSecurityTxt("# comment\nContact: mailto:a@b\nExpires: 2027-09-01T00:00:00.000Z", now)[0].ok, true, "comments ignored");
});
test("dns: -all is strict and ~all is soft; DMARC needs reject or quarantine; null MX is named; CAA presence", () => {
  const strict = byId(checkDns({ txt: ["v=spf1 -all"], dmarc: ["v=DMARC1; p=reject"], mx: [{ exchange: "", priority: 0 }], caa: [{ issue: "letsencrypt.org" }] }));
  assert.ok(strict.spf.ok && strict.dmarc.ok && strict.caa.ok); assert.match(strict.mx.detail, /null MX/);
  const soft = byId(checkDns({ txt: ["v=spf1 include:x ~all"], dmarc: ["v=DMARC1; p=none"], mx: [], caa: [] }));
  assert.equal(soft.spf.ok, false); assert.equal(soft.dmarc.ok, false); assert.equal(soft.caa.ok, false);
  assert.equal(byId(checkDns({ dmarc: ["v=DMARC1; p=quarantine"] })).dmarc.ok, true);
  assert.equal(byId(checkDns({})).spf.ok, false);
});
test("canonical: exactly one of apex/www answers 200 and the other redirects", () => {
  assert.equal(checkCanonical({ status: 200 }, { status: 307, location: "https://a/" })[0].ok, true);
  assert.equal(checkCanonical({ status: 308, location: "https://www.a/" }, { status: 200 })[0].ok, true);
  assert.equal(checkCanonical({ status: 200 }, { status: 200 })[0].ok, false, "two canonicals");
  assert.equal(checkCanonical({ status: 200 }, null)[0].ok, false);
});
test("files", () => { const f = byId(checkFiles({ robots: 200, sitemap: 404, llms: null })); assert.ok(f["robots.txt"].ok); assert.equal(f["sitemap.xml"].ok, false); assert.equal(f["llms.txt"].ok, false); });
test("blocklists: yaml parses; an exact, www, or subdomain hit is listed; an unfetched list is unknown, not clean", () => {
  const set = parseBlocklist(`---\n  - url: evil.example\n  - url: "www.bad.example"\n  - url: sub.trap.example\n`);
  assert.deepEqual([...set], ["evil.example", "www.bad.example", "sub.trap.example"]);
  const r = byId(checkBlocklists("bad.example", { phantom: set, solflare: null }));
  assert.equal(r["blocklist:phantom"].ok, false); assert.equal(r["blocklist:solflare"].ok, null);
  assert.equal(byId(checkBlocklists("trap.example", { p: set }))["blocklist:p"].ok, false, "a listed subdomain counts");
  assert.equal(byId(checkBlocklists("clean.example", { p: set }))["blocklist:p"].ok, true);
  assert.equal(byId(checkBlocklists("ample", { p: set }))["blocklist:p"].ok, true, "a suffix is not a match");
});
test("report: scores must/should only; fixes are only the failures with a fix", () => {
  const rep = report("x.example", { apex: { status: 200 }, www: { status: 301, location: "https://x.example/" }, headers: {}, securityTxt: null, files: { robots: 200, sitemap: 200, llms: 404 }, dns: {}, lists: { phantom: new Set() }, now: new Date("2026-09-14") });
  assert.equal(rep.score.of, rep.checks.filter((c) => c.ok !== null && c.level !== "info").length);
  assert.ok(rep.fixes.every((f) => f.ok === false && f.fix));
  assert.ok(rep.fixes.some((f) => f.id === "csp") && rep.fixes.some((f) => f.id === "security.txt"));
});
