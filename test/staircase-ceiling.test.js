// The ceiling rule in the interleaved pass: an axis missed at full strength
// CONFIG.CEILING_MISSES times running ends there, at severity 10.
import { test } from "node:test";
import assert from "node:assert/strict";

import { Session, CONFIG } from "../src/core/staircase.js";

// Seeded so the interleaving is the same every run.
function rng(seed) {
  return () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
}

test("in a three-axis pass, a deutan who sees nothing on deut is given deut 10", () => {
  const thresholds = { prot: 8, deut: 11, trit: 3 };
  const session = new Session(undefined, rng(7));
  for (let t = session.next(); t; t = session.next()) {
    const seen = t.severity >= thresholds[t.axis];
    session.record(t.axis, seen, seen ? "sure" : "guess", 0);
  }
  const result = session.result();

  assert.equal(result.primary.axis, "deut");
  assert.equal(result.primary.sev, 10);
  assert.equal(result.primary.trials, CONFIG.CEILING_MISSES);
  assert.ok(result.totalTrials < CONFIG.MAX_TRIALS, `${result.totalTrials} trials`);
});

test("a detection at full strength resets the run of misses there", () => {
  const session = new Session(["deut"]);
  const answers = [false, false, false, true];
  for (const seen of answers) session.record("deut", seen, seen ? "sure" : "guess", 0);

  assert.notEqual(session.next(), null);
  assert.ok(session.result().primary.sev < 10);
});
