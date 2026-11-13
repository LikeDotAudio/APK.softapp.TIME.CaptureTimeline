// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
const test = require('node:test');
const assert = require('node:assert/strict');
const L = require('../js/lane-stats.js');

test('min and max over the 10 s before the end: older, later and words are not counted', () => {
  const pts = [[80, 100], [91, 3], [95, 7], [99.5, 5], [100, 4], [101, -50], [96, 'OFF']];
  assert.deepEqual(L.window(pts, 100), { min: 3, max: 7, n: 4 });
  assert.equal(L.window(pts, 200), null, 'nothing in the last 10 s: none, never a stale figure');
  assert.deepEqual(L.window([[95, 2]], 100, 3), null);
});
