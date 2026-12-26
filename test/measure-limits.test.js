// What the measurement does not tell, shown with its result (measure.html).
// Same stand-in approach as measure-axis-name.test.js: no browser, no
// camera. A small fake page is built from the start tags of measure.html,
// measure.js is imported into it, and the measurement is answered by
// pressing its own buttons until the result shows. The section's heading
// and lines are then read where the person sees them: their text, and
// whether they are hidden.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const measureURL = new URL("src/ui/measure.js", root);
const page = readFileSync(new URL("measure.html", root), "utf-8");
const EN = JSON.parse(readFileSync(new URL("src/i18n/locales/en.json", root), "utf-8")).limits;
const FR = JSON.parse(readFileSync(new URL("src/i18n/locales/fr.json", root), "utf-8")).limits;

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

// Opens measure.html in a stand-in browser and measures until the result shows.
// lum: "same" answers "they look the same" (deutan); "protan" answers the red
//   always darker than the grey and the green always lighter (protan).
// sev: "full" answers "I can't tell" every time (severity 10); "perfect"
//   picks the odd square at the corner of the grid every time (severity 0);
//   "dip" picks it five times, then answers "I can't tell" and the odd
//   square in turn, so the staircase settles between strengths 1 and 2
//   (severity 1).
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
      const dunno = sev === "full" || (sev === "dip" && n >= 5 && (n - 5) % 2 === 0);
      if (dunno) {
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

  // Picks a language in the page's own language menu, as a person does.
  async function switchTo(code) {
    const picker = query("#lang");
    for (const fn of picker.listeners.change ?? []) {
      await fn({ type: "change", target: { value: code }, currentTarget: picker });
    }
    await tick();
  }
  return { query, all, switchTo };
}

// Measures, checks the result reached is the given code (setup), and returns
// the page.
async function resultPage(options, code) {
  const p = await measured(options);
  assert.equal(p.query("#s-out").hidden, false, "setup: the measurement reached its result");
  assert.equal(p.query("#code").textContent, code, `setup: the result is ${code}`);
  return p;
}

const shown = el => !el.hidden && el.style.display !== "none";

// The section as the person sees it: its heading's text, the text of each
// of its lines that is not hidden, in page order, and the protan item.
function limitsOf(all) {
  const title = all.find(el => el.attrs["data-i18n"] === "limits.title");
  const items = all.filter(el => el.tagName === "LI" && /^limits\./.test(el.attrs["data-i18n"] ?? ""));
  return {
    title: title && shown(title) ? title.textContent : null,
    lines: items.filter(shown).map(el => el.textContent),
    protan: all.find(el => el.id === "limit-protan"),
  };
}

const FIVE_EN = [EN.notdiag, EN.confusion, EN.notpoorer, EN.screens, EN.onenumber];
const FIVE_FR = [FR.notdiag, FR.confusion, FR.notpoorer, FR.screens, FR.onenumber];
const PROTAN_EN = "For a protan it underestimates: the protocol neutralises luminance cues, which is precisely what protanopia takes away.";

// Shown with a result
// Given a finished measurement with the result "Deuteranopia"
// When the result shows
// Then under the buttons a section titled "What this measurement does not
// tell you" lists five lines, the first starting "This is not a diagnosis."
// Clauses:
//  - result Deuteranopia: "they look the same", then "I can't tell" every
//    time; the code is checked to be CBM1-D10 and the verdict to read
//    Deuteranopia (setup)
//  - a section titled so: the limits.title heading, not hidden, reads
//    exactly "What this measurement does not tell you"
//  - five lines: exactly five list lines are not hidden, the catalogue's
//    five general lines in catalogue order (the protan one absent)
//  - the first starts "This is not a diagnosis.": checked on lines[0]
//  - under the buttons: the static test below reads measure.html
// Cheapest wrong change: the heading alone, or every line shown with the
// protan one; the count and the texts refuse both.
test("a Deuteranopia result shows the section What this measurement does not tell you with five lines", async () => {
  const p = await resultPage({}, "CBM1-D10");
  assert.match(p.query("#verdict").textContent, /Deuteranopia/, "setup: the result is Deuteranopia");
  const { title, lines } = limitsOf(p.all);
  assert.equal(title, "What this measurement does not tell you");
  assert.equal(lines.length, 5, `five lines shown, got: ${JSON.stringify(lines)}`);
  assert.ok(lines[0].startsWith("This is not a diagnosis."), `first line: ${lines[0]}`);
  assert.deepEqual(lines, FIVE_EN);
});

