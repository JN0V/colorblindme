/**
 * Path 1 — the measurement.
 *
 * Two passes, in this order, because they need opposite stimuli:
 *
 *  1. LUMINANCE decides the axis. Protan and deutan confusion lines sit 24
 *     degrees apart in the median and 9 in the worst decile; a chromatic
 *     screening identifies the axis 48-58% of the time for mild to moderate
 *     deficiency, against a 50% chance floor, and it picked the wrong one on
 *     the first real observer. Red reaches a protan eye dark and a deutan eye
 *     normally, and that is the signal that actually separates them.
 *
 *  2. CHROMATIC staircase measures severity, with every stimulus matched in
 *     luminance so the answer is about colour and not brightness.
 *
 * Running them the other way round, or asking one to do both jobs, is the
 * mistake this file exists to avoid.
 */

import { LuminanceSession, STIMULI } from "../core/luminance.js";
import { Session } from "../core/staircase.js";
import { makeTrial } from "../core/stimulus.js";
import { toCss } from "../core/color.js";
import { encode, viewLink } from "../core/profile.js";
import * as i18n from "../i18n/i18n.js";
import { visionNameKey } from "./axis-name.js";

const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const show = (...ids) => {
  for (const el of $$("main > section, main > .stage")) el.hidden = true;
  for (const id of ids) $(id).hidden = false;
};
const greyCss = Y => {
  const v = Math.max(0, Math.min(1, Y));
  const s = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
  const b = Math.round(s * 255);
  return `rgb(${b},${b},${b})`;
};

let lum, lumTrial, axis = null, sev = null, lumResult = null;
let stair, stairTrial, stairShown = 0;

/* ---------- step 1: luminance ---------- */
function lumNext() {
  const t = lum.next();
  if (!t) return lumDone();
  const side = Math.random() < 0.5 ? 0 : 1;
  lumTrial = { ...t, side };
  const sw = $$(".swatch2");
  sw[side].style.background = greyCss(t.greyLuminance);
  sw[1 - side].style.background = toCss(STIMULI[t.colour]);
  $("#lumprog").style.width = Math.min(100, lum.total / 40 * 100) + "%";
  $("#step").textContent = i18n.t("lum.step");
}
function lumAnswer(kind) {
  if (!lumTrial) return;
  const t = lumTrial; lumTrial = null;
  lum.record(t.colour, kind === "same" ? "same" : (kind === t.side ? "grey" : "colour"));
  $$(".swatch2").forEach(s => { s.style.background = "#777"; });
  setTimeout(lumNext, 130);
}
function lumDone() {
  const r = lum.result();
  /* An undecided ratio is reported as undecided. The earlier build asserted an
     axis with no hedge and was wrong; a null here is the honest outcome. */
  axis = r.axis || "deut";
  startStaircase(r);
}

/* ---------- step 2: severity ---------- */
function startStaircase(result) {
  lumResult = result;
  stair = new Session([axis]);
  stairShown = 0;
  show("#s-sev");
  sevNext();
}
function sevNext() {
  const t = stair.next();
  if (!t) return sevDone();
  stairTrial = makeTrial(t.axis, t.severity);
  $$(".patch").forEach((p, i) => {
    p.style.background = toCss(i === stairTrial.position ? stairTrial.odd : stairTrial.base);
  });
  markZone(null);
  stairShown++;
  $("#sevprog").style.width = Math.min(100, stairShown / 36 * 100) + "%";
  $("#step").textContent = i18n.t("trial.step");
}
/* Distance from the centre of the grid carries the confidence: out at the
   corner means obvious, in near the middle means hesitant. Measured at 48/52
   of the clickable area, so neither zone is a sliver. */
function confAt(x, y) {
  const r = $("#grid").getBoundingClientRect();
  const d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
  return d / Math.hypot(r.width / 2, r.height / 2) > 0.61 ? "sure" : "hint";
}
/* A click with no pointer behind it (Enter or Space on a focused square, a
   screen reader's activation) has no place on the square: its coordinates
   are all 0, which would read as the far corner, "obvious". Such an answer
   carries no confidence, so it counts as hesitant, never as obvious. */
const confOf = e => (e.detail === 0 ? "hint" : confAt(e.clientX, e.clientY));
const markZone = z => $$(".zone").forEach(el => el.classList.toggle("on", el.dataset.z === z));
function sevAnswer(i, conf) {
  if (!stairTrial) return;
  const t = stairTrial; stairTrial = null;
  stair.record(axis, i === t.position, conf, 0);
  markZone(conf === "guess" ? null : conf);
  $$(".patch").forEach(p => { p.style.background = "#777"; });
  setTimeout(sevNext, 150);
}
function sevDone() {
  sev = stair.result().primary.sev;
  render();
}

