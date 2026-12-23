// Language of the page: what ?lang= in a shared link asks for, and what the visitor gets.
import { describe, test, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { negotiate } from "../src/i18n/i18n.js";
import { fromHash } from "../src/core/profile.js";

// A browser in English, with nothing remembered: only the link can ask for French.
function englishBrowser() {
  Object.defineProperty(globalThis, "navigator", {
    value: { language: "en-US", languages: ["en-US", "en"] },
    configurable: true, writable: true,
  });
  const store = new Map();
  Object.defineProperty(globalThis, "localStorage", {
    value: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, String(v)); },
    },
    configurable: true, writable: true,
  });
}

describe("language asked for by the link", () => {
  beforeEach(englishBrowser);

  // Region
  // Given a browser in English (navigator.languages en-US, en; nothing stored)
  // When I open view.html?lang=fr-FR#p=CBM1-D5-P2
  // Then the page is in French and still shows the profile CBM1-D5-P2.
  // Clauses:
  //  - browser in English: englishBrowser() setup, so French can only come from the link
  //  - the page is in French: negotiate(search) equals "fr" (not "en", not "fr-FR")
  //  - still shows the profile: the fragment of the same URL decodes to D5-P2
  // Cheapest wrong change: returning "fr-FR" as is; the strict "fr" check refuses it.
  test("a link with ?lang=fr-FR opens in French and keeps the profile", () => {
    const url = new URL("https://example.org/view.html?lang=fr-FR#p=CBM1-D5-P2");

    assert.equal(negotiate(url.search), "fr");
    assert.deepEqual(fromHash(url.hash),
      { primary: { axis: "deut", sev: 5 }, secondary: { axis: "prot", sev: 2 } });
  });

  // Capitals
  // Given a browser in English
  // When I open view.html?lang=FR
  // Then the page is in French.
  // Clauses:
  //  - browser in English: englishBrowser() setup
  //  - in French: negotiate equals "fr" exactly (the code load() knows), not "FR"
  test("a link with ?lang=FR opens in French", () => {
    assert.equal(negotiate(new URL("https://example.org/view.html?lang=FR").search), "fr");
  });

  // Unknown language (kept as today)
  // Given a browser in English
  // When I open view.html?lang=de
  // Then the page is in English.
  // Clauses:
  //  - browser in English: englishBrowser() setup
  //  - in English: negotiate equals "en"
  test("a link with ?lang=de opens in English", () => {
    assert.equal(negotiate(new URL("https://example.org/view.html?lang=de").search), "en");
  });

  // Plain code (kept as today)
  // Given a browser in English
  // When I open view.html?lang=fr
  // Then the page is in French.
  // Clauses:
  //  - browser in English: englishBrowser() setup
  //  - in French: negotiate equals "fr"
  test("a link with ?lang=fr opens in French", () => {
    assert.equal(negotiate(new URL("https://example.org/view.html?lang=fr").search), "fr");
  });
});
