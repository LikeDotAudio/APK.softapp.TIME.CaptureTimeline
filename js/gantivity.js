// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
/*
 * GANTIVITY — the arithmetic under the Gantivity chart (owner 2026-11-12:
 * "since everything is time stamped we're into gantt territory … i guess
 * gantt and activity … gantivity chart"; "think about pro tools.... but for
 * recorded data").
 *
 * Every reading the recorder kept has a timestamp, so a lane is not a cloud
 * of dots: it is a row of CLIPS, the way an edit window is. A value held for
 * twenty readings is one clip twenty readings long, named by that value; the
 * clip breaks where the value changes. A run of readings that said nothing
 * (null, empty, "null" — the owner saw "nul nul nul ten times in a row") is a
 * clip too, but a HAZED one: haze until proven, an answer that never came
 * must never look like a signal.
 *
 * Above the lanes each track has an ACTIVITY lane: when the unit was being
 * asked or answering. Every exchange the recorder heard (its Write, Read and
 * Reply leaves) is a tick; ticks closer than ACTIVITY_GAP_S merge into one
 * busy bar, and the space between bars is the unit idle. A Reply that carries
 * an error is marked red inside its bar.
 *
 * Pure functions only — no DOM, no fetch — so the page draws what these say
 * and `npm test` (test/gantivity.test.js) proves what they say. Loaded as a
 * plain script (window.Gantivity) and as a CommonJS module for node.
 */
