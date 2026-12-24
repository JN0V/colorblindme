// The link of a measured vision, copied or shared from the result of the measurement.
// Same stand-in approach as viewer-link-change.test.js: no browser. A small fake
// page is built from the start tags of measure.html, measure.js is imported into
// it, and the measurement is answered by pressing its own buttons until the
// result shows. The new buttons of the result are found as the elements that
// listen for a press and are not the measurement's own.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const measureURL = new URL("src/ui/measure.js", root);
const page = readFileSync(new URL("measure.html", root), "utf-8");
const catalogue = code =>
  JSON.parse(readFileSync(new URL(`src/i18n/locales/${code}.json`, root), "utf-8"));
const strings = node => typeof node === "string" ? [node]
  : node && typeof node === "object" ? Object.values(node).flatMap(strings) : [];
const EN = strings(catalogue("en"));
const FR = strings(catalogue("fr"));
// A text is from a catalogue when it is one of its strings, a {placeholder} filled.
const escape = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const inCatalogue = (text, list) => list.some(v =>
  new RegExp("^" + escape(v.trim()).replace(/\\\{\w+\\\}/g, "[\\s\\S]*") + "$").test(text));

const PAGE = "https://jn0v.github.io/colorblindme/measure.html";
const LINK = "https://jn0v.github.io/colorblindme/view.html#p=CBM1-D10";
const KNOWN_IDS = new Set(["go-lum", "go-lum2", "lumsame", "dunno", "again"]);
const KNOWN_CLASSES = ["swatch2", "patch", "zone"];

const realSetTimeout = globalThis.setTimeout;
const realRandom = Math.random;
const tick = (ms = 2) => new Promise(r => realSetTimeout(r, ms));
let instance = 0;

