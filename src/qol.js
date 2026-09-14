/**
 * qol — the small things people feel: a note at the moment something happens, what changed
 * since they were last here, one tap to copy or share, the lookups they made before, an input
 * that takes whatever they paste, a URL that survives a reload, and a camera where a long code
 * would otherwise be typed. No dependencies, one global if you want it, ~6 KB.
 *
 * Import it, or drop it in a <script type="module">. Styles are in qol.css (or write your own
 * against the class names).
 */
import { memoryStore, readRecent, pushRecent, clearRecent, since as sincePure, addressIn, evmAddressIn, serializeState, parseState, shorten } from "./pure.js";
export { addressIn, evmAddressIn, serializeState, parseState, shorten, memoryStore };

const $ = (s, r = document) => r.querySelector(s);
const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** localStorage behind try/catch: blocked storage reads as empty and never throws out. */
export const browserStore = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { localStorage.setItem(k, v); },
  del: (k) => { localStorage.removeItem(k); },
};

// ── toasts ───────────────────────────────────────────────────────────────────
// A plain store any code can raise one on — a fetch callback, a service worker's message
// handler, code with no component in scope. Keyed repeats collapse into one; hover pauses the
// clock; at most three, and one with an action is never evicted; Escape closes the newest;
// role=status, or alert for a failure. A toast never replaces an inline state that must persist.
const T = { list: [], host: null, max: 3 };
function host() {
  if (T.host) return T.host;
  const h = document.createElement("div"); h.className = "qol-toasts"; h.setAttribute("aria-live", "polite"); document.body.appendChild(h);
  addEventListener("keydown", (e) => { if (e.key === "Escape" && T.list.length) dismiss(T.list[T.list.length - 1]); });
  return (T.host = h);
}
export function dismiss(t) {
  const i = T.list.indexOf(t); if (i < 0) return;
  T.list.splice(i, 1); clearTimeout(t.timer);
  t.el.classList.add("out");
  const gone = () => t.el.remove();
  reduced() ? gone() : t.el.addEventListener("animationend", gone, { once: true });
}
export function toast(text, { key = null, kind = "status", action = null, ms = 5200, body = "" } = {}) {
  const h = host();
  if (key) { const same = T.list.find((t) => t.key === key); if (same) { same.n += 1; $(".qol-t-text", same.el).textContent = `${text} (×${same.n})`; clearTimeout(same.timer); same.timer = setTimeout(() => dismiss(same), ms); return same; } }
  while (T.list.length >= T.max) dismiss(T.list.find((t) => !t.action) ?? T.list[0]);
  const el = document.createElement("div");
  el.className = `qol-toast ${kind}`; el.setAttribute("role", kind === "alert" ? "alert" : "status");
  el.innerHTML = `<span class="qol-t-dot"></span><span class="qol-t-body"><span class="qol-t-text"></span>${body ? `<span class="qol-t-sub"></span>` : ""}</span>${action ? `<button type="button" class="qol-t-act"></button>` : ""}<button type="button" class="qol-t-x" aria-label="Dismiss">✕</button>`;
  $(".qol-t-text", el).textContent = text;
  if (body) $(".qol-t-sub", el).textContent = body;
  const t = { el, key, kind, action, n: 1, timer: null };
  if (action) { const b = $(".qol-t-act", el); b.textContent = action.label; b.addEventListener("click", () => { action.run(); dismiss(t); }); }
  $(".qol-t-x", el).addEventListener("click", () => dismiss(t));
  el.addEventListener("mouseenter", () => clearTimeout(t.timer));
  el.addEventListener("mouseleave", () => { t.timer = setTimeout(() => dismiss(t), 1800); });
  h.appendChild(el); T.list.push(t);
  t.timer = setTimeout(() => dismiss(t), ms);
  return t;
}

