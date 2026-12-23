// Names of the answer squares of the measurement, as a screen reader announces them.
// The tests have no page: they read measure.html and the two catalogues, the way
// apply() in src/i18n/i18n.js turns data-i18n-attr="aria-label:key" into a name.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const page = readFileSync(new URL("measure.html", root), "utf-8");
const catalogue = (code) =>
  JSON.parse(readFileSync(new URL(`src/i18n/locales/${code}.json`, root), "utf-8"));
const en = catalogue("en");
const fr = catalogue("fr");

// The value of a dotted key in a catalogue, or undefined.
function lookup(cat, key) {
  return key.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), cat);
}

// The name each button of the given class gets in the given catalogue, in page order:
// an aria-label key given by data-i18n-attr, resolved in the catalogue.
function names(cls, cat) {
  const tags = [...page.matchAll(/<button\b[^>]*>/g)].map(m => m[0])
    .filter(tag => (/\bclass="([^"]*)"/.exec(tag)?.[1] ?? "").split(/\s+/).includes(cls));
  return tags.map(tag => {
    const attr = /\bdata-i18n-attr="([^"]*)"/.exec(tag)?.[1] ?? "";
    const pair = attr.split(";").map(p => p.split(":").map(s => s.trim()))
      .find(([a]) => a === "aria-label");
    const value = pair ? lookup(cat, pair[1]) : undefined;
    return typeof value === "string" ? value.trim() : "";
  });
}

describe("names of the measurement squares", () => {
  // Four squares
  // Given the severity step in English
  // When a screen reader reaches the four squares
  // Then each is announced with a different name.
  // Clauses:
  //  - severity step: the four .patch buttons of measure.html
  //  - in English: the names come from en.json
  //  - each is announced: every one of the four has a non-empty name
  //  - a different name: four distinct names
  // Cheapest wrong change: one key shared by all four; the distinct count refuses it.
  test("the four squares of the severity step have four different English names", () => {
    const n = names("patch", en);
    assert.equal(n.length, 4);
    assert.ok(n.every(s => s.length > 0), `a square has no name: ${JSON.stringify(n)}`);
    assert.equal(new Set(n).size, 4, `names repeat: ${JSON.stringify(n)}`);
  });

  // Two squares
  // Given the lightness step in English
  // When a screen reader reaches the two squares
  // Then each is announced with a different name.
  // Clauses:
  //  - lightness step: the two .swatch2 buttons of measure.html
  //  - in English: names from en.json
  //  - each is announced: both non-empty
  //  - different: two distinct names
  // Cheapest wrong change: naming only one square; the non-empty check refuses it.
  test("the two squares of the lightness step have two different English names", () => {
    const n = names("swatch2", en);
    assert.equal(n.length, 2);
    assert.ok(n.every(s => s.length > 0), `a square has no name: ${JSON.stringify(n)}`);
    assert.equal(new Set(n).size, 2, `names repeat: ${JSON.stringify(n)}`);
  });

  // French
  // Given the language set to Français
  // When the same squares are reached
  // Then their names are in French.
  // Clauses:
  //  - Français: the names come from fr.json
  //  - the same squares: the four .patch and two .swatch2 buttons
  //  - their names: each non-empty, and distinct within its step
  //  - in French: each differs from its English name (not the English left untranslated)
  // Cheapest wrong change: copying the English strings into fr.json; the inequality refuses it.
  test("the squares of both steps have French names", () => {
    for (const cls of ["patch", "swatch2"]) {
      const f = names(cls, fr);
      const e = names(cls, en);
      assert.equal(f.length, cls === "patch" ? 4 : 2);
      assert.ok(f.every(s => s.length > 0), `${cls}: a square has no French name: ${JSON.stringify(f)}`);
      assert.equal(new Set(f).size, f.length, `${cls}: French names repeat: ${JSON.stringify(f)}`);
      f.forEach((s, i) =>
        assert.notEqual(s, e[i], `${cls} ${i}: the French name is the English one`));
    }
  });
});
