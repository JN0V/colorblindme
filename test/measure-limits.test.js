// What the measurement does not tell, under the result (measure.html).
// Same stand-in approach as measure-axis-name.test.js and
// measure-no-difference.test.js: no browser, no camera. A small fake page
// is built from the tags of measure.html, each element knowing the element
// around it, measure.js is imported into it, and the measurement is
// answered by pressing its own buttons until the result shows. The section
// is the part of #s-out after the row holding #show and #again; its title
// and lines are read there, as the person sees them: a line hidden (hidden,
// or display none), or inside anything hidden, is not read.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { luminanceAt } from "../src/core/luminance.js";

const root = new URL("../", import.meta.url);
const measureURL = new URL("src/ui/measure.js", root);
const page = readFileSync(new URL("measure.html", root), "utf-8");
const EN = JSON.parse(readFileSync(new URL("src/i18n/locales/en.json", root), "utf-8")).limits;
const FR = JSON.parse(readFileSync(new URL("src/i18n/locales/fr.json", root), "utf-8")).limits;
const UNDECIDED = JSON.parse(readFileSync(new URL("src/i18n/locales/en.json", root), "utf-8")).lum.undecided;
const FROM_LUMINANCE = JSON.parse(readFileSync(new URL("src/i18n/locales/en.json", root), "utf-8")).result.axis_from_luminance;

// The page with its comments blanked out, positions kept.
const markup = page.replace(/<!--[\s\S]*?-->/g, c => " ".repeat(c.length));
// Where, in measure.html, the section must stand: after #again.
const AGAIN_AT = markup.search(/<[^>]*\bid="again"/);
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link",
  "meta", "param", "source", "track", "wbr"]);

const realSetTimeout = globalThis.setTimeout;
const realRandom = Math.random;
const tick = (ms = 2) => new Promise(r => realSetTimeout(r, ms));
let instance = 0;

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

// The grey level the page paints for a rung of the lightness ladder.
function greyB(i) {
  const v = Math.max(0, Math.min(1, luminanceAt(i)));
  const s = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  return Math.round(s * 255);
}