// ── copy and share, delegated ────────────────────────────────────────────────
// Anything with data-copy copies that text (or its own text) and the note says what was
// copied. Anything with data-share shares the page (or data-share's URL): the platform sheet
// where there is one, otherwise the link goes to the clipboard. A dismissed sheet says nothing.
let delegated = false;
export function delegate(root = document) {
  if (delegated) return; delegated = true;
  root.addEventListener("click", async (e) => {
    const c = e.target.closest("[data-copy]");
    if (c) {
      e.preventDefault();
      const text = c.dataset.copy || c.textContent.trim();
      try { await navigator.clipboard.writeText(text); toast(`Copied ${c.dataset.copyWhat ?? shorten(text)}`, { key: "copy:" + text }); }
      catch { toast("Could not copy — select it and copy by hand", { kind: "alert", key: "copy" }); }
      return;
    }
    const s = e.target.closest("[data-share]");
    if (s) {
      e.preventDefault();
      const url = s.dataset.share || location.href, title = s.dataset.shareTitle || document.title;
      if (typeof navigator.share === "function") { try { await navigator.share({ title, url }); return; } catch (err) { if (err?.name === "AbortError") return; } }
      try { await navigator.clipboard.writeText(url); toast("Link copied", { key: "share", body: url.replace(/^https?:\/\//, "") }); }
      catch { toast("Could not copy the link", { kind: "alert", key: "share" }); }
    }
  });
}

// ── since your last visit ────────────────────────────────────────────────────
export function since(key, now, describe, { store = browserStore, ms = 9000 } = {}) {
  const lines = sincePure(store, key, now, describe);
  if (lines && lines.length) toast(`Since your last visit: ${lines.join(" · ")}`, { key: "since:" + key, ms });
  return lines;
}

// ── recent lookups ───────────────────────────────────────────────────────────
export const recent = {
  get: (key, max) => readRecent(browserStore, key, max),
  add: (key, value, max) => pushRecent(browserStore, key, value, max),
  clear: (key) => clearRecent(browserStore, key),
};

// ── URL state ────────────────────────────────────────────────────────────────
/** Read the state from the address bar, and write it back with replaceState so typing never
 *  fills the history. `spec` as in serializeState. */
export function urlState(spec) {
  return {
    read: () => parseState(spec, location.search),
    write: (state) => { const s = serializeState(spec, state); const u = `${location.pathname}${s}${location.hash}`; if (u !== `${location.pathname}${location.search}${location.hash}`) history.replaceState(history.state, "", u); },
  };
}

// ── the camera as an input ───────────────────────────────────────────────────
/**
 * Scan a QR code: the platform's BarcodeDetector first; if it is missing, a decoder you load
 * (jsQR's global, say — pass `loadDecoder: () => import("/vendor/jsqr.js").then(() => window.jsQR)`)
 * runs on the frames. Resolves with the decoded text; rejects when there is no camera or it is
 * refused, so the caller can fall back to a `capture="environment"` file input. The camera is
 * released on every exit. `accept(text)` may return a cleaned value or null to keep looking.
 */
export async function scanQr(video, { accept = (t) => t, loadDecoder = null, signal = null } = {}) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("no camera");
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
  const stop = () => stream.getTracks().forEach((t) => t.stop());
  signal?.addEventListener("abort", stop, { once: true });
  video.srcObject = stream; await video.play();
  const detector = "BarcodeDetector" in window ? new BarcodeDetector({ formats: ["qr_code"] }) : null;
  const decoder = detector ? null : loadDecoder ? await loadDecoder() : null;
  if (!detector && !decoder) { stop(); throw new Error("no decoder"); }
  const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
  try {
    for (;;) {
      if (signal?.aborted) throw new Error("aborted");
      if (video.readyState >= 2 && video.videoWidth) {
        const w = Math.min(640, video.videoWidth), h = Math.round(video.videoHeight * (w / video.videoWidth));
        canvas.width = w; canvas.height = h; ctx.drawImage(video, 0, 0, w, h);
        let text = null;
        try {
          if (detector) { const codes = await detector.detect(canvas); text = codes[0]?.rawValue ?? null; }
          else { const img = ctx.getImageData(0, 0, w, h); text = decoder(img.data, w, h, { inversionAttempts: "attemptBoth" })?.data ?? null; }
        } catch { text = null; }
        if (text != null) { const v = accept(text); if (v != null) return v; }
      }
      await new Promise((r) => setTimeout(r, 200));
    }
  } finally { stop(); }
}
/** Decode a QR from a picked/taken photo with a decoder function (jsQR-shaped). */
export async function decodeQrFile(file, decoder, accept = (t) => t) {
  const bmp = await createImageBitmap(file); const scale = Math.min(1, 1200 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas"); c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
  const ctx = c.getContext("2d"); ctx.drawImage(bmp, 0, 0, c.width, c.height);
  const img = ctx.getImageData(0, 0, c.width, c.height); const hit = decoder(img.data, c.width, c.height, { inversionAttempts: "attemptBoth" });
  return hit ? accept(hit.data) : null;
}

/** Everything wired: the delegates on, and `window.qol` if you want a global. */
export function install({ global = true } = {}) {
  delegate();
  const api = { toast, dismiss, since, recent, urlState, scanQr, decodeQrFile, addressIn, evmAddressIn, shorten };
  if (global) window.qol = api;
  return api;
}
