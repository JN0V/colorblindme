// measure.html: the section on what the measurement does not tell stands
// inside #s-out, after the row holding #show and #again, its six keys in the
// catalogue's order, the protan one marked #limit-protan and hidden by default.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);
const page = readFileSync(new URL("measure.html", root), "utf-8");
const en = JSON.parse(readFileSync(new URL("src/i18n/locales/en.json", root), "utf-8"));
const fr = JSON.parse(readFileSync(new URL("src/i18n/locales/fr.json", root), "utf-8"));

const out = /<section id="s-out"[^>]*>([\s\S]*?)<\/section>/.exec(page)?.[1] ?? "";

test("the six limits keys stand in catalogue order inside #s-out, after #again", () => {
  const keys = Object.keys(en.limits).filter(k => k !== "title");
  assert.deepEqual(keys, Object.keys(fr.limits).filter(k => k !== "title"));
  const after = out.slice(out.indexOf('id="again"'));
  assert.ok(out.includes('id="again"'), "#again is inside #s-out");
  assert.match(after, /<h2\b[^>]*data-i18n="limits\.title"/);
  const list = /<ul class="checks">([\s\S]*?)<\/ul>/.exec(after)?.[1] ?? "";
  const found = [...list.matchAll(/<li\b[^>]*data-i18n="limits\.(\w+)"/g)].map(m => m[1]);
  assert.deepEqual(found, keys);
});

test("the protan line is #limit-protan, hidden until a result asks for it", () => {
  assert.match(out, /<li id="limit-protan" data-i18n="limits\.protan" hidden><\/li>/);
});
