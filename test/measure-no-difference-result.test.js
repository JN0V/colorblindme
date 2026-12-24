// What the result of a measurement at severity 0 shows besides its title,
// and what it still shows from 0.1 up (measure.html).
// Same stand-in approach as measure-no-difference.test.js: no browser, no
// camera. A small fake page is built from the start tags of measure.html,
// measure.js is imported into it, and an observer is simulated through the
// whole measurement by pressing the page's own buttons: on the luminance
// step "they look the same" (the axis is then decided, deutan), or, for an
// undecided step, one "the grey is lighter" in the red run; then the odd
// square at the corner of the grid ("it's obvious"), or "I can't tell".
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { LuminanceSession } from "../src/core/luminance.js";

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

// Opens measure.html in a stand-in browser and measures until the result
// shows. observer:
//  "perfect": every trial answered right and sure (severity 0);
//  "point-one": five trials right and sure (10, 8, 6, 4, 2 down to 1), then
//    "I can't tell" and right-and-sure in turn, so the staircase reverses at
//    1, 3, 1, 2, 1, 2, 1, 2: the last six average 1.5, detection 2,
//    severity 1, shown 0.1.
// luminance:
//  "same": every luminance trial answered "they look the same" (both runs
//    end at 11.5, ratio 1, the axis is decided);
//  "undecided": the same, but the second red trial is answered "the grey
//    is lighter": the red run ends at 9.5, the green at 11.5, a ratio near
//    0.71, inside the undecided band.
async function measured({ languages = ["en"], observer = "perfect", luminance = "same" } = {}) {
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
  const lumAnswers = [];
  const colourOf = bg => (bg === "rgb(255,0,0)" ? "red" : bg === "rgb(0,148,0)" ? "green" : null);
  Math.random = () => (sevStep.hidden ? 0.5 : rng());
  globalThis.setTimeout = (fn, _ms, ...args) => realSetTimeout(fn, 0, ...args);
  try {
    await import(`${measureURL.href}?noresult=${++instance}`);
    for (let i = 0; i < 300 && !query("#go-lum").listeners.click?.length; i++) await tick();
    await press(query("#go-lum"));
    await press(query("#go-lum2"));
    const swatches = selectAll(".swatch2");
    let redSeen = 0;
    for (let i = 0; i < 300 && sevStep.hidden; i++) {
      for (let j = 0; j < 50 && sevStep.hidden && !swatches.some(s => colourOf(s.style.background)); j++) {
        await tick();
      }
      if (!sevStep.hidden) break;
      const coloured = swatches.find(s => colourOf(s.style.background));
      assert.ok(coloured, "setup: the luminance trial shows a colour");
      const colour = colourOf(coloured.style.background);
      let answer = "same";
      if (colour === "red" && redSeen++ === 1 && luminance === "undecided") answer = "grey";
      lumAnswers.push([colour, answer]);
      if (answer === "same") await press(query("#lumsame"));
      else await press(swatches.find(s => s !== coloured));
      await tick();
    }
    const patches = selectAll(".patch");
    for (let n = 0; n < 300 && out.hidden; n++) {
      if (observer === "point-one" && n >= 5 && (n - 5) % 2 === 0) {
        await press(query("#dunno"));
      } else {
        const odd = patches.find(p =>
          patches.filter(q => q.style.background === p.style.background).length === 1);
        assert.ok(odd, "setup: the odd square of the trial is found");
        await press(odd);
      }
      for (let j = 0; j < 50 && out.hidden && patches.every(p => p.style.background === "#777"); j++) {
        await tick();
      }
    }
  } finally {
    globalThis.setTimeout = realSetTimeout;
    Math.random = realRandom;
  }
  query.lumAnswers = lumAnswers;
  return query;
}

// The result's parts once the measurement ends on the given code.
async function resultFor(options, code) {
  const $ = await measured(options);
  assert.equal($("#s-out").hidden, false, "setup: the measurement reached its result");
  assert.equal($("#code").textContent, code, `setup: the result is ${code}`);
  return {
    verdict: $("#verdict").textContent,
    note: $("#outnote").textContent,
    show: $("#show").href,
    link: $("#link").value,
    lumAnswers: $.lumAnswers,
  };
}

// No cone
// Given a measurement that ends at severity 0
// When the result shows
// Then no cone is named.
// Clauses:
//  - ends at severity 0: every trial answered right and sure; the code
//    shown is checked to be CBM1-D0 (setup)
//  - no cone is named: the verdict names neither "cone" nor any of the
//    three cones in English, nor "cône" on the French page
// Cheapest wrong change: dropping the English cone alone; the French
// check refuses it.
test("a result at severity 0 names no cone, in English and French", async () => {
  const en = await resultFor({}, "CBM1-D0");
  assert.doesNotMatch(en.verdict, /\bcones?\b/i, "the result at 0 names a cone");
  const fr = await resultFor({ languages: ["fr-FR"] }, "CBM1-D0");
  assert.doesNotMatch(fr.verdict, /cônes?\b/i, "the French result at 0 names a cone");
});

