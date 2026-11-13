// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
/* F (FOCUS) and K (KILL), proven: the focus light flashes per answer, never per
   send; a press is hazed until the recorder says it honours it. `npm test`. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const FK = require('../js/focus-kill.js');

test('only an answer flashes the focus light, never a send', () => {
  assert.equal(FK.isAnswer({ leaf: 'Read' }), true);
  assert.equal(FK.isAnswer({ leaf: 'Reading/RoundRobin/VOLT' }), true);
  assert.equal(FK.isAnswer({ leaf: 'Nab' }), true);
  assert.equal(FK.isAnswer({ leaf: 'Reply' }), true);
  assert.equal(FK.isAnswer({ leaf: 'Write' }), false);
  assert.equal(FK.isAnswer({ leaf: 'status' }), false);
  assert.equal(FK.isAnswer(null), false);
});

test('the first look only sets the cursor: what was kept before the focus is not flashed', () => {
  const rows = [{ ts: 1, leaf: 'Read' }, { ts: 2, leaf: 'Read' }];
  assert.deepEqual(FK.answered(rows, null), { flashes: 0, cursor: 2 });
});

test('one flash per answer newer than the cursor; the cursor moves to the newest row', () => {
  const rows = [
    { ts: 2, leaf: 'Read' },            // already counted
    { ts: 3, leaf: 'Write' },           // a send: no flash, but the cursor passes it
    { ts: 3.1, leaf: 'Read' },
    { ts: 3.4, leaf: 'Write' },
    { ts: 3.5, leaf: 'Reading/RoundRobin/VOLT' },
  ];
  assert.deepEqual(FK.answered(rows, 2), { flashes: 2, cursor: 3.5 });
  assert.deepEqual(FK.answered([], 3.5), { flashes: 0, cursor: 3.5 });
});

test('flashes waiting are capped so the light never lags the bench', () => {
  assert.equal(FK.queue(0, 2), 2);
  assert.equal(FK.queue(5, 100), FK.MAX_PENDING_FLASHES);
  assert.equal(FK.queue(-1, 0), 0);
});

test('a press is hazed until the recorder says it honours it', () => {
  assert.equal(FK.stateOf(false, null, 0), 'off');
  assert.equal(FK.stateOf(true, null, 0), 'on');
  assert.equal(FK.stateOf(false, { on: true, at: 10 }, 11), 'asking-on');
  assert.equal(FK.stateOf(true, { on: true, at: 10 }, 11), 'on', 'honoured: proven');
  assert.equal(FK.stateOf(true, { on: false, at: 10 }, 11), 'asking-off');
  assert.equal(FK.stateOf(false, { on: true, at: 10 }, 10 + FK.ASK_TIMEOUT_S + 1), 'refused');
});

test('a press asks for the opposite of what the button shows', () => {
  assert.equal(FK.nextOn('off'), true);
  assert.equal(FK.nextOn('refused'), true);
  assert.equal(FK.nextOn('on'), false);
  assert.equal(FK.nextOn('asking-on'), false);
  assert.equal(FK.nextOn('asking-off'), true);
});

// ------------------------------------------------------------- the track's thickness

test('the sash: a drag scales the track, quarters, 1..10, and near normal snaps back to 1', () => {
  assert.equal(FK.dragScale(1, 46, 138), 4, '46 px dragged 138 px down: 4×');
  assert.equal(FK.dragScale(4, 184, -92), 2);
  assert.equal(FK.dragScale(1, 46, 5), 1, 'a nudge is still normal: no focus');
  assert.equal(FK.dragScale(4, 184, 5000), FK.MAX_SCALE);
  assert.equal(FK.dragScale(4, 184, -5000), 1);
  assert.equal(FK.dragScale(1, 46, 20), 1.5);
});

test('the shown thickness: the hand, then the unproven ask, then the recorder\'s word', () => {
  assert.equal(FK.shownScale(3, { scale: 6, at: 0 }, true, 4, 1), 3);
  assert.equal(FK.shownScale(null, { scale: 6, at: 0 }, true, 4, 1), 6);
  assert.equal(FK.shownScale(null, { scale: 6, at: 0 }, true, 4, 100), 4, 'an old ask: what the recorder honours');
  assert.equal(FK.shownScale(null, null, false, 4, 1), 1);
  assert.equal(FK.shownScale(null, null, true, undefined, 1), FK.MAX_SCALE, 'focused with no scale said: back to back');
});

test('an asked scale is proven by the recorder honouring it, or 1 by the focus let go', () => {
  assert.equal(FK.scaleProven({ scale: 4 }, true, 4), true);
  assert.equal(FK.scaleProven({ scale: 4 }, true, 10), false);
  assert.equal(FK.scaleProven({ scale: 1 }, false, undefined), true);
  assert.equal(FK.scaleProven({ scale: 1 }, true, 4), false);
});

// ------------------------------------------------------------- Ⓡ record-arm

test('Ⓡ: the track arms whole or not; an item toggles itself; all items is the whole track', () => {
  const lanes = ['a', 'b', 'c'];
  assert.deepEqual(FK.armNext(null, null, lanes), []);
  assert.equal(FK.armNext([], null, lanes), null);
  assert.deepEqual(FK.armNext(null, 'b', lanes), ['b']);
  assert.deepEqual(FK.armNext([], 'b', lanes), ['a', 'c'], 'one item off a whole track: the rest listed');
  assert.deepEqual(FK.armNext(['a', 'c'], 'b', lanes), [], 'every item armed: the whole track');
  assert.equal(FK.armNext(['b'], 'b', lanes), null, 'the last item off: disarmed');
  assert.equal(FK.leafArmed([], 'x'), true);
  assert.equal(FK.leafArmed(['a'], 'b'), false);
  assert.equal(FK.leafArmed(null, 'a'), false);
  assert.ok(FK.sameArm(['b', 'a'], ['a', 'b']) && FK.sameArm(null, null) && !FK.sameArm(null, []));
});
