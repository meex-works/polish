#!/usr/bin/env node
/**
 * Mutation gate: each mutant breaks one guard; the suite must go RED for every one. A mutant
 * that stays green means no test exercises that line — and a green suite proves nothing.
 *   node scripts/mutate.mjs
 */
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const M = [
  ["pure: recent dedupe dropped", "src/pure.js", ".filter((v) => v !== value)", ""],
  ["pure: recent cap dropped", "src/pure.js", ".slice(0, max);\n  try { store.set", ";\n  try { store.set"],
  ["pure: first visit reports", "src/pure.js", "if (!prev) return null;", "if (!prev) prev = now;"],
  ["pure: addressIn takes the first match", "src/pure.js", "m[m.length - 1]", "m[0]"],
  ["pure: unknown URL values forwarded", "src/pure.js", "f.allow && !f.allow.includes(raw) ? f.default : raw", "raw"],
  ["hygiene: unsafe-inline CSP passes", "src/hygiene.mjs", "&& !/script-src[^;]*'unsafe-inline'/.test(csp)", ""],
  ["hygiene: short HSTS passes", "src/hygiene.mjs", "ok: maxAge >= 15552000", "ok: maxAge > 0"],
  ["hygiene: expired security.txt passes", "src/hygiene.mjs", "exp > now && exp - now", "true && exp - now"],
  ["hygiene: soft SPF passes", "src/hygiene.mjs", "ok: !!spf && spfStrict", "ok: !!spf"],
  ["hygiene: two canonicals pass", "src/hygiene.mjs", "(apex?.status === 200 && redirects(www)) || (www?.status === 200 && redirects(apex))", "apex?.status === 200 || www?.status === 200"],
  ["hygiene: an unfetched blocklist reads as clean", "src/hygiene.mjs", "ok: set === null ? null : !hit", "ok: !hit"],
  ["hygiene: a listed subdomain is not a hit", "src/hygiene.mjs", "|| u.endsWith(`.${d}`)", ""],
];
let caught = 0;
for (const [name, file, from, to] of M) {
  const src = readFileSync(file, "utf8");
  if (!src.includes(from)) { console.log(`SKIP  ${name} — pattern missing`); continue; }
  writeFileSync(file, src.replace(from, to));
  const r = spawnSync("node", ["--test", "test/pure.test.mjs", "test/hygiene.test.mjs"], { encoding: "utf8" });
  writeFileSync(file, src);
  const red = r.status !== 0;
  console.log(`${red ? "red  " : "GREEN"} ${name}`);
  if (red) caught++;
}
console.log(`caught ${caught} / ${M.length}`);
process.exit(caught === M.length ? 0 : 1);
