/**
 * The parts of qol that need no DOM. Tested with node:test; the browser module builds on them.
 */

/** A store the recent list and the since snapshot go through. localStorage throws in private
 *  windows and when site data is blocked, so every read and write is wrapped, and a store that
 *  cannot be read reads as empty. */
export const memoryStore = () => { const m = new Map(); return { get: (k) => m.get(k) ?? null, set: (k, v) => { m.set(k, v); }, del: (k) => { m.delete(k); } }; };

export const MAX_RECENT = 5;

/** Newest first, at most `max`. Junk in the store is an empty list, never a throw. */
export function readRecent(store, key, max = MAX_RECENT) {
  try {
    const raw = store.get(key);
    const list = raw ? JSON.parse(raw) : [];
    return Array.isArray(list) ? list.filter((v) => typeof v === "string").slice(0, max) : [];
  } catch { return []; }
}

/** Move `value` to the front — once. The same lookup five times is one chip, not five. */
export function pushRecent(store, key, value, max = MAX_RECENT) {
  const list = [value, ...readRecent(store, key, max * 4).filter((v) => v !== value)].slice(0, max);
  try { store.set(key, JSON.stringify(list)); } catch { /* a store that cannot write still returns the list */ }
  return list;
}

export function clearRecent(store, key) { try { store.del(key); } catch { /* nothing to clear */ } }

/**
 * Since your last visit: compare `now` to the snapshot kept under `key`, keep `now`, and return
 * the lines `describe(prev, now)` produced — or null on the first visit, when there is no
 * "last time" to be newer than. Say nothing rather than "0 changes".
 */
export function since(store, key, now, describe, clock = Date.now) {
  let prev = null;
  try { prev = JSON.parse(store.get(key) || "null"); } catch { prev = null; }
  try { store.set(key, JSON.stringify({ ...now, at: clock() })); } catch { /* the next visit is a first visit */ }
  if (!prev) return null;
  return describe(prev, now).filter(Boolean);
}

/** A base58 Solana address anywhere in a string: pasted bare, or inside an explorer URL.
 *  The LAST match wins, because explorer URLs put the address at the end. */
const B58 = /[1-9A-HJ-NP-Za-km-z]{32,44}/g;
export function addressIn(s) { const m = String(s ?? "").match(B58); return m ? m[m.length - 1] : null; }

/** An EVM address anywhere in a string, checksum-insensitive. */
export function evmAddressIn(s) { const m = String(s ?? "").match(/0x[0-9a-fA-F]{40}/g); return m ? m[m.length - 1] : null; }

/**
 * Search state ↔ URL. `spec` names each field with its default; a value equal to its default is
 * omitted from the URL, and an unknown value for a field with `allow` falls back to the default
 * — a typo'd URL must not be forwarded to an API as a filter it has never heard of.
 *   spec = { q: { default: "" }, sort: { default: "new", allow: ["new", "old"] }, under: { default: false } }
 */
export function serializeState(spec, state) {
  const p = new URLSearchParams();
  for (const [k, f] of Object.entries(spec)) {
    const v = state[k] ?? f.default;
    if (v === f.default || v === "" || v == null) continue;
    p.set(k, typeof v === "boolean" ? "1" : String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : "";
}
export function parseState(spec, search) {
  const p = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const out = {};
  for (const [k, f] of Object.entries(spec)) {
    const raw = p.get(k);
    if (raw == null) { out[k] = f.default; continue; }
    if (typeof f.default === "boolean") { out[k] = raw === "1" || raw === "true"; continue; }
    if (typeof f.default === "number") { const n = Number(raw); out[k] = Number.isFinite(n) ? n : f.default; continue; }
    out[k] = f.allow && !f.allow.includes(raw) ? f.default : raw;
  }
  return out;
}

/** `Copied 7eajtB…BtYrW` — long ids shortened for a note; short ones left alone. */
export const shorten = (s, n = 5) => { s = String(s); return s.length > 14 ? `${s.slice(0, n + 1)}…${s.slice(-n)}` : s; };
