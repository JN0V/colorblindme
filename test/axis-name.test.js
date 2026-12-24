// What chooses the name of a vision: one axis, its own severity, both
// languages. The pages read the name through axisNameKey; this checks the
// choice and the catalogue it points into, for the three axes at 0.9 and 1.0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { axisNameKey, visionNameKey } from "../src/ui/axis-name.js";

const catalogue = lang =>
  JSON.parse(readFileSync(new URL(`../src/i18n/locales/${lang}.json`, import.meta.url), "utf-8"));
const nameIn = (cat, key) => key.split(".").reduce((o, k) => o?.[k], cat);

const NAMES = {
  en: {
    prot: ["Protanomaly", "Protanopia"],
    deut: ["Deuteranomaly", "Deuteranopia"],
    trit: ["Tritanomaly", "Tritanopia"],
  },
  fr: {
    prot: ["Protanomalie", "Protanopie"],
    deut: ["Deutéranomalie", "Deutéranopie"],
    trit: ["Tritanomalie", "Tritanopie"],
  },
};

test("each axis at 0.9 is named by its anomaly, at 1.0 by its -opia, in English and French", () => {
  for (const [lang, axes] of Object.entries(NAMES)) {
    const cat = catalogue(lang);
    for (const [axis, [partial, full]] of Object.entries(axes)) {
      assert.equal(nameIn(cat, axisNameKey({ axis, sev: 9 })), partial, `${lang} ${axis} 0.9`);
      assert.equal(nameIn(cat, axisNameKey({ axis, sev: 10 })), full, `${lang} ${axis} 1.0`);
    }
  }
});

test("every severity below 1.0 keeps the partial name", () => {
  for (let sev = 0; sev < 10; sev++) assert.equal(axisNameKey({ axis: "deut", sev }), "axis.deut");
});

test("at severity 0 no deficiency is named, from 0.1 the axis name stays", () => {
  for (const axis of ["prot", "deut", "trit"]) {
    assert.equal(visionNameKey({ axis, sev: 0 }), "result.none", `${axis} 0`);
    assert.equal(visionNameKey({ axis, sev: 1 }), "axis." + axis, `${axis} 0.1`);
    assert.equal(visionNameKey({ axis, sev: 10 }), "axis." + axis + "_full", `${axis} 1.0`);
  }
  assert.equal(nameIn(catalogue("en"), "result.none"), "No difference missed");
  assert.equal(nameIn(catalogue("fr"), "result.none"), "Aucune différence manquée");
});

// No promise: the words a result at 0 shows never say the vision is normal,
// nor that the person is not colour blind; this page is not a medical test.
test("the words of a result at 0 promise no normal vision", () => {
  const PROMISE = /normal|not colou?r.?blind|colou?r.?blind|daltonien|sans d[ée]ficience|no deficiency/i;
  for (const lang of ["en", "fr"]) {
    const cat = catalogue(lang);
    for (const key of ["result.none", "result.none_label", "result.none_sub"]) {
      const text = nameIn(cat, key);
      assert.ok(text, `${lang} ${key} exists`);
      assert.doesNotMatch(text, PROMISE, `${lang} ${key}`);
    }
    assert.match(nameIn(cat, "result.none_sub"), lang === "en" ? /not a medical test/ : /pas un test médical/);
  }
});
