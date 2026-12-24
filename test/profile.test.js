// Vision codes: what a person shares, and what the viewer reads back.
import { describe, test } from "node:test";
import assert from "node:assert/strict";

import { encode, decode, fromHash, toShareURL, viewLink } from "../src/core/profile.js";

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

// The link the result of the measurement offers to copy or share (#34): built
// from the code and the address of the measurement page itself.
describe("the link of a measured vision", () => {
  test("on the live site, the viewer beside the page, the code in its fragment", () => {
    assert.equal(viewLink("CBM1-D10", "https://jn0v.github.io/colorblindme/measure.html"),
      "https://jn0v.github.io/colorblindme/view.html#p=CBM1-D10");
  });

  test("on a local server, the link stays on that server", () => {
    assert.equal(viewLink("CBM1-D5-P2", "http://localhost:8000/measure.html"),
      "http://localhost:8000/view.html#p=CBM1-D5-P2");
    assert.equal(viewLink("CBM1-D5", "http://192.168.1.20:8080/colorblindme/"),
      "http://192.168.1.20:8080/colorblindme/view.html#p=CBM1-D5");
  });

  test("the page's language choice and fragment stay behind", () => {
    assert.equal(viewLink("CBM1-D10", "https://jn0v.github.io/colorblindme/measure.html?lang=fr#x"),
      "https://jn0v.github.io/colorblindme/view.html#p=CBM1-D10");
  });

  test("the link opens on the same vision", () => {
    const link = viewLink("CBM1-D5-P2", "https://jn0v.github.io/colorblindme/measure.html");
    assert.deepEqual(fromHash(new URL(link).hash), decode("CBM1-D5-P2"));
    assert.deepEqual(decode(link), decode("CBM1-D5-P2"));
  });
});

// What lands in the "Vision code" box when someone pastes what they were sent.
// The viewer's Apply button passes the box's text to decode and shows the
// "not recognised" note when it gives null; the profile it shows is the one
// decode returns, written back as its code by encode.
describe("a code pasted into the code box", () => {
  const shown = text => {
    const profile = decode(text);
    return profile === null ? null : encode(profile);
  };
  const README = { primary: { axis: "deut", sev: 5 }, secondary: { axis: "prot", sev: 2 } };

  // Pasted link.
  // Given the viewer open with no code,
  // When the whole link http://localhost:8000/?lang=fr#p=CBM1-D5-P2 is applied,
  // Then the profile shown is CBM1-D5-P2.
  // Clauses: a profile is read at all (shown is not null); it is the one of
  // the fragment, deutan 5 then protan 2 (exact code and exact object), not
  // something read from the host, port or the lang query.
  // Cheapest cheat: returning a fixed profile for any URL; the exact object
  // and the other tests (a link with no code stays null) refuse it.
  test("a pasted link gives the profile in its fragment", () => {
    const link = "http://localhost:8000/?lang=fr#p=CBM1-D5-P2";
    assert.equal(shown(link), "CBM1-D5-P2");
    assert.deepEqual(decode(link), README);
  });

  // Trailing full stop.
  // Given the viewer open with no code,
  // When CBM1-D5-P2. is applied (copied with the end of a sentence),
  // Then the profile shown is CBM1-D5-P2.
  // Clauses: the stop is dropped, not refused; the secondary P2 is kept
  // (exact code, not CBM1-D5).
  test("a trailing full stop is dropped", () => {
    assert.equal(shown("CBM1-D5-P2."), "CBM1-D5-P2");
    assert.deepEqual(decode("CBM1-D5-P2."), README);
  });

  // Long dashes.
  // Given the viewer open with no code,
  // When CBM1–D5–P2 (en dashes, as a word processor writes them) is applied,
  // Then the profile shown is CBM1-D5-P2.
  // Clauses: each long dash separates parts as a hyphen does; both parts read
  // (exact code, secondary included).
  test("long dashes read as hyphens", () => {
    assert.equal(shown("CBM1\u2013D5\u2013P2"), "CBM1-D5-P2");
    assert.deepEqual(decode("CBM1\u2013D5\u2013P2"), README);
  });

  // Still refused (kept as today).
  // Given the viewer open with no code,
  // When CBM2-D5 or hello is applied,
  // Then the page says the code is not recognised: decode gives null.
  // Clauses: an unknown version stays refused; a word that is no code stays
  // refused. Each asserted on its own.
  test("an unknown version or a word is still refused", () => {
    assert.equal(decode("CBM2-D5"), null, "a version we do not know");
    assert.equal(decode("hello"), null, "a word, no code");
  });

  // A link with no code.
  // Given the viewer open with no code,
  // When http://localhost:8000/view.html is pasted and applied,
  // Then the page says the code is not recognised: decode gives null.
  // Clauses: a link with no fragment code gives no profile (null, not a
  // default or a preset).
  test("a link with no code is refused", () => {
    assert.equal(decode("http://localhost:8000/view.html"), null);
  });
});