// Opens measure.html in a stand-in browser and measures until the result shows.
// lum: "same" answers "they look the same" (deutan found); "protan" the red
//   always darker, the green always lighter (protan found); "undecided" the
//   red matched one and a half rungs below the green, a ratio near 0.77,
//   inside the undecided band (the axis falls back to deutan, a guess).
// sev: "full" answers "I can't tell" every time (severity 10); "perfect"
//   picks the odd square at the corner every time (severity 0).
async function measured({ languages = ["en"], lum = "same", sev = "full" } = {}) {
  const all = [];
  const docListeners = {};

  function makeElement(tag, attrs = {}, pos = undefined) {
    let html = "";
    const listeners = {};
    const el = {
      tagName: String(tag).toUpperCase(), attrs: { ...attrs }, listeners, pos, parentEl: null,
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

  // Each element of the page, with the element it stands in.
  const stack = [];
  for (const m of markup.matchAll(/<(\/?)([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
    const tag = m[2].toLowerCase();
    if (m[1]) {
      const i = stack.map(e => e.tagName.toLowerCase()).lastIndexOf(tag);
      if (i >= 0) stack.length = i;
      continue;
    }
    const attrs = {};
    for (const a of m[3].matchAll(/([^\s="'/]+)(?:\s*=\s*"([^"]*)")?/g)) attrs[a[1]] = a[2] ?? "";
    const el = makeElement(tag, attrs, m.index);
    el.parentEl = stack.at(-1) ?? null;
    if (!VOID.has(tag) && !/\/\s*$/.test(m[3])) stack.push(el);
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
  Math.random = () => (sevStep.hidden ? 0.5 : rng());
  globalThis.setTimeout = (fn, _ms, ...args) => realSetTimeout(fn, 0, ...args);
  try {
    await import(`${measureURL.href}?limits=${++instance}`);
    for (let i = 0; i < 300 && !query("#go-lum").listeners.click?.length; i++) await tick();
    await press(query("#go-lum"));
    await press(query("#go-lum2"));
    const swatches = selectAll(".swatch2");
    for (let i = 0; i < 300 && sevStep.hidden; i++) {
      if (lum === "same") {
        await press(query("#lumsame"));
      } else if (lum === "protan") {
        const red = swatches.find(s => s.style.background === "rgb(255,0,0)");
        const green = swatches.find(s => s.style.background === "rgb(0,148,0)");
        if (red) await press(swatches.find(s => s !== red));
        else if (green) await press(green);
      } else {
        const colour = swatches.find(s =>
          s.style.background === "rgb(255,0,0)" || s.style.background === "rgb(0,148,0)");
        if (colour) {
          const grey = swatches.find(s => s !== colour);
          const b = Number(/rgb\((\d+)/.exec(grey.style.background)?.[1]);
          const isRed = colour.style.background === "rgb(255,0,0)";
          const greyLighter = b >= greyB(isRed ? 10 : 11);
          await press(greyLighter ? grey : colour);
        }
      }
      await tick();
    }
    const patches = selectAll(".patch");
    for (let n = 0; n < 300 && out.hidden; n++) {
      if (sev === "full") {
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
  const switchTo = async code => {
    const picker = query("#lang");
    for (const fn of picker.listeners.change ?? []) await fn({ target: { value: code }, currentTarget: picker });
    await tick();
  };
  return { query, all, switchTo };
}

// The section as the person sees it, once the result shows with the given
// code: its title, the lines shown in page order, and its items by key.
// An element is shown only when neither it nor any element around it is
// hidden (hidden, or display none).
async function limitsFor(options, code) {
  const m = await measured(options);
  const $ = m.query;
  const sOut = $("#s-out");
  assert.equal(sOut.hidden, false, "setup: the measurement reached its result");
  assert.equal($("#code").textContent, code, `setup: the result is ${code}`);
  const shown = el => {
    for (let e = el; e; e = e.parentEl) if (e.hidden || e.style.display === "none") return false;
    return true;
  };
  const inOut = el => {
    for (let e = el.parentEl; e; e = e.parentEl) if (e === sOut) return true;
    return false;
  };
  const read = () => {
    const below = m.all
      .filter(el => el.pos > AGAIN_AT && inOut(el))
      .sort((a, b) => a.pos - b.pos);
    const title = below.find(el => el.attrs["data-i18n"] === "limits.title");
    const items = below.filter(el => /^limits\./.test(el.attrs["data-i18n"] ?? "") && el !== title);
    assert.ok(title, "the result has no section titled by limits.title under #show and #again");
    assert.ok(shown(title), "the section's title is hidden, or stands in something hidden");
    return {
      title: title.textContent,
      lines: items.filter(shown).map(el => el.textContent),
      item: key => items.find(el => el.attrs["data-i18n"] === "limits." + key),
      shown,
    };
  };
  return { ...m, read };
}

// Shown with a result
// Given a finished measurement with the result "Deuteranopia"
// When the result shows
// Then under the buttons a section titled "What this measurement does not
// tell you" lists five lines, the first starting "This is not a diagnosis."
// Clauses:
//  - Deuteranopia: "they look the same", then "I can't tell" every time;
//    the code is checked to be CBM1-D10 (setup)
//  - under the buttons: the title and lines are read only from inside
//    #s-out, after #again
//  - shown: the title and each line count only when neither they nor
//    anything around them is hidden
//  - titled: the title reads exactly the English limits.title
//  - five lines: exactly five lines shown, in catalogue order, the protan
//    line not among them (deutan found)
//  - the first starts "This is not a diagnosis."
// Cheapest wrong change: the section placed above the result, or the lines
// left untranslated keys; both are refused.
test("a Deuteranopia result shows under the buttons the five lines of what the measurement does not tell", async () => {
  const { read } = await limitsFor({}, "CBM1-D10");
  const s = read();
  assert.equal(s.title, "What this measurement does not tell you");
  assert.equal(s.lines.length, 5, `five lines expected, read: ${JSON.stringify(s.lines)}`);
  assert.ok(s.lines[0].startsWith("This is not a diagnosis."), `first line: ${s.lines[0]}`);
  assert.deepEqual(s.lines, [EN.notdiag, EN.confusion, EN.notpoorer, EN.screens, EN.onenumber]);
});

// In French
// Given the page in French
// When the result shows
// Then the title reads "Ce que cette mesure ne dit pas" and the first line
// starts "Ce n'est pas un diagnostic."
// Clauses:
//  - in French: the browser asks for fr-FR; result CBM1-D10 (setup)
//  - the title reads the French title exactly
//  - the first line shown starts with the French sentence
// Cheapest wrong change: English text written in the page; refused.
test("on the French page the section reads Ce que cette mesure ne dit pas, first line Ce n'est pas un diagnostic.", async () => {
  const { read } = await limitsFor({ languages: ["fr-FR"] }, "CBM1-D10");
  const s = read();
  assert.equal(s.title, "Ce que cette mesure ne dit pas");
  assert.ok(s.lines.length > 0, "no line shown");
  assert.ok(s.lines[0].startsWith("Ce n'est pas un diagnostic."), `first line: ${s.lines[0]}`);
});

// The protan line, protan found
// Given the lightness step says protan
// When the result shows, at any severity, 0 included
// Then the list holds the protan line, just before the last line.
// Clauses:
//  - protan found: red always darker, green always lighter; the note under
//    the result says the axis came from luminance and the code is CBM1-P10
//    (setup); the same answers then end at CBM1-P0 (setup)
//  - at severity 10 and at severity 0: both runs checked, the line read
//    only when nothing around it is hidden
//  - the protan line is the one before last, and the last is the one-number
//    line
// Cheapest wrong change: showing the protan line only above severity 0;
// the P0 run refuses it.
test("when the lightness step says protan the protan line shows just before the last, at severity 10 and 0", async () => {
  const full = await limitsFor({ lum: "protan" }, "CBM1-P10");
  assert.equal(full.query("#outnote").textContent, FROM_LUMINANCE, "setup: the axis was decided on luminance");
  const s10 = full.read();
  assert.equal(s10.lines.at(-2), EN.protan, `lines: ${JSON.stringify(s10.lines)}`);
  assert.equal(s10.lines.at(-1), EN.onenumber);
  const zero = await limitsFor({ lum: "protan", sev: "perfect" }, "CBM1-P0");
  const s0 = zero.read();
  assert.equal(s0.lines.at(-2), EN.protan, `lines: ${JSON.stringify(s0.lines)}`);
  assert.equal(s0.lines.at(-1), EN.onenumber);
});

// The protan line, axis undecided
// Given the lightness step is undecided, so the axis is a guess
// When the result shows, at any severity, 0 included
// Then the protan line is shown.
// Clauses:
//  - undecided: the red matched a rung and a half below the green (ratio
//    near 0.77); the note under the result is the undecided one, and the
//    axis falls back to deutan, CBM1-D10 (setup); the same answers then
//    end at CBM1-D0 (setup)
//  - at severity 10 and 0: the protan line is among the lines shown, read
//    only when nothing around it is hidden
// Cheapest wrong change: hiding the protan line whenever the axis shown is
// deutan; the fallback deutan code here refuses it.
test("when the lightness step is undecided the protan line shows, at severity 10 and 0", async () => {
  const full = await limitsFor({ lum: "undecided" }, "CBM1-D10");
  assert.equal(full.query("#outnote").textContent, UNDECIDED, "setup: the lightness step is undecided");
  assert.ok(full.read().lines.includes(EN.protan), "the protan line is not shown");
  const zero = await limitsFor({ lum: "undecided", sev: "perfect" }, "CBM1-D0");
  assert.ok(zero.read().lines.includes(EN.protan), "the protan line is not shown at severity 0");
});

// The protan line, deutan found
// Given the lightness step says deutan
// When the result shows, at any severity
// Then the protan line is not shown.
// Clauses:
//  - deutan found: "they look the same"; the note says the axis came from
//    luminance, CBM1-D10 (setup); then CBM1-D0
//  - not shown: the protan item stands in the section and is hidden, and
//    its line is not among those read, at severity 10 and 0
// Cheapest wrong change: no protan item at all; refused by requiring it in
// the section, hidden.
test("when the lightness step says deutan the protan line is hidden, at severity 10 and 0", async () => {
  const full = await limitsFor({}, "CBM1-D10");
  assert.equal(full.query("#outnote").textContent, FROM_LUMINANCE, "setup: the axis was decided on luminance");
  const s10 = full.read();
  assert.ok(s10.item("protan"), "the section has no protan item");
  assert.equal(s10.shown(s10.item("protan")), false, "the protan line is shown");
  assert.ok(!s10.lines.includes(EN.protan));
  const s0 = (await limitsFor({ sev: "perfect" }, "CBM1-D0")).read();
  assert.ok(s0.item("protan"), "the section has no protan item");
  assert.equal(s0.shown(s0.item("protan")), false, "the protan line is shown at severity 0");
  assert.ok(!s0.lines.includes(EN.protan));
});

// No difference missed
// Given the result "No difference missed" (severity 0)
// When it shows
// Then the section is there without the confusion and the not-poorer
// lines; above 0 both are shown.
// Clauses:
//  - severity 0: every trial right at the corner, CBM1-D0 (setup)
//  - the section is there: its title shown and the other lines shown, in
//    order (not a diagnosis, two screens, one number), each with nothing
//    around it hidden, so a section hidden whole at 0 is refused
//  - without the two lines: neither is read
//  - above 0: at CBM1-D10 both lines are read
// Cheapest wrong change: hiding the whole section, or its list, at 0, or
// hiding the two lines at every severity; all refused.
test("at severity 0 the section shows without the confusion and not-poorer lines, which show above 0", async () => {
  const s0 = (await limitsFor({ sev: "perfect" }, "CBM1-D0")).read();
  assert.equal(s0.title, EN.title);
  assert.ok(!s0.lines.includes(EN.confusion), "the confusion line is shown at severity 0");
  assert.ok(!s0.lines.includes(EN.notpoorer), "the not-poorer line is shown at severity 0");
  assert.deepEqual(s0.lines, [EN.notdiag, EN.screens, EN.onenumber]);
  const s10 = (await limitsFor({}, "CBM1-D10")).read();
  assert.ok(s10.lines.includes(EN.confusion), "the confusion line is hidden above 0");
  assert.ok(s10.lines.includes(EN.notpoorer), "the not-poorer line is hidden above 0");
});

// Language switch
// Given the result shown in English
// When I switch the page to French
// Then the section's title and lines are in French.
// Clauses:
//  - shown in English: CBM1-D10, the title read in English first
//  - switch: the page's own language picker is changed to fr
//  - in French: the title and the five lines read exactly the French
//    catalogue, in order
// Cheapest wrong change: the lines written once at render in English;
// refused.
test("switching the page to French turns the section's title and lines French", async () => {
  const m = await limitsFor({}, "CBM1-D10");
  assert.equal(m.read().title, EN.title, "setup: the section is shown in English");
  await m.switchTo("fr");
  const s = m.read();
  assert.equal(s.title, FR.title);
  assert.deepEqual(s.lines, [FR.notdiag, FR.confusion, FR.notpoorer, FR.screens, FR.onenumber]);
});