// A seeded generator, so the colour squares of the severity step are varied
// (the stimulus pool needs varied draws to fill) and every run is the same.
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
// clipboard: "ok" writes, "refused" rejects every write. share: the browser can share.
async function measured({ languages = ["en"], clipboard = "ok", share = false } = {}) {
  const all = [];
  const state = { clipboard: undefined, shared: [], prompts: [], selected: new Set(), lastSelected: null };
  const docListeners = {};

  function makeElement(tag, attrs = {}) {
    let html = "";
    const listeners = {};
    const el = {
      tagName: String(tag).toUpperCase(), attrs: { ...attrs }, listeners,
      style: {}, value: attrs.value ?? "", checked: false, disabled: "disabled" in attrs,
      hidden: "hidden" in attrs, id: attrs.id ?? "", className: attrs.class ?? "",
      href: attrs.href ?? "", type: attrs.type ?? "", readOnly: false, onclick: null,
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
      get innerText() { return el.textContent; },
      set innerText(v) { el.textContent = v; },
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
      insertAdjacentHTML() {}, remove() {}, focus() {}, blur() {}, scrollIntoView() {},
      closest() { return null; }, contains() { return false; },
      querySelector: () => null, querySelectorAll: () => [],
      select() { state.selected.add(el); state.lastSelected = el; },
      setSelectionRange() { state.selected.add(el); state.lastSelected = el; },
      click() { return press(el); },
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

  async function press(el) {
    const ev = {
      type: "click", target: el, currentTarget: el, button: 0, clientX: 0, clientY: 0,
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

  const selection = {
    rangeCount: 0,
    removeAllRanges() { this.rangeCount = 0; },
    addRange(r) { if (r?.node) { state.selected.add(r.node); state.lastSelected = r.node; } this.rangeCount = 1; },
    selectAllChildren(n) { state.selected.add(n); state.lastSelected = n; this.rangeCount = 1; },
    toString() { return ""; },
  };

  globalThis.window = globalThis;
  globalThis.location = {
    protocol: "https:", host: "jn0v.github.io", hostname: "jn0v.github.io",
    origin: "https://jn0v.github.io", pathname: "/colorblindme/measure.html", search: "", hash: "",
    get href() { return this.origin + this.pathname + this.search + this.hash; },
  };
  globalThis.history = { replaceState() {}, pushState() {} };
  globalThis.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
  globalThis.isSecureContext = true;
  globalThis.prompt = (...args) => { state.prompts.push(args.map(String)); return null; };
  globalThis.alert = () => {};
  globalThis.getSelection = () => selection;
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  const nav = {
    languages, language: languages[0], userAgent: "node",
    clipboard: {
      writeText: async text => {
        if (clipboard !== "ok") throw Object.assign(new Error("Write permission denied."), { name: "NotAllowedError" });
        state.clipboard = String(text);
      },
      write: async () => {
        if (clipboard !== "ok") throw Object.assign(new Error("Write permission denied."), { name: "NotAllowedError" });
      },
    },
  };
  if (share) {
    nav.share = async data => { state.shared.push(data); };
    nav.canShare = () => true;
  }
  Object.defineProperty(globalThis, "navigator", { value: nav, configurable: true, writable: true });
  globalThis.document = {
    documentElement: { lang: "", dir: "" },
    body: makeElement("body"), head: makeElement("head"),
    querySelector: query,
    querySelectorAll: selectAll,
    getElementById: id => query("#" + id),
    createElement: tag => makeElement(tag),
    createTextNode: text => ({ textContent: String(text) }),
    createRange: () => ({
      node: null,
      selectNodeContents(n) { this.node = n; }, selectNode(n) { this.node = n; },
      setStart(n) { this.node = n; }, setEnd() {},
    }),
    getSelection: () => selection,
    execCommand: cmd => {
      if (cmd !== "copy" || clipboard !== "ok" || !state.lastSelected) return false;
      state.clipboard = state.lastSelected.value || state.lastSelected.textContent;
      return true;
    },
    addEventListener(type, fn) { (docListeners[type] ??= []).push(fn); },
    removeEventListener() {},
  };
  globalThis.fetch = async url => {
    const text = readFileSync(new URL(String(url)), "utf-8");
    return { ok: true, json: async () => JSON.parse(text) };
  };

  // Lightness step: a constant 0.5 starts the red and the green match at the
  // same grey, and "they look the same" every time keeps them equal, so the
  // ratio is 1 and the axis is deutan. Severity step: a seeded generator, so
  // the coloured squares can be drawn; "I can't tell" every time ends the run
  // at full strength, severity 10. The code is CBM1-D10.
  const rng = seeded(34);
  const sevStep = query("#s-sev");
  Math.random = () => (sevStep.hidden ? 0.5 : rng());
  globalThis.setTimeout = (fn, _ms, ...args) => realSetTimeout(fn, 0, ...args);
  try {
    await import(`${measureURL.href}?share=${++instance}`);
    for (let i = 0; i < 300 && !query("#go-lum").listeners.click?.length; i++) await tick();
    await press(query("#go-lum"));
    await press(query("#go-lum2"));
    for (let i = 0; i < 300 && sevStep.hidden; i++) { await press(query("#lumsame")); await tick(); }
    for (let i = 0; i < 300 && query("#s-out").hidden; i++) { await press(query("#dunno")); await tick(); }
  } finally {
    globalThis.setTimeout = realSetTimeout;
    Math.random = realRandom;
  }

  const visible = el => !el.hidden && el.style.display !== "none" && !el.disabled;
  const offered = () => all.filter(el =>
    (el.listeners.click?.length || typeof el.onclick === "function") && visible(el)
    && !KNOWN_IDS.has(el.id) && !KNOWN_CLASSES.some(c => el.classList.contains(c)));
  const texts = el => [el.textContent.trim(), el.getAttribute("aria-label"), el.getAttribute("title")]
    .filter(s => typeof s === "string" && s.trim()).map(s => s.trim());
  // Presses every new button of the result, as a person would, and returns the
  // texts the page shows after it that it did not show before.
  async function pressOffered() {
    const before = new Map(all.map(el => [el, texts(el)]));
    for (const el of offered()) await press(el);
    for (let i = 0; i < 10; i++) await tick(5);
    return all.flatMap(el => texts(el).filter(s => !(before.get(el) ?? []).includes(s)));
  }
  return { $: query, all, state, visible, offered, pressOffered };
}

async function atResult(options) {
  const p = await measured(options);
  assert.equal(p.$("#s-out").hidden, false, "setup: the measurement reached its result");
  assert.equal(p.$("#code").textContent, "CBM1-D10", "setup: the result is CBM1-D10");
  return p;
}

// Copy
// Given the result CBM1-D10
// When I press the copy button
// Then the clipboard holds https://jn0v.github.io/colorblindme/view.html#p=CBM1-D10,
//   and the page says it is copied.
// Clauses:
//  - the result CBM1-D10: the measurement is answered to deutan, severity 10, and the
//    code shown is checked to be CBM1-D10 (setup)
//  - a browser whose clipboard accepts the write, on the page's own address (setup)
//  - the copy button is pressed: every new visible button of the result is pressed
//  - the clipboard holds the link: equal to the whole link, page address and code
//    (a bare code, a relative link or another folder fails)
//  - the page says it is copied: a text the press brought up says "copied"
// Cheapest wrong change: copying the code alone, or "view.html#p=…" without the
// address; the exact equality refuses both.
test("the copy button puts the whole link in the clipboard and says it is copied", async () => {
  const p = await atResult({ clipboard: "ok" });
  const shown = await p.pressOffered();
  assert.equal(p.state.clipboard, LINK, "the clipboard does not hold the link of the result");
  assert.ok(shown.some(s => /\bcopied\b/i.test(s)),
    `the page does not say the link is copied; it shows: ${JSON.stringify(shown)}`);
});

// Phone
// Given a browser that can share
// When I press the share button
// Then its own share sheet opens with that link.
// Clauses:
//  - a browser that can share: navigator.share and canShare are there (setup)
//  - the share button is pressed: every new visible button of the result is pressed
//  - its own share sheet opens: navigator.share is called
//  - with that link: the shared data carries the whole link, as its url or in its text
// Cheapest wrong change: sharing the page's own address or the bare code; the link
// check refuses both.
test("the share button opens the browser's share sheet with the link", async () => {
  const p = await atResult({ clipboard: "ok", share: true });
  await p.pressOffered();
  assert.ok(p.state.shared.some(d => d && (d.url === LINK || String(d.text ?? "").includes(LINK))),
    `the share sheet did not get the link; shared: ${JSON.stringify(p.state.shared)}`);
});

// No clipboard
// Given a browser that refuses the clipboard
// When I press the copy button
// Then the link is shown, selected, to be copied by hand.
// Clauses:
//  - a browser that refuses the clipboard: every clipboard write rejects and
//    execCommand("copy") fails; no share (setup)
//  - the copy button is pressed: every new visible button of the result is pressed
//  - the link is shown: a visible element holds the whole link as its value or its
//    text, or the browser's prompt is opened with it
//  - selected: that element is selected (select, a selection range or a range on it);
//    a prompt shows its value selected by itself
// Cheapest wrong change: failing silently, or showing the link without selecting it;
// the two checks refuse them in turn.
test("a refused clipboard shows the link selected, to be copied by hand", async () => {
  const p = await atResult({ clipboard: "refused" });
  await p.pressOffered();
  const byPrompt = p.state.prompts.some(args => args.includes(LINK));
  const shown = p.all.filter(el => p.visible(el) && (el.value === LINK || el.textContent.trim() === LINK));
  assert.ok(byPrompt || shown.length > 0, "the link is not shown when the clipboard refuses");
  assert.ok(byPrompt || shown.some(el => p.state.selected.has(el)),
    "the link is shown but not selected");
});

// French
// Given the page in French
// When the result shows
// Then the buttons and their messages are in French.
// Clauses:
//  - the page in French: the browser asks for fr-FR (setup)
//  - the result shows: the measurement reached CBM1-D10 (setup)
//  - the buttons: the result offers new buttons, each labelled (text or aria-label)
//    with a string of fr.json that is no string of en.json
//  - their messages: each text a press brings up, the link itself aside, is a string
//    of fr.json and no string of en.json; at least one comes up
// Cheapest wrong change: French labels with the English "copied" message left in
// the code; the message check refuses it.
test("in French the buttons and their messages are in French", async () => {
  const p = await atResult({ languages: ["fr-FR"], clipboard: "ok", share: true });
  const buttons = p.offered();
  assert.ok(buttons.length > 0, "the result offers no button to copy or share the link");
  for (const el of buttons) {
    const label = el.textContent.trim() || (el.getAttribute("aria-label") ?? "").trim();
    assert.ok(inCatalogue(label, FR) && !inCatalogue(label, EN),
      `a button of the result is not labelled in French: ${JSON.stringify(label)}`);
  }
  const shown = (await p.pressOffered()).filter(s => s !== LINK);
  assert.ok(shown.length > 0, "pressing the buttons shows no message");
  for (const s of shown) {
    assert.ok(inCatalogue(s, FR) && !inCatalogue(s, EN),
      `a message of the buttons is not in French: ${JSON.stringify(s)}`);
  }
});
