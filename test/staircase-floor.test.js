// The floor rule: the scale stops at strength 1 (severity 0.1) as it stops
// at 10, so four detections in a row at the weakest strength end an axis
// there, at severity 0, whatever reversals came before.
//
// The core is driven as test/staircase-ceiling.test.js does it: a
// Session(["deut"]) fed by a scripted observer. The page is walked as
// test/measure-no-difference.test.js walks it: a stand-in page built from
// the start tags of measure.html, measure.js imported into it, and its own
// buttons pressed; here the answers of step 2 are counted.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

import { Session } from "../src/core/staircase.js";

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

// Opens measure.html in a stand-in browser, answers "they look the same"
// through step 1, then answers step 2 with answerOf(n, odd, patches) for
// its n-th answer (from 1), which returns the square to press and the
// event's fields. Returns the number of answers given in step 2 before
// the result showed (or the cap, 120, if it never did) and the page.
async function walkStep2(answerOf) {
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

  // A press: (0, 0) is the corner of the grid, "it's obvious"; a press
  // with detail 0 is a click with no pointer behind it (Enter).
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
    value: { languages: ["en"], language: "en", userAgent: "node" },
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
  let answers = 0;
  try {
    await import(`${measureURL.href}?floor=${++instance}`);
    for (let i = 0; i < 300 && !query("#go-lum").listeners.click?.length; i++) await tick();
    await press(query("#go-lum"));
    await press(query("#go-lum2"));
    for (let i = 0; i < 300 && sevStep.hidden; i++) {
      await press(query("#lumsame"));
      await tick();
    }
    const patches = selectAll(".patch");
    while (answers < 120 && out.hidden) {
      const odd = patches.find(p =>
        patches.filter(q => q.style.background === p.style.background).length === 1);
      assert.ok(odd, "setup: the odd square of the trial is found");
      const { el, at } = answerOf(answers + 1, odd, patches);
      await press(el, at);
      answers++;
      for (let j = 0; j < 50 && out.hidden && patches.every(p => p.style.background === "#777"); j++) {
        await tick();
      }
    }
  } finally {
    globalThis.setTimeout = realSetTimeout;
    Math.random = realRandom;
  }
  return { answers, query };
}

const CORNER = { clientX: 0, clientY: 0 };

// Sees everything
// Given a person who clicks the odd square every time, at its corner
// When they go through step 2
// Then the result shows after 9 answers and reads "No difference
// missed", with a code ending in 0.
// Clauses:
//  - clicks the odd square every time: every answer presses the one
//    square whose colour differs (setup finds it each trial)
//  - at its corner: the press is at (0, 0), the grid's corner, "obvious"
//  - after 9 answers: the count of answers given before #s-out shows
//    equals 9 (today it is 90)
//  - the result shows: #s-out is no longer hidden
//  - reads "No difference missed": the verdict the measurement writes
//  - a code ending in 0: #code is CBM1- then an axis letter then 0
//    (severity 0), so neither D10 nor D6 passes
// Cheapest wrong change: lowering MAX_TRIALS to 9. With no reversals
// this observer would then get D0 after 9 answers too, so this test
// alone does not catch it; the keyboard and one-slip tests and the
// guard of today's trial counts (13 trials) refuse it.
test("a person who clicks the odd square at its corner every time gets No difference missed after 9 answers", async () => {
  const { answers, query: $ } = await walkStep2((_n, odd) => ({ el: odd, at: CORNER }));
  assert.equal(answers, 9, `the result showed after ${answers} answers`);
  assert.equal($("#s-out").hidden, false, "the result is not shown");
  assert.match($("#verdict").textContent, /No difference missed/);
  assert.match($("#code").textContent, /^CBM1-[A-Z]0$/);
});

