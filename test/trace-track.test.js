// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
/* THE TRACE TRACK, proven: a scope's captured screens grouped by their moment, placed
   to scale at their trigger instants, split one track per channel, the zoom ladder
   nested coarse to fine. `npm test`. */
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const TT = require('../js/trace-track.js');

// a Trace/CHAN<n> doc as the recorder's tracer writes it (tracer.rs trace_doc)
const doc = (over) => ({ source: 'CHAN1', points: [0, 128, 255, 128, 0], start: -2e-3, stop: 2e-3, x_increment: 1e-3,
  y_increment: 0.01, y_origin: 0, y_reference: 128, ...over });
const row = (ts, leaf, d) => ({ ts, leaf, value: JSON.stringify(d) });

test('the default trace lane is 2× and display only; the view zooms to 100 µs', () => {
  assert.equal(TT.TRACE_SCALE, 2);
  assert.equal(TT.MIN_SPAN, 1e-4);
});

test('a trace leaf; the leaves a traced unit keeps, from the recorder\'s own status — never a list', () => {
  assert.equal(TT.isTraceLeaf('Trace/CHAN1'), true);
  assert.equal(TT.isTraceLeaf('Trace/Zoom/brush/CHAN2'), true);
  assert.equal(TT.isTraceLeaf('Reading/VOLT'), false);
  // as GET /api/os/captures says it: recorder.traces[unit]
  const status = { every_s: 20, channels: 2, zoom: { levels: ['forest', 'brush', 'pore'], every_s: 60 } };
  assert.deepEqual(TT.leavesOf(status), ['Trace/CHAN1', 'Trace/Zoom/brush/CHAN1', 'Trace/Zoom/pore/CHAN1',
    'Trace/CHAN2', 'Trace/Zoom/brush/CHAN2', 'Trace/Zoom/pore/CHAN2']);
  assert.deepEqual(TT.leavesOf({ channels: 1 }), ['Trace/CHAN1']);
  assert.deepEqual(TT.leavesOf({}), []);
});

test('a leaf says its channel; what names none says null', () => {
  assert.equal(TT.channelOf('Trace/CHAN2'), 2);
  assert.equal(TT.channelOf('Trace/Zoom/pore/CHAN1'), 1);
  assert.equal(TT.channelOf('Reading/UTOPIA/measure_1/vpp'), 1);
  assert.equal(TT.channelOf('Reading/UTOPIA/measure_2/freq'), 2);
  assert.equal(TT.channelOf('Reading/Get_VOLT_CH2'), 2);
  assert.equal(TT.channelOf('Nab/CHANNEL1_SCALE'), 1);
  assert.equal(TT.channelOf('Reading/channel settings 2/offset'), 2);
  assert.equal(TT.channelOf('Reading/measure 1/freq'), 1);
  assert.equal(TT.channelOf('Reading/waveform 2/samples'), 2);
  assert.equal(TT.channelOf('Reading/math settings/scale'), null);
  assert.equal(TT.channelOf('Reading/timebase settings/scale'), null);
  assert.equal(TT.channelOf('Nab/TIM_RANG'), null);
  assert.equal(TT.channelOf('Trace/sweep'), null);           // a swept box: no channel
  assert.equal(TT.channelOf('Reading/MATCH_THRESHOLD'), null);
});

test('rows into snapshots: every channel of one moment together, nonsense dropped', () => {
  const snaps = TT.snapshots([
    row(100, 'Trace/CHAN1', doc()), row(100, 'Trace/CHAN2', doc({ source: 'CHAN2' })),
    row(110, 'Trace/CHAN1', doc()), { ts: 120, leaf: 'Trace/CHAN1', value: 'not json' },
    row(130, 'Reading/VOLT', doc()), { ts: 140, leaf: 'Trace/CHAN1', value: '{"points":[1]}' },
  ]);
  assert.deepEqual(snaps.map((s) => s.ts), [100, 110]);
  assert.deepEqual(Object.keys(snaps[0].traces).sort(), ['Trace/CHAN1', 'Trace/CHAN2']);
});

