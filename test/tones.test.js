// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
const test = require('node:test');
const assert = require('node:assert/strict');
const T = require('../js/tones.js');

const KEYS = ['visa/DMM/34401A/DevttyUSB0', 'visa/DMM/34401A/DevttyUSB1', 'visa/DMM/34401A/DevttyUSB2', 'visa/DMM/34401A/DevttyUSB10',
  'visa/Power/66104A/Dev730-4', 'visa/Power/66104A/Dev730-5', 'visa/Power/66101A/Dev730-0'];
const hueOf = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  if (!d) return 0;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
};

test('like things are like colours: one hue per family, a shade per unit', () => {
  const t = T.tones(KEYS);
  const dmm = KEYS.slice(0, 4).map((k) => hueOf(t.get(k).tone));
  assert.ok(Math.max(...dmm) - Math.min(...dmm) < 4, `the DMMs share a hue: ${dmm}`);
  assert.notEqual(t.get(KEYS[0]).tone, t.get(KEYS[1]).tone, 'but each its own shade');
  const power = hueOf(t.get('visa/Power/66104A/Dev730-4').tone);
  assert.ok(Math.abs(power - dmm[0]) > 40, 'another family, another hue');
  const near = Math.abs(hueOf(t.get('visa/Power/66101A/Dev730-0').tone) - power);
  assert.ok(near > 2 && near < 20, `another model of the family: near its hue (${near}°)`);
});

test('the background counts the units of a model in the resistor code, in natural order', () => {
  const t = T.tones(KEYS);
  assert.deepEqual(KEYS.slice(0, 4).map((k) => t.get(k).bandName), ['brown', 'red', 'orange', 'yellow'], 'four of something; ttyUSB10 after ttyUSB2');
  assert.deepEqual(['visa/Power/66104A/Dev730-4', 'visa/Power/66104A/Dev730-5'].map((k) => t.get(k).bandName), ['brown', 'red'], 'two scopes, two supplies alike');
  assert.equal(T.tones(Array.from({ length: 11 }, (_, i) => `visa/X/Y/Dev${i}`)).get('visa/X/Y/Dev9').bandName, 'black', 'the tenth is black');
});
