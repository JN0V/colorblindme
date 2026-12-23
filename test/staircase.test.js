// The severity pass, driven as src/ui/measure.js drives it: one axis, one
// answer per trial.
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { Session } from "../src/core/staircase.js";

// An observer who sees the odd square from `threshold` up, and says so.
function run(threshold) {
  const session = new Session(["deut"]);
  for (let t = session.next(); t; t = session.next()) {
    const seen = t.severity >= threshold;
    session.record(t.axis, seen, seen ? "sure" : "guess", 0);
  }
  return session.result();
}

describe("severity pass", () => {
  test("an observer who detects from 0.6 up is placed within one step of it", () => {
    const result = run(6);

    assert.equal(result.primary.axis, "deut");
    assert.ok(Math.abs(result.primary.detection - 6) <= 1, `detection ${result.primary.detection}`);
  });

  test("the severity given is one step below the one just detected", () => {
    const result = run(6);

    assert.equal(result.primary.sev, result.primary.detection - 1);
  });

  test("the pass ends once the axis has its 8 reversals", () => {
    const result = run(6);

    assert.equal(result.primary.reversals, 8);
    assert.ok(result.totalTrials < 90, `${result.totalTrials} trials`);
  });

  test("an answer for an axis the pass does not run is refused", () => {
    assert.throws(() => new Session(["deut"]).record("trit", true, "sure", 0), RangeError);
  });
});