test('merge joins channels of one moment, keeps order, caps to the newest', () => {
  const a = TT.snapshots([row(1, 'Trace/CHAN1', doc()), row(2, 'Trace/CHAN1', doc())]);
  const b = TT.snapshots([row(2, 'Trace/CHAN2', doc()), row(3, 'Trace/CHAN1', doc())]);
  const m = TT.merge(a, b);
  assert.deepEqual(m.map((s) => s.ts), [1, 2, 3]);
  assert.deepEqual(Object.keys(m[1].traces).sort(), ['Trace/CHAN1', 'Trace/CHAN2']);
  assert.deepEqual(TT.merge(a, b, 2).map((s) => s.ts), [2, 3]);
  assert.equal(a[1].traces['Trace/CHAN2'], undefined, 'never mutates what it was given');
});

test('the playhead stands on the newest snapshot at or before it', () => {
  const snaps = TT.snapshots([row(10, 'Trace/CHAN1', doc()), row(20, 'Trace/CHAN1', doc()), row(30, 'Trace/CHAN1', doc())]);
  assert.equal(TT.at(snaps, 25).ts, 20);
  assert.equal(TT.at(snaps, 30).ts, 30);
  assert.equal(TT.at(snaps, 5), null);
  assert.equal(TT.at(snaps, null).ts, 30);
  assert.equal(TT.at([], 1), null);
});

test('TO SCALE: each sample at ts + start + i·x_increment through the timeline\'s own mapping', () => {
  const d = doc();
  assert.deepEqual(TT.span(d), [-2e-3, 2e-3]);
  assert.equal(TT.offsetOf(d, 0), -2e-3);
  assert.ok(Math.abs(TT.offsetOf(d, 4) - 2e-3) < 1e-15);
  const [snap] = TT.snapshots([row(1000, 'Trace/CHAN1', d)]);
  assert.deepEqual(TT.extent(snap), [1000 - 2e-3, 1000 + 2e-3]);
  // an hour across 1000 px: a 4 ms screen is a sliver — its glowing marker
  const hour = (ts, off) => ((ts + off - (1000 - 1800)) / 3600) * 1000;
  const far = TT.place(snap, hour);
  assert.equal(far.open, false);
  assert.ok(Math.abs(far.x - 500) < 1e-6);
  // 10 ms across 1000 px: it opens out, 400 px wide, centred on its trigger
  const near = (ts, off) => (ts - (1000 - 5e-3)) / 1e-2 * 1000 + (off / 1e-2) * 1000;
  const p = TT.place(snap, near);
  assert.equal(p.open, true);
  assert.ok(Math.abs(p.x - 500) < 1e-6);
  assert.ok(Math.abs(p.x0 - 300) < 1e-6 && Math.abs(p.x1 - 700) < 1e-6);
  // and its polyline lands every sample where its time is, 0..255 bottom to top
  const pts = TT.polyline(d, 1000, near, 100, 0);
  assert.deepEqual(pts.map((q) => Math.round(q[0])), [300, 400, 500, 600, 700]);
  assert.deepEqual(pts.map((q) => Math.round(q[1])), [100, 50, 0, 50, 100]);
});

test('a dense trace is one vertex pair per pixel column: its min and max kept', () => {
  const d = doc({ points: [10, 200, 50, 240, 0, 128], start: 0, stop: 5e-6, x_increment: 1e-6 });
  const xAt = (ts, off) => off * 1e5;   // the whole 5 µs inside one px
  const pts = TT.polyline(d, 0, xAt, 255, 0);
  assert.equal(pts.length, 2);
  assert.deepEqual(pts.map((q) => q[1]).sort((a, b) => a - b), [15, 255]);
});

test('volts from the preamble: (p - y_reference) · y_increment + y_origin', () => {
  assert.equal(TT.volts(doc(), 128), 0);
  assert.ok(Math.abs(TT.volts(doc(), 228) - 1) < 1e-12);
});

