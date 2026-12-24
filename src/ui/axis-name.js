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
