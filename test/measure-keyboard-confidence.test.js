// The severity step answered by keyboard, by mouse at a corner, by mouse
// near the centre, and "I can't tell" pressed by keyboard.
// Same stand-in approach as viewer-link-change.test.js: no browser, a small
// fake page, src/ui/measure.js imported into it, events sent by hand the way
// a browser sends them.
//
// How a browser reaches a button by keyboard: Enter sends keydown, then a
// click (unless keydown was cancelled), then keyup; Space sends keydown,
// then keyup, then a click (unless either was cancelled). That click has
// detail 0, no pointer type and every coordinate at 0. A mouse sends
// pointer and mouse events at its place, then a click with detail 1.
//
// Where an answer's weight shows: the staircase starts at severity 10 and,
// on a right answer, steps down by 2 when it counts as obvious ("sure"),
// by 1 when hesitant ("hint"); a "not seen" answer steps up by 2. The next
// trial's odd square is drawn at the new severity, so the test reads that
// severity from the squares' colours, as the screen shows them.
// An answer taken greys every square at once, before the next trial is drawn.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { applyMatrix, toCss } from "../src/core/color.js";
import { matrixFor } from "../src/core/machado.js";

const measureURL = new URL("../src/ui/measure.js", import.meta.url);
const realSetTimeout = globalThis.setTimeout;
let instance = 0;

const pause = () => new Promise(r => realSetTimeout(r, 3));
async function flush(n = 6) { for (let i = 0; i < n; i++) await pause(); }

// The grid sits at (100,100), 200 by 200; square i at column i%2, row i/2.
const GRID = { left: 100, top: 100, width: 200, height: 200 };
const squareRect = i => ({
  left: 100 + 100 * (i % 2), top: 100 + 100 * Math.floor(i / 2), width: 100, height: 100,
});

function makePage() {
  const docListeners = {};
  const page = { active: null };

  function element(id, opts = {}) {
    let html = "";
    const listeners = {};
    const classes = new Set(opts.classes ?? []);
    const el = {
      id: id ?? "", tagName: opts.tag ?? "DIV", type: opts.type ?? "",
      style: {}, hidden: opts.hidden ?? false, value: "", dataset: opts.dataset ?? {},
      parentElement: opts.parent ?? null, listeners,
      get className() { return [...classes].join(" "); },
      get innerHTML() { return html; },
      set innerHTML(v) { html = String(v); },
      get textContent() { return html.replace(/<[^>]*>/g, ""); },
      set textContent(v) { html = String(v); },
      classList: {
        toggle(c, force) {
          const on = force === undefined ? !classes.has(c) : !!force;
          if (on) classes.add(c); else classes.delete(c);
          return on;
        },
        contains: c => classes.has(c),
        add: (...cs) => cs.forEach(c => classes.add(c)),
        remove: (...cs) => cs.forEach(c => classes.delete(c)),
      },
      addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
      removeEventListener(type, fn) {
        listeners[type] = (listeners[type] ?? []).filter(f => f !== fn);
      },
      setAttribute(k, v) { el[k] = v; },
      getAttribute(k) { return el[k] ?? null; },
      append() {}, appendChild() {},
      focus() { page.active = el; }, blur() {},
      matches(s) {
        if (s.startsWith("#")) return el.id === s.slice(1);
        if (s.startsWith(".")) return classes.has(s.slice(1));
        return s.toUpperCase() === el.tagName;
      },
      closest(s) {
        for (let n = el; n; n = n.parentElement) if (n.matches(s)) return n;
        return null;
      },
      contains(o) {
        for (let n = o; n; n = n.parentElement) if (n === el) return true;
        return false;
      },
      getBoundingClientRect() {
        const r = opts.rect ?? { left: 0, top: 0, width: 0, height: 0 };
        return { ...r, x: r.left, y: r.top, right: r.left + r.width, bottom: r.top + r.height };
      },
    };
    return el;
  }

  const byId = new Map();
  const $ = sel => {
    if (!byId.has(sel)) byId.set(sel, element(sel.startsWith("#") ? sel.slice(1) : ""));
    return byId.get(sel);
  };
  const grid = element("grid", { rect: GRID });
  byId.set("#grid", grid);
  byId.set("#s-sev", element("s-sev", { hidden: true }));
  byId.set("#dunno", element("dunno", { tag: "BUTTON", type: "button", classes: ["dunno"] }));
  const patches = [0, 1, 2, 3].map(i => element("", {
    tag: "BUTTON", type: "button", classes: ["patch"], dataset: { i: String(i) },
    parent: grid, rect: squareRect(i),
  }));
  const swatches = [0, 1].map(i => element("", {
    tag: "BUTTON", type: "button", classes: ["swatch2"], dataset: { i: String(i) },
  }));
  const zones = ["hint", "sure"].map(z => element("", { classes: ["zone"], dataset: { z } }));
  const lists = { ".patch": patches, ".swatch2": swatches, ".zone": zones };

  const document = {
    documentElement: { lang: "", dir: "" },
    get activeElement() { return page.active; },
    querySelector: $,
    querySelectorAll: sel => lists[sel] ?? [],
    getElementById: id => $("#" + id),
    createElement: () => element(""),
    addEventListener(type, fn) { (docListeners[type] ??= []).push(fn); },
    removeEventListener() {},
  };

  // One event, sent to its target then bubbled to its parents and the document.
  function dispatch(target, type, init = {}) {
    let prevented = false, stopped = false;
    const ev = {
      type, target, bubbles: true, cancelable: true, isTrusted: true,
      altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
      ...init,
      get defaultPrevented() { return prevented; },
      preventDefault() { prevented = true; },
      stopPropagation() { stopped = true; },
      stopImmediatePropagation() { stopped = true; },
    };
    for (let node = target; node && !stopped; node = node.parentElement) {
      ev.currentTarget = node;
      for (const fn of [...(node.listeners[type] ?? [])]) fn.call(node, ev);
    }
    if (!stopped) {
      ev.currentTarget = document;
      for (const fn of [...(docListeners[type] ?? [])]) fn.call(document, ev);
    }
    return !prevented;
  }

  Object.assign(page, { $, grid, patches, swatches, zones, document, dispatch });
  return page;
}

