// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
/* The Gantivity arithmetic, proven: runs become clips, nulls become haze,
   exchanges become busy bars. `npm test` (node --test, no dependencies). */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const G = require('../js/gantivity.js');

test('the same word held is one clip, broken where it changes', () => {
  const r = G.runs([[0, 'VOLT'], [10, 'VOLT'], [20, 'VOLT'], [30, 'FRES'], [40, 'FRES']]);
  assert.equal(r.length, 2);
  assert.deepEqual([r[0].value, r[0].from, r[0].last, r[0].to, r[0].count], ['VOLT', 0, 20, 30, 3]);
  assert.deepEqual([r[1].value, r[1].from, r[1].to, r[1].count], ['FRES', 30, 40, 2]);
});

test('words compare exactly', () => {
  assert.equal(G.runs([[0, 'VOLT'], [1, 'VOLT:AC']]).length, 2);
});

test('numbers within the tolerance are one clip; a real change breaks it', () => {
  const a = 1.000000;
  const r = G.runs([[0, a], [1, a * (1 + G.RUN_TOLERANCE / 2)], [2, a * (1 - G.RUN_TOLERANCE / 2)], [3, 1.01]]);
  assert.equal(r.length, 2);
  assert.equal(r[0].count, 3);
  assert.equal(r[0].value, a);          // the clip keeps its first reading's value: no creep
  assert.equal(r[1].value, 1.01);
});

test('zero is zero, either sign', () => {
  assert.equal(G.runs([[0, 0], [1, -0], [2, 0]]).length, 1);
});

test('nulls are one hazed run, never a value', () => {
  const pts = [[0, 5], ...Array.from({ length: 10 }, (_, i) => [1 + i, null]), [11, 5]];
  const r = G.runs(pts);
  assert.equal(r.length, 3);
  assert.equal(r[1].haze, true);
  assert.equal(r[1].count, 10);
  assert.equal(r[1].value, null);
  assert.equal(r[0].haze, false);
  assert.equal(r[2].haze, false);
});

test('empty, "null" and "None" all say nothing', () => {
  const r = G.runs([[0, ''], [1, 'null'], [2, 'None'], [3, undefined]]);
  assert.equal(r.length, 1);
  assert.equal(r[0].haze, true);
  assert.equal(r[0].count, 4);
});

test('a clip never stretches across silence', () => {
  const r = G.runs([[0, 'ON'], [10, 'ON'], [1000, 'ON']], { gap: 60 });
  assert.equal(r.length, 2);
  assert.deepEqual([r[0].from, r[0].to], [0, 10]);
  const s = G.runs([[0, 'ON'], [1000, 'OFF']], { gap: 60 });
  assert.equal(s[0].to, 0);              // ends on its own reading, not at the far one
});

test('the gap follows the lane\'s rhythm, never under the floor', () => {
  const pts = Array.from({ length: 6 }, (_, i) => [i * 100, 'X']);
  assert.equal(G.runs(pts).length, 1);   // 100 s apart, every time: one clip
  assert.equal(G.runs([[0, 'X'], [G.RUN_GAP_MIN_S - 1, 'X']]).length, 1);
});

test('readings arrive out of order: sorted first', () => {
  const r = G.runs([[20, 'B'], [0, 'A'], [10, 'A']]);
  assert.deepEqual(r.map((x) => x.value), ['A', 'B']);
});

test('runAt finds the clip at a time, nothing between clips', () => {
  const r = G.runs([[0, 'ON'], [10, 'ON'], [1000, 'OFF']], { gap: 60 });
  assert.equal(G.runAt(r, 5).value, 'ON');
  assert.equal(G.runAt(r, 500), null);
  assert.equal(G.runAt(r, 1000).value, 'OFF');
  assert.equal(G.runAt(r, -1), null);
});