// No axis
// Given the same result, at severity 0
// When a person reads the note under it
// Then it does not speak of an axis.
// Clauses:
//  - the same result: CBM1-D0, checked (setup), reached both ways the
//    luminance step can end: decided ("they look the same" throughout,
//    which today gives the note on luminance) and undecided (one "the grey
//    is lighter" in the red run; the answers given are replayed into the
//    project's LuminanceSession, which is checked to call them undecided,
//    the case where today the note says the axis is a guess)
//  - the note under it: #outnote, where the page writes it
//  - does not speak of an axis: no "axis"/"axes" in it, nor "axe"/"axes"
//    on the French page, for both endings; an empty note or another
//    sentence both pass
// Cheapest wrong change: hiding only the decided note at 0, or English
// only; the undecided and French checks refuse it.
test("the note under a result at severity 0 does not speak of an axis", async () => {
  const en = await resultFor({}, "CBM1-D0");
  assert.doesNotMatch(en.note, /\bax[ie]s\b/i, "the note under the result at 0 speaks of an axis");
  const fr = await resultFor({ languages: ["fr-FR"] }, "CBM1-D0");
  assert.doesNotMatch(fr.note, /\baxes?\b/i, "the French note under the result at 0 speaks of an axis");

  for (const languages of [["en"], ["fr-FR"]]) {
    const und = await resultFor({ languages, luminance: "undecided" }, "CBM1-D0");
    const replay = new LuminanceSession(() => 0.5);
    for (const [colour, answer] of und.lumAnswers) replay.record(colour, answer);
    assert.equal(replay.result().confident, false, "setup: the luminance step ended undecided");
    assert.doesNotMatch(und.note, /\bax[ie]s?\b/i,
      `the note under the result at 0 speaks of an axis after an undecided luminance step (${languages[0]})`);
  }
});

// No gap
// Given the same result, at severity 0
// When it shows
// Then the "Gap to simulators" part is not there.
// Clauses:
//  - the same result: CBM1-D0, checked (setup)
//  - the part is not there: the verdict reads neither its label "Gap to
//    simulators" nor its line "less severe than what they display", nor
//    their French "Écart aux simulateurs" and "de sévérité en moins", and
//    no "100 %" figure
// Cheapest wrong change: removing the label and keeping the figure; the
// check on the sub-line and on 100 % refuses it.
test("a result at severity 0 has no Gap to simulators part", async () => {
  const en = await resultFor({}, "CBM1-D0");
  assert.doesNotMatch(en.verdict, /Gap to simulators/, "the result at 0 shows the gap to simulators");
  assert.doesNotMatch(en.verdict, /less severe than what they display/);
  assert.doesNotMatch(en.verdict, /100(&thinsp;|\s)*%/);
  const fr = await resultFor({ languages: ["fr-FR"] }, "CBM1-D0");
  assert.doesNotMatch(fr.verdict, /Écart aux simulateurs/, "the French result at 0 shows the gap");
  assert.doesNotMatch(fr.verdict, /de sévérité en moins/);
});

// What stays
// Given the same result, at severity 0
// When it shows
// Then "No difference missed", the severity 0.0 with its sentence on
// medical tests, the code and the link are there as today.
// Clauses:
//  - "No difference missed": the verdict reads it
//  - severity 0.0: the verdict reads "Severity" then "0.0"
//  - its sentence on medical tests: the verdict reads the whole sentence,
//    right after 0.0
//  - the code: #code reads CBM1-D0 (checked in resultFor)
//  - the link: "Show what I see" leads to view.html#p=CBM1-D0, and the link
//    to send is https://jn0v.github.io/colorblindme/view.html#p=CBM1-D0
// Cheapest wrong change: removing the whole lower part with the gap; this
// refuses it.
test("a result at severity 0 keeps its title, severity 0.0 with its sentence, the code and the link", async () => {
  const r = await resultFor({}, "CBM1-D0");
  assert.match(r.verdict, /No difference missed/);
  assert.match(r.verdict, /Severity\s*0\.0\s*This page is not a medical test: it measured only what you saw, on this screen\./);
  assert.equal(r.show, "view.html#p=CBM1-D0");
  assert.equal(r.link, "https://jn0v.github.io/colorblindme/view.html#p=CBM1-D0");
});

// From 0.1 up
// Given a result at 0.1
// When it shows
// Then the cone, the axis note and the gap are there as today.
// Clauses:
//  - a result at 0.1: five sure answers then "I can't tell" and a sure
//    answer in turn; the code shown is checked to be CBM1-D1 (setup)
//  - the cone: the verdict reads "M cone (green)", the deutan's
//  - the axis note: #outnote reads the sentence on the axis decided on
//    luminance, whole
//  - the gap: the verdict reads "Gap to simulators", 90 % and "less severe
//    than what they display"
// Cheapest wrong change: hiding the three parts whenever the severity is
// below 1.0, or below some bound above 0; this refuses it.
test("a result at severity 0.1 still names the cone, the axis note and the gap", async () => {
  const r = await resultFor({ observer: "point-one" }, "CBM1-D1");
  assert.match(r.verdict, /M cone \(green\)/);
  assert.equal(r.note, "The axis was decided on luminance, which is the only signal that separates protan from deutan reliably. The severity comes from the chromatic staircase.");
  assert.match(r.verdict, /Gap to simulators\s*90(&thinsp;|\s)*%\s*less severe than what they display/);
});
