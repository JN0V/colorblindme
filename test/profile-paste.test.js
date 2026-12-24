// What decode reads out of pasted text, beyond the acceptance tests of #7.
import { test } from "node:test";
import assert from "node:assert/strict";

import { decode } from "../src/core/profile.js";

const README = { primary: { axis: "deut", sev: 5 }, secondary: { axis: "prot", sev: 2 } };

test("codes accepted before still give the same profile", () => {
  assert.deepEqual(decode("CBM1-D5-P2"), README);
  assert.deepEqual(decode(" d5 p2 "), README);
  assert.deepEqual(decode("cbm1_d5_p2"), README);
  assert.deepEqual(decode("T10"), { primary: { axis: "trit", sev: 10 } });
  assert.deepEqual(decode("CBM1-D5-P0"), { primary: { axis: "deut", sev: 5 } });
});

test("a link keeps its other fragment params, and a full stop after it", () => {
  assert.deepEqual(decode("https://example.org/view.html#x=1&p=CBM1-D5-P2."), README);
  assert.deepEqual(decode("https://example.org/view.html?p=CBM1-T3#CBM1-D5-P2"), README);
  assert.deepEqual(decode("#p=CBM1-D5-P2"), README);
});

test("em dashes and the minus sign read as hyphens", () => {
  assert.deepEqual(decode("CBM1\u2014D5\u2212P2"), README);
});

test("a link whose fragment holds no code is refused, without throwing", () => {
  assert.equal(decode("http://localhost:8000/view.html?p=CBM1-D5"), null);
  assert.equal(decode("http://localhost:8000/#lang=fr"), null);
  assert.equal(decode("http://localhost:8000/#p=%E0"), null);
});

// The viewer's Apply button passes the box's text to decode and shows the
// "not recognised" note when it gives null; the profile it shows is the one
// decode returns, written back as its code by encode.

// No http.
// Given the viewer open with no code,
// When jn0v.github.io/colorblindme/#p=CBM1-D5-P2 is applied (a link that
// lost its https:// on the way),
// Then the profile shown is CBM1-D5-P2.
// Clauses: a profile is read at all (not null); it is the fragment's,
// deutan 5 then protan 2, secondary kept (exact object), not something read
// from the host or the path.
// Cheapest cheat: a fixed profile for any text with a slash; the guard
// below on jn0v.github.io/colorblindme/ (no code, still refused) refuses it.
test("a link without its scheme gives the profile in its fragment", () => {
  assert.deepEqual(decode("jn0v.github.io/colorblindme/#p=CBM1-D5-P2"), README);
});

// With a language.
// Given the viewer open with no code,
// When localhost:8000/?lang=fr#p=CBM1-D5-P2 is applied (no scheme, a port
// and a lang query),
// Then the profile shown is CBM1-D5-P2.
// Clauses: the host with its port and the lang query do not stop the read;
// the profile is the fragment's, deutan 5 then protan 2 (exact object).
test("a link without its scheme, with a port and a language, gives the profile in its fragment", () => {
  assert.deepEqual(decode("localhost:8000/?lang=fr#p=CBM1-D5-P2"), README);
});

// Whole link (kept as today).
// Given the viewer open with no code,
// When https://jn0v.github.io/colorblindme/#p=CBM1-D5-P2 is applied,
// Then the profile shown is CBM1-D5-P2.
// Clauses: the whole link still gives the fragment's profile, secondary
// kept (exact object).
test("the whole link with its scheme still gives the profile in its fragment", () => {
  assert.deepEqual(decode("https://jn0v.github.io/colorblindme/#p=CBM1-D5-P2"), README);
});

// No code in it (kept as today).
// Given the viewer open with no code,
// When jn0v.github.io/colorblindme/ is applied,
// Then the page says the code is not recognised: decode gives null.
// Clauses: a scheme-less link with no fragment gives no profile (null, not
// a default, a preset, or a profile read from the host).
test("a link without its scheme and with no code is still refused", () => {
  assert.equal(decode("jn0v.github.io/colorblindme/"), null);
});

// Still refused (kept as today).
// Given the viewer open with no code,
// When hello or CBM2-D5 is applied,
// Then the page says the code is not recognised: decode gives null.
// Clauses: a word is refused; an unknown version is refused; each asserted
// on its own.
test("a word or an unknown version is still refused after a scheme-less link is read", () => {
  assert.equal(decode("hello"), null, "a word, no code");
  assert.equal(decode("CBM2-D5"), null, "a version we do not know");
});
