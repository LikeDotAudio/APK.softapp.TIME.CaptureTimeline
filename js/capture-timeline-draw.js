// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.

/*
 * CAPTURE TIMELINE — drawing: the time axis (linear and log), the grid and the
 * ruler, the dead zones and haze, a numeric lane (band and mean, smoothed on
 * request), a word lane,
 * the Gantivity clips and the activity lane.
 *
 * Split out of js/capture-timeline.js (ROAD-3769), whose IIFE these were
 * closures of. It calls this factory once, handing over what the code reads
 * of it (`c`), and takes back what the rest of it calls; the bodies are
 * unchanged. Loaded before js/capture-timeline.js.
 */
window.CaptureTimelineDraw = function (c) {
  'use strict';
  const {
    $, G, OVERLOAD, S, STEPS, TT, fmt, hue, now, runsOf, view,
  } = c;

  function sized(canvas) {
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    return [g, w, h];
  }

  function grid(g, w, h) {
    const lines = timeGrid(w);
    // log: the flowing grid (wall-clock lines riding left with the data); linear: the step lines, which flow already
    const strong = lines.flow ? lines.flow.filter((l) => l.major).map((l) => l.t) : lines.majors.map((m) => m.t);
    g.strokeStyle = 'rgba(255,255,255,.035)';
    g.beginPath();
    for (const t of strong) {
      const x = Math.round(X(t, w)) + 0.5;
      g.moveTo(x, 0); g.lineTo(x, h);
    }
    g.stroke();
    if (lines.flow) {
      g.strokeStyle = 'rgba(255,255,255,.018)';
      g.beginPath();
      for (const l of lines.flow) { if (l.major) continue; const x = Math.round(X(l.t, w)) + 0.5; g.moveTo(x, 0); g.lineTo(x, h); }
      g.stroke();
    }
    const n = now();
    if (n >= view.from && n <= view.to) { g.fillStyle = 'rgba(229,72,77,.5)'; g.fillRect(X(n, w) - 0.5, 0, 1, h); }
    if (S.park && S.park.ts >= view.from && S.park.ts <= view.to) { g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(X(S.park.ts, w) - 0.5, 0, 1, h); }
  }

  // LOG TIME (owner 2026-11-11: "all data loggers ... that doppler time").
  // The right edge is wide; the further back, the tighter it packs, until it
  // passes off the left. Age from the right edge is warped by ln(1 + age/knee),
  // the last span/200 near-linear. Monotonic, so every drawing and the scrub
  // cursor go through X / timeAtFrac unchanged.
  const knee = () => Math.max(1, (view.to - view.from) / 200);
  const X = (t, w) => (S.logTime
    ? (1 - Math.log1p(Math.max(0, view.to - t) / knee()) / Math.log1p((view.to - view.from) / knee())) * w
    : ((t - view.from) / (view.to - view.from)) * w);
  const timeAtFrac = (f) => {
    if (!S.logTime) return view.from + f * (view.to - view.from);
    const k = knee();
    return view.to - k * Math.expm1((1 - f) * Math.log1p((view.to - view.from) / k));
  };

  /* One mark per pixel column at most: a rig a second for an hour is 3600 ticks, the lane a few hundred px. */
  function tickMarks(g, ticks, w, y, th) {
    let col = -1;
    for (const t of ticks) {
      if (t < view.from || t > view.to) continue;
      const x = Math.floor(X(t, w));
      if (x === col) continue;
      col = x;
      g.fillRect(x, y, 2, th);
    }
  }
  /* OFFLINE: the stretch since the recorder tombstoned the unit, hatched — nothing is read there. */
  function deadZone(g, w, h, key, label) {
    const off = S.offline[key];
    if (!off || off.since > view.to) return;
    const x0 = Math.max(0, X(Math.max(off.since, view.from), w));
    g.save();
    g.fillStyle = 'rgba(0,0,0,.35)'; g.fillRect(x0, 0, w - x0, h);
    g.fillStyle = hatch(g); g.fillRect(x0, 0, w - x0, h);
    g.fillStyle = 'rgba(229,72,77,.6)'; g.fillRect(x0, 0, 1, h);
    if (label && w - x0 > 90) {
      g.fillStyle = '#999'; g.font = 'italic 10px ui-monospace, monospace'; g.textBaseline = 'middle';
      g.fillText(`offline since ${stamp(off.since)}`, x0 + 5, h / 2);
    }
    g.restore();
  }

  function drawTicks(canvas, d) {
    const [g, w, h] = sized(canvas);
    grid(g, w, h);
    g.fillStyle = getComputedStyle(canvas.closest('.track')).getPropertyValue('--tone') || '#f4902c';
    tickMarks(g, d.ticks, w, 5, h - 10);
    deadZone(g, w, h, d.key, true);
    g.fillStyle = '#e5484d';
    for (const a of d.attention) {
      if (a.ts < view.from || a.ts > view.to) continue;
      g.beginPath(); g.arc(X(a.ts, w), h / 2, 4, 0, Math.PI * 2); g.fill();
    }
  }

  function drawNumeric(canvas, lane, tone, d) {
    const [g, w, h] = sized(canvas);
    grid(g, w, h);
    // A NUMBER IS ITS GRAPH (owner 2026-11-12: "the data brick … should be a mouse over or
    // really, what is in the graph"): no value clips on a numeric lane — hovering names the run
    // (describeAt) — only the hazed "no answer" clips, since absence must still be seen.
    const runs = runsOf(d, lane);
    const cover = runs ? Math.max(view.from, d.reads.cover) : Infinity;
    if (runs) drawClips(g, w, h, runs.filter((r) => r.haze), lane, tone, Math.max(0, X(cover, w)), true);
    // where the raw reads reach, every reading is a point (real time); before them, the summary's buckets
    const raw = runs && d.points && d.points.get(lane.leaf)
      ? d.points.get(lane.leaf).filter((p) => typeof p[1] === 'number' && p[0] >= cover && p[0] <= view.to) : [];
    const rawTo = raw.length ? raw[raw.length - 1][0] : -Infinity;
    const inView = lane.series.filter((b) => b[0] + lane.bucket >= view.from && b[0] <= view.to && b[0] + lane.bucket / 2 < cover);
    const live = lane.live.filter((p) => p[0] >= view.from && p[0] <= view.to && p[0] > rawTo).concat(raw);
    let lo = Infinity, hi = -Infinity;
    for (const b of inView) if (Math.abs(b[3]) < OVERLOAD && Math.abs(b[2]) < OVERLOAD) { lo = Math.min(lo, b[2]); hi = Math.max(hi, b[3]); }
    for (const p of live) if (Math.abs(p[1]) < OVERLOAD) { lo = Math.min(lo, p[1]); hi = Math.max(hi, p[1]); }
    if (!Number.isFinite(lo)) {
      g.fillStyle = '#555'; g.font = '10px ui-monospace, monospace';
      if (inView.length) { g.fillStyle = '#e5484d'; g.fillText('OL — overload', 6, h / 2 + 3); }
      return;
    }
    if (hi === lo) { const pad = Math.abs(hi) * 0.1 || 1; lo -= pad; hi += pad; }
    const padY = 4;
    const Y = (v) => h - padY - ((v - lo) / (hi - lo)) * (h - 2 * padY);
    // min/max band, one column per bucket
    g.fillStyle = tone + '40';
    for (const b of inView) {
      if (Math.abs(b[3]) >= OVERLOAD) { g.fillStyle = '#e5484d'; g.fillRect(X(b[0], w), 0, Math.max(1, X(b[0] + lane.bucket, w) - X(b[0], w)), 3); g.fillStyle = tone + '40'; continue; }
      const x0 = X(b[0], w), x1 = Math.max(x0 + 1, X(b[0] + lane.bucket, w));
      g.fillRect(x0, Y(b[3]), x1 - x0, Math.max(1, Y(b[2]) - Y(b[3])));
    }
    // mean line, broken where nothing was recorded — and at every gap (the store's NULL)
    const points = inView.filter((b) => Math.abs(b[1]) < OVERLOAD).map((b) => [b[0] + lane.bucket / 2, b[1]])
      .concat(live.filter((p) => Math.abs(p[1]) < OVERLOAD));
    points.sort((a, b) => a[0] - b[0]);
    // a value read once a round (ROUND ROBIN) is joined across its own rhythm, not broken into dashes:
    // the gap that breaks the line is three times its usual spacing
    const spacing = points.slice(1).map((p, i) => p[0] - points[i][0]).sort((a, b) => a - b);
    const usual = spacing.length ? spacing[spacing.length >> 1] : 0;
    const gap = Math.max(lane.bucket * 2.5, usual * 3, 30);
    const gaps = lane.changes.filter((c) => c[1] == null).map((c) => c[0]).concat(d && d.gaps.get(lane.leaf) || []);
    const xOf = (t) => X(t, w);
    const segs = G.segments(points, gaps, gap);
    const line = (list) => {
      g.beginPath();
      for (const seg of list) G.decimate(seg, xOf).forEach(([t, v], i) => { const x = X(t, w), y = Y(v); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
      g.stroke();
    };
    // SMOOTH (S.smooth seconds): the readings stay drawn, faint, under their moving average —
    // a smoothed line is derived, never shown as if it were what the unit said
    if (S.smooth > 0) {
      g.strokeStyle = tone + '59'; g.lineWidth = 1; line(segs);
      g.strokeStyle = tone; g.lineWidth = 1.75; line(segs.map((seg) => G.smooth(seg, S.smooth)));
    } else {
      g.strokeStyle = tone; g.lineWidth = 1.5; line(segs);
    }
    // and every point it has, so a lone reading is still seen
    if (points.length < w / 3) {
      g.fillStyle = tone;
      for (const [t, v] of points) g.fillRect(X(t, w) - 1.5, Y(v) - 1.5, 3, 3);
    }
    if (d) deadZone(g, w, h, d.key, false);
    // its scale, quietly at the right
    if (h > 30) {
      g.fillStyle = '#777'; g.font = '9px ui-monospace, monospace'; g.textAlign = 'right';
      g.fillText(`${fmt(hi, lane.unit)}${lane.unit || ''}`, w - 4, 10);
      g.fillText(`${fmt(lo, lane.unit)}${lane.unit || ''}`, w - 4, h - 3);
      if (S.smooth > 0 && h > 44) g.fillText(`~${smoothLabel(S.smooth)} mean`, w - 4, h / 2 + 3);
      g.textAlign = 'left';
    }
  }

  function drawText(canvas, lane, d) {
    const [g, w, h] = sized(canvas);
    grid(g, w, h);
    // GANTIVITY: where the raw reads speak, their clips; only older than them, the summary's changes
    const runs = runsOf(d, lane);
    const right = runs ? Math.max(0, X(Math.max(view.from, d.reads.cover), w)) : w;
    if (runs) drawClips(g, w, h, runs, lane, null, right);
    const c = lane.changes;
    g.font = '10px ui-monospace, monospace'; g.textBaseline = 'middle';
    // the last value is held only as far as its last answer proves (ROAD-3744): quiet, it ends there and haze follows
    const tail = G.held(lane.lastTs || (c.length ? c[c.length - 1][0] : NaN), Math.min(view.to, now()));
    for (let i = 0; i < c.length; i++) {
      if (c[i][1] == null) continue;          // the gap: nothing drawn
      const t0 = c[i][0];
      const t1 = i + 1 < c.length ? c[i + 1][0] : Math.max(t0, tail.to);
      if (t1 < view.from || t0 > view.to) continue;
      const x0 = Math.max(0, X(t0, w)), x1 = Math.min(right, X(t1, w));
      if (x1 <= x0) continue;
      const hu = hue(c[i][1]);
      g.fillStyle = `hsla(${hu},45%,45%,.55)`;
      g.fillRect(x0, 2, Math.max(1, x1 - x0 - 1), h - 4);
      g.fillStyle = `hsl(${hu},60%,70%)`;
      g.fillRect(x0, 2, 1, h - 4);
      if (x1 - x0 > 24) {
        g.save(); g.beginPath(); g.rect(x0, 0, x1 - x0 - 3, h); g.clip();
        g.fillStyle = '#eee'; g.fillText(c[i][1] === '' ? '(empty)' : c[i][1], x0 + 4, h / 2);
        g.restore();
      }
    }
    const last = c.length ? c[c.length - 1] : null;
    if (last && last[1] != null && tail.haze) {
      const x0 = Math.max(0, X(Math.max(tail.haze.from, view.from), w)), x1 = Math.min(right, X(tail.haze.to, w));
      if (x1 - x0 > 1) quietHaze(g, x0, x1, h, tail.haze.from);
    }
    if (d) deadZone(g, w, h, d.key, false);
  }
  // unproven since `since`: hatched, dashed, "quiet since …" — never the value going on
  function quietHaze(g, x0, x1, h, since) {
    clipPath(g, x0, 2, Math.max(2, x1 - x0 - 1), h - 4, 3);
    g.fillStyle = 'rgba(255,255,255,.025)'; g.fill();
    g.fillStyle = hatch(g); g.fill();
    g.setLineDash([3, 3]); g.strokeStyle = 'rgba(255,255,255,.18)'; g.lineWidth = 1; g.stroke(); g.setLineDash([]);
    if (x1 - x0 > 110) {
      g.save(); g.beginPath(); g.rect(x0 + 2, 0, x1 - x0 - 5, h); g.clip();
      g.fillStyle = '#7a7a7a'; g.font = 'italic 10px ui-monospace, monospace'; g.textBaseline = 'middle';
      g.fillText(`quiet since ${stamp(since)}`, x0 + 5, h / 2);
      g.restore();
    }
  }

  // ------------------------------------------------------------- the Gantivity chart
  /* HAZE: a diagonal hatch, faint. What it covers was not heard — a run of
     answers that said nothing, or time the fetched reads do not reach. It must
     read as absence at a glance, never as a quiet value. */
  let hatchTile = null;
  function hatch(g) {
    if (!hatchTile) {
      hatchTile = document.createElement('canvas');
      hatchTile.width = hatchTile.height = 6;
      const t = hatchTile.getContext('2d');
      t.strokeStyle = 'rgba(255,255,255,.13)'; t.lineWidth = 1;
      t.beginPath(); t.moveTo(0, 6); t.lineTo(6, 0); t.moveTo(-1, 1); t.lineTo(1, -1); t.moveTo(5, 7); t.lineTo(7, 5); t.stroke();
    }
    return g.createPattern(hatchTile, 'repeat');
  }
  function clipPath(g, x, y, w, h, r) {
    g.beginPath();
    if (g.roundRect) g.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2)); else g.rect(x, y, w, h);
  }
  const clipLabel = (r, lane) => (r.haze ? `no answer ×${r.count}`
    : typeof r.value === 'number' ? `${fmt(r.value, lane.unit)}${Math.abs(r.value) < OVERLOAD ? lane.unit || '' : ''}`
    : r.value === '' ? '(empty)' : String(r.value));
  const stamp = (t) => new Date(t * 1000).toLocaleTimeString();
  const smoothLabel = (sec) => (sec >= 60 ? `${+(sec / 60).toFixed(1)} m` : `${sec} s`);

  /* The CLIPS of one lane, the way an edit window draws them: a rounded
     block from the run's first reading to the reading that changed it, a
     name bar on top carrying the value, a bright in-edge. A word takes its own
     hue (the same word is the same colour on every lane); a number takes the
     track's tone. A hazed clip is hatched, dashed, dim and named "no answer". */
  function drawClips(g, w, h, runs, lane, tone, left, over) {
    const end = view.follow ? now() : view.to;
    g.save();
    g.beginPath(); g.rect(left, 0, w - left, h); g.clip();
    if (!over) { g.clearRect(left, 0, w - left, h); grid(g, w, h); }   // over: haze laid on the graph, the grid kept
    g.font = '10px ui-monospace, monospace'; g.textBaseline = 'middle';
    const nameH = h > 30 ? 12 : h - 4;
    for (const r of runs) {
      const t1 = Math.min(r.to, end);
      if (t1 < view.from || r.from > view.to) continue;
      const x0 = Math.max(left, X(r.from, w)), x1 = Math.min(w, X(t1, w));
      const cw = Math.max(2, x1 - x0 - 1);
      clipPath(g, x0, 2, cw, h - 4, 3);
      if (r.haze) {
        g.fillStyle = 'rgba(255,255,255,.025)'; g.fill();
        g.fillStyle = hatch(g); g.fill();
        g.setLineDash([3, 3]); g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 1; g.stroke(); g.setLineDash([]);
      } else {
        const hu = typeof r.value === 'number' && tone ? null : hue(r.value);   // no tone: a settings lane, every value its hue
        const ol = typeof r.value === 'number' && Math.abs(r.value) >= OVERLOAD;
        g.fillStyle = ol ? 'rgba(229,72,77,.25)' : hu == null ? `${tone}2e` : `hsla(${hu},45%,45%,.42)`; g.fill();
        g.strokeStyle = ol ? '#e5484d' : hu == null ? `${tone}a0` : `hsla(${hu},55%,60%,.8)`; g.lineWidth = 1; g.stroke();
        g.fillStyle = ol ? '#e5484d' : hu == null ? tone : `hsl(${hu},60%,70%)`;
        g.fillRect(x0, 2, 1.5, h - 4);                            // the in-edge
        if (h > 30) { g.fillStyle = hu == null ? `${tone}38` : `hsla(${hu},45%,40%,.55)`; g.fillRect(x0 + 1, 3, cw - 2, nameH); }
      }
      if (cw > 26) {
        g.save(); g.beginPath(); g.rect(x0 + 2, 0, cw - 5, h); g.clip();
        g.fillStyle = r.haze ? '#7a7a7a' : '#eee';
        g.font = r.haze ? 'italic 10px ui-monospace, monospace' : '10px ui-monospace, monospace';
        g.fillText(clipLabel(r, lane), x0 + 5, h > 30 ? 3 + nameH / 2 : h / 2);
        g.restore();
      }
    }
    g.restore();
    coverEdge(g, h, left);
  }
  // where the fetched reads begin: a dashed line, the summary drawing to its left
  function coverEdge(g, h, x) {
    if (x <= 1) return;
    g.save();
    g.setLineDash([2, 3]); g.strokeStyle = 'rgba(156,211,255,.45)'; g.lineWidth = 1;
    g.beginPath(); g.moveTo(Math.round(x) + 0.5, 0); g.lineTo(Math.round(x) + 0.5, h); g.stroke();
    g.restore();
  }

  /* The ACTIVITY lane — the edit window's marker lane: busy bars (exchanges
     closer than ACTIVITY_GAP_S), and in them a tick per exchange — an ask in
     the track's tone, an answer pale, an error red and full height. Before
     the fetched reads begin it is hazed: nothing is claimed there. */
  function drawActivity(canvas, d, tone) {
    const [g, w, h] = sized(canvas);
    grid(g, w, h);
    if (!d.reads) return;
    const left = Math.max(0, X(Math.max(view.from, d.reads.cover), w));
    if (left > 1) { g.fillStyle = hatch(g); g.fillRect(0, 0, left, h); coverEdge(g, h, left); }
    for (const b of d.busy) {
      if (b.to < view.from || b.from > view.to) continue;
      const x0 = Math.max(left, X(b.from, w)), x1 = Math.min(w, X(b.to, w));
      const bw = Math.max(2, x1 - x0);
      clipPath(g, x0, 1, bw, h - 2, 2);
      g.fillStyle = b.errors.length ? 'rgba(229,72,77,.16)' : `${tone}30`; g.fill();
      g.strokeStyle = b.errors.length ? 'rgba(229,72,77,.6)' : `${tone}90`; g.lineWidth = 1; g.stroke();
      if (bw > 70 && h >= 14) {
        g.save(); g.beginPath(); g.rect(x0 + 2, 0, bw - 4, h); g.clip();
        g.fillStyle = '#bbb'; g.font = '9px ui-monospace, monospace'; g.textBaseline = 'middle';
        g.fillText(`busy ×${b.count}`, x0 + 4, h / 2);
        g.restore();
      }
    }
    const cols = new Set();
    for (const e of d.events) {
      if (e.ts < view.from || e.ts > view.to) continue;
      const x = X(e.ts, w);
      if (x < left) continue;
      const col = `${Math.floor(x)}${e.kind}`;
      if (cols.has(col)) continue;      // one tick per pixel column and kind
      cols.add(col);
      if (e.kind === 'error') { g.fillStyle = '#e5484d'; g.fillRect(x - 0.75, 0, 1.5, h); }
      else if (e.kind === 'ask') { g.fillStyle = tone; g.fillRect(x - 0.5, h * 0.2, 1, h * 0.6); }
      else { g.fillStyle = 'rgba(220,220,220,.45)'; g.fillRect(x - 0.5, h * 0.35, 1, h * 0.3); }
    }
    deadZone(g, w, h, d.key, false);
  }

  /* THE TRACE LANE (js/trace-track.js): every captured screen of the unit (one channel
     of it on a channel track) at its trigger instant, glowing like a found treasure, and
     TO SCALE — each sample at ts + start + i·x_increment through the timeline's own
     mapping. Narrower than TT.OPEN_PX it is its glowing marker; wider, its waveform
     opens out on a scope-dark plate, the zoom ladder nested inside, the finest on top. */
  const SCOPE_COLOURS = ['#e8d44d', '#4fd18b', '#5aa9ff', '#ff6fb1'];   // trace-graph.js's: the scope's own, CH1..4
  const GOLD = '#ffcf5a';
  // the instant ts + off at x — linear: off scaled about ts (ts + off would lose the µs to doubles)
  const xAtFor = (w) => (ts, off) => (S.logTime ? X(ts + off, w) : X(ts, w) + (off / (view.to - view.from)) * w);
  function treasure(g, x, h, hot) {
    const r = Math.min(h * 0.45, hot ? 16 : 11);
    const glow = g.createRadialGradient(x, h / 2, 0, x, h / 2, r);
    glow.addColorStop(0, hot ? 'rgba(255,236,160,.95)' : 'rgba(255,214,110,.75)');
    glow.addColorStop(0.35, 'rgba(255,190,60,.35)');
    glow.addColorStop(1, 'rgba(255,170,40,0)');
    g.fillStyle = glow; g.fillRect(x - r, h / 2 - r, 2 * r, 2 * r);
    g.fillStyle = GOLD; g.fillRect(x - 0.5, 3, 1, h - 6);
    const k = hot ? 4.5 : 3.5;   // the gem
    g.beginPath(); g.moveTo(x, h / 2 - k); g.lineTo(x + k, h / 2); g.lineTo(x, h / 2 + k); g.lineTo(x - k, h / 2); g.closePath();
    g.fillStyle = '#fff6d0'; g.fill();
  }
  function drawTrace(canvas, d, ch) {
    const [g, w, h] = sized(canvas);
    grid(g, w, h);
    const xAt = xAtFor(w);
    // older than the newest snapshots asked for: not held here, hatched — never drawn as "nothing captured"
    if (d.traceCut != null && d.traceCut > view.from) { g.fillStyle = hatch(g); g.fillRect(0, 0, Math.max(0, X(d.traceCut, w)), h); }
    const hotTs = S.scrub != null || S.park ? (TT.at((d.traces || []).map((x) => TT.forChannel(x, ch)).filter(Boolean), S.scrub != null ? S.scrub : S.park.ts) || {}).ts : null;
    let markerCol = -Infinity;
    for (const s0 of d.traces || []) {
      const snap = TT.forChannel(s0, ch);
      if (!snap) continue;
      const [a, b] = TT.extent(snap);
      if (b < view.from - (view.to - view.from) * 0.02 || a > view.to + (view.to - view.from) * 0.02) continue;
      const p = TT.place(snap, xAt);
      const hot = snap.ts === hotTs;
      if (!p.open) {                              // a sliver at this zoom: its glowing marker, one per 3 px
        if (!hot && p.x - markerCol < 3) continue;
        markerCol = p.x;
        treasure(g, p.x, h, hot);
        continue;
      }
      // opened out: the plate, its graticule, each shot to scale (coarse first, finest on top)
      const x0 = Math.max(-2, p.x0), x1 = Math.min(w + 2, p.x1);
      g.save();
      g.beginPath(); g.rect(x0, 0, x1 - x0, h); g.clip();
      g.fillStyle = 'rgba(5,8,5,.92)'; g.fillRect(x0, 1, x1 - x0, h - 2);
      g.strokeStyle = 'rgba(80,110,80,.28)'; g.lineWidth = 1; g.beginPath();
      for (let i = 1; i < 10 && p.x1 - p.x0 > 80; i++) { const gx = p.x0 + (p.x1 - p.x0) * i / 10; g.moveTo(gx, 1); g.lineTo(gx, h - 1); }
      for (let i = 1; i < 8; i++) { const gy = 1 + (h - 2) * i / 8; g.moveTo(x0, gy); g.lineTo(x1, gy); }
      g.stroke();
      const leaves = TT.ladder(snap);
      for (const leaf of leaves) {
        const doc = snap.traces[leaf];
        if (!TT.timed(doc)) continue;
        const level = TT.levelOf(leaf, doc);
        const n = TT.channelOf(leaf) || 1;
        const colour = SCOPE_COLOURS[(n - 1) % SCOPE_COLOURS.length];
        const pts = TT.polyline(doc, snap.ts, xAt, h, 3);
        if (pts.length < 2) continue;
        if (level) {                              // a zoom shot: its own span bracketed in gold, a name at its foot
          const [za, zb] = TT.span(doc);
          const zx0 = xAt(snap.ts, za), zx1 = xAt(snap.ts, zb);
          g.fillStyle = 'rgba(255,207,90,.06)'; g.fillRect(zx0, 1, zx1 - zx0, h - 2);
          g.strokeStyle = 'rgba(255,207,90,.45)'; g.strokeRect(zx0 + 0.5, 1.5, Math.max(1, zx1 - zx0 - 1), h - 3);
          if (zx1 - zx0 > 40) { g.fillStyle = 'rgba(255,207,90,.8)'; g.font = '9px ui-monospace, monospace'; g.textBaseline = 'bottom'; g.fillText(doc.zoom || TT.LEVELS[level] || 'zoom', zx0 + 3, h - 2); }
        }
        g.shadowColor = colour; g.shadowBlur = hot ? 10 : 6;
        g.strokeStyle = colour; g.globalAlpha = level ? 1 : (leaves.length > 1 ? 0.75 : 1); g.lineWidth = level ? 1.4 : 1.2;
        g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
        g.stroke();
        g.shadowBlur = 0; g.globalAlpha = 1;
      }
      g.restore();
      // the plate's golden rim, the trigger instant, and its time stamp
      g.save();
      g.shadowColor = GOLD; g.shadowBlur = hot ? 14 : 9;
      g.strokeStyle = hot ? '#ffe9a8' : 'rgba(255,207,90,.85)'; g.lineWidth = hot ? 2 : 1.4;
      g.strokeRect(p.x0 + 0.5, 1.5, Math.max(1, p.x1 - p.x0 - 1), h - 3);
      g.restore();
      g.setLineDash([3, 3]); g.strokeStyle = 'rgba(255,207,90,.9)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(Math.round(p.x) + 0.5, 1); g.lineTo(Math.round(p.x) + 0.5, h - 1); g.stroke(); g.setLineDash([]);
      const label = `◆ ${TT.stampMs(snap.ts)}`;
      g.font = '10px ui-monospace, monospace'; g.textBaseline = 'top';
      const lx = Math.min(Math.max(p.x0 + 4, 4), w - g.measureText(label).width - 4);
      g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(lx - 2, 3, g.measureText(label).width + 4, 12);
      g.fillStyle = GOLD; g.fillText(label, lx, 4);
    }
    deadZone(g, w, h, d.key, false);
  }

  // ------------------------------------------------------------- the ruler
  // under a second (a deep zoom into a trace snapshot): 100 µs … 0.5 s
  const SUB = [1e-5, 2e-5, 5e-5, 1e-4, 2e-4, 5e-4, 1e-3, 2e-3, 5e-3, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5];
  function niceStep(w) {
    const want = (view.to - view.from) / Math.max(1, w / 110);
    return SUB.concat(STEPS).find((s) => s >= want) || 86400 * Math.ceil(want / 86400);
  }
  function label(t, step) {
    const d = new Date(t * 1000);
    if (step < 1) {   // the second and its fraction to the step's own digits
      const digits = Math.min(6, Math.ceil(-Math.log10(step) - 1e-9));
      const frac = (((t % 1) + 1) % 1).toFixed(digits).slice(1);
      const two = (n) => String(n).padStart(2, '0');
      return `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}${frac.startsWith('1') ? '' : frac}`;
    }
    if (step >= 86400) return d.toLocaleDateString();
    if (step >= 60) return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }
  // Linear: a nice step of wall-clock times. Log: round ages back from the
  // right edge (now, -5 s ... -1 d) at least 70 px apart, and a minor at every
  // 1..9 of each decade, so the grid thickens into the past.
  // THE GRID FLOWS WITH THE TIME (owner 2026-11-11: "the grid needs to go with
  // it and be drawn with it"). Lines sit on wall-clock instants, so they ride
  // left with the data and squeeze together as they age. The step widens
  // (0.5 s, 1 s, 5 s ... 1 w) wherever lines would crowd closer than `gap` px;
  // each step divides the next, so a coarser line is always on a finer one's
  // instant and nothing jumps when the step changes. major = on the next step.
  function flowGrid(to, from, xOf, gap) {
    const STEP = [0.5, 1, 5, 10, 30, 60, 300, 600, 1800, 3600, 21600, 86400, 604800];
    const lines = [];
    let k = 0;
    let t = Math.floor(to / STEP[0]) * STEP[0];
    while (t > from && lines.length < 4000) {
      while (k < STEP.length - 1 && Math.abs(xOf(t) - xOf(t - STEP[k])) < gap) { k += 1; t = Math.floor(t / STEP[k]) * STEP[k]; }
      if (t <= from) break;
      const next = STEP[k + 1];
      lines.push({ t, major: !next || Math.abs(t / next - Math.round(t / next)) < 1e-9 });
      t -= STEP[k];
    }
    return lines;
  }
  function timeGrid(w) {
    const majors = [], minors = [];
    if (!S.logTime) {
      const step = niceStep(w);
      for (let t = Math.ceil(view.from / step) * step; t < view.to; t += step) majors.push({ t, text: label(t, step) });
      const minor = step / 5;
      for (let t = Math.ceil(view.from / minor) * minor; t < view.to; t += minor) minors.push(t);
      return { majors, minors };
    }
    const span = view.to - view.from;
    const ago = (a) => (a === 0 ? (view.follow ? 'now' : label(view.to, 1))
      : a >= 86400 ? `-${+(a / 86400).toFixed(1)}d`
      : a >= 3600 ? `-${+(a / 3600).toFixed(1)}h`
      : a >= 60 ? `-${+(a / 60).toFixed(1)}m` : a >= 1 ? `-${a}s` : `-${TT.si(a, 's').replace(' ', '')}`);
    let lastX = Infinity;
    for (const a of [0].concat(SUB, STEPS, [259200, 604800, 1209600, 2592000])) {
      if (a > span) break;
      const t = view.to - a, x = X(t, w);
      if (a && lastX - x < 70) continue;
      majors.push({ t, text: ago(a) }); lastX = x;
    }
    const flow = flowGrid(view.to, view.from, (t) => X(t, w), 7);
    for (const l of flow) minors.push(l.t);
    return { majors, minors, flow };
  }
  function drawRuler() {
    const canvas = $('ruler');
    const [g, w, h] = sized(canvas);
    const { majors, minors } = timeGrid(w);
    g.strokeStyle = '#444'; g.fillStyle = '#aaa'; g.font = '10px ui-monospace, monospace'; g.textBaseline = 'top';
    g.beginPath();
    for (const m of majors) {
      const x = Math.round(X(m.t, w)) + 0.5;
      g.moveTo(x, h - 8); g.lineTo(x, h);
      // the right-edge label sits left of its tick, or it would fall off the ruler
      const edge = S.logTime && m.t >= view.to;
      g.textAlign = edge ? 'right' : 'left';
      g.fillText(m.text, edge ? x - 3 : x + 3, 4);
    }
    g.textAlign = 'left';
    for (const t of minors) {
      const x = Math.round(X(t, w)) + 0.5;
      g.moveTo(x, h - 3); g.lineTo(x, h);
    }
    g.stroke();
    const n = now();
    if (n >= view.from && n <= view.to) { g.fillStyle = '#e5484d'; g.fillRect(X(n, w) - 1, 0, 2, h); }
  }

  return {
    X, clipLabel, clipPath, deadZone, drawActivity, drawNumeric, drawRuler, drawText, drawTicks, drawTrace,
    grid, quietHaze, sized, stamp, tickMarks, timeAtFrac,
  };
};
