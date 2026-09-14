#!/usr/bin/env node
/**
 * polish check <domain> [--json]
 *
 * Gathers what a wallet's scanner and a reviewer would look at — the site's headers, its
 * security.txt, robots/sitemap/llms.txt, the apex/www redirect, SPF/DMARC/MX/CAA, and the
 * public Phantom and Solflare blocklists — and prints a report with the exact fix for each gap.
 * Read-only. Nothing is sent anywhere but GET requests to the domain, DNS, and GitHub.
 */
import dns from "node:dns/promises";
import { report } from "../src/hygiene.mjs";

const [cmd, arg, ...rest] = process.argv.slice(2);
const json = rest.includes("--json") || arg === "--json";
if (cmd !== "check" || !arg || arg.startsWith("--")) {
  console.error("usage: polish check <domain> [--json]");
  process.exit(2);
}
const domain = arg.replace(/^https?:\/\//, "").replace(/\/.*$/, "").toLowerCase();
const apexHost = domain.replace(/^www\./, ""), wwwHost = `www.${apexHost}`;

const get = async (url, { head = false, redirect = "manual" } = {}) => {
  try { const r = await fetch(url, { method: head ? "HEAD" : "GET", redirect, headers: { "user-agent": "polish-check/0.1 (+https://github.com/meex-works/polish)" }, signal: AbortSignal.timeout(12000) }); return r; }
  catch { return null; }
};
const status = (r) => (r ? { status: r.status, location: r.headers.get("location") ?? undefined } : null);

const [apexR, wwwR] = await Promise.all([get(`https://${apexHost}/`), get(`https://${wwwHost}/`)]);
const canonical = apexR?.status === 200 ? apexHost : wwwR?.status === 200 ? wwwHost : apexHost;
const origin = `https://${canonical}`;
const page = await get(`${origin}/`, { redirect: "follow" });
const headers = {}; if (page) page.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
const secR = await get(`${origin}/.well-known/security.txt`, { redirect: "follow" });
const securityTxt = secR && secR.status === 200 ? await secR.text() : null;
const [robots, sitemap, llms] = await Promise.all(["robots.txt", "sitemap.xml", "llms.txt"].map(async (f) => (await get(`${origin}/${f}`, { redirect: "follow" }))?.status ?? null));
const txtOf = async (name) => { try { return (await dns.resolveTxt(name)).map((c) => c.join("")); } catch { return []; } };
const [txt, dmarc, mx, caa] = await Promise.all([txtOf(apexHost), txtOf(`_dmarc.${apexHost}`), dns.resolveMx(apexHost).catch(() => []), dns.resolveCaa(apexHost).catch(() => [])]);
const listText = async (url) => { const r = await get(url, { redirect: "follow" }); return r && r.status === 200 ? await r.text() : null; };
const { parseBlocklist } = await import("../src/hygiene.mjs");
const [phantom, solflare] = await Promise.all([
  listText("https://raw.githubusercontent.com/phantom/blocklist/master/blocklist.yaml"),
  listText("https://raw.githubusercontent.com/solflare-wallet/blocklist/master/lists/blocklist.yaml"),
]);
const lists = { phantom: phantom == null ? null : parseBlocklist(phantom), solflare: solflare == null ? null : parseBlocklist(solflare) };

const rep = report(canonical, { apex: status(apexR), www: status(wwwR), headers, securityTxt, files: { robots, sitemap, llms }, dns: { txt, dmarc, mx, caa }, lists, now: new Date() });
if (json) { console.log(JSON.stringify(rep, null, 2)); process.exit(rep.fixes.some((f) => f.level === "must") ? 1 : 0); }

const c = (n) => (s) => process.stdout.isTTY ? `\x1b[${n}m${s}\x1b[0m` : s;
const green = c(32), red = c(31), dim = c(2), bold = c(1), yellow = c(33);
console.log(`\n${bold("polish check")} ${canonical}\n`);
for (const k of rep.checks) {
  const mark = k.ok === null ? yellow("?") : k.ok ? green("✓") : k.level === "info" ? dim("·") : red("✗");
  console.log(`  ${mark} ${k.id.padEnd(20)} ${dim(k.level.padEnd(6))} ${k.detail}`);
}
console.log(`\n  ${bold(`${rep.score.passed} of ${rep.score.of}`)} ${dim("must/should checks pass")}`);
if (rep.fixes.length) {
  console.log(`\n${bold("fixes")}`);
  for (const f of rep.fixes) console.log(`\n  ${f.id}\n${f.fix.split("\n").map((l) => `    ${l}`).join("\n")}`);
}
console.log(`\n${dim("Not checked: domain age — Blowfish (Phantom, Solflare) scores a new domain down for being new. That clears with time, or sooner with a review (review@phantom.com) and a vouch.")}\n`);
process.exit(rep.fixes.some((f) => f.level === "must") ? 1 : 0);
