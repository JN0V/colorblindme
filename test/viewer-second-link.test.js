// The viewer when the address changes in a tab already open on a link.
// The tests have no browser: they give src/ui/viewer.js a small stand-in for
// the page (document, window, location, history, fetch for the catalogues),
// import it, change the address the way a browser does (popstate, then
// hashchange, to the listeners the page registered on window) and read what
// the page shows in #who, #sevval and #note.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const viewerURL = new URL("../src/ui/viewer.js", import.meta.url);
let instance = 0;

// A stand-in element: whatever the viewer sets on it is kept; its text is
// the markup it was given, tags removed.
function element() {
  let html = "";
  const listeners = {};
  const el = {
    style: {}, hidden: false, value: "", checked: false, className: "",
    width: 0, height: 0, files: null,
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
    getContext() { return context(); },
  };
  return el;
}
// A 2D context that draws nothing.
function context() {
  return new Proxy({}, {
    get(target, key) {
      if (key === "getImageData") return () => ({ data: new Uint8ClampedArray(4) });
      if (key in target) return target[key];
      return () => {};
    },
    set(target, key, v) { target[key] = v; return true; },
  });
}

// A fresh page whose address carries `hash`, the viewer loaded into it.
// Returns the element lookup and a way to change the address.
async function openPage(hash) {
  const elements = new Map();
  const $ = sel => { if (!elements.has(sel)) elements.set(sel, element()); return elements.get(sel); };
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
    pushState(s, t, url) { this.replaceState(s, t, url); },
  };
  globalThis.addEventListener = (type, fn) => { (winListeners[type] ??= []).push(fn); };
  globalThis.removeEventListener = (type, fn) => {
    winListeners[type] = (winListeners[type] ?? []).filter(f => f !== fn);
  };
  globalThis.onhashchange = null;
  globalThis.onpopstate = null;
  globalThis.document = {
    documentElement: { lang: "", dir: "" },
    querySelector: $,
    querySelectorAll: () => [],
    getElementById: id => $("#" + id),
    createElement: () => element(),
    addEventListener() {},
  };
  globalThis.fetch = async url => {
    const text = readFileSync(new URL(String(url)), "utf-8");
    return { ok: true, json: async () => JSON.parse(text) };
  };

  await import(`${viewerURL.href}?page=${++instance}`);
  for (let i = 0; i < 200 && !$("#who").textContent; i++) {
    await new Promise(r => setTimeout(r, 10));
  }

  // The address changes as a browser changes it: the fragment, then the
  // events, each to every listener the page put on window.
  async function changeHash(next) {
    const oldURL = loc.href;
    loc.hash = next;
    for (const type of ["popstate", "hashchange"]) {
      const event = { type, oldURL, newURL: loc.href, state: null };
      for (const fn of winListeners[type] ?? []) await fn(event);
      if (typeof globalThis["on" + type] === "function") await globalThis["on" + type](event);
    }
    await new Promise(r => setTimeout(r, 30));
  }
  return { $, changeHash };
}

// Second link
// Given the page open on CBM1-D5
// When the address changes to the link for CBM1-P9
// Then the page names CBM1-P9 and shows its severity, 0.9, without a reload.
// Clauses:
//  - open on CBM1-D5: the page loaded with #p=CBM1-D5 (setup), and #who names it
//  - the address changes: only the fragment changes, and the events fire
//  - without a reload: the same loaded page, no new import
//  - names CBM1-P9: #who holds CBM1-P9 and no longer CBM1-D5
//  - its severity, 0.9: the shown severity #sevval reads 0.9
// Cheapest wrong change: repainting #who's code but keeping the old severity;
// the #sevval check refuses it. Keeping the old code refuses the first check.
test("a second link opened in the same tab shows the second person's code and severity", async () => {
  const { $, changeHash } = await openPage("#p=CBM1-D5");
  await changeHash("#p=CBM1-P9");
  const who = $("#who").textContent;
  assert.match(who, /CBM1-P9/, `#who after the change: ${who}`);
  assert.doesNotMatch(who, /CBM1-D5/, `#who still names the first link: ${who}`);
  const sev = $("#sevval").textContent;
  assert.match(sev, /^0\.9(?!\d)/, `#sevval after the change: ${sev}`);
});

// Broken link
// Given the page open on CBM1-D5
// When the address changes to a link whose code is CBM1-X9
// Then the page shows the message it shows when that link is opened in a new tab.
// Clauses:
//  - the message of a new tab: read from a fresh page opened on #p=CBM1-X9
//  - open on CBM1-D5: a second fresh page on #p=CBM1-D5, no message shown
//  - the address changes to CBM1-X9: the fragment and the events
//  - shows the message: #note is not hidden and its text equals the new tab's
// Cheapest wrong change: ignoring a bad code and keeping the first vision;
// the note stays hidden and empty, the checks refuse it. Whatever words the
// new tab shows, the test compares to them, so a changed message passes.
test("a broken link opened in the same tab shows the message a new tab shows", async () => {
  const fresh = await openPage("#p=CBM1-X9");
  const expected = fresh.$("#note").textContent;
  const expectedHidden = fresh.$("#note").hidden;

  const { $, changeHash } = await openPage("#p=CBM1-D5");
  await changeHash("#p=CBM1-X9");
  assert.equal($("#note").textContent, expected,
    "the message after the change is not the one a new tab shows");
  assert.equal($("#note").hidden, expectedHidden);
});

// First link
// Given a new tab
// When the link for CBM1-D5 is opened
// Then the page shows CBM1-D5, as today.
// Clauses:
//  - a new tab: a fresh page, the viewer imported once
//  - the link for CBM1-D5: the address carries #p=CBM1-D5
//  - shows CBM1-D5: #who names CBM1-D5, its severity 0.5 in #sevval
// Cheapest wrong change: a listener that resets the page on load to a preset
// other than D5; the #who check refuses it.
test("the first link opened in a new tab shows its code", async () => {
  const { $ } = await openPage("#p=CBM1-D5");
  const who = $("#who").textContent;
  assert.match(who, /CBM1-D5/, `#who: ${who}`);
  assert.match($("#sevval").textContent, /^0\.5(?!\d)/);
});
