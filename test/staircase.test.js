// The severity pass, driven as src/ui/measure.js drives it: one axis, one
// answer per trial.
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { Session } from "../src/core/staircase.js";
import { CONFIG } from "../src/core/staircase.js";
import { encode } from "../src/core/profile.js";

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

describe("full dichromacy", () => {
  // Sees nothing
  // Given a person who answers "I can't tell" on every trial (measure.js
  //   records that as a miss with confidence "guess"; a threshold of 11 is
  //   above every strength, so every answer is that one),
  // When the severity step ends,
  // Then the severity is 10 and the code is CBM1-D10.
  // Clauses:
  //  - severity exactly 10 (today 9): assert sev === 10
  //  - the code shared, built as render() builds it: assert "CBM1-D10"
  // Cheapest cheat: capping the result at 10 without the pass ending it
  // there still yields 10, which is all this scenario asks; trial count is
  // the next scenario's.
  test("a person who can tell nothing at full strength is given severity 10, code CBM1-D10", () => {
    const result = run(11);

    assert.equal(result.primary.sev, 10);
    assert.equal(encode({ primary: { axis: result.primary.axis, sev: result.primary.sev } }), "CBM1-D10");
  });

  // Ends early
  // Given the same person (every answer "I can't tell"),
  // When they answer,
  // Then the step ends in 46 trials or fewer.
  // Clauses:
  //  - within 46 trials (today 90): assert totalTrials <= 46
  //  - the pass ends because of the misses at full strength, not because
  //    the trial cap was hit: assert totalTrials < CONFIG.MAX_TRIALS
  //  - every trial was shown at full strength (the misses are at 10):
  //    assert every logged entry has sev 10
  // Cheapest cheat: lowering MAX_TRIALS to 46 or less; the pass then
  // stops at the cap, so totalTrials equals MAX_TRIALS and the second
  // assertion fails.
  test("a person who can tell nothing ends the pass in 46 trials or fewer", () => {
    const result = run(11);

    assert.ok(result.totalTrials <= 46, `${result.totalTrials} trials`);
    assert.ok(
      result.totalTrials < CONFIG.MAX_TRIALS,
      `${result.totalTrials} trials, cap ${CONFIG.MAX_TRIALS}: the pass ended on the cap`,
    );
    assert.deepEqual(result.primary.log.map(e => e.sev), result.primary.log.map(() => 10));
  });

  // Sees only the strongest (kept as today)
  // Given a person who sees the odd square at strength 10 and at no lower one,
  // When the step ends,
  // Then the severity is 8 after 10 trials.
  // Clauses: severity exactly 8; exactly 10 trials.
  test("a person who sees only strength 10 is given severity 8 after 10 trials", () => {
    const result = run(10);

    assert.equal(result.primary.sev, 8);
    assert.equal(result.totalTrials, 10);
  });

  // Mild (kept as today)
  // Given a person who sees the odd square from strength 4 up,
  // When the step ends,
  // Then the severity is 2 after 13 trials.
  // Clauses: severity exactly 2; exactly 13 trials.
  test("a person who sees from strength 4 up is given severity 2 after 13 trials", () => {
    const result = run(4);

    assert.equal(result.primary.sev, 2);
    assert.equal(result.totalTrials, 13);
  });
});
