// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.

/*
 * CAPTURE TIMELINE — fetching: the index, the series, the live values, the raw
 * reads behind the Gantivity clips (and derive(), which turns them into clips
 * and busy bars) and the RECORD sessions.
 *
 * Split out of js/capture-timeline.js (ROAD-3769), whose IIFE these were
 * closures of. It calls this factory once, handing over what the code reads
 * of it (`c`), and takes back what the rest of it calls; the bodies are
 * unchanged. Loaded before js/capture-timeline.js.
 */
window.CaptureTimelineData = function (c) {
  'use strict';
  const {
    API, G, READS_LIMIT, S, WIRE, device, getJson, laneWidth, num, roleOf, view,
  } = c;
  const TT = window.TraceTrack;           // js/trace-track.js — the TRACE track's snapshots
  const TRACE_LIMIT = 200;                // snapshots asked per channel at once (~3 KB each)
  const TRACE_EVERY_MS = 10000;           // asked for new snapshots this often, at most
  const traceLeaves = (d) => d.traceLeaves || (d.traceLeaves = new Set());

  async function loadIndex() {
    const since = view.from;
    const [summary, timeline, setups] = await Promise.all([
      getJson(API),
      getJson(`${API}/timeline?since=${since}&readings=1&limit=20000`),
      getJson(`${API}/setups`).catch(() => ({ setups: {} })),
    ]);
    S.setups = setups.setups || {};
    const keys = new Set(Object.keys(timeline.lanes || {}));
    for (const row of summary.devices || []) if (row.readings > 0 && row.last >= since) keys.add(row.device);
    for (const key of [...S.devices.keys()]) if (!keys.has(key)) S.devices.delete(key);
    for (const key of keys) {
      const d = device(key);
      d.ticks = timeline.lanes[key] || [];
      d.attention = (timeline.attention || {})[key] || [];
    }
    // the recorder's tracer says which units it traces, how many channels and which zoom levels:
    // their Trace/CHAN<n> and Trace/Zoom/<level>/CHAN<n> leaves (tracer.rs), even when none is in the rig now
    for (const [key, t] of Object.entries((summary.recorder && summary.recorder.traces) || {})) {
      const d = S.devices.get(key);
      if (!d || !t) continue;
      for (const leaf of TT.leavesOf(t)) traceLeaves(d).add(leaf);
    }
    const c = summary.recorder && summary.recorder.counts;
    S.counts = c;
    S.offline = (summary.recorder && summary.recorder.offline) || {};
  }

  async function loadSeries() {
    const width = Math.max(200, laneWidth());
    const points = Math.max(60, Math.min(1000, Math.round(width / 2)));
    const span = view.to - view.from;
    // a margin either side: a small pan needs no fetch — and never under 30 s, so a deep zoom
    // into a trace snapshot (to 100 µs) keeps every lane's readings around it
    const pad = Math.max(span * 0.25, 30);
    const from = view.from - pad;
    const to = view.follow ? null : view.to + pad;
    const q = (key) => `${API}/peak?device=${encodeURIComponent(key)}&since=${from}${to ? `&until=${to}` : ''}&points=${points}`;
    // an offline unit whose gap began before this window has nothing in it: not fetched
    const wanted = [...S.devices.keys()].filter((key) => !(S.offline[key] && S.offline[key].since < from));
    const results = await Promise.all(wanted.map((key) => getJson(q(key)).then((b) => [key, b]).catch(() => [key, null])));
    for (const [key, body] of results) {
      if (!body) continue;
      const d = S.devices.get(key);
      if (!d) continue;
      const records = (body.records || []).map((r) => r.recording).filter((r) => r && r.device === key);
      const leaves = new Set(records.map((r) => r.leaf));
      const lanes = new Map();
      for (const r of records) {
        const role = roleOf(r.leaf, leaves);
        if (!role) continue;
        const was = d.lanes.get(r.leaf);
        lanes.set(r.leaf, {
          leaf: r.leaf, role, kind: r.kind === 'numeric' ? 'numeric' : 'text', unit: r.unit || (was && was.unit) || '',
          series: r.series || [], bucket: r.bucket_seconds || 1, changes: r.changes || [],
          distinct: r.distinct || 0, now: r.now, lastTs: r.last_ts || 0, live: [],
        });
      }
      d.lanes = lanes;
    }
    S.fetched = { from, to: to || Infinity };
  }

  async function loadLive() {
    const changed = new Set();
    const body = await getJson(`${API}/recording`);
    for (const row of body.devices || []) {
      const d = S.devices.get(row.device);
      const rows = {};
      for (const r of [...(row.readings || []), ...(row.settings || [])]) rows[r.leaf] = r;
      S.live[row.device] = { ts: row.ts, rows };
      if (!d) continue;
      // a scope's shown channels (describe()'s `traces`): this device has a TRACE track
      for (const leaf of Object.keys(row.traces || {})) if (TT.isTraceLeaf(leaf)) traceLeaves(d).add(leaf);
      if (row.ts > d.last) {
        d.last = row.ts;
        changed.add(d.key);
        if (!d.ticks.length || d.ticks[d.ticks.length - 1] < row.ts) d.ticks.push(row.ts);
      }
      for (const [leaf, r] of Object.entries(rows)) {
        const lane = d.lanes.get(leaf);
        if (!lane) continue;
        if (r.unit) lane.unit = r.unit;
        if (lane.kind === 'numeric') {
          const v = num(r.value);
          const tail = lane.live[lane.live.length - 1];
          if (v != null && (!tail || tail[0] < row.ts)) lane.live.push([row.ts, v]);
        } else {
          const tail = lane.changes[lane.changes.length - 1];
          if (!tail || tail[1] !== String(r.value)) lane.changes.push([row.ts, String(r.value)]);
          lane.lastTs = Math.max(lane.lastTs, row.ts);
        }
      }
    }
    return changed;
  }

  /* THE RAW READS behind the Gantivity clips (/api/os/captures/reads — the
     same rows Touch Points shows as "▶ in flight / ← last answers"). The
     first ask takes the newest READS_LIMIT rows since the fetched window's
     start; after that only what is newer than the last row is asked for, so a
     LIVE view keeps its clips growing for a few rows a tick. `cover` is the
     oldest moment the rows speak for: the window start, or — when the limit
     cut them — the first row kept. Before it nothing is claimed. */
  async function loadReads(full) {
    const changed = new Set();
    if (!S.gantivity) return changed;
    const since = S.fetched ? S.fetched.from : view.from;
    const ask = (key, from) => getJson(`${API}/reads?device=${encodeURIComponent(key)}&since=${from}&limit=${READS_LIMIT}`)
      .then((b) => b.reads || []).catch(() => null);
    await Promise.all([...S.devices.values()].map(async (d) => {
      const r = d.reads;
      const fresh = full || !r || since < r.since;
      const off = S.offline[d.key];
      // an offline unit keeps nothing: once its gap's NULL is in hand, nothing new can come
      if (!fresh && off && r.rows.length && r.rows[r.rows.length - 1].ts >= off.since) return;
      const from = fresh ? since : (r.rows.length ? r.rows[r.rows.length - 1].ts : r.since);
      const rows = await ask(d.key, from);
      if (!rows) return;
      if (!fresh && !rows.some((x) => x.ts > (r.rows.length ? r.rows[r.rows.length - 1].ts : -Infinity))) return;   // nothing new: no work
      changed.add(d.key);
      if (fresh || rows.length >= READS_LIMIT) {   // a new window, or more arrived than one ask holds: start over from these
        d.reads = { since, cover: rows.length >= READS_LIMIT && rows.length ? rows[0].ts : since, rows };
      } else {
        const last = r.rows.length ? r.rows[r.rows.length - 1].ts : -Infinity;
        r.rows.push(...rows.filter((x) => x.ts > last));
        const keepFrom = Math.min(since, view.from);
        if (r.rows.length && r.rows[0].ts < keepFrom) r.rows = r.rows.filter((x) => x.ts >= keepFrom);
        r.since = Math.max(r.since, keepFrom);
        r.cover = Math.max(r.cover, keepFrom);
      }
      derive(d);
    }));
    return changed;
  }

  /* The rows into what the Gantivity chart draws: per leaf its readings
     [[ts, value]] → clips (Gantivity.runs), and the wire rows → exchanges →
     busy bars (Gantivity.activity). A NAB ALL row holds a whole snapshot:
     each setting in it is a reading of its own Nab/… lane. */
  function derive(d) {
    const points = new Map();
    const gaps = new Map();
    const add = (leaf, ts, stored) => {
      let p = points.get(leaf);
      if (!p) points.set(leaf, (p = []));
      if (stored === null) {                 // the store's NULL: the tombstone's gap, not a reading
        p.push([ts, G.GAP]);
        if (!gaps.has(leaf)) gaps.set(leaf, []);
        gaps.get(leaf).push(ts);
        return;
      }
      p.push([ts, G.valueOf(stored).value]);
    };
    const events = [];
    for (const row of d.reads.rows) {
      if (TT.isTraceLeaf(row.leaf)) { traceLeaves(d).add(row.leaf); continue; }   // the TRACE track's (loadTraces), not a lane
      if (WIRE.has(row.leaf)) { const e = G.exchangeOf(row); if (e) events.push(e); continue; }
      if (row.leaf === 'Nab' && row.value) {
        let snap = null;
        try { snap = JSON.parse(row.value); } catch (_) { snap = null; }
        if (snap && snap.leaves && typeof snap.leaves === 'object') {
          for (const [leaf, text] of Object.entries(snap.leaves)) add(leaf, row.ts, text);
          continue;
        }
      }
      add(row.leaf, row.ts, row.value);
    }
    d.runs = new Map([...points].map(([leaf, p]) => [leaf, G.runs(p)]));
    // and every reading itself: a numeric lane draws its line from these where they reach (real time)
    d.points = points;
    d.gaps = gaps;
    d.events = events;
    d.busy = G.activity(events);
  }

  /* PLAYING WHILE RECORDING (owner 2026-11-12: "if it's really tall in the play
     window the recorder and player need to be combined"): the rows a focused
     unit's answers kept, as the focus light fetches them (every FLASH_POLL_MS),
     go straight onto its track — the Gantivity reads and the numeric lanes' live
     points — not at the next LIVE_EVERY_MS. True when anything new landed. */
  function takeRows(key, rows) {
    const d = S.devices.get(key);
    if (!d || !rows || !rows.length) return false;
    let landed = false;
    if (d.reads) {
      const last = d.reads.rows.length ? d.reads.rows[d.reads.rows.length - 1].ts : -Infinity;
      const fresh = rows.filter((x) => x.ts > last).sort((a, b) => a.ts - b.ts);
      if (fresh.length) { d.reads.rows.push(...fresh); derive(d); landed = true; }
    }
    for (const r of rows) {
      const lane = d.lanes.get(r.leaf);
      if (!lane || lane.kind !== 'numeric' || r.value == null) continue;
      const v = num(G.valueOf(r.value).value);
      const tail = lane.live[lane.live.length - 1];
      if (v == null || (tail && tail[0] >= r.ts)) continue;
      lane.live.push([r.ts, v]);
      landed = true;
    }
    return landed;
  }

  /* THE TRACE TRACK (js/trace-track.js): every Trace/<channel> row a device kept —
     each a scope screen captured at its trigger instant — asked per channel
     (/reads?leaf=, the newest TRACE_LIMIT), merged into d.traces (snapshots, one per
     moment, every channel together). The first ask, or a view reaching further back
     than what is held, asks from the view's start; after that only what is newer.
     What is held stays when the view zooms in: the snapshots are drawn to scale. */
  let tracesAt = 0;
  async function loadTraces(force) {
    const changed = new Set();
    if (!force && Date.now() - tracesAt < TRACE_EVERY_MS) return changed;   // a scope traces every 20 s or so
    tracesAt = Date.now();
    const span = view.to - view.from;
    const want = view.from - Math.max(span * 0.25, 30);
    await Promise.all([...S.devices.values()].map(async (d) => {
      if (!d.traceLeaves || !d.traceLeaves.size) return;
      const back = d.traceCover == null || want < d.traceCover;
      const last = d.traces && d.traces.length ? d.traces[d.traces.length - 1].ts : null;
      const since = back || last == null ? want : last;
      const asks = [...d.traceLeaves].map((leaf) => getJson(`${API}/reads?device=${encodeURIComponent(d.key)}&leaf=${encodeURIComponent(leaf)}&since=${since}&limit=${TRACE_LIMIT}`)
        .then((b) => b.reads || []).catch(() => null));
      const got = await Promise.all(asks);
      if (got.every((r) => r == null)) return;
      const rows = got.flatMap((r) => r || []);
      if (back) d.traceCover = Math.min(d.traceCover == null ? Infinity : d.traceCover, since);
      // the limit cut a look back: before the oldest kept, the track says it holds nothing (drawn hazed)
      if (back) d.traceCut = Math.max(since, ...got.map((r) => (r && r.length >= TRACE_LIMIT ? r[0].ts : -Infinity)));
      const before = d.traces ? d.traces.length : 0;
      d.traces = TT.merge(d.traces || [], TT.snapshots(rows));
      if (d.traces.length !== before || (d.traces.length && d.traces[d.traces.length - 1].ts !== last)) changed.add(d.key);
    }));
    return changed;
  }

  /* THE SESSION LANE (ROAD-3744): when ⏺ RECORD was on, from the recorder's own
     RECORD / STOP edges. A session is a red clip; haze where the recorder has not
     said it is still recording; stopped time is empty. */
  async function loadSessions() {
    const span = view.to - view.from;
    S.sessions = await getJson(`${API}/sessions?since=${view.from - span * 0.25}`);
  }

  return {
    loadIndex, loadLive, loadReads, loadSeries, loadSessions, loadTraces, takeRows,
  };
};
