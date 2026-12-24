// The other links of #28 that lost their "https://": the code in the fragment.
import { test } from "node:test";
import assert from "node:assert/strict";

import { decode } from "../src/core/profile.js";

const README = { primary: { axis: "deut", sev: 5 }, secondary: { axis: "prot", sev: 2 } };

test("a scheme-less link with a page and a language gives the fragment's profile", () => {
  assert.deepEqual(decode("jn0v.github.io/colorblindme/view.html?lang=fr#p=CBM1-D5-P2"), README);
});

test("a scheme-less link with a bare code in its fragment gives that profile", () => {
  assert.deepEqual(decode("www.example.org/view.html#CBM1-D5-P2"), README);
});

test("a scheme-less link reads its fragment, never its query", () => {
  assert.deepEqual(decode("example.org/view.html?p=CBM1-T3#p=CBM1-D5-P2."), README);
  assert.equal(decode("localhost:8000/?p=CBM1-D5-P2#lang=fr"), null);
});
