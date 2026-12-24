// The viewer's message when a good link comes in a tab that already shows one.
// Same stand-in approach as viewer-link-change.test.js: no browser, a small
// fake page, the viewer imported into it, the address changed by hand. This
// stand-in also gives the preset buttons (built from the markup the viewer
// writes into .presets), the code box with its Apply button, and the photo
// input, so a person's clicks can be played on it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const viewerURL = new URL("../src/ui/viewer.js", import.meta.url);
const catalogue = JSON.parse(readFileSync(new URL("../src/i18n/locales/en.json", import.meta.url), "utf-8"));
let instance = 0;

// The English words of a message key, as the page shows them.
function say(key) {
  return key.split(".").reduce((node, part) => node[part], catalogue);
}

// A stand-in element: whatever the viewer sets on it is kept; its text is
// the markup it was given, tags removed; its listeners can be fired.
function element() {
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
    async fire(type, event = {}) {
      for (const fn of listeners[type] ?? []) await fn({ type, target: el, ...event });
    },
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
  return el;
}

async function openPage(hash) {
  const elements = new Map();
  const $ = sel => { if (!elements.has(sel)) elements.set(sel, element()); return elements.get(sel); };
  let presets = [];
  // The preset buttons are the ones the viewer last wrote into .presets,
  // each carrying its data-code as the browser's dataset does.
  const $$ = sel => {
    if (sel !== ".preset") return [];
    presets = [...$(".presets").innerHTML.matchAll(/data-code="([^"]*)"/g)].map(m => {
      const b = element();
      b.dataset.code = m[1];
      return b;
    });
    return presets;
  };
  const winListeners = {};
  const loc = {
    protocol: "http:", host: "localhost", origin: "http://localhost",
    pathname: "/view.html", search: "?lang=en", hash,
    get href() { return this.origin + this.pathname + this.search + this.hash; },
  };
  globalThis.window = globalThis;
  globalThis.location = loc;
  globalThis.history = {
    replaceState(_s, _t, url) {
      const u = new URL(String(url), loc.href);
      loc.pathname = u.pathname; loc.search = u.search; loc.hash = u.hash;
    },
  };
  globalThis.addEventListener = (type, fn) => { (winListeners[type] ??= []).push(fn); };
  globalThis.removeEventListener = () => {};
  globalThis.document = {
    documentElement: { lang: "", dir: "" },
    querySelector: $,
    querySelectorAll: $$,
    getElementById: id => $("#" + id),
    createElement: () => element(),
    addEventListener() {},
  };
  globalThis.fetch = async url => {
    const text = readFileSync(new URL(String(url)), "utf-8");
    return { ok: true, json: async () => JSON.parse(text) };
  };
  // An image the browser cannot read: setting its source fails it.
  globalThis.Image = class {
    set src(_v) { queueMicrotask(() => this.onerror?.()); }
  };
  await import(`${viewerURL.href}?messages=${++instance}`);
  for (let i = 0; i < 200 && !$("#who").textContent; i++) {
    await new Promise(r => setTimeout(r, 10));
  }
  async function changeHash(next) {
    const oldURL = loc.href;
    loc.hash = next;
    for (const fn of winListeners.hashchange ?? []) await fn({ type: "hashchange", oldURL, newURL: loc.href });
    await new Promise(r => setTimeout(r, 20));
  }
  // The preset button whose code is `code`, as a person clicks it.
  async function choosePreset(code) {
    const button = presets.find(b => b.dataset.code === code);
    assert.ok(button, `no preset button for ${code}`);
    await button.fire("click");
  }
  return { $, changeHash, choosePreset };
}

// After a preset
// Given a preset chosen and its warning shown
// When the address changes to the link for CBM1-P9
// Then the page shows CBM1-P9 with no message.
// Clauses:
//  - a preset chosen: the page opened on CBM1-D5, the CBM1-P5 preset button clicked (setup)
//  - its warning shown: #note shows the preset warning before the change (setup check)
//  - the address changes to CBM1-P9: the fragment, then hashchange
//  - no message: #note hidden and empty after the change
//  - shows CBM1-P9: #who names CBM1-P9
// Cheapest wrong change: hiding #note but keeping its words, or emptying
// it and leaving it shown; both checks on #note refuse each.
test("a good link after a preset ends the preset warning", async () => {
  const { $, changeHash, choosePreset } = await openPage("#p=CBM1-D5");
  await choosePreset("CBM1-P5");
  assert.equal($("#note").textContent, say("load.preset_warning"), "the preset warning is not shown (setup)");

  await changeHash("#p=CBM1-P9");
  assert.equal($("#note").hidden, true, `a message is still shown: ${$("#note").textContent}`);
  assert.equal($("#note").textContent, "");
  assert.match($("#who").textContent, /CBM1-P9/);
});

