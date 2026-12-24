// The caption under the pictures when the slider moves away from the
// measured severity. Same stand-in page as viewer-no-difference.test.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const viewerURL = new URL("../src/ui/viewer.js", import.meta.url);
let instance = 0;

// A stand-in element: whatever the viewer sets on it is kept.
function element(made) {
  let html = "";
  const listeners = {};
  const fire = (type, ev) => (listeners[type] ?? []).forEach(fn => fn(ev));
  const el = {
    style: {}, hidden: false, value: "", checked: false, className: "",
    width: 0, height: 0, files: null, dataset: {},
    get innerHTML() { return html; },
    set innerHTML(v) { html = String(v); },
    get textContent() { return html.replace(/<[^>]*>/g, ""); },
    set textContent(v) { html = String(v); },
    addEventListener(type, fn) { (listeners[type] ??= []).push(fn); },
    removeEventListener() {},
    setAttribute(k, v) { el[k] = v; },
    getAttribute(k) { return el[k] ?? null; },
    append() {}, appendChild() {},
    fire,
    getBoundingClientRect() { return { left: 0, top: 0, width: 100, height: 100 }; },
    getContext() {
      return new Proxy({}, {
        get(t, k) {
          if (k === "getImageData") return () => ({ data: new Uint8ClampedArray(4) });
          return k in t ? t[k] : () => {};
        },
        set(t, k, v) { t[k] = v; return true; },
      });
    },
  };
  made.push(el);
  return el;
}

// What the viewer shows for the code in the link, in the given language.
// shownCode: the code the page is expected to show for it (setup check).
async function opened(code, lang, shownCode = code) {
  const made = [];
  const elements = new Map();
  const $ = sel => { if (!elements.has(sel)) elements.set(sel, element(made)); return elements.get(sel); };
  const loc = {
    protocol: "http:", host: "localhost", origin: "http://localhost",
    pathname: "/view.html", search: `?lang=${lang}`, hash: `#p=${code}`,
    get href() { return this.origin + this.pathname + this.search + this.hash; },
  };
  globalThis.window = globalThis;
  globalThis.location = loc;
  globalThis.history = { replaceState() {} };
  globalThis.addEventListener = () => {};
  globalThis.removeEventListener = () => {};
  globalThis.document = {
    documentElement: { lang: "", dir: "" },
    querySelector: $,
    querySelectorAll: () => [],
    getElementById: id => $("#" + id),
    createElement: () => element(made),
    addEventListener() {},
  };
  globalThis.fetch = async url => {
    const text = readFileSync(new URL(String(url)), "utf-8");
    return { ok: true, json: async () => JSON.parse(text) };
  };
  await import(`${viewerURL.href}?captionslider=${++instance}`);
  for (let i = 0; i < 200 && !$("#who").textContent; i++) {
    await new Promise(r => setTimeout(r, 10));
  }
  assert.match($("#who").textContent, new RegExp(shownCode), `the page does not show ${shownCode} (setup)`);
  const drag = v => { $("#sev").value = String(v); $("#sev").fire("input", { target: { value: String(v) } }); };
  return {
    drag,
    caption: () => $("#capmid").textContent,
    name: /<b>([^<]*)<\/b>/.exec($("#who").innerHTML)?.[1],
    who: $("#who").textContent,
  };
}


// The caption under the pictures names the slider's simulation. "No
// difference missed" are the words of a result measured at 0, not of a
// simulation: a measured deficiency dragged down to 0 keeps its axis name,
// and a result at 0 dragged up is named by the severity it then shows.
for (const [lang, deut] of [["en", "Deuteranomaly"], ["fr", "Deutéranomalie"]]) {
  test(`CBM1-D5 dragged to 0 keeps ${deut} in the caption (${lang})`, async () => {
    const page = await opened("CBM1-D5", lang);
    assert.match(page.caption(), new RegExp(deut), "before the drag");
    page.drag(0);
    assert.match(page.caption(), new RegExp(deut), `after the drag: ${page.caption()}`);
    assert.match(page.name, new RegExp(deut), "the profile's name");
  });

  test(`CBM1-D0 dragged to 0.5 names ${deut} in the caption, 0 again names nothing (${lang})`, async () => {
    const page = await opened("CBM1-D0", lang);
    assert.doesNotMatch(page.caption(), new RegExp(deut), "measured at 0");
    page.drag(5);
    assert.match(page.caption(), new RegExp(deut), `at 0.5: ${page.caption()}`);
    page.drag(0);
    assert.doesNotMatch(page.caption(), new RegExp(deut), `back at 0: ${page.caption()}`);
  });
}