test('a sweep (x in Hz) is not on the time axis: a marker at its moment only', () => {
  const [snap] = TT.snapshots([row(50, 'Trace/sweep', doc({ x_unit: 'Hz', start: 1e3, stop: 1e6 }))]);
  assert.equal(TT.timed(snap.traces['Trace/sweep']), false);
  assert.deepEqual(TT.extent(snap), [50, 50]);
  assert.match(TT.describe(snap), /not on the time axis/);
});

test('ONE TRACK PER CHANNEL: CH<n> holds its traces and readings, the shared ride on the first', () => {
  const lanes = ['Reading/UTOPIA/measure_1/vpp', 'Reading/UTOPIA/measure_2/vpp', 'Nab/TIM_RANG', 'Reading/Get_VOLT_CH2']
    .map((leaf) => ({ leaf }));
  const parts = TT.split(lanes, new Set(['Trace/CHAN1', 'Trace/CHAN2', 'Trace/Zoom/brush/CHAN1']));
  assert.deepEqual(parts.map((p) => p.ch), [1, 2]);
  assert.deepEqual(parts[0].lanes.map((l) => l.leaf), ['Reading/UTOPIA/measure_1/vpp', 'Nab/TIM_RANG']);
  assert.deepEqual(parts[1].lanes.map((l) => l.leaf), ['Reading/UTOPIA/measure_2/vpp', 'Reading/Get_VOLT_CH2']);
  assert.equal(TT.split(lanes, new Set()), null, 'nothing traced: one track, as before');
  assert.equal(TT.split(lanes, new Set(['Trace/sweep'])), null, 'a sweep has no channels');
});

test('a snapshot cut to a channel; the forest alone for the scope screen', () => {
  const [snap] = TT.snapshots([
    row(7, 'Trace/CHAN1', doc({ zoom: 'forest', level: 0 })), row(7, 'Trace/CHAN2', doc({ source: 'CHAN2' })),
    row(7, 'Trace/Zoom/brush/CHAN1', doc({ zoom: 'brush', level: 1, range: 1e-4, start: -5e-5, stop: 5e-5, x_increment: 2.5e-5 })),
  ]);
  const one = TT.forChannel(snap, 1);
  assert.deepEqual(Object.keys(one.traces).sort(), ['Trace/CHAN1', 'Trace/Zoom/brush/CHAN1']);
  assert.equal(TT.forChannel(snap, 3), null);
  assert.equal(TT.forChannel(snap, null), snap);
  assert.deepEqual(Object.keys(TT.forest(one)), ['Trace/CHAN1']);
});

test('THE ZOOM LADDER nests at the one trigger instant, coarse to fine, the finest drawn last', () => {
  const ladder = ['pore', 'forest', 'tree', 'brush'].map((z, i) => [z === 'forest' ? 'Trace/CHAN1' : `Trace/Zoom/${z}/CHAN1`, z]);
  const rows = ladder.map(([leaf, z]) => row(42, leaf, doc({ zoom: z, level: TT.LEVELS.indexOf(z) })));
  const [snap] = TT.snapshots(rows);
  assert.equal(TT.snapshots(rows).length, 1, 'one round, one moment');
  assert.deepEqual(TT.ladder(snap), ['Trace/CHAN1', 'Trace/Zoom/brush/CHAN1', 'Trace/Zoom/tree/CHAN1', 'Trace/Zoom/pore/CHAN1']);
  assert.equal(TT.levelOf('Trace/Zoom/leaf/CHAN1'), 4, 'the leaf name, when the doc says no level');
  assert.equal(TT.levelOf('Trace/CHAN1'), 0);
  assert.match(TT.describe(snap), /\[brush\]/);
});

test('every snapshot says when, to the millisecond', () => {
  const ts = new Date(2026, 10, 12, 14, 3, 7, 412).getTime() / 1000;
  assert.equal(TT.stampMs(ts), '14:03:07.412');
  const [snap] = TT.snapshots([row(ts, 'Trace/CHAN1', doc())]);
  assert.match(TT.describe(snap), /14:03:07\.412/);
  assert.match(TT.describe(snap), /400 µs\/div/);
  assert.equal(TT.si(2.5e-4, 's'), '250 µs');
});
