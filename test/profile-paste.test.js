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