// After a wrong code
// Given hello typed and refused
// When the address changes to the link for CBM1-P9
// Then the page shows CBM1-P9 with no message.
// Clauses:
//  - hello typed and refused: #code holds hello, Apply clicked, #note shows the refusal (setup check)
//  - the address changes to CBM1-P9: the fragment, then hashchange
//  - no message: #note hidden and empty after the change
//  - shows CBM1-P9: #who names CBM1-P9
// Cheapest wrong change: ending only the preset warning; the refusal stays
// and the #note checks refuse it.
test("a good link after a refused code ends the refusal", async () => {
  const { $, changeHash } = await openPage("#p=CBM1-D5");
  $("#code").value = "hello";
  await $("#apply").fire("click");
  assert.equal($("#note").textContent, say("load.invalid"), "the refusal is not shown (setup)");

  await changeHash("#p=CBM1-P9");
  assert.equal($("#note").hidden, true, `a message is still shown: ${$("#note").textContent}`);
  assert.equal($("#note").textContent, "");
  assert.match($("#who").textContent, /CBM1-P9/);
});

// Preset chosen (kept as today)
// Given the page open on CBM1-D5
// When I choose a preset
// Then its warning shows, as today.
// Clauses:
//  - open on CBM1-D5: the page loaded with #p=CBM1-D5, #who names it (setup check)
//  - I choose a preset: the CBM1-P5 preset button clicked
//  - its warning shows: #note not hidden, its words the preset warning
// Cheapest wrong change: no longer setting the warning on a click; #note
// stays hidden and empty, both checks refuse it.
test("choosing a preset shows its warning", async () => {
  const { $, choosePreset } = await openPage("#p=CBM1-D5");
  assert.match($("#who").textContent, /CBM1-D5/, "the page is not open on CBM1-D5 (setup)");

  await choosePreset("CBM1-P5");
  assert.equal($("#note").textContent, say("load.preset_warning"));
  assert.equal($("#note").hidden, false);
});

// Broken link (kept as today)
// Given a preset chosen
// When the address changes to a link whose code is CBM1-X9
// Then the page shows the message of a link with no code, as today.
// Clauses:
//  - a preset chosen: the page opened on CBM1-D5, the CBM1-P5 preset clicked (setup)
//  - the address changes to CBM1-X9: the fragment, then hashchange
//  - the message of a link with no code: #note not hidden, its words those of a link with no code
// Cheapest wrong change: keeping the preset warning on a bad link; the
// words differ and the check refuses it.
test("a broken link after a preset shows the message of a link with no code", async () => {
  const { $, changeHash, choosePreset } = await openPage("#p=CBM1-D5");
  await choosePreset("CBM1-P5");

  await changeHash("#p=CBM1-X9");
  assert.equal($("#note").textContent, say("view.nocode"));
  assert.equal($("#note").hidden, false);
});

// Photo not read (kept as today)
// Given a photo refused and its message shown
// When the address changes to the link for CBM1-P9
// Then that message stays, as today.
// Clauses:
//  - a photo refused: a file given to the photo input, the image fails to load (setup)
//  - its message shown: #note shows the unread image message (setup check)
//  - the address changes to CBM1-P9: the fragment, then hashchange
//  - that message stays: #note not hidden, its words still the unread image message
// Cheapest wrong change: ending every message on a good link; #note goes
// empty and hidden, the checks refuse it.
test("a good link after an unread photo keeps the photo's message", async () => {
  const { $, changeHash } = await openPage("#p=CBM1-D5");
  await $("#photo").fire("change", { target: { files: [new Blob(["not an image"])] } });
  await new Promise(r => setTimeout(r, 20));
  assert.equal($("#note").textContent, say("view.badimage"), "the photo's message is not shown (setup)");

  await changeHash("#p=CBM1-P9");
  assert.equal($("#note").textContent, say("view.badimage"));
  assert.equal($("#note").hidden, false);
});
