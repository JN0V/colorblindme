// What the measurement does not tell, under the result (measure.html).
// Same stand-in approach as measure-axis-name.test.js and
// measure-no-difference.test.js: no browser, no camera. A small fake page is
// built from the start tags of measure.html, measure.js is imported into it,
// and the measurement is answered by pressing its own buttons until the
// result shows. The section's heading and list items are then read on the
// page, as the person sees them: their text, and whether they are hidden.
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
// sev: "full" answers "I can't tell" every time (severity 10); "none" picks
//   the odd square at the corner of the grid, "it's obvious" (severity 0);
//   a list gives each answer in turn, "odd" or "dunno".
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
      const answer = Array.isArray(sev) ? sev[n] : sev === "full" ? "dunno" : "odd";
      assert.ok(answer, `setup: the answers ran out at trial ${n + 1} before the result`);
      if (answer === "dunno") {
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
  return { $: query, all };
}

// Measures to the given code, and reads the section: its heading and the
// list items it shows (those not hidden), in the page's order.
async function resultWith(options, code) {
  const page = await measured(options);
  const { $ } = page;
  assert.equal($("#s-out").hidden, false, "setup: the measurement reached its result");
  assert.equal($("#code").textContent, code, `setup: the result is ${code}`);
  return { ...page, ...limitsOf(page) };
}
function limitsOf({ all }) {
  const title = all.find(el => el.attrs["data-i18n"] === "limits.title");
  const items = all.filter(el => el.tagName === "LI"
    && /^limits\./.test(el.attrs["data-i18n"] ?? "") && !el.hidden);
  return {
    title,
    keys: items.map(el => el.attrs["data-i18n"]),
    texts: items.map(el => el.textContent),
  };
}

const FIVE = ["limits.notdiag", "limits.confusion", "limits.notpoorer", "limits.screens", "limits.onenumber"];
const SIX = ["limits.notdiag", "limits.confusion", "limits.notpoorer", "limits.screens", "limits.protan", "limits.onenumber"];

// A moderate observer on one axis: sees the odd square down to strength 4,
// misses it below. The staircase (start 10, step 2 then 1) settles its
// reversals between 2 and 4, detection 3, so severity 2: neither 0 nor 10.
const MODERATE = ["odd", "odd", "odd", "odd", "dunno", "odd", "dunno", "dunno",
  "odd", "dunno", "odd", "dunno", "odd"];

// Shown with a result
// Given a finished measurement with the result "Deuteranopia"
// When the result shows
// Then under the buttons a section titled "What this measurement does not
// tell you" lists five lines, the first starting "This is not a diagnosis."
// Clauses:
//  - "Deuteranopia": "they look the same", then "I can't tell"; the code is
//    checked to be CBM1-D10 (setup)
//  - the section shows: its heading is not hidden and reads the English title
//  - five lines: exactly five list items shown, the catalogue's five lines
//    other than the protan one, in catalogue order, each in English
//  - the first starts "This is not a diagnosis."
//  - under the buttons: the static check below
// Cheapest wrong change: a heading with no list; the count refuses it.
test("a Deuteranopia result shows the section titled What this measurement does not tell you, five lines", async () => {
  const r = await resultWith({}, "CBM1-D10");
  assert.ok(r.title, "no heading with the key limits.title on the page");
  assert.equal(r.title.hidden, false, "the section's heading is hidden");
  assert.equal(r.title.textContent, "What this measurement does not tell you");
  assert.deepEqual(r.keys, FIVE);
  assert.ok(r.texts[0].startsWith("This is not a diagnosis."), `the first line reads: ${r.texts[0]}`);
  assert.deepEqual(r.texts, FIVE.map(k => EN[k.slice(7)]));
});

// Shown with a result: where the section stands in measure.html
// Given measure.html
// When its #s-out block is read
// Then after the row holding #show and #again, a heading carries
// data-i18n="limits.title", then a list with the class checks, then the six
// items in catalogue order, the protan one carrying id="limit-protan", all
// before #s-out ends.
// Clauses:
//  - under the buttons: the heading comes after #again's row closes
//  - inside #s-out: everything before the section's </section>
//  - a heading: an h1 to h6 tag carries limits.title
//  - a list of class checks: between the heading and the first item
//  - six keys in catalogue order, each on an <li>
//  - the protan item carries id="limit-protan"
// Cheapest wrong change: the section placed above the buttons; refused.
test("measure.html holds the six limits keys in catalogue order after the buttons, inside #s-out", () => {
  const start = page.indexOf('<section id="s-out"');
  assert.ok(start >= 0, "setup: #s-out found");
  const end = page.indexOf("</section>", start);
  const block = page.slice(start, end);
  const again = block.indexOf('id="again"');
  assert.ok(again >= 0, "setup: #again found in #s-out");
  const rowEnd = block.indexOf("</div>", again);
  const head = /<h[1-6]\b[^>]*data-i18n="limits\.title"[^>]*>/.exec(block);
  assert.ok(head, "no heading with data-i18n=\"limits.title\" inside #s-out");
  assert.ok(head.index > rowEnd, "the heading is not after the row of #show and #again");
  const list = /<[uo]l\b[^>]*class="[^"]*\bchecks\b[^"]*"[^>]*>/.exec(block.slice(head.index));
  assert.ok(list, "no list with the class checks after the heading");
  let at = head.index + list.index;
  for (const key of SIX) {
    const re = new RegExp(`<li\\b[^>]*data-i18n="${key.replace(".", "\\.")}"[^>]*>`, "g");
    re.lastIndex = at;
    const m = re.exec(block);
    assert.ok(m, `${key} is not an item after the previous one inside #s-out`);
    if (key === "limits.protan") assert.match(m[0], /\bid="limit-protan"/, "the protan item lacks id=\"limit-protan\"");
    at = m.index + m[0].length;
  }
});

