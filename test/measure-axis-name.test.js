// The name of a vision in the verdict of the measurement itself (measure.html).
// Same stand-in approach as measure-share.test.js: no browser. A small fake
// page is built from the start tags of measure.html, measure.js is imported
// into it, and the measurement is answered by pressing its own buttons until
// the result shows. The name is read in #verdict, where the person sees it.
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

// A seeded generator, so the colour squares of the severity step are varied
// and every run is the same.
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

// Opens measure.html in a stand-in browser and measures until the result shows.
// lum: "same" answers "they look the same" (deutan); "protan" answers the red
//   always darker than the grey and the green always lighter (protan).
// sev: "full" answers "I can't tell" every time (severity 10); "nine" picks the
//   odd square, hesitantly, then "I can't tell", in turn (severity 9).
async function measured({ languages = ["en"], lum = "same", sev = "full" } = {}) {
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

  // A press at a point: (0, 0) is the corner of the grid (sure), (50, 50) its
  // centre (hesitant).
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
    await import(`${measureURL.href}?axisname=${++instance}`);
    for (let i = 0; i < 300 && !query("#go-lum").listeners.click?.length; i++) await tick();
    await press(query("#go-lum"));
    await press(query("#go-lum2"));
    const swatches = selectAll(".swatch2");
    for (let i = 0; i < 300 && sevStep.hidden; i++) {
      if (lum === "same") {
        await press(query("#lumsame"));
      } else {
        const red = swatches.find(s => s.style.background === "rgb(255,0,0)");
        const green = swatches.find(s => s.style.background === "rgb(0,148,0)");
        if (red) await press(swatches.find(s => s !== red));   // the grey looks lighter
        else if (green) await press(green);                   // the green looks lighter
      }
      await tick();
    }
    const patches = selectAll(".patch");
    for (let n = 0; n < 300 && out.hidden; n++) {
      if (sev === "full" || n % 2 === 1) {
        await press(query("#dunno"));
      } else {
        const odd = patches.find(p =>
          patches.filter(q => q.style.background === p.style.background).length === 1);
        assert.ok(odd, "setup: the odd square of the trial is found");
        await press(odd, { clientX: 50, clientY: 50 });
      }
      for (let j = 0; j < 50 && out.hidden && patches.every(p => p.style.background === "#777"); j++) {
        await tick();
      }
    }
  } finally {
    globalThis.setTimeout = realSetTimeout;
    Math.random = realRandom;
  }
  return query;
}

// The verdict's text once the measurement ends on the given code.
async function verdictFor(options, code) {
  const $ = await measured(options);
  assert.equal($("#s-out").hidden, false, "setup: the measurement reached its result");
  assert.equal($("#code").textContent, code, `setup: the result is ${code}`);
  return $("#verdict").textContent;
}

// Full severity
// Given a result at deutan 1.0
// When the page shows it
// Then it reads "Deuteranopia" in English and "Deutéranopie" in French.
// Clauses:
//  - deutan 1.0: the measurement answered "they look the same", then "I can't
//    tell", and the code shown is checked to be CBM1-D10 (setup)
//  - in English: the verdict reads Deuteranopia, and not Deuteranomaly
//  - in French: the browser asks for fr-FR; the verdict reads Deutéranopie,
//    and not Deutéranomalie
// Cheapest wrong change: fixing the viewer alone; this reads the measurement's
// own verdict and refuses it.
test("the measurement's verdict at deutan 1.0 reads Deuteranopia, Deutéranopie in French", async () => {
  const en = await verdictFor({}, "CBM1-D10");
  assert.match(en, /Deuteranopia/);
  assert.doesNotMatch(en, /Deuteranomaly/);
  const fr = await verdictFor({ languages: ["fr-FR"] }, "CBM1-D10");
  assert.match(fr, /Deutéranopie/);
  assert.doesNotMatch(fr, /Deutéranomalie/);
});

// The two other axes
// Given a result at protan 1.0
// When the page shows it
// Then it reads "Protanopia", and "Protanopie" in French.
// The measurement only ever ends on protan or deutan; tritan 1.0 is checked
// in the viewer, which names an axis by the same rule.
// Clauses:
//  - protan 1.0: the red always darker, the green always lighter, then "I
//    can't tell"; the code shown is checked to be CBM1-P10 (setup)
//  - in English: the verdict reads Protanopia, and not Protanomaly
//  - in French: Protanopie, and not Protanomalie
// Cheapest wrong change: handling the deutan alone; this refuses it.
test("the measurement's verdict at protan 1.0 reads Protanopia, Protanopie in French", async () => {
  const en = await verdictFor({ lum: "protan" }, "CBM1-P10");
  assert.match(en, /Protanopia/);
  assert.doesNotMatch(en, /Protanomaly/);
  const fr = await verdictFor({ lum: "protan", languages: ["fr-FR"] }, "CBM1-P10");
  assert.match(fr, /Protanopie/);
  assert.doesNotMatch(fr, /Protanomalie/);
});

// Partial, as today
// Given a result at deutan 0.9
// When the page shows it
// Then it reads "Deuteranomaly", as today.
// Clauses:
//  - deutan 0.9: "they look the same", then the odd square picked hesitantly
//    and "I can't tell" in turn, so the severity settles at 9; the code shown
//    is checked to be CBM1-D9 (setup)
//  - reads Deuteranomaly: the verdict reads Deuteranomaly, and not Deuteranopia
// Cheapest wrong change: naming every deutan Deuteranopia; this refuses it.
test("the measurement's verdict at deutan 0.9 still reads Deuteranomaly", async () => {
  const en = await verdictFor({ sev: "nine" }, "CBM1-D9");
  assert.match(en, /Deuteranomaly/);
  assert.doesNotMatch(en, /Deuteranopia/);
});
