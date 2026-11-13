// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
/*
 * THE TRACE TRACK — a scope's captured screens on the timeline (owner 2026-11-12:
 * "when a scope is recorded it should have a trace track that shows up at 2X by
 * default"; "the data from the scan should be time stamped and glowing like a
 * treasure snap shot. the data should appear TO SCALE so if someone zooms in they
 * can see the traces to scale all at the trigger points").
 *
 * The recorder's tracer (CAPTURE.Recorder askers/tracer.rs) keeps each shown
 * channel as a Trace/CHAN<n> read row: one byte per point and the preamble that
 * places it — start / stop (s, relative to the trigger), x_increment, y_increment /
 * origin / reference. Every channel of one round is written at one moment, so a
 * SNAPSHOT is every Trace/ row of a device sharing a timestamp. That timestamp is
 * the trigger instant on the timeline: sample i sits at ts + start + i·x_increment,
 * through the timeline's own time→x mapping — at an hour's span a glowing sliver,
 * zoomed in the waveform opens out at its true time scale.
 *
 * A swept box (spectrum analyser / VNA, sweep.rs) writes the same leaf with
 * x_unit "Hz": its x is frequency, not time, so it is a marker only.
 *
 * Which devices: whatever the recorder's tracer says it traces (its status:
 * channels, zoom levels), or has Trace/ rows — from the data, never a device list.
 *
 * ONE TRACK PER CHANNEL (owner 2026-11-12: "the recorder and the scopes is they are
 * 2 channel and it shows as one device"): a tracing unit is split by channel — the
 * CH<n> track holds Trace/CHAN<n>, its zoom shots and that channel's readings
 * (Reading/UTOPIA/measure_<n>/…, Reading/channel settings <n>/…, or a leaf naming CH<n>); what names no channel (the
 * timebase, the unit's settings) rides on its first channel's track. Colours: a
 * channel counts as a unit of its model, its band the resistor code of its number
 * (CH1 brown, CH2 red).
 *
 * THE ZOOM LADDER (CAPTURE.Recorder, the same round): forest = the plain
 * Trace/CHAN<n> (the person's own view), then Trace/Zoom/<level>/CHAN<n> for brush,
 * tree, branch, leaf, pore — each `range` tighter, all written at the one moment, so
 * they nest at the same trigger instant, each to its own scale, the finest on top.
 *
 * Its HEIGHT is display only: the lane is drawn at least TRACE_SCALE × a reading
 * lane, and grows with the track's own scale (F, the sash) past that. The track's
 * scale is what sets the read rate (js/focus-kill.js); this default does not touch it.
 *
 * Pure functions only, so `npm test` (test/trace-track.test.js) proves them.
 * Loaded as a plain script (window.TraceTrack) and as a CommonJS module for node.
 */
