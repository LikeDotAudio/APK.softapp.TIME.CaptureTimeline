// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
/* REPEATING READINGS on a lane, proven: the recorder's word decides the badge;
   a press is hazed until the recorder says so, "not honoured" after the timeout. `npm test`. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const RB = require('../js/repeats.js');

const D = 'visa/DMM/34401A/DevttyUSB3';
const L = 'Reading/Get_Math_Stats/minimum';
const said = {
  repeating: [{ device: D, leaf: L, value: '0', count: 12, since: 100 }],
  muted: [{ device: D, leaf: 'Reading/Get_Math_Stats/maximum', since: 50, why: 'repeating ×10', by: 'capture-timeline', value: '0' }],
};

test('a repeating lane says repeating ×N and offers Mute', () => {
  const idx = RB.index(said);
  const b = RB.badge(idx.get(RB.keyOf(D, L)), null, 200);
  assert.equal(b.cls, 'repeating');
  assert.equal(b.text, 'repeating ×12 — mute?');
  assert.equal(b.button, 'Mute');
  assert.equal(b.on, true);
  assert.match(b.title, /12 times in a row/);
});

test('a muted lane says changes only and offers Unmute', () => {
  const b = RB.badge(RB.index(said).get(RB.keyOf(D, 'Reading/Get_Math_Stats/maximum')), null, 200);
  assert.equal(b.text, 'muted · changes only');
  assert.equal(b.button, 'Unmute');
  assert.equal(b.on, false);
  assert.match(b.title, /repeating ×10/);
});

test('a lane the recorder says nothing of has no badge', () => {
  assert.equal(RB.badge(RB.index(said).get(RB.keyOf(D, 'Reading/Read_Next')), null, 200), null);
  assert.equal(RB.badge(undefined, null, 0), null);
  assert.equal(RB.index(null).size, 0);
});

test('a press is hazed until the recorder says so, then forgotten; unproven too long it is not honoured', () => {
  const idx = RB.index(said);
  const key = RB.keyOf(D, L);
  const asked = new Map([[key, { on: true, at: 200 }]]);
  const haze = RB.badge(idx.get(key), asked.get(key), 205);
  assert.equal(haze.cls, 'haze');
  assert.equal(haze.button, null, 'no second press while it is asked');
  assert.equal(RB.settle(asked, idx, 205), true, 'still waiting');
  const late = RB.badge(idx.get(key), asked.get(key), 200 + RB.ASK_TIMEOUT_S + 1);
  assert.equal(late.cls, 'refused');
  assert.equal(late.button, 'Mute');
  // the recorder now says it is muted: proven, forgotten, the muted badge shows
  const now = RB.index({ muted: [{ device: D, leaf: L, since: 206 }] });
  assert.equal(RB.settle(asked, now, 207), false);
  assert.equal(asked.size, 0);
  assert.equal(RB.badge(now.get(key), null, 207).cls, 'muted');
});