(function (root) {
  'use strict';

  /* Two numbers are "the same value" when they differ by no more than this
     fraction of the larger one. A DMM's last digit wobbles; a reading that
     moved by one part in ten thousand has not changed what it is measuring.
     Words (VOLT, FRES, ON) compare exactly. */
  const RUN_TOLERANCE = 1e-4;

  /* A clip never stretches across silence. The next reading closes a clip
     only when it came within this many times the lane's usual spacing (and at
     least RUN_GAP_MIN_S); further than that the clip ends on its own last
     reading and the silence stays empty — nothing was heard there. */
  const RUN_GAP_FACTOR = 3;
  const RUN_GAP_MIN_S = 30;

  /* THE GAP (owner 2026-11-12: "it can indeed be set to null … so the graph knows not
     to read this and graph it"). The recorder writes ONE stored NULL per value when a
     unit is tombstoned (dead, or unproven for 5 min): the explicit "no data". It is not
     a reading that said nothing (that is haze); it is the line's end. A run stops at
     it, nothing is drawn across it, and the next real reading starts afresh. In a
     series it is GAP; `null` from the store (never the string "null") becomes it. */
  const GAP = Object.freeze({ gap: true });
  const isGap = (v) => v === GAP;

  /* Exchanges closer than this merge into one busy bar on the activity lane. */
  const ACTIVITY_GAP_S = 5;

  /* QUIET (ROAD-3744, owner rule: unproven = haze). A value is held only as long as
     something proves it: within this many seconds of its last answer the clip runs on
     to now (the next answer is due); past that it ends AT the last answer and the
     stretch since is haze — "quiet since …", never drawn like the value went on. */
  const QUIET_AFTER_S = 10;
  /* An open RECORD session is proven by the recorder's status row, said every 10 s
     (CAPTURE.Recorder status_every_s): three of those missed and it is haze. */
  const SESSION_QUIET_S = 30;

  /* What one stored payload says, as capture_peak.value_of reads it on the
     server: `{"value": "+1.5E-03", "unit": "s"}` (NAB ALL), a reading envelope
     `{"origin":…, "value": "1"}`, a /Reply `{"raw": …}`, `+1.0E+00`, `"VOLT"`.
     → { value: number | string | null, unit }. null = it said nothing. */
  function valueOf(stored) {
    if (stored == null) return { value: null, unit: '' };
    let v = stored, unit = '';
    if (typeof v === 'string') {
      const s = v.trim();
      if (/^[{["\d+\-.]/.test(s)) {
        try { v = JSON.parse(s); } catch (_) { v = s; }
      } else v = s;
    }
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      if ('value' in v) { unit = v.unit || ''; v = v.value; }
      else if ('raw' in v) v = v.raw;
      else return { value: JSON.stringify(v).slice(0, 400), unit };
    }
    if (typeof v === 'boolean') return { value: v ? 1 : 0, unit };
    if (typeof v === 'number') return { value: Number.isFinite(v) ? v : null, unit };
    if (v == null) return { value: null, unit };
    if (typeof v !== 'string') return { value: JSON.stringify(v).slice(0, 400), unit };
    const s = v.trim().replace(/^"(.*)"$/, '$1').trim();
    if (isNull(s)) return { value: null, unit };
    if (/^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(s)) return { value: Number(s), unit };
    return { value: s, unit };
  }

  /* Said nothing: missing, empty, or the word for nothing. */
  function isNull(v) {
    if (v == null) return true;
    if (typeof v === 'number') return !Number.isFinite(v);
    const s = String(v).trim().toLowerCase();
    return s === '' || s === 'null' || s === 'none' || s === 'nil' || s === 'undefined';
  }

  /* Same value, by the rule above: numbers within RUN_TOLERANCE, words exactly. */
  function same(a, b, tolerance = RUN_TOLERANCE) {
    if (typeof a === 'number' && typeof b === 'number') {
      if (a === b) return true;
      return Math.abs(a - b) <= tolerance * Math.max(Math.abs(a), Math.abs(b));
    }
    return a === b;
  }

  /* The usual spacing of a lane's readings: the median gap. */
  function usualSpacing(points) {
    const gaps = [];
    for (let i = 1; i < points.length; i++) gaps.push(points[i][0] - points[i - 1][0]);
    if (!gaps.length) return 0;
    gaps.sort((a, b) => a - b);
    return gaps[gaps.length >> 1];
  }

  /* RUNS — readings [[ts, value], …] (oldest first) into clips:
       { from, to, last, value, count, haze }
     from   the first reading of the run
     last   the last reading of the run
     to     where the clip ends: the next, differing reading when it came
            within the gap, else `last` (a lone reading is a clip of no width;
            the page gives it a sliver so it is still seen)
     value  what the run held (a number keeps its first reading's value)
     haze   true for a run of readings that said nothing (value null)
     count  how many readings it holds
     A run breaks where the value changes, where a null meets a value, and
     across silence longer than the gap. */
  function runs(points, opts = {}) {
    const tolerance = opts.tolerance ?? RUN_TOLERANCE;
    const pts = points.filter((p) => p && Number.isFinite(p[0])).slice().sort((a, b) => a[0] - b[0]);
    const gap = opts.gap ?? Math.max(RUN_GAP_MIN_S, usualSpacing(pts) * RUN_GAP_FACTOR);
    const out = [];
    let run = null;
    for (const [ts, raw] of pts) {
      if (isGap(raw)) {                                 // the gap: the clip ends here, nothing after it
        if (run && ts - run.last <= gap) run.to = ts;
        run = null;
        continue;
      }
      const value = isNull(raw) ? null : raw;
      const haze = value == null;
      const continues = run && ts - run.last <= gap
        && run.haze === haze && (haze || same(run.value, value, tolerance));
      if (continues) { run.last = ts; run.to = ts; run.count += 1; continue; }
      if (run && ts - run.last <= gap) run.to = ts;      // the clip runs up to the reading that changed it
      run = { from: ts, to: ts, last: ts, value, count: 1, haze };
      out.push(run);
    }
    return out;
  }

  /* A line's SEGMENTS: points [[ts, v], …] (oldest first) cut wherever a gap
     timestamp falls between two of them, or where two are further apart than
     `maxGap` seconds. Nothing is ever drawn across a gap. */
  function segments(points, gaps = [], maxGap = Infinity) {
    const g = gaps.slice().sort((a, b) => a - b);
    const out = [];
    let seg = null, gi = 0, prev = null;
    for (const p of points) {
      let cut = prev == null || p[0] - prev > maxGap;
      while (gi < g.length && g[gi] <= p[0]) { if (prev != null && g[gi] >= prev) cut = true; gi += 1; }
      if (cut || !seg) { seg = []; out.push(seg); }
      seg.push(p);
      prev = p[0];
    }
    return out;
  }

  /* DECIMATE to the pixel width: of the points falling in one pixel column keep at most
     its lowest and highest, in time order — what the eye can see of that column, so a
     drawing costs the width, not the count (the compressed log-time past above all).
     xOf maps ts to a pixel. */
  function decimate(points, xOf) {
    const out = [];
    let col = null, lo = null, hi = null;
    const flush = () => { if (lo) { if (lo === hi) out.push(lo); else out.push(lo[0] <= hi[0] ? lo : hi, lo[0] <= hi[0] ? hi : lo); } };
    for (const p of points) {
      const c = Math.floor(xOf(p[0]));
      if (c !== col) { flush(); col = c; lo = hi = p; continue; }
      if (p[1] < lo[1]) lo = p;
      if (p[1] > hi[1]) hi = p;
    }
    flush();
    return out;
  }

  /* SMOOTH a segment: each point [ts, v] becomes the mean of every point within
     `window` seconds centred on it (ts ± window/2). Time-weighted by presence,
     not by index, so an uneven cadence (ROUND ROBIN, a FOCUS burst) averages
     over the same stretch of time everywhere. Run per segment: never across a
     gap. window ≤ 0, or fewer than three points, gives the points back. O(n). */
  function smooth(points, window) {
    if (!(window > 0) || points.length < 3) return points;
    const half = window / 2;
    const out = new Array(points.length);
    let lo = 0, hi = 0, sum = 0;
    for (let i = 0; i < points.length; i++) {
      const t = points[i][0];
      while (hi < points.length && points[hi][0] <= t + half) { sum += points[hi][1]; hi += 1; }
      while (points[lo][0] < t - half) { sum -= points[lo][1]; lo += 1; }
      out[i] = [t, sum / (hi - lo)];
    }
    return out;
  }

  /* The run holding t (from ≤ t ≤ to), or null — between clips nothing was heard. */
  function runAt(list, t) {
    let lo = 0, hi = list.length - 1, at = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (list[mid].from <= t) { at = mid; lo = mid + 1; } else hi = mid - 1; }
    return at >= 0 && t <= list[at].to ? list[at] : null;
  }

  /* One wire row of the recorder (leaf Write / Read / Reply) as an exchange
     event { ts, kind: 'ask' | 'answer' | 'error', what }, or null for a row
     that is no exchange — a Write of nothing is the asker clearing its
     retained topic, not a question. */
  function exchangeOf(row) {
    if (!row || !Number.isFinite(row.ts)) return null;
    const leaf = row.leaf;
    if (leaf !== 'Write' && leaf !== 'Read' && leaf !== 'Reply') return null;
    if (isNull(row.value)) return null;
    let doc = null;
    if (typeof row.value === 'string' && row.value.trim().startsWith('{')) {
      try { doc = JSON.parse(row.value); } catch (_) { doc = null; }
    }
    const what = String((doc && doc.command) || (doc ? '' : row.value)).slice(0, 80);
    if (leaf === 'Write') return { ts: row.ts, kind: 'ask', what };
    if (doc && doc.error) return { ts: row.ts, kind: 'error', what: `${what}${what ? ' — ' : ''}${String(doc.error).slice(0, 120)}` };
    return { ts: row.ts, kind: 'answer', what };
  }

  /* ACTIVITY — exchange events into busy bars:
       { from, to, asks, answers, errors: [{ts, what}], count }
     Events closer than `gap` seconds are one bar; count is the exchanges in
     it (its asks, or its answers when nothing was heard asking). */
  function activity(events, gap = ACTIVITY_GAP_S) {
    const ev = events.filter(Boolean).slice().sort((a, b) => a.ts - b.ts);
    const out = [];
    let bar = null;
    for (const e of ev) {
      if (!bar || e.ts - bar.to > gap) {
        bar = { from: e.ts, to: e.ts, asks: 0, answers: 0, errors: [], count: 0 };
        out.push(bar);
      }
      bar.to = e.ts;
      if (e.kind === 'ask') bar.asks += 1;
      else bar.answers += 1;
      if (e.kind === 'error') bar.errors.push({ ts: e.ts, what: e.what });
    }
    for (const b of out) b.count = b.asks || b.answers;
    return out;
  }

  /* HELD — how far a value last proven at `lastTs` may be drawn, the view ending at
     `end`: { to, haze } — `to` where its clip ends, `haze` { from, to } the unproven
     stretch after it (null while the last answer is within `quiet` seconds). */
  function held(lastTs, end, quiet = QUIET_AFTER_S) {
    if (!Number.isFinite(lastTs)) return { to: end, haze: null };
    if (end - lastTs <= quiet) return { to: Math.max(lastTs, end), haze: null };
    return { to: lastTs, haze: { from: lastTs, to: end } };
  }

  /* THE SESSION LANE — when RECORD was on (GET /api/os/captures/sessions:
     [{from, to, open, unproven, why}]) as clips { from, to, kind, why }:
       'record'  a session; an open one runs on to now only as `held` allows
                 from when the recorder last said so (`said`)
       'haze'    after a session the recorder never closed and has not said it is
                 still recording (unproven), or past an open one's last word
     Stopped time is no clip: nothing was being recorded there. */
  function sessionClips(sessions, end, said, quiet = SESSION_QUIET_S) {
    const out = [];
    for (const s of (sessions || []).slice().sort((a, b) => a.from - b.from)) {
      if (!s || !Number.isFinite(s.from)) continue;
      if (s.open) {
        const h = held(Number.isFinite(said) ? Math.max(said, s.from) : s.to, end, quiet);
        out.push({ from: s.from, to: h.to, kind: 'record', open: true, why: null });
        if (h.haze) out.push({ ...h.haze, kind: 'haze', why: 'the recorder has not said it is still recording' });
        continue;
      }
      out.push({ from: s.from, to: s.to, kind: 'record', open: false, why: s.why || 'STOP' });
      if (s.unproven && end > s.to) out.push({ from: s.to, to: end, kind: 'haze', why: s.why || 'unproven' });
    }
    return out;
  }

  /* A duration a person reads: 4 s, 3 m 12 s, 2 h 05 m. */
  function duration(s) {
    s = Math.max(0, Math.round(s));
    if (s < 60) return `${s} s`;
    if (s < 3600) return `${Math.floor(s / 60)} m ${String(s % 60).padStart(2, '0')} s`;
    return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, '0')} m`;
  }

  const G = {
    RUN_TOLERANCE, RUN_GAP_FACTOR, RUN_GAP_MIN_S, ACTIVITY_GAP_S, QUIET_AFTER_S, SESSION_QUIET_S, GAP,
    valueOf, isNull, isGap, same, usualSpacing, runs, runAt, segments, smooth, decimate, exchangeOf, activity, held, sessionClips, duration,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = G;
  else root.Gantivity = G;
})(typeof window !== 'undefined' ? window : this);
