// What the measurement does not tell, shown with its result (measure.html).
// Same stand-in approach as measure-axis-name.test.js and
// measure-no-difference.test.js: no browser, no camera. A small fake page is
// built from the start tags of measure.html, measure.js is imported into it,
// and the measurement is answered by pressing its own buttons until the
// result shows. The section is read where the person sees it: the elements
// that stand inside #s-out after the row holding #show and #again. An
// element counts as shown only when neither it nor any element enclosing
// it in measure.html is hidden, so a heading or a line left in a hidden
// wrapper is not seen.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const measureURL = new URL("src/ui/measure.js", root);
const page = readFileSync(new URL("measure.html", root), "utf-8");

const realSetTimeout = globalThis.setTimeout;
const realRandom = Math.random;
const tick = (ms = 2) => new Promise(r => realSetTimeout(r, ms));
let instance = 0;

const EN = {
  title: "What this measurement does not tell you",
  notdiag: "This is not a diagnosis.",
  protan: "For a protan it underestimates: the protocol neutralises luminance cues, which is precisely what protanopia takes away.",
};
const FR = {
  title: "Ce que cette mesure ne dit pas",
  notdiag: "Ce n'est pas un diagnostic.",
};

// The page's element tree, from its tags: for each start tag (the stand-in
// page makes one element per start tag, in this order) the index of the
// element enclosing it, and the indices [start, end) of #s-out and of the
// elements inside it.
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "param", "source", "track", "wbr"]);
function pageTree() {
  const parents = [];
  const stack = [];
  let start = -1, end = -1;
  for (const m of page.matchAll(/<(\/)?([a-zA-Z][\w-]*)\b([^>]*)>/g)) {
    const tag = m[2].toLowerCase();
    if (m[1]) {
      const at = stack.map(s => s.tag).lastIndexOf(tag);
      if (at >= 0) {
        for (const closed of stack.splice(at)) if (closed.index === start) end = parents.length;
      }
      continue;
    }
    const index = parents.length;
    parents.push(stack.length ? stack[stack.length - 1].index : -1);
    if (start < 0 && tag === "section" && /\bid="s-out"/.test(m[3])) start = index;
    if (!VOID.has(tag) && !/\/\s*$/.test(m[3])) stack.push({ tag, index });
  }
  if (start < 0 || end < 0) throw new Error("setup: the #s-out section is found in measure.html");
  return { start, end, parents };
}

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

// Opens measure.html in a stand-in browser and measures until the result shows.
// lum: "same" answers "they look the same" (deutan); "protan" answers the red
//   always darker than the grey and the green always lighter (protan).
// sev: "full" answers "I can't tell" every time (severity 10); "perfect"
//   picks the odd square at the corner of the grid every time (severity 0).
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
  const pageElements = all.slice();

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

  // Switches the page's language as the picker does.
  async function switchTo(code) {
    const picker = query("#lang");
    picker.value = code;
    const ev = { type: "change", target: picker, currentTarget: picker };
    await Promise.allSettled((picker.listeners.change ?? []).map(fn => fn.call(picker, ev)));
    for (let i = 0; i < 20; i++) await tick();
  }

  return { query, pageElements, switchTo };
}

// The section under the buttons, as shown: its heading's text and the
// texts of its list items, in the page's order, each only when neither it
// nor any element enclosing it is hidden. Read among the elements of
// #s-out that come after #again.
function limitsOf({ query: $, pageElements }) {
  const { start, end, parents } = pageTree();
  const shown = i => {
    for (let j = i; j >= 0; j = parents[j]) {
      const el = pageElements[j];
      if (el.hidden || el.style?.display === "none") return false;
    }
    return true;
  };
  const again = pageElements.indexOf($("#again"));
  assert.ok(again > start && again < end, "setup: #again stands inside #s-out");
  const after = [];
  for (let i = again + 1; i < end; i++) after.push(i);
  const heading = after.find(i => /^H[1-6]$/.test(pageElements[i].tagName));
  const lines = after
    .filter(i => pageElements[i].tagName === "LI" && shown(i))
    .map(i => pageElements[i].textContent);
  return {
    title: heading !== undefined && shown(heading) ? pageElements[heading].textContent : undefined,
    lines,
  };
}

async function resultOf(options, code) {
  const page = await measured(options);
  assert.equal(page.query("#s-out").hidden, false, "setup: the measurement reached its result");
  assert.equal(page.query("#code").textContent, code, `setup: the result is ${code}`);
  return page;
}

// Shown with a result
// Given a finished measurement with the result "Deuteranopia"
// When the result shows
// Then under the buttons a section titled "What this measurement does not
// tell you" lists five lines, the first starting "This is not a diagnosis."
// Clauses:
//  - result Deuteranopia: "they look the same", then "I can't tell"; the
//    code shown is checked to be CBM1-D10 (setup)
//  - under the buttons: the heading and lines are read only among the
//    elements of #s-out after #again
//  - titled: the heading's text equals the title exactly, and neither it
//    nor an element enclosing it is hidden
//  - five lines: exactly five list items shown, none in a hidden wrapper
//  - the first: the first shown item starts with "This is not a diagnosis."
// Cheapest wrong change: the section put elsewhere on the page, in a
// hidden wrapper, or with the protan line shown to a deutan; all refused.
test("a Deuteranopia result shows under its buttons what the measurement does not tell, five lines", async () => {
  const limits = limitsOf(await resultOf({}, "CBM1-D10"));
  assert.equal(limits.title, EN.title);
  assert.equal(limits.lines.length, 5, `five lines shown, got: ${JSON.stringify(limits.lines)}`);
  assert.ok(limits.lines[0].startsWith(EN.notdiag), `first line: ${limits.lines[0]}`);
});