// By keyboard
// Given the same person answering with Enter on the odd square
// When they go through step 2
// Then the result shows after 13 answers and reads "No difference missed".
// Clauses:
//  - with Enter: each answer is a click with detail 0 and no pointer
//    place, as a browser sends for Enter on a focused square (hesitant)
//  - on the odd square: the pressed square is the odd one
//  - after 13 answers: the count of answers before #s-out shows is 13
//  - the result shows: #s-out is no longer hidden
//  - reads "No difference missed": the verdict the measurement writes
// Cheapest wrong change: counting only "obvious" answers toward the
// floor; Enter answers are hesitant, so the pass would run to 90.
test("a person who answers with Enter on the odd square gets No difference missed after 13 answers", async () => {
  const { answers, query: $ } = await walkStep2((_n, odd) => ({
    el: odd, at: { detail: 0, clientX: 0, clientY: 0 },
  }));
  assert.equal(answers, 13, `the result showed after ${answers} answers`);
  assert.equal($("#s-out").hidden, false, "the result is not shown");
  assert.match($("#verdict").textContent, /No difference missed/);
});

// One slip
// Given a person who clicks a wrong square at the third answer and the
// odd one every other time
// When they go through step 2
// Then the result shows in fewer than 20 answers and reads "No
// difference missed", with a code ending in 0.
// Clauses:
//  - a wrong square at the third answer: answer 3 presses a square that
//    is not the odd one, at the corner
//  - the odd one every other time: every other answer presses the odd
//    square at the corner
//  - fewer than 20 answers: the count before #s-out shows is below 20
//  - reads "No difference missed": the verdict the measurement writes
//  - a code ending in 0: #code is CBM1- then a letter then 0; today the
//    old reversals give D6 (0.6)
// Cheapest wrong change: ending the pass at the floor but keeping the
// reversal average; the code would read D6, which this refuses.
test("a person who slips once at the third answer still gets No difference missed in fewer than 20 answers", async () => {
  const { answers, query: $ } = await walkStep2((n, odd, patches) => ({
    el: n === 3 ? patches.find(p => p !== odd) : odd, at: CORNER,
  }));
  assert.ok(answers < 20, `the result showed after ${answers} answers`);
  assert.equal($("#s-out").hidden, false, "the result is not shown");
  assert.match($("#verdict").textContent, /No difference missed/);
  assert.match($("#code").textContent, /^CBM1-[A-Z]0$/);
});

// A doubt restarts the count
// Given three right answers in a row at the weakest difference
// When the fourth answer is "I can't tell"
// Then the measurement goes on.
// Clauses:
//  - three right answers at the weakest difference: the observer answers
//    right and sure down to strength 1, and the three trials answered
//    there are each checked (setup) to be shown at strength 1
//  - the fourth is "I can't tell": recorded as the page records it, a
//    wrong answer with confidence "guess", at strength 1 (setup)
//  - the measurement goes on: next() still gives a trial
//  - restarts the count: answering right from then on, the pass ends
//    after exactly 4 fresh trials at strength 1, not after one (a count
//    paused, not restarted) nor never (today)
// Cheapest wrong change: ending an axis after 4 trials at strength 1
// whatever the answers; the doubt would then end it, refused here.
test("an I can't tell after three right answers at the weakest strength restarts the count", () => {
  const session = new Session(["deut"]);
  let t = session.next();
  for (let i = 0; i < 20 && t && t.severity > 1; i++) {
    session.record("deut", true, "sure", 0);
    t = session.next();
  }
  assert.equal(t?.severity, 1, "setup: the weakest strength is reached");
  session.record("deut", true, "sure", 0);
  for (let i = 0; i < 2; i++) {
    t = session.next();
    assert.equal(t?.severity, 1, "setup: the right answers are at the weakest strength");
    session.record("deut", true, "sure", 0);
  }
  t = session.next();
  assert.equal(t?.severity, 1, "setup: the fourth trial is at the weakest strength");
  session.record("deut", false, "guess", 0);

  t = session.next();
  assert.notEqual(t, null, "the measurement ended on an I can't tell");

  let atWeakest = 0;
  for (let i = 0; i < 100 && t; i++) {
    if (t.severity === 1) atWeakest++;
    session.record("deut", true, "sure", 0);
    t = session.next();
  }
  assert.equal(t, null, "the measurement never ended");
  assert.equal(atWeakest, 4, `${atWeakest} trials at the weakest strength after the doubt`);
});

