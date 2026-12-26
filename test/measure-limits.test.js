// What the measurement does not tell, under the result of the measurement
// itself (measure.html). Same stand-in approach as measure-axis-name.test.js
// and measure-no-difference.test.js: no browser, no camera. A small fake page
// is built from the start tags of measure.html, in the page's own order,
// measure.js is imported into it, and the measurement is answered by pressing
// its own buttons until the result shows. The section is then read where the
// person sees it: the page's own heading and list items after the row of
// #show and #again, their text as the page's translation wrote it, and
// whether each item is hidden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const measureURL = new URL("src/ui/measure.js", root);
const page = readFileSync(new URL("measure.html", root), "utf-8");
const catalogue = lang =>
  JSON.parse(readFileSync(new URL(`src/i18n/locales/${lang}.json`, root), "utf-8")).limits;
const EN = catalogue("en");
const FR = catalogue("fr");

const KEYS = ["limits.notdiag", "limits.confusion", "limits.notpoorer",
  "limits.screens", "limits.protan", "limits.onenumber"];
const PROTAN_LINE = "For a protan it underestimates: the protocol neutralises luminance cues, " +
  "which is precisely what protanopia takes away.";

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

// The text of measure.html's #s-out block, from its opening tag to its own
// closing </section> (nested sections counted), and the text around it.
function resultBlock(html) {
  const start = html.search(/<section\b[^>]*\bid="s-out"/);
  assert.ok(start >= 0, "measure.html has no section #s-out");
  const re = /<section\b|<\/section\s*>/g;
  re.lastIndex = start;
  let depth = 0, end = -1, m;
  while ((m = re.exec(html))) {
    if (m[0].startsWith("</")) { depth--; if (depth === 0) { end = m.index + m[0].length; break; } }
    else depth++;
  }
  assert.ok(end > start, "the section #s-out is not closed");
  return { inside: html.slice(start, end), outside: html.slice(0, start) + html.slice(end) };
}

// Opens measure.html in a stand-in browser and measures until the result shows.
// lum: "same" answers "they look the same" (deutan); "protan" answers the red
//   always darker than the grey and the green always lighter (protan).
// sev: "full" answers "I can't tell" every time (severity 10); "none" picks
//   the odd square at the corner of the grid every time (severity 0).
// Returns the page's query function and every element of the page, in order.
async function measured({ languages = ["en"], lum = "same", sev = "full" } = {}) {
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
      } else {
        const red = swatches.find(s => s.style.background === "rgb(255,0,0)");
        const green = swatches.find(s => s.style.background === "rgb(0,148,0)");
        if (red) await press(swatches.find(s => s !== red));   // the grey looks lighter
        else if (green) await press(green);                   // the green looks lighter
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
  return { query, all };
}

// The section once the measurement ends on the given code: the page's own
// elements standing after #again (the last button of the result) and before
// the footer, read in the page's order.
async function limitsFor(options, code) {
  const pg = await measured(options);
  const $ = pg.query;
  assert.equal($("#s-out").hidden, false, "setup: the measurement reached its result");
  assert.equal($("#code").textContent, code, `setup: the result is ${code}`);
  return { ...pg, ...readLimits(pg) };
}

function readLimits({ query: $, all }) {
  const again = all.indexOf($("#again"));
  const footer = all.findIndex(el => el.tagName === "FOOTER");
  const after = all.slice(again + 1, footer);
  const title = after.find(el => el.attrs["data-i18n"] === "limits.title");
  const items = after.filter(el => el.tagName === "LI" && /^limits\./.test(el.attrs["data-i18n"] ?? ""));
  return {
    after, title, items,
    titleText: title?.textContent,
    lines: items.filter(el => !el.hidden).map(el => el.textContent),
  };
}

const fiveOf = cat => [cat.notdiag, cat.confusion, cat.notpoorer, cat.screens, cat.onenumber];