// In French
// Given the page in French
// When the result shows
// Then the title reads "Ce que cette mesure ne dit pas" and the first line
// starts "Ce n'est pas un diagnostic."
// Clauses:
//  - in French: the browser asks for fr-FR; the result is CBM1-D10 (setup)
//  - the title: the heading shown reads the French title exactly
//  - the first line: the first item shown starts with the French sentence
// Cheapest wrong change: English text hard-coded in the page; refused.
test("on the French page the section reads Ce que cette mesure ne dit pas, first line Ce n'est pas un diagnostic.", async () => {
  const r = await resultWith({ languages: ["fr-FR"] }, "CBM1-D10");
  assert.ok(r.title, "no heading with the key limits.title on the page");
  assert.equal(r.title.hidden, false, "the section's heading is hidden");
  assert.equal(r.title.textContent, "Ce que cette mesure ne dit pas");
  assert.ok(r.texts.length > 0, "no line shown in the section");
  assert.ok(r.texts[0].startsWith("Ce n'est pas un diagnostic."), `the first line reads: ${r.texts[0]}`);
});

// The protan line
// Given a result on the protan axis with a severity above 0
// When the result shows
// Then a sixth line reads "For a protan it underestimates: the protocol
// neutralises luminance cues, which is precisely what protanopia takes
// away.", fifth in the list.
// Clauses:
//  - protan, above 0: the red darker, the green lighter, then either
//    "I can't tell" throughout (CBM1-P10, full) or a moderate observer
//    (CBM1-P2, strictly between 0 and 10), so a line shown only for a
//    full protanopia is refused (setup, code checked each time)
//  - a sixth line: six items shown, in catalogue order
//  - its words: the fifth item reads the sentence exactly
//  - fifth: it is at index 4, between screens and onenumber
// Cheapest wrong change: the line shown only at severity 10; P2 refuses it.
test("a protan result above 0 shows the protan line fifth of six", async () => {
  for (const [options, code] of [[{ lum: "protan" }, "CBM1-P10"], [{ lum: "protan", sev: MODERATE }, "CBM1-P2"]]) {
    const r = await resultWith(options, code);
    assert.equal(r.texts[4], "For a protan it underestimates: the protocol neutralises luminance cues, which is precisely what protanopia takes away.", `${code}: the fifth line`);
    assert.deepEqual(r.keys, SIX, `${code}: the lines shown`);
  }
});

// Not for the others
// Given a result on the deutan axis, or a result at severity 0
// When the result shows
// Then the protan line is not shown.
// Clauses:
//  - deutan: CBM1-D10 (setup); at severity 0: a protan measurement in which
//    every difference is seen, CBM1-P0 (setup), so the axis alone would
//    show it and only the severity hides it
//  - not shown: #limit-protan stands on the page, is the protan item, and is
//    hidden; the items shown are the five others
// Cheapest wrong change: hiding it on the deutan axis only; P0 refuses it.
test("the protan line is hidden for a deutan result and for a protan result at severity 0", async () => {
  for (const [options, code] of [[{}, "CBM1-D10"], [{ lum: "protan", sev: "none" }, "CBM1-P0"]]) {
    const r = await resultWith(options, code);
    const protan = r.$("#limit-protan");
    assert.equal(protan.attrs["data-i18n"], "limits.protan", `${code}: #limit-protan is not the protan item`);
    assert.equal(protan.hidden, true, `${code}: the protan line is shown`);
    assert.deepEqual(r.keys, FIVE, `${code}: the lines shown`);
  }
});

// Shown at severity 0 too
// Given the result "No difference missed"
// When it shows
// Then the section is there with its five lines.
// Clauses:
//  - "No difference missed": every odd square picked, sure; CBM1-D0 (setup)
//  - the section is there: its heading is shown, with the English title
//  - its five lines: the five non-protan items, in order, in English
// Cheapest wrong change: showing it only when something was missed; refused.
test("a result with no difference missed shows the section with its five lines", async () => {
  const r = await resultWith({ sev: "none" }, "CBM1-D0");
  assert.ok(r.title, "no heading with the key limits.title on the page");
  assert.equal(r.title.hidden, false, "the section's heading is hidden");
  assert.equal(r.title.textContent, EN.title);
  assert.deepEqual(r.keys, FIVE);
  assert.deepEqual(r.texts, FIVE.map(k => EN[k.slice(7)]));
});

// Language switch
// Given the result shown in English
// When I switch the page to French
// Then the section's title and lines are in French.
// Clauses:
//  - shown in English: CBM1-D10 on an English page, its heading in English (setup)
//  - switch: the language picker's change to "fr", as the page wires it
//  - title in French: the heading reads the French title
//  - lines in French: the five items shown read the French catalogue's lines
// Cheapest wrong change: texts set once at render, never repainted; refused.
test("switching the result page to French puts the section's title and lines in French", async () => {
  const r = await resultWith({}, "CBM1-D10");
  assert.ok(r.title, "no heading with the key limits.title on the page");
  assert.equal(r.title.textContent, EN.title, "setup: the section is shown in English");
  const picker = r.$("#lang");
  picker.value = "fr";
  for (const fn of picker.listeners.change ?? []) await fn({ type: "change", target: picker, currentTarget: picker });
  await tick();
  const after = limitsOf(r);
  assert.equal(after.title.textContent, FR.title);
  assert.deepEqual(after.texts, FIVE.map(k => FR[k.slice(7)]));
});
