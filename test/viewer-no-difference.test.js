// The viewer opened on a link whose first axis is at severity 0, and the
// severities next to it. Same stand-in approach as
// viewer-axis-name.test.js: no browser, a small fake page, the viewer
// imported into it with the link in its address. The name is the bold
// word in #who; the caption under the pictures is #capmid.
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

// What the viewer shows for the code in the link, in the given language.
// shownCode: the code the page is expected to show for it (setup check).
async function opened(code, lang, shownCode = code) {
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
  await import(`${viewerURL.href}?nodifference=${++instance}`);
  for (let i = 0; i < 200 && !$("#who").textContent; i++) {
    await new Promise(r => setTimeout(r, 10));
  }
  assert.match($("#who").textContent, new RegExp(shownCode), `the page does not show ${shownCode} (setup)`);
  return {
    name: /<b>([^<]*)<\/b>/.exec($("#who").innerHTML)?.[1],
    who: $("#who").textContent,
    caption: $("#capmid").textContent,
  };
}

// Its link
// Given the link of that result, #p=CBM1-D0
// When a person opens it
// Then the viewer shows the same words in the place of the name.
// Clauses:
//  - the link #p=CBM1-D0: the address carries it; the page is checked to
//    show the code CBM1-D0, so links already sent keep working (setup)
//  - the same words: the bold name reads exactly "No difference missed",
//    and "Aucune différence manquée" on the French page
//  - in the place of the name: it is the bold name in the profile line;
//    and the caption under the pictures no longer reads Deuteranomaly
// Cheapest wrong change: fixing the measurement's page alone; the viewer
// would still read Deuteranomaly, which this refuses.
test("the link CBM1-D0 opens on No difference missed in the place of the name, in English and French", async () => {
  const en = await opened("CBM1-D0", "en");
  assert.equal(en.name, "No difference missed");
  assert.doesNotMatch(en.caption, /Deuteranomaly/);
  const fr = await opened("CBM1-D0", "fr");
  assert.equal(fr.name, "Aucune différence manquée");
  assert.doesNotMatch(fr.caption, /Deutéranomalie/);
});

// The smallest severity
// Given a result at 0.1
// When it shows
// Then it is named "Deuteranomaly", as today.
// Clauses:
//  - at 0.1: the link carries CBM1-D1 (setup check on the code shown)
//  - named Deuteranomaly: the bold name is exactly Deuteranomaly, and
//    Deutéranomalie on the French page
// Cheapest wrong change: giving the new words to every severity under 0.2;
// this refuses it.
test("a deutan result at 0.1 is still named Deuteranomaly, Deutéranomalie in French", async () => {
  assert.equal((await opened("CBM1-D1", "en")).name, "Deuteranomaly");
  assert.equal((await opened("CBM1-D1", "fr")).name, "Deutéranomalie");
});

// Second axis at 0
// Given the code CBM1-D5-P0
// When a person opens it
// Then only the first axis is named.
// Clauses:
//  - the code CBM1-D5-P0: the link carries it; the page shows CBM1-D5 (setup)
//  - the first axis named: the bold name is exactly Deuteranomaly
//  - only the first: the profile line names no second axis, neither
//    "Secondary", nor a protan name, nor "No difference missed"
// Cheapest wrong change: naming a second axis at 0 with the new words; this
// refuses it.
test("the code CBM1-D5-P0 names only its first axis", async () => {
  const shown = await opened("CBM1-D5-P0", "en", "CBM1-D5");
  assert.equal(shown.name, "Deuteranomaly");
  assert.doesNotMatch(shown.who, /Secondary/);
  assert.doesNotMatch(shown.who, /Protanomaly|Protanopia/);
  assert.doesNotMatch(shown.who, /No difference missed/);
});