// Shown with a result: where the section stands
// Given measure.html
// When it is read
// Then inside the #s-out block, after the row holding #show and #again, a
// heading carries limits.title, then a list of class checks holds one item
// a key, in catalogue order: notdiag, confusion, notpoorer, screens, protan
// (with id limit-protan), onenumber.
// Clauses:
//  - inside #s-out: only the text from its opening tag to its closing tag
//  - after the buttons: every key stands after id="again"
//  - a heading: the limits.title attribute sits on an h1 to h6 tag
//  - the list: a ul of class checks between the heading and the first item
//  - catalogue order: the keys found, in order, are exactly the seven
//  - the protan item: its li tag carries id="limit-protan"
// Cheapest wrong change: the keys placed elsewhere on the page, or before
// the buttons; both refused.
test("measure.html holds the limits heading and its six lines in catalogue order after the buttons of #s-out", () => {
  const start = page.indexOf('<section id="s-out"');
  assert.ok(start >= 0, "setup: the result section is found");
  const block = page.slice(start, page.indexOf("</section>", start));
  const after = block.slice(block.indexOf('id="again"'));
  assert.ok(block.includes('id="again"'), "setup: the again button is in the result section");
  const keys = [...after.matchAll(/data-i18n="(limits\.[\w]+)"/g)].map(m => m[1]);
  assert.deepEqual(keys, ["limits.title", "limits.notdiag", "limits.confusion", "limits.notpoorer",
    "limits.screens", "limits.protan", "limits.onenumber"]);
  assert.match(after, /<h[1-6]\b[^>]*data-i18n="limits\.title"/);
  const list = after.slice(after.indexOf('data-i18n="limits.title"'), after.indexOf('data-i18n="limits.notdiag"'));
  assert.match(list, /<ul\b[^>]*class="[^"]*\bchecks\b[^"]*"/);
  for (const k of ["notdiag", "confusion", "notpoorer", "screens", "protan", "onenumber"]) {
    assert.match(after, new RegExp(`<li\\b[^>]*data-i18n="limits\\.${k}"`), `limits.${k} is a list item`);
  }
  assert.match(after, /<li\b(?=[^>]*id="limit-protan")[^>]*data-i18n="limits\.protan"/);
});

// In French
// Given the page in French
// When the result shows
// Then the title reads "Ce que cette mesure ne dit pas" and the first line
// starts "Ce n'est pas un diagnostic."
// Clauses:
//  - the page in French: the browser asks for fr-FR; a deutan 1.0 result,
//    code CBM1-D10 (setup)
//  - the title: exactly "Ce que cette mesure ne dit pas", not hidden
//  - the first line: the first shown line starts "Ce n'est pas un
//    diagnostic.", and the five are the French catalogue's
// Cheapest wrong change: English text written into the page; refused.
test("on the French page the section reads Ce que cette mesure ne dit pas, first line Ce n'est pas un diagnostic.", async () => {
  const p = await resultPage({ languages: ["fr-FR"] }, "CBM1-D10");
  const { title, lines } = limitsOf(p.all);
  assert.equal(title, "Ce que cette mesure ne dit pas");
  assert.ok(lines[0]?.startsWith("Ce n'est pas un diagnostic."), `first line: ${lines[0]}`);
  assert.deepEqual(lines, FIVE_FR);
});

