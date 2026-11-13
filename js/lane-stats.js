// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
/*
 * LANE STATS — beside a reading's value, its average over its whole life and its
 * min / max over the last 10 seconds (owner 2026-11-12: "beside the current value
 * should be the average value over its lifetime … and the min and max values there
 * as well — min and max should be within last 10 seconds").
 *
 *   avg   the store's own mean of every numeric reading the recorder ever kept of
 *         that leaf (GET /api/os/captures/peak?device=&since=0&points=1 — ~2 s a
 *         device, so asked one device at a time, again every LIFE_EVERY_S)
 *   10 s  min and max of the raw readings in the 10 s before now (or before the
 *         playhead while scrubbing / parked), from the reads the page already holds
 *
 * window.LaneStats.window(points, end, seconds) is pure (test/lane-stats.test.js);
 * the rest paints `.stats` under each numeric lane's value, twice a second, only
 * for tracks on screen. Reads the page through window.CaptureTimelineState.
 */
(function (root) {
  'use strict';
  const WINDOW_S = 10;
  const LIFE_EVERY_S = 120;

  /** min / max / n of [[ts, v]] with end − seconds < ts ≤ end (numbers only). */
  function window_(points, end, seconds = WINDOW_S) {
    let mn = Infinity, mx = -Infinity, n = 0;
    for (const p of points || []) {
      if (!(p[0] > end - seconds && p[0] <= end) || typeof p[1] !== 'number' || !Number.isFinite(p[1])) continue;
      mn = Math.min(mn, p[1]); mx = Math.max(mx, p[1]); n += 1;
    }
    return n ? { min: mn, max: mx, n } : null;
  }

  const API = { window: window_, WINDOW_S, LIFE_EVERY_S };
  if (typeof module !== 'undefined' && module.exports) { module.exports = API; return; }
  root.LaneStats = API;

  // ---------------------------------------------------------------- the page
  const life = new Map();          // device -> { at, leaves: Map(leaf -> {mean, n, first_ts}) }
  let asking = false;
  const now = () => Date.now() / 1000;
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function askLife(key) {
    asking = true;
    try {
      const r = await fetch(`/api/os/captures/peak?device=${encodeURIComponent(key)}&since=0&points=1`, { cache: 'no-store' });
      const body = await r.json();
      const leaves = new Map();
      for (const rec of body.records || []) {
        const x = rec.recording || {};
        if (x.device === key && Number.isFinite(x.mean)) leaves.set(x.leaf, { mean: x.mean, n: x.numeric_count, first_ts: x.first_ts });
      }
      life.set(key, { at: now(), leaves });
    } catch (_) {
      life.set(key, { at: now() - LIFE_EVERY_S + 20, leaves: (life.get(key) || {}).leaves || new Map() });   // try again in 20 s
    } finally { asking = false; }
  }

  function onScreen(el, box) {
    const r = el.getBoundingClientRect();
    return r.bottom >= box.top && r.top <= box.bottom;
  }

  function paint() {
    const C = root.CaptureTimelineState;
    if (!C || document.hidden) return;
    const { S, fmt } = C;
    const tracks = document.getElementById('tracks');
    if (!tracks) return;
    const box = tracks.getBoundingClientRect();
    const end = S.scrub != null ? S.scrub : S.park ? S.park.ts : now();
    let due = null;
    tracks.querySelectorAll('.track[data-device]').forEach((trackEl) => {
      if (!onScreen(trackEl, box)) return;
      const key = trackEl.dataset.device;
      const d = S.devices.get(key);
      if (!d) return;
      const l = life.get(key);
      if (!due && (!l || now() - l.at > LIFE_EVERY_S)) due = key;
      trackEl.querySelectorAll('.row.lane.reading').forEach((rowEl) => {
        const lane = d.lanes && d.lanes.get(rowEl.dataset.leaf);
        if (!lane || lane.kind !== 'numeric') return;
        const head = rowEl.querySelector('.head');
        if (!head) return;
        let el = head.querySelector('.stats');
        if (!el) { el = document.createElement('div'); el.className = 'stats'; head.querySelector('.line1').after(el); }
        const raw = (d.points && d.points.get(lane.leaf)) || [];
        const w = window_(raw.concat(lane.live || []), end);
        const lv = l && l.leaves.get(lane.leaf);
        const u = lane.unit || '';
        const v = (x) => `${fmt(x, u)}${u}`;
        const html = `<span class="avg" title="${lv ? `the mean of all ${lv.n} readings kept since ${new Date(lv.first_ts * 1000).toLocaleString()}` : 'the lifetime mean: asking the recorder…'}">avg ${lv ? esc(v(lv.mean)) : '…'}</span>`
          + `<span class="mm" title="min and max of the ${w ? w.n : 0} readings in the ${WINDOW_S} s before ${S.scrub != null || S.park ? 'the playhead' : 'now'}">`
          + (w ? `${WINDOW_S} s ↓${esc(v(w.min))} ↑${esc(v(w.max))}` : `${WINDOW_S} s —`) + '</span>';
        if (el.innerHTML !== html) el.innerHTML = html;
      });
    });
    if (due && !asking) askLife(due);
  }
  setInterval(paint, 500);
})(typeof window !== 'undefined' ? window : this);