test('valueOf reads what the store keeps', () => {
  assert.deepEqual(G.valueOf('{"origin":"visa:34401A","value":"-6.89000000E-04"}'), { value: -6.89e-4, unit: '' });
  assert.deepEqual(G.valueOf('{"value":0.0,"unit":"Hz","command":":MEAS:FREQ?"}'), { value: 0, unit: 'Hz' });
  assert.deepEqual(G.valueOf('"FRES"'), { value: 'FRES', unit: '' });
  assert.deepEqual(G.valueOf('+0.00000000E-08'), { value: 0, unit: '' });
  assert.deepEqual(G.valueOf('VOLT'), { value: 'VOLT', unit: '' });
  assert.equal(G.valueOf(null).value, null);
  assert.equal(G.valueOf('null').value, null);
  assert.equal(G.valueOf('{"value":null}').value, null);
  assert.equal(G.valueOf('{"value":""}').value, null);
});

test('exchanges: asks, answers, errors; a Write of nothing is no question', () => {
  assert.equal(G.exchangeOf({ ts: 1, leaf: 'Write', value: null }), null);
  assert.equal(G.exchangeOf({ ts: 1, leaf: 'Reading/x', value: '1' }), null);
  assert.equal(G.exchangeOf({ ts: 1, leaf: 'Write', value: ':MEAS:FREQ?' }).kind, 'ask');
  assert.equal(G.exchangeOf({ ts: 1, leaf: 'Read', value: '+1.0E+00' }).kind, 'answer');
  const e = G.exchangeOf({ ts: 1, leaf: 'Reply', value: '{"command":"FUNCtion?","error":"bounced: no connected resource"}' });
  assert.equal(e.kind, 'error');
  assert.match(e.what, /FUNCtion\? — bounced/);
  assert.equal(G.exchangeOf({ ts: 1, leaf: 'Reply', value: '{"command":"*STB?","raw":"+0"}' }).kind, 'answer');
});

test('activity: ticks closer than the gap are one busy bar; the space between is idle', () => {
  const ev = [
    { ts: 0, kind: 'ask' }, { ts: 0.3, kind: 'answer' },
    { ts: 2, kind: 'ask' }, { ts: 2.1, kind: 'error', what: 'X? — bounced' },
    { ts: 2 + G.ACTIVITY_GAP_S + 1, kind: 'ask' },
  ];
  const bars = G.activity(ev);
  assert.equal(bars.length, 2);
  assert.deepEqual([bars[0].from, bars[0].to, bars[0].count, bars[0].answers], [0, 2.1, 2, 2]);
  assert.equal(bars[0].errors.length, 1);
  assert.equal(bars[1].count, 1);
});

test('answers with no ask heard still count', () => {
  assert.equal(G.activity([{ ts: 0, kind: 'answer' }, { ts: 1, kind: 'answer' }])[0].count, 2);
});

test('durations read like a person says them', () => {
  assert.equal(G.duration(4), '4 s');
  assert.equal(G.duration(192), '3 m 12 s');
  assert.equal(G.duration(7500), '2 h 05 m');
});

// ------------------------------------------------------------- THE GAP: a stored NULL is the line's end

test('a stored NULL (the tombstone) ends a clip and starts nothing — no haze, no clip across it', () => {
  const r = G.runs([[0, 5], [10, 5], [20, G.GAP], [400, 7], [410, 7]]);
  assert.equal(r.length, 2, 'two clips, nothing for the gap');
  assert.deepEqual([r[0].value, r[0].from, r[0].to], [5, 0, 20], 'the clip runs up to the gap');
  assert.equal(r.some((x) => x.haze), false, 'a gap is not a hazed "no answer" clip');
  assert.deepEqual([r[1].value, r[1].from], [7, 400], 'and starts afresh at the next real reading');
  assert.equal(G.runAt(r, 200), null, 'inside the gap nothing is read');
});

test('the line breaks at a gap even when the points are close', () => {
  const pts = [[0, 1], [1, 2], [2, 3], [3, 4]];
  assert.deepEqual(G.segments(pts, [1.5]).map((s) => s.length), [2, 2]);
  assert.deepEqual(G.segments(pts, []).map((s) => s.length), [4]);
  assert.deepEqual(G.segments(pts, [], 0.5).map((s) => s.length), [1, 1, 1, 1], 'and across silence longer than maxGap');
  assert.deepEqual(G.segments([], [1]), []);
});