// The protan line
// Given a result on the protan axis with a severity above 0
// When the result shows
// Then a sixth line reads "For a protan it underestimates: …", fifth in
// the list.
// Clauses:
//  - protan, above 0, at the bound: the red always darker, the green
//    always lighter, then the odd square five times and "I can't tell"
//    and the odd square in turn; the code is checked to be CBM1-P1,
//    severity 1, the nearest to 0 (setup)
//  - protan, above 0, at full strength: "I can't tell" every time; the
//    code is checked to be CBM1-P10 (setup)
//  - a sixth line: six lines shown, in both runs
//  - reads exactly the protan sentence: lines[4] equals it
//  - fifth in the list: at index 4, the others around it in catalogue order
// Cheapest wrong change: the protan line shown last, or only for full
// protanopia (severity 10); the order and the CBM1-P1 run refuse them.
test("a protan result above 0 shows the protan line fifth of six", async () => {
  const six = [EN.notdiag, EN.confusion, EN.notpoorer, EN.screens, PROTAN_EN, EN.onenumber];
  for (const [sev, code] of [["dip", "CBM1-P1"], ["full", "CBM1-P10"]]) {
    const p = await resultPage({ lum: "protan", sev }, code);
    const { title, lines } = limitsOf(p.all);
    assert.equal(lines.length, 6, `${code}: six lines shown, got: ${JSON.stringify(lines)}`);
    assert.equal(lines[4], PROTAN_EN, `${code}: the fifth line`);
    assert.deepEqual(lines, six, `${code}: the lines in catalogue order`);
    assert.equal(title, "What this measurement does not tell you");
  }
});

// Not for the others
// Given a result on the deutan axis, or a result at severity 0
// When the result shows
// Then the protan line is not shown.
// Clauses:
//  - the deutan axis: CBM1-D10 (setup); the protan item hidden, its text
//    among none of the shown lines, and five lines shown
//  - severity 0: the protan luminance answers, then every trial right at
//    the corner, so the code is CBM1-P0, on the protan axis (setup); the
//    protan item hidden, five lines shown, the section there
// Cheapest wrong change: showing it on the protan axis whatever the
// severity; the CBM1-P0 run refuses it.
test("the protan line is hidden for a deutan result and for a result at severity 0", async () => {
  const deut = await resultPage({}, "CBM1-D10");
  const d = limitsOf(deut.all);
  assert.ok(d.protan, "the protan item is on the page");
  assert.equal(shown(d.protan), false, "the protan line is shown for a deutan result");
  assert.ok(!d.lines.includes(PROTAN_EN));
  assert.deepEqual(d.lines, FIVE_EN);

  const zero = await resultPage({ lum: "protan", sev: "perfect" }, "CBM1-P0");
  const z = limitsOf(zero.all);
  assert.ok(z.protan, "the protan item is on the page");
  assert.equal(shown(z.protan), false, "the protan line is shown at severity 0");
  assert.ok(!z.lines.includes(PROTAN_EN));
  assert.deepEqual(z.lines, FIVE_EN);
});

// Shown at severity 0 too
// Given the result "No difference missed"
// When it shows
// Then the section is there with its five lines.
// Clauses:
//  - No difference missed: "they look the same", then every trial right at
//    the corner; the code is CBM1-D0 and the verdict reads No difference
//    missed (setup)
//  - the section there: its heading shown with its English title
//  - five lines: exactly the five general lines, in catalogue order
// Cheapest wrong change: the section shown only when something was missed,
// as the note under the severity is; refused.
test("the result No difference missed shows the section with its five lines", async () => {
  const p = await resultPage({ sev: "perfect" }, "CBM1-D0");
  assert.match(p.query("#verdict").textContent, /No difference missed/, "setup: the result is No difference missed");
  const { title, lines } = limitsOf(p.all);
  assert.equal(title, "What this measurement does not tell you");
  assert.deepEqual(lines, FIVE_EN);
});

// Language switch
// Given the result shown in English
// When I switch the page to French
// Then the section's title and lines are in French.
// Clauses:
//  - shown in English: CBM1-D10, the title read in English first (setup)
//  - switch to French: the page's own language menu set to fr
//  - title in French: exactly "Ce que cette mesure ne dit pas"
//  - lines in French: the five shown lines are the French catalogue's, in
//    order, the protan one still hidden
// Cheapest wrong change: lines written once by render in English; refused.
test("switching the result page to French puts the section's title and lines in French", async () => {
  const p = await resultPage({}, "CBM1-D10");
  assert.equal(limitsOf(p.all).title, "What this measurement does not tell you", "setup: the section is shown in English");
  await p.switchTo("fr");
  const { title, lines } = limitsOf(p.all);
  assert.equal(title, "Ce que cette mesure ne dit pas");
  assert.deepEqual(lines, FIVE_FR);
});