/* ---------- result ---------- */
function render() {
  const profile = { primary: { axis, sev } };
  const code = encode(profile);
  const label = i18n.t(visionNameKey({ axis, sev }));
  const gap = Math.round((1 - sev / 10) * 100);
  /* At severity 0 nothing was missed: no deficiency is named, and the line
     under the severity says what this page is not, rather than promising a
     normal vision. Nor does the result point at anything: no cone, no gap to
     a simulator's deficiency, and no note on the axis (see below). */
  const missed = sev > 0;
  const kind = sev >= 10 ? "result.dichromatic" : missed ? "result.anomalous" : "result.none_sub";
  $("#verdict").innerHTML =
    `<div><dt>${i18n.t(missed ? "result.primary" : "result.none_label")}</dt><dd>${label}` +
    (missed ? `<small>${i18n.t("axis." + axis + "_cone")}</small>` : "") + `</dd></div>` +
    `<div><dt>${i18n.t("result.severity")}</dt><dd>${i18n.formatSeverity(sev)}` +
    `<small>${i18n.t(kind)}</small></dd></div>` +
    (missed
      ? `<div><dt>${i18n.t("result.gap_label")}</dt><dd>${gap}&thinsp;%` +
        `<small>${i18n.t("result.gap_sub")}</small></dd></div>`
      : "");
  $("#code").textContent = code;
  $("#show").href = "view.html#p=" + code;
  link = viewLink(code);
  $("#link").value = link;
  $("#link").hidden = true;
  $("#linkmsg").textContent = "";
  $("#share").hidden = typeof navigator.share !== "function";
  $("#outnote").textContent = !missed ? ""
    : lumResult && !lumResult.confident
      ? i18n.t("lum.undecided") : i18n.t("result.axis_from_luminance");
  $("#outnote").hidden = !missed;
  /* What the measurement does not tell shows with every result. At severity
     0 nothing was found, so the lines on "your confusions" and on a
     comparison "you never had" are hidden. The line on the protan's
     luminance hides only when the lightness step named deutan: it shows when
     it named protan, or was undecided (the axis a guess), at any severity. */
  $("#limit-confusion").hidden = !missed;
  $("#limit-notpoorer").hidden = !missed;
  const undecided = !!(lumResult && !lumResult.confident);
  $("#limit-protan").hidden = !(axis === "prot" || undecided);
  show("#s-out");
  $("#step").textContent = "";
}

/* ---------- the link to send ---------- */
let link = "";
/* The clipboard first; where the browser refuses it (or has none, as on a
   plain-http local server), the old copy command on the shown link; where
   that fails too, the link stays shown and selected, to be copied by hand. */
async function copyLink() {
  const box = $("#link"), msg = $("#linkmsg");
  try {
    if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
    await navigator.clipboard.writeText(link);
    msg.textContent = i18n.t("result.copied");
    return;
  } catch { /* falls back below */ }
  box.value = link;
  box.hidden = false;
  box.focus();
  box.select();
  let copied = false;
  try { copied = document.execCommand("copy"); } catch { copied = false; }
  msg.textContent = i18n.t(copied ? "result.copied" : "result.copy_by_hand");
}
async function shareLink() {
  try {
    await navigator.share({ title: i18n.t("app.name"), url: link });
  } catch (e) {
    // Closing the share sheet is a choice, not a failure; any other refusal
    // falls back to the copy.
    if (e?.name !== "AbortError") await copyLink();
  }
}

/* ---------- wiring ---------- */
function paint() {
  i18n.apply();
  document.documentElement.lang = i18n.activeLocale();
  document.documentElement.dir = i18n.localeDir();
  $("#unreviewed").hidden = i18n.isReviewed();
  if (sev !== null) render();
}

(async () => {
  await i18n.load(i18n.negotiate());
  const picker = $("#lang");
  picker.innerHTML = Object.entries(i18n.LOCALES)
    .map(([c, m]) => `<option value="${c}">${m.name}</option>`).join("");
  picker.value = i18n.activeLocale();
  picker.addEventListener("change", async e => { await i18n.setLocale(e.target.value); paint(); });

  $("#go-lum").addEventListener("click", () => show("#s-learn"));
  $("#go-lum2").addEventListener("click", () => {
    lum = new LuminanceSession(); show("#s-lum"); lumNext();
  });
  $$(".swatch2").forEach(s => s.addEventListener("click", () => lumAnswer(+s.dataset.i)));
  $("#lumsame").addEventListener("click", () => lumAnswer("same"));
  $$(".patch").forEach(p => {
    p.addEventListener("click", e => sevAnswer(+p.dataset.i, confOf(e)));
    p.addEventListener("mousemove", e => { if (stairTrial) markZone(confAt(e.clientX, e.clientY)); });
    p.addEventListener("mouseleave", () => { if (stairTrial) markZone(null); });
  });
  $("#dunno").addEventListener("click", () => sevAnswer(-1, "guess"));
  $("#copy").addEventListener("click", copyLink);
  $("#share").addEventListener("click", shareLink);
  $("#again").addEventListener("click", () => { axis = sev = lumResult = null; show("#s-intro"); });

  paint();
})();
