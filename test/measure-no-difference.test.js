// The result of a measurement in which nothing was missed (measure.html).
// Same stand-in approach as measure-axis-name.test.js: no browser, no
// camera. A small fake page is built from the start tags of measure.html,
// measure.js is imported into it, and an observer who sees every
// difference is simulated through the whole measurement by pressing the
// page's own buttons: "they look the same" on the luminance step, then the
// odd square, at the corner of the grid ("it's obvious"), on every trial.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const measureURL = new URL("src/ui/measure.js", root);
const page = readFileSync(new URL("measure.html", root), "utf-8");

const realSetTimeout = globalThis.setTimeout;
const realRandom = Math.random;
const tick = (ms = 2) => new Promise(r => realSetTimeout(r, ms));
let instance = 0;

// A seeded generator, so the colour squares are varied and every run is the same.
function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Opens measure.html in a stand-in browser and measures, every trial
// answered right and sure, until the result shows. Returns the page's
// query function and every element of the page.
async function measuredPerfectly(languages = ["en"]) {
  const all = [];
  const docListeners = {};

  function makeElement(tag, attrs = {}) {
    let html = "";
    const listeners = {};
    const el = {
      tagName: String(tag).toUpperCase(), attrs: { ...attrs }, listeners,
      style: {}, value: attrs.value ?? "", checked: false, disabled: "disabled" in attrs,
      hidden: "hidden" in attrs, id: attrs.id ?? "", className: attrs.class ?? "",
      href: attrs.href ?? "", type: attrs.type ?? "", onclick: null,
      get dataset() {
        const d = {};
        for (const [k, v] of Object.entries(el.attrs)) {
          if (k.startsWith("data-")) d[k.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase())] = v;
        }
        return d;
      },
      get innerHTML() { return html; },
      set innerHTML(v) { html = String(v ?? ""); },
      get textContent() { return html.replace(/<[^>]*>/g, ""); },
      set textContent(v) { html = String(v ?? ""); },
      classList: {
        contains: c => el.className.split(/\s+/).includes(c),
        add: (...cs) => { for (const c of cs) if (!el.classList.contains(c)) el.className = (el.className + " " + c).trim(); },
        remove: (...cs) => { el.className = el.className.split(/\s+/).filter(x => x && !cs.includes(x)).join(" "); },
        toggle: (c, force) => {
          const on = force === undefined ? !el.classList.contains(c) : !!force;
          if (on) el.classList.add(c); else el.classList.remove(c);
          return on;
        },
      },
      addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
      removeEventListener(type, fn) { listeners[type] = (listeners[type] ?? []).filter(f => f !== fn); },
      setAttribute(k, v) {
        el.attrs[k] = String(v);
        if (k === "hidden") el.hidden = true;
        if (k === "id") el.id = String(v);
        if (k === "class") el.className = String(v);
        if (k === "href") el.href = String(v);
        if (k === "value") el.value = String(v);
      },
      getAttribute(k) { return k in el.attrs ? el.attrs[k] : null; },
      hasAttribute(k) { return k in el.attrs; },
      removeAttribute(k) { delete el.attrs[k]; if (k === "hidden") el.hidden = false; },
      toggleAttribute(k, force) {
        const on = force === undefined ? !(k in el.attrs) : !!force;
        if (on) el.setAttribute(k, ""); else el.removeAttribute(k);
        return on;
      },
      append() {}, prepend() {}, before() {}, after() {}, replaceWith() {}, replaceChildren() {},
      appendChild(n) { return n; }, insertBefore(n) { return n; }, insertAdjacentElement(_, n) { return n; },
      insertAdjacentHTML() {}, remove() {}, focus() {}, blur() {}, scrollIntoView() {}, select() {},
      setSelectionRange() {},
      closest() { return null; }, contains() { return false; },
      querySelector: () => null, querySelectorAll: () => [],
      getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; },
    };
    all.push(el);
    return el;
  }

  for (const m of page.matchAll(/<([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
    const attrs = {};
    for (const a of m[2].matchAll(/([^\s="'/]+)(?:\s*=\s*"([^"]*)")?/g)) attrs[a[1]] = a[2] ?? "";
    makeElement(m[1].toLowerCase(), attrs);
  }

  function matches(el, sel) {
    const last = sel.trim().split(/\s*[>+~]\s*|\s+/).pop();
    const m = /^([a-zA-Z][\w-]*|\*)?((?:[#.][\w-]+|\[[^\]]+\])*)$/.exec(last);
    if (!m) return false;
    if (m[1] && m[1] !== "*" && el.tagName.toLowerCase() !== m[1].toLowerCase()) return false;
    for (const part of m[2].match(/[#.][\w-]+|\[[^\]]+\]/g) ?? []) {
      if (part[0] === "#") { if (el.id !== part.slice(1)) return false; }
      else if (part[0] === ".") { if (!el.classList.contains(part.slice(1))) return false; }
      else {
        const [, k, v] = /^\[\s*([^\s=\]]+)\s*(?:=\s*["']?([^"'\]]*)["']?)?\s*\]$/.exec(part) ?? [];
        if (!k || !(k in el.attrs)) return false;
        if (v !== undefined && el.attrs[k] !== v) return false;
      }
    }
    return true;
  }
  const selectAll = sel => all.filter(el => String(sel).split(",").some(s => matches(el, s)));
  const query = sel => selectAll(sel)[0]
    ?? (/^#[\w-]+$/.test(String(sel).trim()) ? makeElement("div", { id: String(sel).trim().slice(1) }) : null);

  // A press at a point: (0, 0) is the corner of the grid, "it's obvious".
  async function press(el, at = { clientX: 0, clientY: 0 }) {
    const ev = {
      type: "click", target: el, currentTarget: el, button: 0, ...at,
      defaultPrevented: false, preventDefault() { this.defaultPrevented = true; },
      stopPropagation() {}, stopImmediatePropagation() {},
    };
    const fns = [...(el.listeners.click ?? []),
      ...(typeof el.onclick === "function" ? [el.onclick] : []),
      ...(docListeners.click ?? [])];
    const out = [];
    for (const fn of fns) {
      try { out.push(fn.call(el, ev)); } catch (e) { out.push(Promise.reject(e)); }
    }
    await Promise.allSettled(out);
  }

  globalThis.window = globalThis;
  globalThis.location = {
    protocol: "https:", host: "jn0v.github.io", hostname: "jn0v.github.io",
    origin: "https://jn0v.github.io", pathname: "/colorblindme/measure.html", search: "", hash: "",
    get href() { return this.origin + this.pathname + this.search + this.hash; },
  };
  globalThis.history = { replaceState() {}, pushState() {} };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.isSecureContext = true;
  globalThis.prompt = () => null;
  globalThis.alert = () => {};
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  Object.defineProperty(globalThis, "navigator", {
    value: { languages, language: languages[0], userAgent: "node" },
    configurable: true, writable: true,
  });
  globalThis.document = {
    documentElement: { lang: "", dir: "" },
    body: makeElement("body"), head: makeElement("head"),
    querySelector: query,
    querySelectorAll: selectAll,
    getElementById: id => query("#" + id),
    createElement: tag => makeElement(tag),
    createTextNode: text => ({ textContent: String(text) }),
    execCommand: () => false,
    addEventListener(type, fn) { (docListeners[type] ??= []).push(fn); },
    removeEventListener() {},
  };
  globalThis.fetch = async url => {
    const text = readFileSync(new URL(String(url)), "utf-8");
    return { ok: true, json: async () => JSON.parse(text) };
  };

  const rng = seeded(34);
  const sevStep = query("#s-sev");
  const out = query("#s-out");
  Math.random = () => (sevStep.hidden ? 0.5 : rng());
  globalThis.setTimeout = (fn, _ms, ...args) => realSetTimeout(fn, 0, ...args);
  try {
    await import(`${measureURL.href}?nodifference=${++instance}`);
    for (let i = 0; i < 300 && !query("#go-lum").listeners.click?.length; i++) await tick();
    await press(query("#go-lum"));
    await press(query("#go-lum2"));
    for (let i = 0; i < 300 && sevStep.hidden; i++) {
      await press(query("#lumsame"));
      await tick();
    }
    const patches = selectAll(".patch");
    for (let n = 0; n < 300 && out.hidden; n++) {
      const odd = patches.find(p =>
        patches.filter(q => q.style.background === p.style.background).length === 1);
      assert.ok(odd, "setup: the odd square of the trial is found");
      await press(odd);
      for (let j = 0; j < 50 && out.hidden && patches.every(p => p.style.background === "#777"); j++) {
        await tick();
      }
    }
  } finally {
    globalThis.setTimeout = realSetTimeout;
    Math.random = realRandom;
  }
  return { query, all };
}

// The verdict's text once the measurement ends.
async function resultOf(languages) {
  const { query: $ } = await measuredPerfectly(languages);
  assert.equal($("#s-out").hidden, false, "setup: the measurement reached its result");
  assert.equal($("#code").textContent, "CBM1-D0", "setup: the result is CBM1-D0, severity 0");
  return { verdict: $("#verdict").textContent };
}

const NAMES_EN = /Protanomaly|Deuteranomaly|Tritanomaly|Protanopia|Deuteranopia|Tritanopia/;
const NAMES_FR = /Protanomalie|Deutéranomalie|Tritanomalie|Protanopie|Deutéranopie|Tritanopie/;

// Nothing missed
// Given a measurement that ends at severity 0
// When the result shows
// Then its title is "No difference missed" (in French "Aucune différence
// manquée"), and neither a deficiency nor "Anomalous trichromacy" is named.
// Clauses:
//  - ends at severity 0: every trial answered right at the corner of the
//    grid, "it's obvious"; the code shown is checked to be CBM1-D0 (setup)
//  - its title is "No difference missed": the result itself, the verdict
//    the measurement writes (#verdict), reads "No difference missed"; in
//    French "Aucune différence manquée". Static page text does not count.
//  - no deficiency named: the verdict names none of the six axis names, in
//    English nor, on the French page, in French
//  - no "Anomalous trichromacy": the verdict does not read it, nor
//    "Trichromatie anormale" on the French page
// Cheapest wrong change: a static title or an intro sentence with the words
// and an empty name; the verdict then lacks the words, which this refuses.
test("a measurement with nothing missed reads No difference missed and names no deficiency, in English and French", async () => {
  const en = await resultOf(["en"]);
  assert.match(en.verdict, /No difference missed/, "the result is not titled No difference missed");
  assert.doesNotMatch(en.verdict, NAMES_EN);
  assert.doesNotMatch(en.verdict, /Anomalous trichromacy/);
  const fr = await resultOf(["fr-FR"]);
  assert.match(fr.verdict, /Aucune différence manquée/, "the result is not titled Aucune différence manquée");
  assert.doesNotMatch(fr.verdict, NAMES_FR);
  assert.doesNotMatch(fr.verdict, /Trichromatie anormale/);
});
