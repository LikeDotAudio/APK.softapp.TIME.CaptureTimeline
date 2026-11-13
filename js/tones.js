// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
/*
 * TONES — a track's colour says WHAT it is, its shade WHICH one, its background
 * its place in the resistor code (owner 2026-11-12: "the like things should be
 * similar colours … and similar shades … but their backgrounds should increment
 * with the resistor code").
 *
 *   hue        one per FAMILY on the bench (DMM, Power, Generator …), a model of
 *              that family shifted a little from it
 *   shade      the units of one model, light to lighter in their own order
 *   band       the unit's place among its model's units in the resistor colour
 *              code, counted from 1 ("4 of something are brown, red, orange and
 *              yellow" — same for scopes): 1 brown, 2 red, 3 orange, 4 yellow,
 *              5 green, 6 blue, 7 violet, 8 grey, 9 white, 10 black (then round)
 *
 * The recorder's unit key is `visa/<Family>/<Model>/<Dev…>`; anything else is a
 * family of its own. Pure; a plain script (window.Tones) and a CommonJS module.
 */
(function (root) {
  'use strict';

  const RESISTOR = [
    ['black', '#000000'], ['brown', '#8b4513'], ['red', '#d32f2f'], ['orange', '#f57c00'], ['yellow', '#fbc02d'],
    ['green', '#388e3c'], ['blue', '#1976d2'], ['violet', '#7b1fa2'], ['grey', '#808080'], ['white', '#ffffff'],
  ];
  // well apart, none of them the haze grey or the dead red
  const FAMILY_HUES = [30, 150, 205, 280, 50, 340, 180, 100, 240, 15];

  function partsOf(key) {
    const seg = String(key || '').split('/');
    return seg.length >= 4 ? { family: seg[1], model: seg[2] } : { family: String(key || ''), model: String(key || '') };
  }

  function hex(h, s, l) {
    s /= 100; l /= 100;
    const k = (n) => (n + h / 30) % 12;
    const a = s * Math.min(l, 1 - l);
    const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))).toString(16).padStart(2, '0');
    return `#${f(0)}${f(8)}${f(4)}`;
  }

  /**
   * keys → Map(key → { tone '#rrggbb', band '#rrggbb', bandName, place }).
   * Families take hues in name order, a model's units their shades and bands in
   * key order (natural: ttyUSB2 before ttyUSB10).
   */
  function tones(keys) {
    const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true });
    const list = [...new Set(keys || [])].sort(natural);
    const families = [...new Set(list.map((k) => partsOf(k).family))].sort(natural);
    const out = new Map();
    for (const [fi, family] of families.entries()) {
      const inFamily = list.filter((k) => partsOf(k).family === family);
      const models = [...new Set(inFamily.map((k) => partsOf(k).model))].sort(natural);
      for (const [mi, model] of models.entries()) {
        const units = inFamily.filter((k) => partsOf(k).model === model);
        // a model's hue: the family's, nudged ±8° per model so siblings stay one colour
        const hue = (FAMILY_HUES[fi % FAMILY_HUES.length] + (mi % 2 ? 1 : -1) * Math.ceil(mi / 2) * 8 + 360) % 360;
        units.forEach((k, ui) => {
          const light = units.length > 1 ? 52 + (ui / (units.length - 1)) * 22 : 60;
          const [bandName, band] = RESISTOR[(ui + 1) % RESISTOR.length];
          out.set(k, { tone: hex(hue, 70, light), band, bandName, place: ui });
        });
      }
    }
    return out;
  }

  const T = { RESISTOR, tones, partsOf, hex };
  if (typeof module !== 'undefined' && module.exports) module.exports = T;
  else root.Tones = T;
})(typeof window !== 'undefined' ? window : this);