(function (root) {
  'use strict';

  /* The trace lane's default thickness, in reading lanes. */
  const TRACE_SCALE = 2;
  /* The narrowest view the timeline zooms to (s). Unix-time doubles resolve about
     0.24 µs today, so 100 µs is ~400 steps across the lane: still smooth. */
  const MIN_SPAN = 1e-4;
  /* A snapshot narrower than this many px is drawn as its glowing marker. */
  const OPEN_PX = 8;
  /* Snapshots kept per device in the page (each channel ~3 KB). */
  const KEEP = 600;

  const isTraceLeaf = (leaf) => typeof leaf === 'string' && leaf.startsWith('Trace/');
  const LEVELS = ['forest', 'brush', 'tree', 'branch', 'leaf', 'pore'];

  /** The channel a leaf belongs to (1, 2 …), or null: Trace/CHAN<n>, Trace/Zoom/<level>/CHAN<n>,
      Reading/UTOPIA/measure_<n>/…, or any leaf naming CH<n> / CHAN<n> / CHANNEL<n>. */
  function channelOf(leaf) {
    const s = String(leaf || '');
    let m = /^Trace\/(?:Zoom\/[^/]+\/)?CHAN(\d+)$/i.exec(s);
    if (m) return Number(m[1]);
    if (isTraceLeaf(s)) return null;                       // a sweep's Trace/<source>: no channel
    // a path segment numbering a channel: measure_1, "measure 1", "channel settings 2", "waveform 1"
    m = /(?:^|\/)(?:measure|channel|chan|waveform|trace)(?:[ _]settings)?[ _]?(\d+)(?:\/|$)/i.exec(s);
    if (m) return Number(m[1]);
    m = /(?:^|[/_\s:-])CH(?:AN(?:NEL)?)?_?(\d+)(?=$|[/_\s:-])/i.exec(s);
    return m ? Number(m[1]) : null;
  }

  /** A Trace leaf's zoom level: 0 forest (the plain Trace/CHAN<n>) … 5 pore. The doc's own `level` first. */
  function levelOf(leaf, doc) {
    if (doc && Number.isFinite(Number(doc.level))) return Number(doc.level);
    const m = /^Trace\/Zoom\/([^/]+)\//.exec(String(leaf || ''));
    if (!m) return 0;
    const i = LEVELS.indexOf(m[1].toLowerCase());
    return i >= 0 ? i : 1;
  }

  /**
   * A tracing unit split into one track per channel: [{ch, lanes}] (lanes: the lane
   * objects with a `leaf`), channels in order, what names no channel on the first.
   * null when nothing traces a channel — the unit stays one track.
   */
  function split(lanes, traceLeaves) {
    const chans = new Set();
    for (const leaf of traceLeaves || []) { const c = channelOf(leaf); if (c != null) chans.add(c); }
    if (!chans.size) return null;
    for (const l of lanes || []) { const c = channelOf(l.leaf); if (c != null) chans.add(c); }
    const order = [...chans].sort((a, b) => a - b);
    const out = order.map((ch) => ({ ch, lanes: [] }));
    for (const l of lanes || []) {
      const c = channelOf(l.leaf);
      out[c != null ? order.indexOf(c) : 0].lanes.push(l);
    }
    return out;
  }

  /** A snapshot cut to one channel (null ch: all of it); null when that channel has nothing in it. */
  function forChannel(snap, ch) {
    if (!snap) return null;
    if (ch == null) return snap;
    const traces = {};
    for (const [leaf, doc] of Object.entries(snap.traces)) if (channelOf(leaf) === ch) traces[leaf] = doc;
    return Object.keys(traces).length ? { ts: snap.ts, traces } : null;
  }

  /** A snapshot's leaves coarse to fine (forest first), so the finest is drawn on top. */
  const ladder = (snap) => Object.keys(snap.traces).sort((a, b) => levelOf(a, snap.traces[a]) - levelOf(b, snap.traces[b]) || a.localeCompare(b));

  /** Only the forest shots (the person's own view): what the scope screen in the head shows. */
  function forest(snap) {
    const traces = {};
    for (const [leaf, doc] of Object.entries(snap.traces)) if (levelOf(leaf, doc) === 0) traces[leaf] = doc;
    return traces;
  }
  /** The leaves a unit the recorder's tracer reports ({channels, zoom: {levels}}) keeps:
      Trace/CHAN<n> (the forest) and Trace/Zoom/<level>/CHAN<n> for every further level. */
  function leavesOf(status) {
    const n = Math.max(0, Math.floor(Number(status && status.channels) || 0));
    const levels = (status && status.zoom && Array.isArray(status.zoom.levels) ? status.zoom.levels : []).slice(1);
    const out = [];
    for (let c = 1; c <= n; c++) {
      out.push(`Trace/CHAN${c}`);
      for (const z of levels) out.push(`Trace/Zoom/${z}/CHAN${c}`);
    }
    return out;
  }

  /** A Trace leaf's text (or doc) as its doc, or null when it carries no drawable points. */
  function parse(value) {
    let doc = value;
    if (typeof doc === 'string') { try { doc = JSON.parse(doc); } catch (_) { return null; } }
    if (!doc || typeof doc !== 'object' || !Array.isArray(doc.points) || doc.points.length < 2) return null;
    return doc;
  }

  /** Whether a doc's x axis is time (a scope) rather than frequency (a sweep). */
  const timed = (doc) => !!doc && (!doc.x_unit || doc.x_unit === 's');

  /** A doc's x span relative to its trigger (s): [start, stop]. */
  function span(doc) {
    const n = doc.points.length;
    const inc = Number(doc.x_increment);
    const start = Number.isFinite(Number(doc.start)) ? Number(doc.start) : 0;
    const stop = Number.isFinite(Number(doc.stop)) ? Number(doc.stop)
      : start + (Number.isFinite(inc) ? inc : 0) * (n - 1);
    return [start, stop];
  }

  /** Sample i's offset from the trigger (s). */
  function offsetOf(doc, i) {
    const [start, stop] = span(doc);
    const inc = Number(doc.x_increment);
    const n = doc.points.length;
    return Number.isFinite(inc) && inc > 0 ? start + i * inc : start + (stop - start) * i / Math.max(1, n - 1);
  }

  /** A point's volts: (p - y_reference) · y_increment + y_origin. */
  function volts(doc, p) {
    return (p - Number(doc.y_reference || 0)) * Number(doc.y_increment || 0) + Number(doc.y_origin || 0);
  }

  /**
   * Read rows ({ts, leaf, value}) into snapshots, oldest first:
   * [{ts, traces: {leaf: doc}}] — one per moment, every channel of it together.
   */
  function snapshots(rows) {
    const at = new Map();
    for (const r of rows || []) {
      if (!r || !isTraceLeaf(r.leaf) || typeof r.ts !== 'number') continue;
      const doc = parse(r.value);
      if (!doc) continue;
      let s = at.get(r.ts);
      if (!s) at.set(r.ts, (s = { ts: r.ts, traces: {} }));
      s.traces[r.leaf] = doc;
    }
    return [...at.values()].sort((a, b) => a.ts - b.ts);
  }

  /** Snapshots joined (same ts: channels merged), oldest first, the newest `keep` kept. */
  function merge(have, more, keep) {
    const at = new Map((have || []).map((s) => [s.ts, { ts: s.ts, traces: { ...s.traces } }]));
    for (const s of more || []) {
      const was = at.get(s.ts);
      if (was) Object.assign(was.traces, s.traces); else at.set(s.ts, { ts: s.ts, traces: { ...s.traces } });
    }
    const out = [...at.values()].sort((a, b) => a.ts - b.ts);
    const cap = keep == null ? KEEP : keep;
    return out.length > cap ? out.slice(out.length - cap) : out;
  }

  /** The snapshot the playhead stands on: the newest at or before t (t null: the newest). */
  function at(snaps, t) {
    if (!snaps || !snaps.length) return null;
    if (t == null) return snaps[snaps.length - 1];
    let lo = 0, hi = snaps.length - 1, found = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (snaps[mid].ts <= t) { found = mid; lo = mid + 1; } else hi = mid - 1; }
    return found >= 0 ? snaps[found] : null;
  }

  /** A snapshot's whole extent on the time axis (absolute s): the union of its timed channels, or [ts, ts]. */
  function extent(snap) {
    let lo = Infinity, hi = -Infinity;
    for (const doc of Object.values(snap.traces)) {
      if (!timed(doc)) continue;
      const [a, b] = span(doc);
      lo = Math.min(lo, a, b); hi = Math.max(hi, a, b);
    }
    return Number.isFinite(lo) ? [snap.ts + lo, snap.ts + hi] : [snap.ts, snap.ts];
  }

  /**
   * Where a snapshot lands in a lane `w` px wide: `xAt(ts, offset)` is the timeline's
   * own mapping of the instant ts + offset. Returns {x, x0, x1, open}: the trigger's x,
   * the extent's x, and whether it is wide enough to draw its waveform to scale.
   */
  function place(snap, xAt) {
    const [a, b] = extent(snap);
    const x = xAt(snap.ts, 0);
    const x0 = xAt(snap.ts, a - snap.ts), x1 = xAt(snap.ts, b - snap.ts);
    return { x, x0: Math.min(x0, x1), x1: Math.max(x0, x1), open: Math.abs(x1 - x0) >= OPEN_PX };
  }

  /** The polyline of one channel, [[x, y]], one vertex per pixel column at most (min and max kept). */
  function polyline(doc, ts, xAt, h, pad) {
    const p = pad == null ? 2 : pad;
    const out = [];
    const Y = (v) => p + (255 - v) * (h - 2 * p) / 255;
    let col = null, lo = 0, hi = 0, xLo = 0;
    const flush = () => {
      if (col == null) return;
      out.push([xLo, Y(lo)]);
      if (hi !== lo) out.push([xLo, Y(hi)]);
    };
    for (let i = 0; i < doc.points.length; i++) {
      const v = doc.points[i];
      const x = xAt(ts, offsetOf(doc, i));
      const c = Math.round(x);
      if (c !== col) { flush(); col = c; lo = hi = v; xLo = x; } else { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    }
    flush();
    return out;
  }

  /** Seconds in SI: 2.5e-4 -> "250 µs". */
  function si(v, unit) {
    if (v == null || !Number.isFinite(v)) return '—';
    const a = Math.abs(v);
    if (a === 0) return `0 ${unit}`;
    for (const [k, pfx] of [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']]) {
      if (a >= k * 0.9995) return `${+(v / k).toPrecision(3)} ${pfx}${unit}`;
    }
    return `${v.toExponential(2)} ${unit}`;
  }

  /** A capture instant to the millisecond (local wall clock): "14:03:07.412". */
  function stampMs(ts) {
    const d = new Date(ts * 1000);
    const two = (n) => String(n).padStart(2, '0');
    return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}.${String(d.getMilliseconds()).padStart(3, '0')}`;
  }

  /** What a snapshot says on hover: when, which channels, the timebase. */
  function describe(snap) {
    const leaves = ladder(snap);
    const lines = [`◆ trace snapshot ${new Date(snap.ts * 1000).toLocaleDateString()} ${stampMs(snap.ts)} — the trigger instant`];
    for (const leaf of leaves) {
      const doc = snap.traces[leaf];
      const [a, b] = span(doc);
      if (timed(doc)) {
        const zoom = levelOf(leaf, doc) ? ` [${doc.zoom || LEVELS[levelOf(leaf, doc)] || 'zoom'}]` : '';
        lines.push(`${doc.source || leaf.slice(6)}${zoom}: ${si((b - a) / 10, 's')}/div · ${si(a, 's')} → ${si(b, 's')} · ${si(256 * Number(doc.y_increment || 0) / 8, 'V')}/div · ${doc.points.length} points`);
      } else {
        lines.push(`${doc.source || leaf.slice(6)}: ${si(a, doc.x_unit || '')} → ${si(b, doc.x_unit || '')} · ${doc.points.length} points (not on the time axis)`);
      }
    }
    lines.push('zoom in (Linear t) to open it out at its own time scale');
    return lines.join('\n');
  }

  const TT = { LEVELS, channelOf, levelOf, split, forChannel, ladder, forest, TRACE_SCALE, MIN_SPAN, OPEN_PX, KEEP, isTraceLeaf, leavesOf, parse, timed, span, offsetOf, volts,
    snapshots, merge, at, extent, place, polyline, si, stampMs, describe };
  if (typeof module !== 'undefined' && module.exports) module.exports = TT;
  else root.TraceTrack = TT;
})(typeof window !== 'undefined' ? window : this);