// A key pressed on a focused button, as a browser sends it.
function pressKey(page, target, key) {
  const k = key === " "
    ? { key: " ", code: "Space", keyCode: 32, which: 32, repeat: false, detail: 0 }
    : { key: "Enter", code: "Enter", keyCode: 13, which: 13, repeat: false, detail: 0 };
  const click = {
    detail: 0, button: 0, buttons: 0, pointerType: "", pointerId: -1,
    clientX: 0, clientY: 0, x: 0, y: 0, pageX: 0, pageY: 0,
    screenX: 0, screenY: 0, offsetX: 0, offsetY: 0,
  };
  target.focus();
  if (key === "Enter") {
    if (page.dispatch(target, "keydown", k)) page.dispatch(target, "click", click);
    page.dispatch(target, "keyup", k);
  } else {
    const down = page.dispatch(target, "keydown", k);
    const up = page.dispatch(target, "keyup", k);
    if (down && up) page.dispatch(target, "click", click);
  }
}

// A mouse moved onto a button and clicked at (x, y), as a browser sends it.
function clickAt(page, target, x, y) {
  const r = target.getBoundingClientRect();
  const at = {
    clientX: x, clientY: y, x, y, pageX: x, pageY: y, screenX: x, screenY: y,
    offsetX: x - r.left, offsetY: y - r.top, button: 0, pointerType: "mouse", pointerId: 1,
  };
  page.dispatch(target, "pointermove", { ...at, buttons: 0, detail: 0 });
  page.dispatch(target, "mousemove", { ...at, buttons: 0, detail: 0 });
  page.dispatch(target, "pointerdown", { ...at, buttons: 1, detail: 0 });
  page.dispatch(target, "mousedown", { ...at, buttons: 1, detail: 1 });
  target.focus();
  page.dispatch(target, "pointerup", { ...at, buttons: 0, detail: 0 });
  page.dispatch(target, "mouseup", { ...at, buttons: 0, detail: 1 });
  page.dispatch(target, "click", { ...at, buttons: 0, detail: 1 });
}

