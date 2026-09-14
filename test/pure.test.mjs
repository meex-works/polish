import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryStore, readRecent, pushRecent, clearRecent, since, addressIn, evmAddressIn, serializeState, parseState, shorten } from "../src/pure.js";

test("recent: newest first, a repeat moves to the front once, capped, cleared", () => {
  const s = memoryStore();
  assert.deepEqual(readRecent(s, "k"), []);
  pushRecent(s, "k", "a"); pushRecent(s, "k", "b"); pushRecent(s, "k", "a");
  assert.deepEqual(readRecent(s, "k"), ["a", "b"]);
  for (const v of ["c", "d", "e", "f", "g"]) pushRecent(s, "k", v);
  assert.equal(readRecent(s, "k").length, 5); assert.equal(readRecent(s, "k")[0], "g");
  assert.equal(JSON.parse(s.get("k")).length, 5, "capped in the store too, not only on read");
  clearRecent(s, "k"); assert.deepEqual(readRecent(s, "k"), []);
});
test("recent: a store that throws reads as empty; junk is not a crash", () => {
  const broken = { get: () => { throw new Error("blocked"); }, set: () => { throw new Error("blocked"); }, del: () => { throw new Error("blocked"); } };
  assert.deepEqual(readRecent(broken, "k"), []); assert.deepEqual(pushRecent(broken, "k", "x"), ["x"]);
  const s = memoryStore(); s.set("k", "{nope"); assert.deepEqual(readRecent(s, "k"), []);
  s.set("k", JSON.stringify([1, "ok", null])); assert.deepEqual(readRecent(s, "k"), ["ok"]);
});
test("since: the first visit says nothing; the second says what moved; the snapshot advances", () => {
  const s = memoryStore(); let t = 1000; const clock = () => t;
  const describe = (p, n) => [n.cards > p.cards && `${n.cards - p.cards} in`, n.price !== p.price && `price ${p.price} → ${n.price}`];
  assert.equal(since(s, "k", { cards: 3, price: 10 }, describe, clock), null);
  t = 2000;
  assert.deepEqual(since(s, "k", { cards: 5, price: 12 }, describe, clock), ["2 in", "price 10 → 12"]);
  t = 3000;
  assert.deepEqual(since(s, "k", { cards: 5, price: 12 }, describe, clock), []);   /* nothing moved: an empty list, not a note */
  assert.equal(JSON.parse(s.get("k")).at, 3000);
});
test("addressIn: bare, inside a Solscan link (last wins), none", () => {
  const a = "BsqgzLhSLifw9EV9RwcCevZjEMb4gDYjFuD2m5s62yas";
  assert.equal(addressIn(a), a);
  assert.equal(addressIn(`  ${a}\n`), a);
  assert.equal(addressIn(`https://solscan.io/account/${a}?cluster=devnet`), a);
  assert.equal(addressIn("solana:" + a), a);
  const b = "7eajtBtVm7HAY4Y6XKDWF1YuBx1WPgYNkPWDEpuBtYrW";
  assert.equal(addressIn(`${a} then ${b}`), b, "the last address in the text wins");
  assert.equal(addressIn("hello"), null); assert.equal(addressIn(null), null);
  assert.equal(evmAddressIn("see 0x000000000000000000000000000000000000dEaD now"), "0x000000000000000000000000000000000000dEaD");
});
test("urlState: defaults are omitted, unknown values fall to the default, booleans and numbers round-trip", () => {
  const spec = { q: { default: "" }, sort: { default: "new", allow: ["new", "old"] }, under: { default: false }, page: { default: 1 } };
  assert.equal(serializeState(spec, { q: "", sort: "new", under: false, page: 1 }), "");
  assert.equal(serializeState(spec, { q: "charizard", sort: "old", under: true, page: 3 }), "?q=charizard&sort=old&under=1&page=3");
  assert.deepEqual(parseState(spec, "?q=x&sort=evil&under=1&page=zz"), { q: "x", sort: "new", under: true, page: 1 });
  assert.deepEqual(parseState(spec, ""), { q: "", sort: "new", under: false, page: 1 });
});
test("shorten", () => { assert.equal(shorten("7eajtBtVm7HAY4Y6XKDWF1YuBx1WPgYNkPWDEpuBtYrW"), "7eajtB…BtYrW"); assert.equal(shorten("short"), "short"); });