// A real deficiency is measured as before
// Given a person who sees a difference only from strength 0.2, 0.3 … up
// to 1.0, or never
// When they go through step 2
// Then the severity in the code and the number of answers are those of
// today: 1, 2, 2, 4, 4, 6, 6, 8, 8 and 10, in 13, 12, 13, 11, 12, 10, 11,
// 9, 10 and 4 answers.
// Clauses:
//  - sees only from a threshold: thresholds 2 to 10, and 11 for never;
//    "sure" and right at or above it, "guess" below it
//  - the severity: result().primary.sev of each, in order
//  - the number of answers: totalTrials of each, in order
// Kept as today: this passes on the base and must keep passing.
test("observers with a threshold from 0.2 to 1.0, or none, keep today's severities and trial counts", () => {
  const sevs = [], trials = [];
  for (let threshold = 2; threshold <= 11; threshold++) {
    const session = new Session(["deut"]);
    for (let t = session.next(); t; t = session.next()) {
      const seen = t.severity >= threshold;
      session.record("deut", seen, seen ? "sure" : "guess", 0);
    }
    const result = session.result();
    sevs.push(result.primary.sev);
    trials.push(result.totalTrials);
  }
  assert.deepEqual(sevs, [1, 2, 2, 4, 4, 6, 6, 8, 8, 10]);
  assert.deepEqual(trials, [13, 12, 13, 11, 12, 10, 11, 9, 10, 4]);
});

// Said in the validation page
// Given docs/validation.md
// When I read the paragraph on the top of the scale
// Then the next sentence says the scale also stops at 0.1: four
// detections in a row at the weakest strength end that axis at
// severity 0.
// Clauses:
//  - the paragraph on the top of the scale: the paragraph that names
//    CONFIG.CEILING_MISSES, split into sentences
//  - the next sentence: the one right after the sentence naming
//    CEILING_MISSES, never a word found elsewhere in the page
//  - the scale also stops at 0.1: that sentence names 0.1
//  - four: it names 4 (or four, or FLOOR_HITS)
//  - detections in a row: it says detections (detect, hit, seen) and
//    "in a row"
//  - end that axis: it says the axis ends
//  - at severity 0: it names severity 0 (not 0.1, not 0.6)
// Cheapest wrong change: a sentence naming 0.1 put anywhere else in the
// page, or a sentence on the floor missing one of these parts.
test("the validation page says, right after the ceiling rule, that 4 detections in a row at 0.1 end the axis at severity 0", () => {
  const doc = readFileSync(new URL("docs/validation.md", root), "utf-8");
  const paragraph = doc.split(/\n\s*\n/).find(p => p.includes("CEILING_MISSES"));
  assert.ok(paragraph, "setup: the paragraph on CONFIG.CEILING_MISSES is found");
  const sentences = paragraph.replace(/\s+/g, " ").trim().split(/(?<=[.!?])\s+(?=[A-Z`])/);
  const ceiling = sentences.findIndex(s => s.includes("CEILING_MISSES"));
  const next = sentences[ceiling + 1] ?? "";
  assert.match(next, /0\.1\b/, `the sentence after the ceiling rule does not name 0.1: ${next}`);
  assert.match(next, /\b4\b|\bfour\b|FLOOR_HITS/i, `it does not name 4 detections: ${next}`);
  assert.match(next, /detect|hit|seen/i, `it does not speak of detections: ${next}`);
  assert.match(next, /in a row/i, `it does not say in a row: ${next}`);
  assert.match(next, /\bend/i, `it does not say the axis ends: ${next}`);
  assert.match(next, /axis/i, `it does not name the axis: ${next}`);
  assert.match(next, /severity 0(?![.,]?\d)/i, `it does not name severity 0: ${next}`);
});