// In French
// Given the page in French
// When the result shows
// Then the title reads "Ce que cette mesure ne dit pas" and the first line
// starts "Ce n'est pas un diagnostic."
// Clauses:
//  - the page in French: the browser asks for fr-FR; result CBM1-D10 (setup)
//  - the title: the heading after #again equals the French title exactly
//  - the first line: the first shown item starts with the French sentence
// Cheapest wrong change: English text written in the page; refused.
test("on the French page the section reads Ce que cette mesure ne dit pas, Ce n'est pas un diagnostic first", async () => {
  const limits = limitsOf(await resultOf({ languages: ["fr-FR"] }, "CBM1-D10"));
  assert.equal(limits.title, FR.title);
  assert.ok(limits.lines[0]?.startsWith(FR.notdiag), `first line: ${limits.lines[0]}`);
});

// The protan line
// Given a result on the protan axis with a severity above 0
// When the result shows
// Then a sixth line reads "For a protan it underestimates: ...", fifth in
// the list.
// Clauses:
//  - protan, above 0: the red always darker, the green always lighter, then
//    "I can't tell"; the code shown is checked to be CBM1-P10 (setup)
//  - a sixth line: six list items shown, none of them in a hidden wrapper
//  - reads: the fifth shown item equals the protan sentence exactly
//  - fifth: it is at the fifth place, after the four others
// Cheapest wrong change: the protan line kept hidden always, itself or by
// a hidden wrapper, or added at the end; all refused.
test("a protan result above 0 shows a sixth line, the protan one, fifth in the list", async () => {
  const limits = limitsOf(await resultOf({ lum: "protan" }, "CBM1-P10"));
  assert.equal(limits.lines.length, 6, `six lines shown, got: ${JSON.stringify(limits.lines)}`);
  assert.equal(limits.lines[4], EN.protan);
  assert.ok(limits.lines[0].startsWith(EN.notdiag), `first line: ${limits.lines[0]}`);
});

// Not for the others
// Given a result on the deutan axis, or a result at severity 0
// When the result shows
// Then the protan line is not shown.
// Clauses:
//  - deutan: CBM1-D10 (setup); no shown line is the protan one
//  - severity 0: a protan luminance then every square found at once,
//    CBM1-P0 (setup), so the axis alone would call for the line; no shown
//    line is the protan one
//  - the section itself is there in both (its title, not in a hidden
//    wrapper), so a missing section does not pass for a hidden line
// Cheapest wrong change: hiding the line on the axis alone; the protan
// result at 0 refuses it. Hiding it always: the protan line test refuses it.
test("the protan line is not shown for a deutan result nor for a protan result at severity 0", async () => {
  const deutan = limitsOf(await resultOf({}, "CBM1-D10"));
  assert.equal(deutan.title, EN.title);
  assert.ok(!deutan.lines.includes(EN.protan), "the protan line is shown for a deutan");
  const zero = limitsOf(await resultOf({ lum: "protan", sev: "perfect" }, "CBM1-P0"));
  assert.equal(zero.title, EN.title);
  assert.ok(!zero.lines.includes(EN.protan), "the protan line is shown at severity 0");
});

// Shown at severity 0 too
// Given the result "No difference missed"
// When it shows
// Then the section is there with its five lines.
// Clauses:
//  - No difference missed: every square found at once, CBM1-D0 (setup)
//  - the section is there: its heading after #again reads the title, and
//    neither it nor any element enclosing it is hidden
//  - its five lines: five shown, none in a hidden wrapper, the first
//    "This is not a diagnosis."
// Cheapest wrong change: the section, or a wrapper around it, shown only
// when something was missed, beside the note on the axis; refused.
test("the section shows with its five lines when no difference was missed", async () => {
  const limits = limitsOf(await resultOf({ sev: "perfect" }, "CBM1-D0"));
  assert.equal(limits.title, EN.title);
  assert.equal(limits.lines.length, 5, `five lines shown, got: ${JSON.stringify(limits.lines)}`);
  assert.ok(limits.lines[0].startsWith(EN.notdiag), `first line: ${limits.lines[0]}`);
});

// Language switch
// Given the result shown in English
// When I switch the page to French
// Then the section's title and lines are in French.
// Clauses:
//  - shown in English: CBM1-D10 with the English title (setup check)
//  - switch: the language picker's own change, to fr
//  - title in French: equals the French title exactly
//  - lines in French: the first starts with the French sentence, and no
//    shown line is still the English one
// Cheapest wrong change: the section filled once by render in the first
// language; refused.
test("switching the page to French puts the section's title and lines in French", async () => {
  const page = await resultOf({}, "CBM1-D10");
  assert.equal(limitsOf(page).title, EN.title, "setup: the section shows in English");
  await page.switchTo("fr");
  const limits = limitsOf(page);
  assert.equal(limits.title, FR.title);
  assert.equal(limits.lines.length, 5);
  assert.ok(limits.lines[0].startsWith(FR.notdiag), `first line: ${limits.lines[0]}`);
  assert.ok(limits.lines.every(l => !l.startsWith(EN.notdiag)));
});
