/**
 * The name of a vision on one axis, chosen by that axis's own severity.
 *
 * At full severity (10, shown "1.0") the cone is missing: protanopia,
 * deuteranopia, tritanopia. Below it the cone is shifted: protanomaly,
 * deuteranomaly, tritanomaly. The verdict's "Full dichromacy" already draws
 * the same line at 10; the name must agree with it.
 */
export const FULL = 10;

/** @param {{axis:"prot"|"deut"|"trit", sev:number}} d @returns {string} the catalogue key */
export function axisNameKey(d) {
  return "axis." + d.axis + (d.sev >= FULL ? "_full" : "");
}

/**
 * What a page shows in the place of the name. At severity 0 nothing was
 * missed, and no deficiency is named: the words say what the measurement
 * saw, never that the vision is normal, for this page is not a medical test.
 * Any severity above 0, even 0.1, keeps its axis name.
 * @param {{axis:"prot"|"deut"|"trit", sev:number}} d @returns {string} the catalogue key
 */
export function visionNameKey(d) {
  return d.sev > 0 ? axisNameKey(d) : "result.none";
}
