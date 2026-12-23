// The viewer opened with no code, then given a good link in the same tab:
// the message of a link with no code goes away, and the vision is the link's.
// Same stand-in approach as viewer-second-link.test.js: no browser, a small
// fake page, the viewer imported into it, the address changed by hand.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const viewerURL = new URL("../src/ui/viewer.js", import.meta.url);
let instance = 0;

function element() {
  let html = "";
  const el = {
    style: {}, hidden: false, value: "", checked: false, className: "",
    width: 0, height: 0, files: null,
    get innerHTML() { return html; },
    set innerHTML(v) { html = String(v); },
    get textContent() { return html.replace(/<[^>]*>/g, ""); },
    set textContent(v) { html = String(v); },
    addEventListener() {}, removeEventListener() {},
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
    querySelectorAll: () => [],
    getElementById: id => $("#" + id),
    createElement: () => element(),
    addEventListener() {},
  };
  globalThis.fetch = async url => {
    const text = readFileSync(new URL(String(url)), "utf-8");
    return { ok: true, json: async () => JSON.parse(text) };
  };
  await import(`${viewerURL.href}?change=${++instance}`);
  for (let i = 0; i < 200 && !$("#who").textContent; i++) {
    await new Promise(r => setTimeout(r, 10));
  }
  async function changeHash(next) {
    const oldURL = loc.href;
    loc.hash = next;
    for (const fn of winListeners.hashchange ?? []) await fn({ type: "hashchange", oldURL, newURL: loc.href });
  }
  return { $, changeHash };
}

test("the no-code message goes away once a good link comes", async () => {
  const { $, changeHash } = await openPage("");
  assert.equal($("#note").hidden, false, "a page with no code shows its message");
  assert.notEqual($("#note").textContent, "");

  await changeHash("#p=CBM1-P9");
  assert.match($("#who").textContent, /CBM1-P9/);
  assert.equal($("#note").hidden, true, "the no-code message is still shown");
  assert.equal($("#note").textContent, "");
});