// Shown with a result
// Given a finished measurement with the result "Deuteranopia"
// When the result shows
// Then under the buttons a section titled "What this measurement does not
// tell you" lists five lines, the first starting "This is not a diagnosis."
// Clauses:
//  - result "Deuteranopia": "they look the same", then "I can't tell"; the
//    code is checked to be CBM1-D10 and the verdict to read Deuteranopia (setup)
//  - a section titled ...: a heading of the page, after #again, reads
//    "What this measurement does not tell you"
//  - under the buttons, inside the result: in the text of measure.html, the
//    #s-out block (up to its own </section>) holds limits.title then the six
//    keys, in catalogue order, all after id="again"; no limits.* key stands
//    outside that block (so a block put after </section> in main fails)
//  - lists five lines: the shown items of the list are exactly the five
//    lines of the English catalogue, in its order (protan line hidden)
//  - the first starts "This is not a diagnosis.": checked literally
//  - the list: a ul with the class checks follows the heading, its items
//    the six keys in catalogue order
// Cheapest wrong change: the section added but left hidden, written in
// another order, or put outside #s-out; all are refused.
test("a Deuteranopia result shows what the measurement does not tell, five lines under the buttons", async () => {
  const r = await limitsFor({}, "CBM1-D10");
  assert.match(r.query("#verdict").textContent, /Deuteranopia/, "setup: the result names Deuteranopia");
  assert.equal(r.titleText, "What this measurement does not tell you");
  assert.deepEqual(r.lines, fiveOf(EN));
  assert.ok(r.lines[0].startsWith("This is not a diagnosis."));
  assert.equal(r.title.hidden, false, "the section's title is hidden");
  assert.match(r.title.tagName, /^H[1-6]$/, "the title is not a heading");
  const at = r.after.indexOf(r.title);
  assert.ok(!r.after.slice(0, at).some(el => el.tagName === "SECTION"),
    "the section is not inside the result, right after its buttons");
  const list = r.after.slice(at + 1).find(el => el.tagName === "UL");
  assert.ok(list && list.classList.contains("checks"), "no list with the class checks follows the title");
  assert.equal(list.hidden, false, "the list is hidden");
  assert.ok(r.after.indexOf(list) < r.after.indexOf(r.items[0]), "the lines are not in the list");
  assert.deepEqual(r.items.map(el => el.attrs["data-i18n"]), KEYS);

  const { inside, outside } = resultBlock(page);
  const againAt = inside.search(/\bid="again"/);
  assert.ok(againAt >= 0, "#again is not inside #s-out");
  const keysAfterAgain = [...inside.slice(againAt).matchAll(/data-i18n="(limits\.[\w-]+)"/g)].map(m => m[1]);
  assert.deepEqual(keysAfterAgain, ["limits.title", ...KEYS],
    "the six keys do not stand in catalogue order inside #s-out, after #again");
  const keysBeforeAgain = [...inside.slice(0, againAt).matchAll(/data-i18n="(limits\.[\w-]+)"/g)].map(m => m[1]);
  assert.deepEqual(keysBeforeAgain, [], "limits keys stand before #again in #s-out");
  const keysOutside = [...outside.matchAll(/data-i18n="(limits\.[\w-]+)"/g)].map(m => m[1]);
  assert.deepEqual(keysOutside, [], "limits keys stand outside the #s-out block");
});

// In French
// Given the page in French
// When the result shows
// Then the title reads "Ce que cette mesure ne dit pas" and the first line
// starts "Ce n'est pas un diagnostic."
// Clauses:
//  - the page in French: the browser asks for fr-FR; deutan 1.0, code CBM1-D10 (setup)
//  - the title: the heading reads "Ce que cette mesure ne dit pas"
//  - the first line: starts "Ce n'est pas un diagnostic.", and the five
//    lines are the French catalogue's, in its order
// Cheapest wrong change: the English text written in the page; this refuses it.
test("in French the section reads Ce que cette mesure ne dit pas, first line Ce n'est pas un diagnostic.", async () => {
  const r = await limitsFor({ languages: ["fr-FR"] }, "CBM1-D10");
  assert.equal(r.titleText, "Ce que cette mesure ne dit pas");
  assert.ok((r.lines[0] ?? "").startsWith("Ce n'est pas un diagnostic."),
    `the first line does not start Ce n'est pas un diagnostic.: ${r.lines[0]}`);
  assert.deepEqual(r.lines, fiveOf(FR));
});