test('decimation keeps at most the low and high of each pixel column, in time order', () => {
  const pts = [];
  for (let i = 0; i < 1000; i++) pts.push([i / 1000, Math.sin(i)]);   // 1000 points in 10 columns
  const out = G.decimate(pts, (t) => t * 10);
  assert.ok(out.length <= 20, `${out.length}`);
  for (let i = 1; i < out.length; i++) assert.ok(out[i][0] >= out[i - 1][0]);
  const lo = Math.min(...pts.map((p) => p[1])), hi = Math.max(...pts.map((p) => p[1]));
  assert.equal(Math.min(...out.map((p) => p[1])), lo);
  assert.equal(Math.max(...out.map((p) => p[1])), hi);
  assert.deepEqual(G.decimate([[0, 1]], (t) => t), [[0, 1]]);
});

// ------------------------------------------------------------- QUIET and the session lane (ROAD-3744)

test('a value is held to now only while its last answer is fresh; past that it ends there and haze follows', () => {
  assert.deepEqual(G.held(95, 100), { to: 100, haze: null }, 'answered 5 s ago: runs on to now');
  assert.deepEqual(G.held(50, 100), { to: 50, haze: { from: 50, to: 100 } }, 'quiet 50 s: ends at its last answer');
  assert.deepEqual(G.held(NaN, 100), { to: 100, haze: null });
});

test('the session lane: a closed session is one clip, an open one runs on only while the recorder says so', () => {
  const s = [{ from: 10, to: 20, open: false, why: 'STOP' }, { from: 30, to: 98, open: true }];
  assert.deepEqual(G.sessionClips(s, 100, 98, 10).map((c) => [c.from, c.to, c.kind]), [[10, 20, 'record'], [30, 100, 'record']]);
  const quiet = G.sessionClips(s, 200, 98, 10).map((c) => [c.from, c.to, c.kind]);
  assert.deepEqual(quiet.slice(1), [[30, 98, 'record'], [98, 200, 'haze']], 'the recorder silent since 98: haze, never RECORD');
});

test('a session the recorder never closed and is not running for ends at its last status, then haze', () => {
  const c = G.sessionClips([{ from: 30, to: 55, open: false, unproven: true, why: 'not said since' }], 900, 55);
  assert.deepEqual(c.map((x) => [x.from, x.to, x.kind]), [[30, 55, 'record'], [55, 900, 'haze']]);
  assert.deepEqual(G.sessionClips([], 9), []);
});

test('an open session survives the recorder\'s 10 s status cadence: haze only after SESSION_QUIET_S', () => {
  const s = [{ from: 30, to: 98, open: true }];
  assert.equal(G.sessionClips(s, 98 + 25, 98).length, 1, 'status 25 s old: still recording');
  assert.equal(G.sessionClips(s, 98 + G.SESSION_QUIET_S + 5, 98)[1].kind, 'haze');
});

// ------------------------------------------------------------- SMOOTH

test('smooth: a centred time window mean, the same stretch of time at any cadence', () => {
  const out = G.smooth([[0, 0], [1, 10], [2, 0], [3, 10], [4, 0]], 2);
  assert.deepEqual(out.map((p) => p[0]), [0, 1, 2, 3, 4], 'timestamps kept');
  assert.deepEqual(out.map((p) => +p[1].toFixed(3)), [5, 3.333, 6.667, 3.333, 5]);
  // uneven: a burst at 10..10.3 and a lone point at 20 are each averaged only with their own neighbours
  const uneven = G.smooth([[10, 1], [10.1, 3], [10.2, 5], [20, 100]], 1);
  assert.equal(uneven[1][1], 3);
  assert.equal(uneven[3][1], 100, 'nothing within ±0.5 s but itself');
});

test('smooth: off, or too few points, is the points themselves', () => {
  const p = [[0, 1], [1, 2], [2, 3]];
  assert.equal(G.smooth(p, 0), p);
  assert.equal(G.smooth(p.slice(0, 2), 5).length, 2);
});