// The trial on screen: which square is odd, and the severity it is drawn at.
function trialShown(page) {
  const bg = page.patches.map(p => p.style.background);
  const base = bg.find(c => bg.filter(d => d === c).length === 3);
  const odd = bg.findIndex(c => c !== base);
  if (!base || odd < 0 || !/^rgb\(/.test(base)) return null;
  const rgb = base.match(/\d+/g).map(Number);
  for (const axis of ["deut", "prot"]) {
    for (let s = 1; s <= 10; s++) {
      if (toCss(applyMatrix(rgb, matrixFor(axis, s), true).rgb) === bg[odd]) {
        return { odd, severity: s, axis };
      }
    }
  }
  return { odd, severity: null };
}

// The page opened, the lightness step answered ("they look the same" each
// time), and the severity step's first trial on screen.
async function openSeverityStep() {
  const page = makePage();
  globalThis.window = globalThis;
  globalThis.location = {
    protocol: "http:", host: "localhost", origin: "http://localhost",
    pathname: "/measure.html", search: "?lang=en", hash: "",
    get href() { return this.origin + this.pathname + this.search + this.hash; },
  };
  globalThis.history = { replaceState() {} };
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  globalThis.document = page.document;
  globalThis.fetch = async url => {
    const text = readFileSync(new URL(String(url)), "utf-8");
    return { ok: true, json: async () => JSON.parse(text) };
  };
  await import(`${measureURL.href}?keyboard=${++instance}`);
  const goLum2 = page.$("#go-lum2");
  for (let i = 0; i < 300 && !goLum2.listeners.click; i++) await pause();
  page.dispatch(goLum2, "click", { detail: 1 });
  const same = page.$("#lumsame");
  for (let i = 0; i < 300 && !page.patches[0].style.background; i++) {
    page.dispatch(same, "click", { detail: 1 });
    await flush(2);
  }
  const first = trialShown(page);
  assert.ok(first, "the severity step shows no trial");
  assert.equal(first.severity, 10, "the severity step does not start at 1.0");
  return { page, first };
}

// The trial shown once the answer has been taken.
async function nextTrial(page) {
  await flush();
  return trialShown(page);
}

const zoneOn = (page, z) => page.zones.find(el => el.dataset.z === z).classList.contains("on");

// Each test runs measure.js with its timers at no delay, and puts them back.
async function withFastTimers(fn) {
  globalThis.setTimeout = (cb, _ms, ...args) => realSetTimeout(cb, 0, ...args);
  try { await fn(); } finally {
    await flush();
    globalThis.setTimeout = realSetTimeout;
  }
}

// Enter
// Given the severity step
// When I choose a square with Enter
// Then "it's obvious" does not light up, and the answer is not counted as obvious.
// Clauses:
//  - the severity step: the page driven through the lightness step, first trial at 1.0
//  - a square chosen with Enter: keydown Enter on the odd square, then the
//    browser's keyboard click (detail 0, coordinates 0) unless keydown is cancelled
//  - the answer is taken: right after the key, before any timer, every
//    square is greyed (#777), as an answer recorded does; and a new trial follows
//  - "it's obvious" does not light up: the "sure" zone has no "on" class
//  - not counted as obvious: the next trial is not at 0.8, the step an
//    obvious right answer takes from 1.0 (0.9 hesitant, 1.0 not seen are both allowed)
// Cheapest wrong change: dropping keyboard answers; the grey squares refuse it.
// Hiding the zone only; the next trial's severity refuses it.
test("a square chosen with Enter is not counted as obvious", async () => {
  await withFastTimers(async () => {
    const { page, first } = await openSeverityStep();
    pressKey(page, page.patches[first.odd], "Enter");
    assert.equal(zoneOn(page, "sure"), false, "\"it's obvious\" lights up on an Enter answer");
    assert.deepEqual(page.patches.map(p => p.style.background), ["#777", "#777", "#777", "#777"],
      "the Enter answer was not taken");
    const next = await nextTrial(page);
    assert.ok(next && Number.isInteger(next.severity), "no next trial after the Enter answer");
    assert.notEqual(next.severity, 8, "the Enter answer was counted as obvious (1.0 down to 0.8)");
  });
});

// Space
// Given the severity step
// When I choose a square with Space
// Then "it's obvious" does not light up, and the answer is not counted as obvious.
// Clauses:
//  - the severity step: as for Enter
//  - a square chosen with Space: keydown and keyup Space on the odd square,
//    then the browser's keyboard click unless either is cancelled
//  - the answer is taken: right after the key, every square is greyed (#777);
//    and a new trial follows
//  - "it's obvious" does not light up: the "sure" zone has no "on" class
//  - not counted as obvious: the next trial is not at 0.8
// Cheapest wrong change: handling Enter alone in a keydown; this test sends Space.
// Cancelling Space and recording nothing; the grey squares refuse it.
test("a square chosen with Space is not counted as obvious", async () => {
  await withFastTimers(async () => {
    const { page, first } = await openSeverityStep();
    pressKey(page, page.patches[first.odd], " ");
    assert.equal(zoneOn(page, "sure"), false, "\"it's obvious\" lights up on a Space answer");
    assert.deepEqual(page.patches.map(p => p.style.background), ["#777", "#777", "#777", "#777"],
      "the Space answer was not taken");
    const next = await nextTrial(page);
    assert.ok(next && Number.isInteger(next.severity), "no next trial after the Space answer");
    assert.notEqual(next.severity, 8, "the Space answer was counted as obvious (1.0 down to 0.8)");
  });
});

// Mouse at the corner (kept as today)
// Given the severity step
// When I click a square at its outer corner
// Then "it's obvious" lights up, as today.
// Clauses:
//  - the severity step: as for Enter
//  - a click at the outer corner: mouse events 2 px inside the odd square's
//    corner away from the grid's centre, detail 1
//  - "it's obvious" lights up: the "sure" zone is "on", the "hint" zone is not
//  - counted as obvious: the next trial is at 0.8
// Cheapest wrong change: every answer made hesitant; the "sure" zone and 0.8 refuse it.
test("a mouse click at a square's outer corner counts as obvious", async () => {
  await withFastTimers(async () => {
    const { page, first } = await openSeverityStep();
    const i = first.odd;
    const x = i % 2 ? 298 : 102, y = i >= 2 ? 298 : 102;
    clickAt(page, page.patches[i], x, y);
    assert.equal(zoneOn(page, "sure"), true, "\"it's obvious\" does not light up at the corner");
    assert.equal(zoneOn(page, "hint"), false, "\"I'm unsure\" lights up at the corner");
    const next = await nextTrial(page);
    assert.equal(next?.severity, 8, "a corner click is not counted as obvious");
  });
});

// Mouse near the centre (kept as today)
// Given the severity step
// When I click a square near the centre of the four
// Then "I'm unsure" lights up, as today.
// Clauses:
//  - the severity step: as for Enter
//  - a click near the centre of the four: mouse events 2 px from the grid's
//    centre, inside the odd square, detail 1
//  - "I'm unsure" lights up: the "hint" zone is "on", the "sure" zone is not
//  - counted as hesitant: the next trial is at 0.9
// Cheapest wrong change: every answer made obvious; the "hint" zone and 0.9 refuse it.
test("a mouse click near the centre of the four counts as unsure", async () => {
  await withFastTimers(async () => {
    const { page, first } = await openSeverityStep();
    const i = first.odd;
    const x = i % 2 ? 202 : 198, y = i >= 2 ? 202 : 198;
    clickAt(page, page.patches[i], x, y);
    assert.equal(zoneOn(page, "hint"), true, "\"I'm unsure\" does not light up near the centre");
    assert.equal(zoneOn(page, "sure"), false, "\"it's obvious\" lights up near the centre");
    const next = await nextTrial(page);
    assert.equal(next?.severity, 9, "a click near the centre is not counted as hesitant");
  });
});

// I can't tell (kept as today)
// Given the severity step
// When I press "I can't tell" by keyboard
// Then the answer counts as not seen, as today.
// Clauses:
//  - the severity step, at 0.8: one obvious corner click first, so that
//    "not seen" (up 2, to 1.0) and a hesitant miss (up 1, to 0.9) differ
//  - "I can't tell" by keyboard: Enter on the #dunno button, keyboard click
//  - counts as not seen: the next trial is at 1.0
// Cheapest wrong change: every keyboard answer made hesitant, "I can't tell"
// included; 0.9 instead of 1.0 refuses it.
test("\"I can't tell\" pressed by keyboard counts as not seen", async () => {
  await withFastTimers(async () => {
    const { page, first } = await openSeverityStep();
    const i = first.odd;
    clickAt(page, page.patches[i], i % 2 ? 298 : 102, i >= 2 ? 298 : 102);
    const at = await nextTrial(page);
    assert.equal(at?.severity, 8, "setup: the corner click did not bring the trial to 0.8");
    pressKey(page, page.$("#dunno"), "Enter");
    const next = await nextTrial(page);
    assert.equal(next?.severity, 10, "\"I can't tell\" by keyboard is not counted as not seen");
  });
});
