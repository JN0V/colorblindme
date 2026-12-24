// The home page, already open, given a link in the same tab: like the
// viewer, it must follow the link to the vision it holds. Same stand-in
// approach as viewer-link-change.test.js: no browser, a small fake page,
// the home page imported into it, the address changed by hand, then the
// page's next address read from where the page sent itself.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const homeURL = new URL("../src/ui/home.js", import.meta.url);
let instance = 0;

function element() {
  let html = "";
  const el = {
    style: {}, hidden: false, value: "",
    get innerHTML() { return html; },
    set innerHTML(v) { html = String(v); },
    get textContent() { return html.replace(/<[^>]*>/g, ""); },
    set textContent(v) { html = String(v); },
    addEventListener() {}, removeEventListener() {},
    setAttribute(k, v) { el[k] = v; },
    getAttribute(k) { return el[k] ?? null; },
  };
  return el;
}

const tick = () => new Promise(r => setTimeout(r, 10));
const isHome = u => u.origin === "http://localhost" && (u.pathname === "/" || u.pathname === "/index.html");

// Opens the home page at "/" + search + hash. Every way the page can send
// itself to another page (location.replace, location.assign,
// location.href = …) is recorded, resolved against the page's address, in
// `went`. A reload, or a navigation back to the home page's own address,
// loads the home page again at that address, as a browser does, and
// where that new load goes is recorded the same way: the tests read where
// the person ends up, whatever way the page takes to get there.
async function openHome(search, hash) {
  const elements = new Map();
  const $ = sel => { if (!elements.has(sel)) elements.set(sel, element()); return elements.get(sel); };
  let winListeners = {};
  const went = [];
  const pending = [];
  let loads = 0;
  const loc = {
    protocol: "http:", host: "localhost", origin: "http://localhost",
    pathname: "/", search, hash,
    get href() { return this.origin + this.pathname + this.search + this.hash; },
    set href(v) { navigate(v); },
    replace(v) { navigate(v); },
    assign(v) { navigate(v); },
    reload() { navigate(loc.href); },
  };
  function navigate(v) {
    const u = new URL(String(v), loc.href);
    if (isHome(u) && loads < 5) {
      loc.pathname = u.pathname; loc.search = u.search; loc.hash = u.hash;
      pending.push(load());
    } else {
      went.push(u);
    }
  }
  async function load() {
    loads++;
    elements.clear();
    winListeners = {};
    globalThis.onhashchange = null;
    globalThis.onpopstate = null;
    await import(`${homeURL.href}?home=${++instance}`);
    for (let i = 0; i < 200 && !went.length && !$("#lang").innerHTML; i++) await tick();
  }
  async function settle() {
    while (pending.length) await pending.shift();
  }
  globalThis.window = globalThis;
  globalThis.location = loc;
  globalThis.history = {
    replaceState(_s, _t, url) {
      const u = new URL(String(url), loc.href);
      loc.pathname = u.pathname; loc.search = u.search; loc.hash = u.hash;
    },
    pushState(_s, _t, url) { this.replaceState(_s, _t, url); },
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
  await load();
  await settle();

  // The address bar given the same page with a new fragment: the browser
  // fires hashchange, then popstate, without loading the page again.
  async function changeHash(next) {
    const oldURL = loc.href;
    loc.hash = next;
    const ev = { type: "hashchange", oldURL, newURL: loc.href };
    const listeners = winListeners;
    const onhash = globalThis.onhashchange;
    const onpop = globalThis.onpopstate;
    for (const fn of listeners.hashchange ?? []) await fn(ev);
    if (typeof onhash === "function") await onhash(ev);
    const pop = { type: "popstate", state: null };
    for (const fn of listeners.popstate ?? []) await fn(pop);
    if (typeof onpop === "function") await onpop(pop);
    for (let i = 0; i < 20 && !went.length; i++) { await settle(); await tick(); }
    await settle();
  }
  return { went, changeHash };
}

const codeOf = url => new URLSearchParams(url.hash.replace(/^#/, "")).get("p");

// Same tab
// Given the home page open (no code in its address), When the address
// changes to the same page with #p=CBM1-P9, Then the viewer opens on CBM1-P9.
// Clauses: home page open with no code -> loaded with an empty hash, and
// nothing went anywhere on load; the change comes after -> changeHash;
// the viewer opens -> the page went to view.html (directly, or through a
// reload of the home page); on CBM1-P9 -> its fragment's p is CBM1-P9.
test("Same tab: a link given to the open home page opens the viewer on its code", async () => {
  const { went, changeHash } = await openHome("?lang=en", "");
  assert.equal(went.length, 0, "the home page with no code must stay on load");

  await changeHash("#p=CBM1-P9");
  assert.ok(went.length >= 1, "the home page stayed: the link given in the same tab did nothing");
  assert.equal(went[0].pathname, "/view.html");
  assert.equal(codeOf(went[0]), "CBM1-P9");
});

// Language kept
// Given the home page open with ?lang=fr, When the address changes to the
// same page with #p=CBM1-P9, Then the viewer opens on CBM1-P9 in French.
// Clauses: page open in French -> ?lang=fr; viewer -> view.html; on
// CBM1-P9 -> fragment p; in French -> the viewer's address keeps lang=fr.
test("Language kept: the viewer opened from the open home page keeps its language", async () => {
  const { went, changeHash } = await openHome("?lang=fr", "");
  assert.equal(went.length, 0, "the home page with no code must stay on load");

  await changeHash("#p=CBM1-P9");
  assert.ok(went.length >= 1, "the home page stayed: the link given in the same tab did nothing");
  assert.equal(went[0].pathname, "/view.html");
  assert.equal(codeOf(went[0]), "CBM1-P9");
  assert.equal(went[0].searchParams.get("lang"), "fr");
});

// New tab (kept as today)
// Given a new tab, When I open the home page with #p=CBM1-P9, Then the
// viewer opens on CBM1-P9.
// Clauses: opened fresh with the code -> loaded with that hash; viewer ->
// view.html; on CBM1-P9 -> fragment p.
test("New tab: the home page opened with a code goes to the viewer on it", async () => {
  const { went } = await openHome("?lang=en", "#p=CBM1-P9");
  assert.ok(went.length >= 1, "the home page opened with a code stayed");
  assert.equal(went[0].pathname, "/view.html");
  assert.equal(codeOf(went[0]), "CBM1-P9");
});

// No usable code (kept as today)
// Given the home page open, When the address changes to the same page with
// #p=CBM1-X9, Then the home page stays.
// Clauses: open with no code -> empty hash; a code that is not usable ->
// CBM1-X9; stays -> the page went to no other page, on load nor after the
// change (a reload of the home page itself still leaves it on the home page).
test("No usable code: the home page stays when the link holds no usable code", async () => {
  const { went, changeHash } = await openHome("?lang=en", "");
  await changeHash("#p=CBM1-X9");
  assert.deepEqual(went.map(String), [], "the home page left for a code that is not usable");
});