// The protan line
// Given a result on the protan axis with a severity above 0
// When the result shows
// Then a sixth line reads "For a protan it underestimates: ...", fifth in the list.
// Clauses:
//  - protan, above 0: red always darker, green always lighter, then "I can't
//    tell"; the code is checked to be CBM1-P10 (setup)
//  - a sixth line: six lines shown
//  - reads ...: the fifth shown line is the sentence, literally
//  - fifth in the list: the other five stand around it in catalogue order;
//    the item carrying it is #limit-protan, not hidden
// Cheapest wrong change: the protan line hidden always, or appended last;
// both are refused.
test("a protan result above 0 shows the protan line, fifth of six", async () => {
  const r = await limitsFor({ lum: "protan" }, "CBM1-P10");
  assert.equal(r.lines.length, 6, `six lines are not shown: ${JSON.stringify(r.lines)}`);
  assert.equal(r.lines[4], PROTAN_LINE);
  assert.deepEqual(r.lines, [EN.notdiag, EN.confusion, EN.notpoorer, EN.screens, PROTAN_LINE, EN.onenumber]);
  const item = r.query("#limit-protan");
  assert.equal(item.hidden, false);
  assert.equal(item.attrs["data-i18n"], "limits.protan");
});

// Not for the others
// Given a result on the deutan axis, or a result at severity 0
// When the result shows
// Then the protan line is not shown.
// Clauses:
//  - deutan: "they look the same", "I can't tell", code CBM1-D10 (setup)
//  - severity 0: on the protan axis itself (red darker, green lighter), every
//    trial answered right at the corner; code CBM1-P0 (setup), so the axis
//    alone cannot be what hides it
//  - not shown: #limit-protan, the page's item of limits.protan, is hidden,
//    and the sentence is not among the shown lines, in both cases
// Cheapest wrong change: hiding it on the deutan axis alone; the protan
// result at 0 refuses it. Hiding it always: the test above refuses it.
test("the protan line is not shown on a deutan result, nor on a result at severity 0", async () => {
  for (const [options, code] of [[{}, "CBM1-D10"], [{ lum: "protan", sev: "none" }, "CBM1-P0"]]) {
    const r = await limitsFor(options, code);
    const item = r.query("#limit-protan");
    assert.equal(item.hidden, true, `the protan line is shown on ${code}`);
    assert.equal(item.attrs["data-i18n"], "limits.protan", "the protan item is not the page's limits.protan");
    assert.ok(!r.lines.includes(PROTAN_LINE), `the protan sentence is shown on ${code}`);
    assert.equal(r.lines.length, 5, `five lines are not shown on ${code}`);
  }
});

// Shown at severity 0 too
// Given the result "No difference missed"
// When it shows
// Then the section is there with its five lines.
// Clauses:
//  - "No difference missed": every trial right at the corner, code CBM1-D0,
//    verdict reading No difference missed (setup)
//  - the section is there: its title reads "What this measurement does not
//    tell you" and is not hidden
//  - its five lines: the shown lines are the five of the catalogue, in order
// Cheapest wrong change: showing the section only with a named deficiency;
// this refuses it.
test("the section shows with its five lines when no difference was missed", async () => {
  const r = await limitsFor({ sev: "none" }, "CBM1-D0");
  assert.match(r.query("#verdict").textContent, /No difference missed/, "setup: the result reads No difference missed");
  assert.equal(r.titleText, "What this measurement does not tell you");
  assert.equal(r.title.hidden, false);
  assert.deepEqual(r.lines, fiveOf(EN));
});

// Language switch
// Given the result shown in English
// When I switch the page to French
// Then the section's title and lines are in French.
// Clauses:
//  - shown in English: deutan 1.0, CBM1-D10; the verdict reads Deuteranopia (setup)
//  - switch to French: the page's own language picker #lang changes to "fr"
//  - title in French: "Ce que cette mesure ne dit pas"
//  - lines in French: the five shown lines are the French catalogue's, in order
// Cheapest wrong change: the section's text set once at load; this refuses it.
test("switching the page to French puts the section's title and lines in French", async () => {
  const r = await limitsFor({}, "CBM1-D10");
  assert.match(r.query("#verdict").textContent, /Deuteranopia/, "setup: the result shows in English");
  const picker = r.query("#lang");
  picker.value = "fr";
  await Promise.all((picker.listeners.change ?? []).map(fn => fn({ target: picker, currentTarget: picker })));
  for (let i = 0; i < 20; i++) await tick();
  assert.match(r.query("#verdict").textContent, /Deutéranopie/, "setup: the page switched to French");
  const fr = readLimits(r);
  assert.equal(fr.titleText, "Ce que cette mesure ne dit pas");
  assert.deepEqual(fr.lines, fiveOf(FR));
});
