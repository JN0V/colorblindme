// The name of a vision as the viewer shows it, from the code in its link.
// Same stand-in approach as viewer-link-messages.test.js: no browser, a
// small fake page, the viewer imported into it with the link in its
// address. The name is the bold word in #who; the page's text is every
// element's text, wherever the viewer writes it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const viewerURL = new URL("../src/ui/viewer.js", import.meta.url);
let instance = 0;

// A stand-in element: whatever the viewer sets on it is kept.
function element(made) {
  let html = "";
  const listeners = {};
  const el = {
    style: {}, hidden: false, value: "", checked: false, className: "",
    width: 0, height: 0, files: null, dataset: {},
    get innerHTML() { return html; },
    set innerHTML(v) { html = String(v); },
    get textContent() { return html.replace(/<[^>]*>/g, ""); },
    set textContent(v) { html = String(v); },
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    removeEventListener() {},
    setAttribute(k, v) { el[k] = v; },
    getAttribute(k) { return el[k] ?? null; },
    append() {}, appendChild() {},
    getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; },
    getContext() {
      return new Proxy({}, {
        get(t, k) {
          if (k === "getImageData") return () => ({ data: new Uint8ClampedArray(4) });
          return k in t ? t[k] : () => {};
        },
        set(t, k, v) { t[k] = v; return true; },
      });
    },
  };
  made.push(el);
  return el;
}

// The name the viewer shows for the code in the link, in the given language,
// and the text of the whole page.
async function nameShown(code, lang) {
  const made = [];
  const elements = new Map();
  const $ = sel => { if (!elements.has(sel)) elements.set(sel, element(made)); return elements.get(sel); };
  const loc = {
    protocol: "http:", host: "localhost", origin: "http://localhost",
    pathname: "/view.html", search: `?lang=${lang}`, hash: `#p=${code}`,
    get href() { return this.origin + this.pathname + this.search + this.hash; },
  };
  globalThis.window = globalThis;
  globalThis.location = loc;
  globalThis.history = { replaceState() {} };
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  globalThis.document = {
    documentElement: { lang: "", dir: "" },
    querySelector: $,
    querySelectorAll: () => [],
    getElementById: id => $("#" + id),
    createElement: () => element(made),
    addEventListener() {},
  };
  globalThis.fetch = async url => {
    const text = readFileSync(new URL(String(url)), "utf-8");
    return { ok: true, json: async () => JSON.parse(text) };
  };
  await import(`${viewerURL.href}?axisname=${++instance}`);
  for (let i = 0; i < 200 && !$("#who").textContent; i++) {
    await new Promise(r => setTimeout(r, 10));
  }
  assert.match($("#who").textContent, new RegExp(code), `the page does not show ${code} (setup)`);
  return {
    name: /<b>([^<]*)<\/b>/.exec($("#who").innerHTML)?.[1],
    who: $("#who").textContent,
    page: made.map(el => el.textContent).join("\n"),
  };
}

// Full severity
// Given a result at deutan 1.0
// When the page shows it
// Then it reads "Deuteranopia" in English and "Deutéranopie" in French.
// Clauses:
//  - deutan 1.0: the link carries CBM1-D10 (setup check on #who)
//  - in English: the page opened with ?lang=en, the name is exactly Deuteranopia
//  - in French: the page opened with ?lang=fr, the name is exactly Deutéranopie
// Cheapest wrong change: renaming only the English string; the French check refuses it.
test("a deutan result at 1.0 is named Deuteranopia, Deutéranopie in French", async () => {
  assert.equal((await nameShown("CBM1-D10", "en")).name, "Deuteranopia");
  assert.equal((await nameShown("CBM1-D10", "fr")).name, "Deutéranopie");
});

// The two other axes
// Given a result at protan 1.0 or tritan 1.0
// When the page shows it
// Then it reads "Protanopia" or "Tritanopia", and "Protanopie" or "Tritanopie" in French.
// Clauses:
//  - protan 1.0: CBM1-P10 gives Protanopia, Protanopie in French
//  - tritan 1.0: CBM1-T10 gives Tritanopia, Tritanopie in French
// Cheapest wrong change: handling the deutan alone; both axes are checked.
test("protan and tritan results at 1.0 are named Protanopia and Tritanopia, in both languages", async () => {
  assert.equal((await nameShown("CBM1-P10", "en")).name, "Protanopia");
  assert.equal((await nameShown("CBM1-T10", "en")).name, "Tritanopia");
  assert.equal((await nameShown("CBM1-P10", "fr")).name, "Protanopie");
  assert.equal((await nameShown("CBM1-T10", "fr")).name, "Tritanopie");
});

// Partial, as today
// Given a result at deutan 0.9
// When the page shows it
// Then it reads "Deuteranomaly", as today.
// Clauses:
//  - deutan 0.9: CBM1-D9 in the link
//  - reads Deuteranomaly: the name is exactly Deuteranomaly
// Cheapest wrong change: naming every deutan Deuteranopia; this check refuses it.
test("a deutan result at 0.9 is still named Deuteranomaly", async () => {
  assert.equal((await nameShown("CBM1-D9", "en")).name, "Deuteranomaly");
});

// A second axis
// Given a result with a second axis
// When the page shows it
// Then each axis is named by its own severity.
// Clauses:
//  - a second axis: CBM1-D10-P5 (deutan 1.0, protan 0.5), and the reverse,
//    CBM1-P5-D10 (protan 0.5 first, deutan 1.0 second)
//  - the first by its own severity: the bold name is Deuteranopia, then Protanomaly
//  - the second by its own severity: the page names the protan at 0.5
//    Protanomaly and never Protanopia; the deutan at 1.0 second is named
//    Deuteranopia
// Cheapest wrong change: naming every axis by the first one's severity; the
// protan at 0.5 would read Protanopia in the first code, and the deutan at
// 1.0 would read Deuteranomaly in the second; both are refused.
test("a result with a second axis names each axis by its own severity", async () => {
  const fullFirst = await nameShown("CBM1-D10-P5", "en");
  assert.equal(fullFirst.name, "Deuteranopia");
  assert.match(fullFirst.page, /Protanomaly/, "the second axis, protan at 0.5, is not named Protanomaly");
  assert.doesNotMatch(fullFirst.page, /Protanopia/);
  const partialFirst = await nameShown("CBM1-P5-D10", "en");
  assert.equal(partialFirst.name, "Protanomaly");
  assert.match(partialFirst.page, /Deuteranopia/, "the second axis, deutan at 1.0, is not named Deuteranopia");
});
