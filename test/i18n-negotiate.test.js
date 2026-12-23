// negotiate(): the forms of ?lang= the issue #3 names, and the browser path kept.
import { describe, test, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { negotiate } from "../src/i18n/i18n.js";

function browser(languages) {
  Object.defineProperty(globalThis, "navigator", {
    value: { language: languages[0], languages },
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

describe("negotiate: forms of ?lang=", () => {
  beforeEach(() => browser(["en-US", "en"]));

  for (const search of ["?lang=fr", "?lang=FR", "?lang=fr-FR", "?lang=fr_FR", "?lang=Fr-ca"]) {
    test(`${search} gives fr in an English browser`, () => {
      assert.equal(negotiate(search), "fr");
    });
  }

  for (const search of ["?lang=de", "?lang=de-DE", "?lang=", ""]) {
    test(`${JSON.stringify(search)} gives en in an English browser`, () => {
      assert.equal(negotiate(search), "en");
    });
  }

  test("?lang=EN-GB gives en in a French browser", () => {
    browser(["fr-FR", "fr"]);
    assert.equal(negotiate("?lang=EN-GB"), "en");
  });

  test("an unknown ?lang= still falls back to the browser", () => {
    browser(["fr-FR", "fr"]);
    assert.equal(negotiate("?lang=de"), "fr");
  });
});
