// What chooses the name of a vision: one axis, its own severity, both
// languages. The pages read the name through axisNameKey; this checks the
// choice and the catalogue it points into, for the three axes at 0.9 and 1.0.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { axisNameKey } from "../src/ui/axis-name.js";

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
