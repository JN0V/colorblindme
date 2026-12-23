// Vision codes: what a person shares, and what the viewer reads back.
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { encode, decode, fromHash, toShareURL } from "../src/core/profile.js";

describe("vision codes", () => {
  test("a profile becomes the code of the README, and back", () => {
    const profile = { primary: { axis: "deut", sev: 5 }, secondary: { axis: "prot", sev: 2 } };

    assert.equal(encode(profile), "CBM1-D5-P2");
    assert.deepEqual(decode("CBM1-D5-P2"), profile);
  });

  test("a code typed by hand is read: lower case, spaces, no version", () => {
    assert.deepEqual(decode(" d5 p2 "), decode("CBM1-D5-P2"));
  });

  test("a code that cannot be used gives null", () => {
    assert.equal(decode("CBM2-D5"), null, "a version we do not know");
    assert.equal(decode("CBM1-D11"), null, "severity above 10");
    assert.equal(decode("CBM1-D5-D2"), null, "the same axis twice");
    assert.equal(decode("hello"), null);
  });

  test("the code rides in the URL fragment, never in the query", () => {
    const url = toShareURL({ primary: { axis: "deut", sev: 5 } }, "https://example.org/view.html?lang=fr");

    assert.equal(url, "https://example.org/view.html?lang=fr#p=CBM1-D5");
    assert.deepEqual(fromHash(new URL(url).hash), { primary: { axis: "deut", sev: 5 } });
  });
});
