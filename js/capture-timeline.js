// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
/*
 * CAPTURE TIMELINE — the capture recorder as a DAW arrange window.
 *
 *   track   one device the recorder keeps (its key: visa/DMM/34401A/DevttyUSB0),
 *           named by a person or by family · model · port; its own row shows
 *           one tick per captured rig and red for a device turning dead.
 *   lane    one value at that capture point: a reading (Reading/…) or a
 *           setting NAB ALL read (Nab/…). A number is drawn as its min/max
 *           band and mean line, a word as clips — one per value it held.
 *   alias   what the lane is MEASURING ("Rail +12 V"), typed in the lane's
 *           head and saved into the device's setup, timestamped
 *           (POST /api/os/captures/setup {device, aliases: {leaf: alias}};
 *           '' forgets it and the lane takes its leaf's words again).
 *
 * Kept up: /recording every few seconds gives each lane its value now (and
 * extends the drawing while LIVE), the series are fetched again every 30 s,
 * and the drawing scrolls with the clock. Hover any lane: every head shows
 * what each value was at that moment.
 *
 * TIMELINES (on top, moved here from Recording, owner 2026-11-12: "this
 * timeline of recordings should be in the rerecording player … this is now a
 * multi track recorder"): every track at a glance, one tick per captured rig,
 * red where it turned dead. Click a tick and the PLAYHEAD parks on that rig —
 * every lane head shows its value then, the track scrolls into view; Esc or
 * ● LIVE lets go. Click a name: its track. ?device=&ts= opens parked.
 *
 * GANTIVITY (owner 2026-11-12: "since everything is time stamped we're into
 * gantt territory … gantt and activity … gantivity chart"; "think about pro
 * tools.... but for recorded data"). With ▤ GANTIVITY on (the default,
 * remembered) the lanes read like an edit window: every run of readings that
 * held one value is one CLIP named by that value, broken where it changed; a
 * run of readings that said nothing is a HAZED clip, "no answer ×N" — haze
 * until proven, never drawn like a signal; and each track opens with an
 * ACTIVITY lane, the marker lane of the edit window: every exchange the
 * recorder heard (Write / Read / Reply) a tick, ticks closer than
 * Gantivity.ACTIVITY_GAP_S one busy bar, a Reply that came back with an error
 * red. The arithmetic is js/gantivity.js (pure, `npm test`); the clips are
 * built from the raw reads (/api/os/captures/reads, READS_LIMIT newest per
 * device) — where the window reaches further back than those, the lane falls
 * back to the summary drawing and the activity lane is hazed: not heard here.
 * Hover a clip: its value, start, end, how long, how many readings.
 *
 * F / K (owner 2026-11-12: "two little buttons here beside the name, between
 * the name and the timeline. Stacked: F on a button and K on a button"), on
 * every Timelines row and every track header, keyed by the recorder's unit key
 * (never an IP). F FOCUS: the recorder reads the unit back to back — one
 * exchange in flight, behind the relay and any asker whose turn has come — the
 * row turns yellow and the F light flashes once per ANSWERED exchange (a kept
 * reply row, never a Write). K KILL: nothing of the recorder's own is asked of
 * it and nothing it says is kept until K is let go; the row reads killed. Both
 * are the recorder's (POST /api/os/captures/focus|kill, retained per unit;
 * GET /api/os/captures/controls is what its status says it honours): a press is
 * HAZED until the recorder says so. The arithmetic is js/focus-kill.js (`npm test`).
 *
 * OFFLINE AND THE GAP (owner 2026-11-12: "all of these are offline, it could not
 * possibly be getting anything … legitimate"; "it can indeed be set to null … so the
 * graph knows not to read this and graph it"). A unit the recorder tombstoned (its
 * status `offline`: dead, or unproven for 5 min) reads OFFLINE — greyed, "offline since
 * …", its dead stretch hatched, no ticks. The one stored NULL the recorder writes when
 * the gap starts is the line's end: no clip, no point, no line across it.
 *
 * LOW-COST GRAPHING (owner 2026-11-12: "low cost graphing"): every draw is batched into
 * one animation frame and only for what changed — a track redraws when its own proven
 * data arrives, the clock redraws only on-screen live tracks (never a dead one), lines
 * are decimated to the pixel width (Gantivity.decimate), an offline unit is not fetched
 * for again, and everything pauses while the tab is hidden.
 *
 * THE SESSION LANE (ROAD-3744): under the ruler, when ⏺ RECORD was on — every
 * RECORD / STOP edge the recorder logged (GET /api/os/captures/sessions), one clip
 * per session; an open one runs on to now only while the recorder keeps saying it
 * is recording (Gantivity.held), else haze. A summary-drawn word lane ends at its
 * last answer too: quiet past Gantivity.QUIET_AFTER_S, the stretch since is haze.
 *
 * Mouse: drag on the ruler zooms into a stretch, double-click it for the whole
 * window; Ctrl/⌘ + wheel zooms around the cursor; Shift + wheel pans.
 */
(() => {
  'use strict';

  const API = '/api/os/captures';
  const $ = (id) => document.getElementById(id);
  const OVERLOAD = 9.9e37;              // SCPI's own "overload" answer: drawn red, never scaled
  const LIVE_EVERY_MS = 3000;
  const SERIES_EVERY_MS = 30000;
  const TONES = ['#f4902c', '#4cc38a', '#5aa9e6', '#c678dd', '#e5c07b', '#e06c75', '#56b6c2', '#d19a66', '#98c379', '#61afef'];
  const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800];
  const NO_PREFIX = /^(°|%|dB|ppm|bool)/i;
  const G = window.Gantivity;            // js/gantivity.js — runs, haze, activity
  const FK = window.FocusKill;           // js/focus-kill.js — F / K states, the focus light
  const TT = window.TraceTrack;          // js/trace-track.js — a scope's snapshots, to scale at their trigger instants
  const FLASH_POLL_MS = 400;             // a focused unit's newest answers, this often
  const FLASH_MS = 90;                   // one flash of the focus light: this long on, this long off
  /* The newest raw reads fetched per device for the Gantivity clips (the
     route caps a list at 20000). A busy DMM writes ~4000 rows an hour, Write /
     Read / Reply included, so this covers about two hours of the busiest unit;
     past that the lane says so and draws the summary instead. */
  const READS_LIMIT = 8000;
  const WIRE = new Set(['Write', 'Read', 'Reply']);

  const view = { span: 3600, from: 0, to: 0, follow: true };
  const S = {
    devices: new Map(),       // key -> device
    setups: {},               // key -> newest setup (name, aliases, …)
    live: {},                 // key -> { ts, rows: {leaf: {value, unit}} }
    fetched: null,            // { from, to } the series were fetched for
    solo: new Set(),
    folded: new Set(remember('folded', [])),
    settings: 'changed',
    logTime: remember('logTime', true),
    gantivity: remember('gantivity', true),
    smooth: remember('smooth', 0),   // seconds of moving average on the numeric lanes; 0 = the readings as read
    match: '',
    signature: '',
    scrub: null,
    park: null,               // { device, ts } the rig the playhead is parked on
    // F / K: what the recorder says it honours, and this page's presses not yet proven
    controls: { focus: new Set(), killed: new Set(), asked: { focus: new Map(), kill: new Map() }, loaded: false,
                // the track's thickness: what the recorder honours, this page's unproven asks, a sash in the hand
                scale: new Map(), askedScale: new Map(), drag: null,
                // Ⓡ record-arm: unit -> [] (whole track) | [leaf, …], as the recorder says; this page's unproven asks
                armed: new Map(), armAsked: new Map() },
    flash: new Map(),         // key -> { cursor, pending, lit, asking } the focus light of a focused unit
    offline: {},              // key -> { since, why } — the recorder's tombstoned units
    sessions: null,           // { sessions: [{from, to, open, unproven, why}], said, running } — when RECORD was on
  };

  // ------------------------------------------------------------- small helpers
  function remember(key, fallback) {
    try { return JSON.parse(localStorage.getItem(`capture-timeline.${key}`)) ?? fallback; } catch (_) { return fallback; }
  }
  function keep(key, value) {
    try { localStorage.setItem(`capture-timeline.${key}`, JSON.stringify(value)); } catch (_) { /* private window */ }
  }
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const now = () => Date.now() / 1000;

  async function getJson(url, opts) {
    const res = await fetch(url, opts);
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.error || `${res.status} ${res.statusText}`);
    return body;
  }

  function num(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v !== 'string') return null;
    return /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/.test(v) ? Number(v) : null;
  }

  function fmt(v, unit) {
    if (v == null || Number.isNaN(v)) return '—';
    if (Math.abs(v) >= OVERLOAD) return 'OL';
    if (!unit || NO_PREFIX.test(unit)) return `${+v.toPrecision(6)}`;
    const a = Math.abs(v);
    if (a === 0) return '0 ';
    for (const [m, p] of [[1e9, 'G'], [1e6, 'M'], [1e3, 'k'], [1, ''], [1e-3, 'm'], [1e-6, 'µ'], [1e-9, 'n'], [1e-12, 'p']]) {
      if (a >= m * 0.99995) return `${+(v / m).toPrecision(5)} ${p}`;
    }
    return v.toExponential(3);
  }

  // the server's own defaults (capture_setups.auto_name / auto_alias), so a lane reads the same everywhere
  function autoName(key) {
    const parts = key.split('/');
    if (parts.length >= 4) {
      const tail = parts[parts.length - 1].startsWith('Dev') ? parts[parts.length - 1].slice(3) : parts[parts.length - 1];
      return `${parts[1]} ${parts[2]} · ${tail}`;
    }
    return parts.slice(1).join('/') || key;
  }
  function autoAlias(leaf) {
    const parts = leaf.split('/');
    let tail = parts[parts.length - 1];
    if ((tail === 'value' || tail === 'Value') && parts.length >= 3) tail = `${parts[parts.length - 2]} ${tail}`;
    if (tail.startsWith('Get_')) tail = tail.slice(4);
    return tail.replace(/_/g, ' ').trim() || leaf;
  }

  /* What a leaf is to this page: a reading, a setting, or not a lane at all
     (the wire — Read/Write/Reply —, presence, traces, screens). Same rule as
     routes_capture_setups.describe. */
  function roleOf(leaf, leaves) {
    if (leaf.startsWith('Nab/')) return 'setting';
    if (!leaf.startsWith('Reading/')) return null;
    const command = leaf.slice('Reading/'.length);
    if (leaves.has(`Nab/${command}`)) return null;         // NAB ALL has it: said once
    return /^(Get_|Read_IDN)/.test(command) ? 'setting' : 'reading';
  }

  const hue = (text) => { let h = 0; for (const c of String(text)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; };

  // ------------------------------------------------------------- the model
  function device(key) {
    let d = S.devices.get(key);
    if (!d) {
      // reads: the raw rows behind the Gantivity clips, { since, cover, rows }
      //   (cover = the oldest moment they speak for); runs: leaf -> clips; busy: activity bars
      d = { key, ticks: [], attention: [], lanes: new Map(), last: 0, reads: null, runs: new Map(), events: [], busy: [], gaps: new Map(),
        // the TRACE track (js/trace-track.js): channels seen, snapshots [{ts, traces}], how far back they were asked
        traceLeaves: new Set(), traces: [], traceCover: null, traceCut: null };
      S.devices.set(key, d);
    }
    return d;
  }
  const nameOf = (d) => (S.setups[d.key] && S.setups[d.key].name) || autoName(d.key);
  const aliasesOf = (d) => (S.setups[d.key] && S.setups[d.key].aliases) || {};
  const aliasOf = (d, leaf) => aliasesOf(d)[leaf] || autoAlias(leaf);

  // ------------------------------------------------------------- what shows
  function visible() {
    const m = S.match.trim().toLowerCase();
    const out = [];
    for (const d of [...S.devices.values()].sort((a, b) => a.key.localeCompare(b.key))) {
      if (S.solo.size && !S.solo.has(d.key)) continue;
      const whole = !m || d.key.toLowerCase().includes(m) || nameOf(d).toLowerCase().includes(m);
      const lanes = [...d.lanes.values()].filter((l) => {
        if (l.role === 'setting') {
          if (S.settings === 'none') return false;
          // a setting that never moved is hidden — unless the recorder says it repeats or is muted:
          // its Mute / Unmute badge must be seen (js/repeats.js)
          if (S.settings === 'changed' && l.distinct < 2 && l.changes.length < 2
              && !(S.repeats && S.repeats.said.has(window.RepeatBadges.keyOf(d.key, l.leaf)))) return false;
        }
        return whole || aliasOf(d, l.leaf).toLowerCase().includes(m) || l.leaf.toLowerCase().includes(m);
      }).sort((a, b) => (a.role === b.role ? aliasOf(d, a.leaf).localeCompare(aliasOf(d, b.leaf)) : a.role === 'reading' ? -1 : 1));
      // a tracing unit (a scope): ONE TRACK PER CHANNEL, CH<n> holding its traces and readings (js/trace-track.js)
      const parts = d.traceLeaves && d.traceLeaves.size ? TT.split(lanes, d.traceLeaves) : null;
      if (parts) { for (const p of parts) if (whole || p.lanes.length) out.push({ d, lanes: p.lanes, ch: p.ch }); continue; }
      if (whole || lanes.length) out.push({ d, lanes });
    }
    return out;
  }

  // ------------------------------------------------------------- the arrange window
  const tracksEl = $('tracks');
  const laneWidth = () => $('ruler').clientWidth;

  // capture-timeline-data.js — see its header.
  const {
    loadIndex, loadLive, loadReads, loadSeries, loadSessions, loadTraces, takeRows,
  } = window.CaptureTimelineData({
    API, G, READS_LIMIT, S, WIRE, device, getJson, laneWidth, num, roleOf, view,
  });

  // ------------------------------------------------------------- the timelines (every track at a glance)
  const ovEl = $('ov-rows');
  // like things like colours, a shade each, the background counting them in the resistor code (js/tones.js)
  // A scope's CHANNEL counts as a unit of its model (owner 2026-11-12), its band the resistor
  // code of its own number: CH1 brown, CH2 red. A split unit's own key takes its first channel's.
  let toneMap = new Map(), toneSig = '';
  const channelsOf = (d) => (d.traceLeaves && d.traceLeaves.size ? (TT.split([...d.lanes.values()], d.traceLeaves) || []).map((p) => p.ch) : []);
  const toneKey = (key, ch) => (ch == null ? key : `${key}/CH${ch}`);
  const toneEntry = (key, ch) => {
    const keys = [...S.devices.values()].flatMap((d) => { const cs = channelsOf(d); return cs.length ? cs.map((c) => toneKey(d.key, c)) : [d.key]; });
    const sig = keys.join('|');
    if (sig !== toneSig) { toneSig = sig; toneMap = window.Tones.tones(keys); }
    const d = S.devices.get(key);
    if (ch == null && !toneMap.has(key) && d) { const cs = channelsOf(d); if (cs.length) ch = cs[0]; }
    const t = toneMap.get(toneKey(key, ch)) || { tone: TONES[0], band: '#000000', bandName: 'black', place: 0 };
    if (ch == null) return t;
    const [bandName, band] = window.Tones.RESISTOR[ch % window.Tones.RESISTOR.length];
    return { ...t, band, bandName, place: ch - 1, channel: ch };
  };
  const toneOf = (key, ch) => toneEntry(key, ch).tone;
  const bandStyle = (key, ch) => { const t = toneEntry(key, ch); return `--tone:${t.tone};--band:${t.band}`; };
  const bandTitle = (key, ch) => {
    const t = toneEntry(key, ch);
    return t.channel ? `${t.bandName} (channel ${t.channel})` : `${t.bandName} (${t.place + 1}${['st', 'nd', 'rd'][t.place] || 'th'} of its model)`;
  };
  // ⧉ the unit's own interface, opened by the shell (OS go-to-device: its console, or why there is none)
  const openBtn = (key) => `<button class="open-dev" data-open="${esc(key)}" title="Open ${esc(key)}'s interface">⧉</button>`;
  function openDevice(key, label) {
    const prefix = `APK.audio/System/Protocols/${String(key).replace(/^([^/]+)\//, '$1/Device/')}`;
    const shell = window.top !== window ? window.top : window.opener;
    if (!shell) { $('status').innerHTML = `<span class="flag">Open in the OS to open ${esc(label || key)}'s interface</span>`; return; }
    shell.postMessage({ apkos: 'device', action: 'open-console', prefix, label: label || key }, '*');
  }
  window.addEventListener('message', (e) => {
    const m = e.data;
    if (m && m.apkos === 'device' && m.action === 'no-console') $('status').innerHTML = `<span class="flag">No interface for ${esc(m.prefix)} — ${esc(m.why || 'none generated')}</span>`;
  });
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-open]');
    if (!b) return;
    e.stopPropagation();
    const d = S.devices.get(b.dataset.open);
    openDevice(b.dataset.open, d ? nameOf(d) : '');
  }, true);
  let ovSignature = '';
  function buildOverview() {
    const shown = [...new Set(visible().map(({ d }) => d))];   // one row per unit: its channel tracks share its rigs
    const sig = shown.map((d) => `${d.key}=${nameOf(d)}`).join('|');
    if (sig === ovSignature) return;
    ovSignature = sig;
    ovEl.innerHTML = shown.length ? shown.map((d) => `<div class="ov-row" data-device="${esc(d.key)}" style="${bandStyle(d.key)}">
        <div class="ov-head" title="${esc(bandTitle(d.key))}">${openBtn(d.key)}<span class="ov-name" title="${esc(d.key)} — click: its track">${esc(nameOf(d))}</span><span class="off"></span>${fkButtons()}</div><canvas></canvas></div>`).join('')
      : `<div class="empty">${S.devices.size ? 'Nothing matches.' : 'Nothing captured in this window yet.'}</div>`;
  }
  function drawOverview() {
    ovEl.querySelectorAll('.ov-row').forEach((rowEl) => {
      const d = S.devices.get(rowEl.dataset.device);
      paintControls(rowEl, rowEl.dataset.device);
      if (!d) return;
      const parked = S.park && S.park.device === d.key;
      rowEl.classList.toggle('parked', !!parked);
      const [g, w, h] = sized(rowEl.querySelector('canvas'));
      g.fillStyle = 'rgba(255,255,255,.02)'; g.fillRect(0, 1, w, h - 2);
      grid(g, w, h);
      g.fillStyle = toneOf(d.key);
      tickMarks(g, d.ticks, w, 3, h - 6);
      deadZone(g, w, h, d.key, false);
      if (parked) { g.fillStyle = '#fff'; g.fillRect(X(S.park.ts, w) - 1, 1, 3, h - 2); }
      g.fillStyle = '#e5484d';
      for (const a of d.attention) {
        if (a.ts < view.from || a.ts > view.to) continue;
        g.beginPath(); g.arc(X(a.ts, w), h / 2, 4, 0, Math.PI * 2); g.fill();
      }
    });
  }
  function trackEl(key) {
    return [...tracksEl.querySelectorAll('.track')].find((t) => t.dataset.device === key);
  }
  function park(key, ts) {
    S.park = ts == null ? null : { device: key, ts };
    draw();
    if (S.park) { const t = trackEl(key); if (t) t.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }
  ovEl.addEventListener('click', (e) => {
    const rowEl = e.target.closest('.ov-row');
    if (!rowEl) return;
    const fk = e.target.closest('[data-fk]');
    if (fk) { press(rowEl.dataset.device, fk.dataset.fk); return; }
    const d = S.devices.get(rowEl.dataset.device);
    if (!d) return;
    if (e.target.classList.contains('ov-name')) { const t = trackEl(d.key); if (t) t.scrollIntoView({ block: 'start', behavior: 'smooth' }); return; }
    const at = timeAtClient(e.clientX);
    const near = d.ticks.reduce((best, ts) => (best == null || Math.abs(ts - at) < Math.abs(best - at) ? ts : best), null);
    if (near != null) park(d.key, near);
  });
  ovEl.addEventListener('mousemove', (e) => { if (e.target.tagName === 'CANVAS') showCursor(e.clientX); else if (S.scrub != null) hideCursor(); });
  ovEl.addEventListener('mouseleave', () => hideCursor());
  window.addEventListener('keydown', (e) => { if (e.key === 'Escape' && S.park && e.target.tagName !== 'INPUT') park(null, null); });

  /* The Gantivity clips of a lane, when the raw reads speak for time t (or
     for any of the view, t omitted); null = draw and read the summary. */
  function runsOf(d, lane, t) {
    if (!S.gantivity || !d || !d.reads) return null;
    const runs = d.runs.get(lane.leaf);
    if (!runs || !runs.length) return null;
    return t == null || t >= d.reads.cover ? runs : null;
  }

  // capture-timeline-draw.js — see its header.
  const {
    X, clipLabel, clipPath, deadZone, drawActivity, drawNumeric, drawRuler, drawText, drawTicks, drawTrace,
    grid, quietHaze, sized, stamp, tickMarks, timeAtFrac,
  } = window.CaptureTimelineDraw({
    $, G, OVERLOAD, S, STEPS, TT, fmt, hue, now, runsOf, view,
  });

  function drawSessions() {
    const row = $('sessions-row');
    if (!row) return;
    row.hidden = !S.gantivity;
    if (row.hidden) return;
    const canvas = $('sessions');
    const [g, w, h] = sized(canvas);
    grid(g, w, h);
    const sx = S.sessions;
    const nowEl = $('sessions-now');
    if (!sx) { if (nowEl) nowEl.textContent = '…'; return; }
    const end = Math.min(view.to, now());
    const clips = G.sessionClips(sx.sessions, view.follow ? now() : end, sx.running ? sx.said : NaN);
    g.font = '10px ui-monospace, monospace'; g.textBaseline = 'middle';
    for (const c of clips) {
      if (c.to < view.from || c.from > view.to) continue;
      const x0 = Math.max(0, X(Math.max(c.from, view.from), w)), x1 = Math.min(w, X(Math.min(c.to, view.to), w));
      if (c.kind === 'haze') { if (x1 - x0 > 1) quietHaze(g, x0, x1, h, c.from); continue; }
      const cw = Math.max(2, x1 - x0 - 1);
      clipPath(g, x0, 2, cw, h - 4, 3);
      g.fillStyle = 'rgba(229,72,77,.28)'; g.fill();
      g.strokeStyle = 'rgba(229,72,77,.8)'; g.lineWidth = 1; g.stroke();
      g.fillStyle = '#e5484d'; g.fillRect(x0, 2, 1.5, h - 4);
      if (cw > 60) {
        g.save(); g.beginPath(); g.rect(x0 + 2, 0, cw - 5, h); g.clip();
        g.fillStyle = '#eee';
        g.fillText(`⏺ RECORD ${G.duration(c.to - c.from)}${c.open ? '' : ` · ${c.why}`}`, x0 + 5, h / 2);
        g.restore();
      }
    }
    const lastClip = clips[clips.length - 1];
    const on = !!(lastClip && lastClip.kind === 'record' && lastClip.open && lastClip.to >= end - 1);
    if (nowEl) {
      nowEl.textContent = !sx.running ? 'recorder silent' : on ? 'recording' : 'stopped';
      nowEl.className = `value${on ? ' rec' : ' stale'}`;
    }
    canvas.title = clips.length ? 'When ⏺ RECORD was on — the recorder\'s own RECORD / STOP edges; haze: it has not said it is still recording'
      : 'RECORD was not on in this window';
  }
  $('sessions') && $('sessions').addEventListener('mousemove', (e) => {
    const t = timeAtClient(e.clientX);
    const sx = S.sessions;
    if (!sx) return;
    const clips = G.sessionClips(sx.sessions, now(), sx.running ? sx.said : NaN);
    const c = clips.find((x) => x.from <= t && t <= x.to);
    e.target.title = !c ? 'stopped — nothing recorded by RECORD here'
      : c.kind === 'haze' ? `unproven since ${stamp(c.from)} — ${c.why}`
      : `⏺ RECORD ${stamp(c.from)} – ${c.open ? 'now' : stamp(c.to)} (${G.duration(c.to - c.from)})${c.open ? '' : `\nended: ${c.why}`}`;
    showCursor(e.clientX);
  });

  /* LOW COST: draws are batched into one animation frame. `keys`: only these tracks
     (their own data arrived), null = every one; `clock`: the time axis moved — only
     on-screen tracks that are not offline. Hidden tab: nothing. */
  let frame = null, frameKeys = new Set(), frameAll = false, frameClock = true;
  function scheduleDraw(keys, clock) {
    if (keys) for (const k of keys) frameKeys.add(k); else frameAll = true;
    frameClock = frameClock && !!clock;
    if (frame != null || document.hidden) return;
    frame = requestAnimationFrame(() => {
      frame = null;
      const all = frameAll, only = frameKeys, onClock = frameClock;
      frameKeys = new Set(); frameAll = false; frameClock = true;
      if (all || only.size) draw(all ? null : only, onClock);
    });
  }
  function onScreen(el) {
    const top = tracksEl.scrollTop, bottom = top + tracksEl.clientHeight;
    const y = el.offsetTop - tracksEl.offsetTop;
    return y + el.offsetHeight >= top && y <= bottom;
  }

  function draw(only, clock) {
    drawRuler();
    drawSessions();
    drawOverview();
    tracksEl.querySelectorAll('.track').forEach((trackEl) => {
      const d = S.devices.get(trackEl.dataset.device);
      if (!d) return;
      paintControls(trackEl, d.key);
      if (only && !only.has(d.key)) return;
      if (!onScreen(trackEl)) { trackEl.dataset.stale = '1'; return; }     // drawn when scrolled to
      if (clock && S.offline[d.key] && !trackEl.dataset.stale) return;     // dead: the clock changes nothing worth a frame
      delete trackEl.dataset.stale;
      const tone = getComputedStyle(trackEl).getPropertyValue('--tone').trim() || '#f4902c';
      drawTicks(trackEl.querySelector('canvas[data-kind=ticks]'), d);
      if (S.folded.has(d.key)) return;
      trackEl.querySelectorAll('.row.lane').forEach((rowEl) => {
        const lane = d.lanes.get(rowEl.dataset.leaf);
        const canvas = rowEl.querySelector('canvas');
        if (!lane || !canvas) return;
        if (lane.kind === 'numeric') drawNumeric(canvas, lane, tone, d); else drawText(canvas, lane, d);
      });
      const traceCanvas = trackEl.querySelector('.row.trace > canvas');
      if (traceCanvas) drawTrace(traceCanvas, d, trackEl.dataset.channel ? Number(trackEl.dataset.channel) : null);
    });
    tracksEl.querySelectorAll('.row.act > canvas').forEach((canvas) => {
      const trackEl = canvas.closest('.track');
      const d = S.devices.get(trackEl.dataset.device);
      if (!d || (only && !only.has(d.key)) || trackEl.dataset.stale || (clock && S.offline[d.key])) return;
      if (d) drawActivity(canvas, d, getComputedStyle(trackEl).getPropertyValue('--tone').trim() || '#f4902c');
    });
    writeValues();
  }

  // capture-timeline-repeats.js — see its header: a repeating reading's Mute / Unmute badge.
  const { loadRepeats, paintRepeats } = window.CaptureTimelineRepeats({ API, S, esc, getJson, tracksEl });

  // capture-timeline-lanes.js — see its header.
  const {
    build, describeAt, writeValues,
  } = window.CaptureTimelineLanes({
    G, LIVE_EVERY_MS, OVERLOAD, S, TONES, TT, X, aliasOf, aliasesOf, bandStyle, clipLabel, esc, fkButtons, fmt, openBtn,
    laneWidth, nameOf, now, num, paintRepeats, runsOf, stamp, timeAtFrac, tracksEl, visible,
  });

  // ------------------------------------------------------------- moving through time
  let seriesTimer = null;
  function setView(from, to, follow) {
    const min = TT.MIN_SPAN, max = 30 * 86400;   // down to 100 µs: a scope's trace opens out to scale
    let span = Math.min(max, Math.max(min, to - from));
    view.follow = !!follow;
    if (view.follow) { to = now(); from = to - span; }
    else if (to > now() + span * 0.05) { to = now() + span * 0.02; from = to - span; }
    view.from = from; view.to = to; view.span = span;
    $('follow').classList.toggle('on', view.follow);
    document.querySelectorAll('[data-span]').forEach((b) => b.classList.toggle('on', Math.abs(Number(b.dataset.span) - span) < 1));
    draw();
    // fetch again when the view leaves what was fetched, or zooms in far enough to want finer buckets
    const f = S.fetched;
    // (under 40 s the series window stays a minute wide — loadSeries — so a deep zoom fetches nothing finer)
    const per = Math.max(span, 40);
    const finer = f && Number.isFinite(f.to) ? (f.to - f.from) / per > 3 : (now() - (f ? f.from : 0)) / per > 3;
    if (!f || from < f.from || (Number.isFinite(f.to) && to > f.to) || finer) {
      clearTimeout(seriesTimer);
      seriesTimer = setTimeout(() => refresh(true), 250);
    }
  }

  function zoom(factor, at) {
    if (view.follow && at == null) { setView(view.to - view.span * factor, view.to, true); return; }   // LIVE zooms about now
    const t = at ?? (view.from + view.to) / 2;
    const from = t - (t - view.from) * factor, to = t + (view.to - t) * factor;
    setView(from, to, view.follow && factor >= 1);
  }

  const timeAtClient = (clientX) => {
    const box = $('ruler').getBoundingClientRect();
    return timeAtFrac((clientX - box.left) / box.width);
  };

  // ------------------------------------------------------------- refreshing
  let busy = false, again = null;
  async function refresh(series) {
    if (busy) { again = again || series; return; }   // one at a time; the last ask runs after
    busy = true;
    try {
      if (view.follow) { view.to = now(); view.from = view.to - view.span; }
      await loadIndex();
      if (series || !S.fetched) await loadSeries();
      // the reads ask again from scratch by themselves when the window reaches further back than they do
      await Promise.all([loadLive().catch(() => {}), loadReads(false).catch(() => {}), loadTraces(!!series).catch(() => {}), loadControls().catch(() => {}), loadSessions().catch(() => {}),
        loadRepeats().catch(() => {}), loadRecord().catch(() => {})]);
      build();
      buildOverview();
      draw();
      status();
    } catch (err) {
      $('status').innerHTML = `<span class="flag">The recorder did not answer — ${esc(err.message)}</span>`;
    } finally {
      busy = false;
      if (again != null) { const s = again; again = null; refresh(s); }
    }
  }

  function status() {
    const shown = visible();
    const lanes = shown.reduce((n, s) => n + s.lanes.length, 0);
    const c = S.counts;
    const k = S.controls.killed.size, f = [...S.controls.focus].filter((key) => !S.controls.killed.has(key)).length;
    $('status').innerHTML = `<b>${shown.length}</b> tracks · <b>${lanes}</b> lanes`
      + (c ? ` · <b>${c.rigs.toLocaleString()}</b> snapshots since start` : '')
      + (f ? ` · <b class="fk-said-f">F ${f}</b> focused` : '')
      + (k ? ` · <b class="fk-said-k">K ${k}</b> killed — not asked, not kept` : '');
  }

  setInterval(() => {
    if (document.hidden) return;                     // paused while nobody can see it
    $('clock').textContent = new Date().toLocaleTimeString();
    if (view.follow) { view.to = now(); view.from = view.to - view.span; scheduleDraw(null, true); }
  }, 1000);
  setInterval(async () => {
    if (document.hidden) return;
    try {
      const [live, reads, traces] = await Promise.all([loadLive(), view.follow ? loadReads(false) : new Set(),
        loadTraces().catch(() => new Set()), loadControls().catch(() => {}),
        loadSessions().catch(() => {}), loadRepeats().catch(() => {}), loadRecord().catch(() => {})]);   // LIVE: the clips grow with the newest reads
      const changed = new Set([...live, ...reads, ...traces]);
      if (traces.size) { build(); if (!view.follow) scheduleDraw(traces); }   // a scope's first snapshot: its TRACE track appears
      drawSessions();
      if (view.follow && changed.size) scheduleDraw(changed); else writeValues();   // only the tracks whose data came in
    } catch (_) { /* next time */ }
  }, LIVE_EVERY_MS);
  setInterval(() => { if (!document.hidden) refresh(view.follow); }, SERIES_EVERY_MS);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(true); });
  tracksEl.addEventListener('scroll', () => scheduleDraw(null), { passive: true });

  // ------------------------------------------------------------- F (FOCUS) and K (KILL)
  function fkButtons() {
    return `<span class="fk" role="group" aria-label="Focus / kill">
      <button class="fk-btn" data-fk="focus" aria-pressed="false">F</button>
      <button class="fk-btn" data-fk="kill" aria-pressed="false">K</button></span>`;
  }
  // capture-timeline-controls.js — see its header.
  const {
    askScale, loadControls, paintControls, press, pressArm, thickness,
  } = window.CaptureTimelineControls({
    $, API, FK, FLASH_MS, FLASH_POLL_MS, S, esc, getJson, scheduleDraw, stamp, status, takeRows,
  });

  /* THE SASH at a track's foot: drag it to make the track taller and the unit read that
     many times as often (js/focus-kill.js); back to its normal height lets the focus go.
     Double-click: normal height. */
  tracksEl.addEventListener('pointerdown', (e) => {
    const sash = e.target.closest('.sash');
    if (!sash || e.button !== 0) return;
    const trackEl = sash.closest('.track'), key = trackEl.dataset.device;
    const lanes = [...trackEl.querySelectorAll(':scope > .row.lane.reading > canvas')];
    const startScale = thickness(key);
    const startPx = lanes.length ? lanes.reduce((n, c) => n + c.clientHeight, 0) : 46 * startScale;
    const y0 = e.clientY;
    e.preventDefault();
    sash.setPointerCapture(e.pointerId);
    sash.classList.add('dragging');
    S.controls.drag = { key, scale: startScale };
    const move = (ev) => { S.controls.drag = { key, scale: FK.dragScale(startScale, startPx, ev.clientY - y0) }; paintControls(trackEl, key); };
    const up = () => {
      sash.removeEventListener('pointermove', move);
      sash.removeEventListener('pointerup', up);
      sash.removeEventListener('pointercancel', up);
      sash.classList.remove('dragging');
      const x = S.controls.drag ? S.controls.drag.scale : startScale;
      S.controls.drag = null;
      if (x !== startScale) askScale(key, x); else paintControls(trackEl, key);
    };
    sash.addEventListener('pointermove', move);
    sash.addEventListener('pointerup', up);
    sash.addEventListener('pointercancel', up);
  });
  // Ⓡ on a track or an item
  tracksEl.addEventListener('click', (e) => {
    const b = e.target.closest('[data-arm]');
    if (!b) return;
    e.stopPropagation();
    pressArm(b.closest('.track'), b.dataset.arm === 'item' ? b.closest('.row.lane').dataset.leaf : null);
  }, true);
  tracksEl.addEventListener('dblclick', (e) => {
    const sash = e.target.closest('.sash');
    if (sash) askScale(sash.closest('.track').dataset.device, 1);
  });

  // capture-timeline-save.js — see its header.
  window.CaptureTimelineSave({
    API, S, aliasOf, aliasesOf, autoAlias, autoName, build, buildOverview, draw, getJson, keep,
    nameOf, press, status, tracksEl,
  });

  // ------------------------------------------------------------- scrubbing and zooming with the mouse
  const cursor = $('cursor');
  function showCursor(clientX) {
    const box = $('ruler').getBoundingClientRect();
    if (clientX < box.left || clientX > box.right) { hideCursor(); return; }
    const arrange = $('arrange').getBoundingClientRect();
    cursor.hidden = false;
    cursor.style.left = `${clientX - arrange.left}px`;
    S.scrub = timeAtClient(clientX);
    const d = new Date(S.scrub * 1000);
    $('cursor-time').textContent = `${d.toLocaleDateString()} ${d.toLocaleTimeString()}`;
    writeValues();
  }
  function hideCursor() { cursor.hidden = true; S.scrub = null; writeValues(); }
  tracksEl.addEventListener('mousemove', (e) => {
    if (e.target.closest('.head')) { if (S.scrub != null) hideCursor(); return; }
    showCursor(e.clientX);
    const rowEl = e.target.closest('.row');
    if (rowEl && S.scrub != null && (S.gantivity || rowEl.classList.contains('trace'))) describeAt(rowEl, S.scrub);
  });
  tracksEl.addEventListener('mouseleave', hideCursor);

  tracksEl.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      zoom(e.deltaY > 0 ? 1.25 : 0.8, timeAtClient(e.clientX));
    } else if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      e.preventDefault();
      const dt = ((e.shiftKey ? e.deltaY : e.deltaX) / laneWidth()) * (view.to - view.from);
      setView(view.from + dt, view.to + dt, false);
    }
  }, { passive: false });

  let drag = null;
  const ruler = $('ruler');
  ruler.addEventListener('mousedown', (e) => { drag = { x: e.clientX, t: timeAtClient(e.clientX) }; });
  window.addEventListener('mousemove', (e) => {
    if (!drag) { if (e.target === ruler) showCursor(e.clientX); return; }
    const arrange = $('arrange').getBoundingClientRect();
    const a = Math.min(drag.x, e.clientX), b = Math.max(drag.x, e.clientX);
    const sel = $('select');
    sel.hidden = b - a < 4;
    sel.style.left = `${a - arrange.left}px`;
    sel.style.width = `${b - a}px`;
  });
  window.addEventListener('mouseup', (e) => {
    if (!drag) return;
    const t = timeAtClient(e.clientX);
    if (Math.abs(e.clientX - drag.x) >= 4) setView(Math.min(drag.t, t), Math.max(drag.t, t), false);
    drag = null;
    $('select').hidden = true;
  });
  ruler.addEventListener('dblclick', () => setView(0, view.span = Number(document.querySelector('[data-span].on')?.dataset.span || 3600), true));

  // THE SPACEMOUSE FLIES THE TIME AXIS (vendor/apk-graph-puck, owner 2026-11-11:
  // "anything with a graph"): slide pans, push down zooms in about the pointer —
  // about now while LIVE — and a button is the double-click above. Panning back
  // to now picks LIVE up again. Lanes keep their own scales: no y range.
  if (window.APKGraphPuck && window.APKGraphPuck.attach) {
    window.APKGraphPuck.attach({
      el: $('arrange'),
      name: 'Capture Timeline',
      plotRect: () => {
        const r = $('ruler').getBoundingClientRect();
        const a = $('arrange').getBoundingClientRect();
        return { left: r.left, top: a.top, width: r.width, height: a.height };
      },
      getView: () => ({ x: [view.from, view.to], y: null }),
      // LIVE stays LIVE while the right edge holds (a zoom about now), and
      // comes back when the hand pans past now; panning back into the past leaves it.
      setView: (v) => setView(v.x[0], v.x[1], (view.follow && v.x[1] >= view.to) || v.x[1] >= now()),
      reset: () => setView(0, view.span = Number(document.querySelector('[data-span].on')?.dataset.span || 3600), true),
      anchorX: () => (view.follow ? 1 : null),
    });
  }
  ruler.addEventListener('mouseleave', () => { if (!drag) hideCursor(); });

  // ------------------------------------------------------------- the transport
  document.querySelectorAll('[data-span]').forEach((b) => b.addEventListener('click', () => {
    const span = Number(b.dataset.span);
    S.fetched = null;
    setView(now() - span, now(), true);
  }));
  $('follow').addEventListener('click', () => { if (!view.follow) S.park = null; setView(view.from, view.from + view.span, !view.follow); });
  $('zoom-in').addEventListener('click', () => zoom(0.5));

  /* ⏺ REC — RECORD is a mode of this window (owner 2026-11-12: "record is just a mode on
     the timeline"): the recorder's RECORD / STOP (POST /api/os/bench/record, retained on
     its RECORD topic — the same switch the taskbar holds). Hazed until the recorder's
     own status says so; never shown recording on a press alone. */
  const recState = { on: null, running: false, asked: null };
  async function loadRecord() {
    const b = await getJson('/api/os/bench/record');
    recState.on = b.recording === true;
    recState.running = !!b.running;
    if (recState.asked && recState.asked.on === recState.on) recState.asked = null;
    paintRecord();
    if (recState.asked && Date.now() / 1000 - recState.asked.at <= FK.ASK_TIMEOUT_S) setTimeout(() => loadRecord().catch(() => {}), 500);
  }
  function paintRecord() {
    const st = FK.stateOf(!!recState.on, recState.asked, Date.now() / 1000);
    const b = $('record');
    b.classList.toggle('on', st === 'on');
    b.classList.toggle('haze', st.startsWith('asking'));
    b.classList.toggle('refused', st === 'refused' || !recState.running);
    b.setAttribute('aria-pressed', String(st === 'on'));
    b.textContent = st === 'on' || st === 'asking-on' ? '⏺ REC' : '⏺ Rec';
    b.title = !recState.running ? 'RECORD: the recorder (Agent-CAPTURE_RECORDER) is not answering — a press is sent, but nothing proves it'
      : { on: 'RECORDING: every unit asked on its cadence and kept, a focused (tall) track as often as it is tall · press to STOP',
          off: 'RECORD: the recorder asks every unit on its cadence and keeps what it says, drawn here as it lands · a focused (tall) track is read and played as often as it is tall, even while stopped',
          'asking-on': 'asked the recorder to RECORD — hazed until it says so', 'asking-off': 'asked the recorder to STOP — hazed until it says so',
          refused: 'the recorder never said it changed — press to ask again' }[st];
  }
  $('record').addEventListener('click', async () => {
    const on = FK.nextOn(FK.stateOf(!!recState.on, recState.asked, Date.now() / 1000));
    recState.asked = { on, at: Date.now() / 1000 };
    paintRecord();
    try {
      await getJson('/api/os/bench/record', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ on }) });
    } catch (err) {
      recState.asked = null;
      $('status').innerHTML = `<span class="flag">RECORD not sent — ${esc(err.message)}</span>`;
    }
    paintRecord();
    setTimeout(() => loadRecord().catch(() => {}), 300);
  });
  $('zoom-out').addEventListener('click', () => zoom(2));
  function setTimeAxis(log) {
    S.logTime = log;
    keep('logTime', log);
    $('time-log').classList.toggle('on', log);
    $('time-lin').classList.toggle('on', !log);
    draw();
  }
  // ▤ GANTIVITY on / off: clips + haze + the activity lane, or the summary drawing alone
  function setGantivity(on) {
    S.gantivity = on;
    keep('gantivity', on);
    $('gantivity').classList.toggle('on', on);
    S.signature = '';
    build(); draw();
    if (on) loadReads(true).then(draw).catch(() => {});
  }
  $('gantivity').addEventListener('click', () => setGantivity(!S.gantivity));
  // ≈ SMOOTH: a centred moving average over that many seconds on every numeric lane, the readings faint under it
  function setSmooth(sec) {
    S.smooth = Number(sec) > 0 ? Number(sec) : 0;
    keep('smooth', S.smooth);
    $('smooth').value = String(S.smooth);
    $('smooth').classList.toggle('on', S.smooth > 0);
    draw();
  }
  $('smooth').addEventListener('change', (e) => setSmooth(e.target.value));
  $('time-log').addEventListener('click', () => setTimeAxis(true));
  $('time-lin').addEventListener('click', () => setTimeAxis(false));
  $('settings').addEventListener('change', (e) => { S.settings = e.target.value; keep('settings', S.settings); build(); draw(); status(); });
  let typing = null;
  $('match').addEventListener('input', (e) => {
    clearTimeout(typing);
    typing = setTimeout(() => { S.match = e.target.value; build(); buildOverview(); draw(); status(); }, 200);
  });
  new ResizeObserver(() => scheduleDraw(null)).observe(tracksEl);

  // ------------------------------------------------------------- start
  const params = new URLSearchParams(location.search);
  S.settings = remember('settings', 'changed');
  $('settings').value = S.settings;
  S.match = params.get('match') || '';
  $('match').value = S.match;
  if (params.has('log')) S.logTime = params.get('log') !== '0';
  $('time-log').classList.toggle('on', S.logTime);
  $('time-lin').classList.toggle('on', !S.logTime);
  if (params.has('smooth')) S.smooth = Math.max(0, Number(params.get('smooth')) || 0);
  if (![...$('smooth').options].some((o) => Number(o.value) === S.smooth)) $('smooth').add(new Option(`≈ ${S.smooth} s`, String(S.smooth)));
  $('smooth').value = String(S.smooth);
  $('smooth').classList.toggle('on', S.smooth > 0);
  if (params.has('gantivity')) S.gantivity = params.get('gantivity') !== '0';
  $('gantivity').classList.toggle('on', S.gantivity);
  const span = Number(params.get('span')) || 3600;
  view.span = span; view.to = now(); view.from = view.to - span;
  document.querySelectorAll('[data-span]').forEach((b) => b.classList.toggle('on', Number(b.dataset.span) === span));
  // ?device=&ts= — opened on a rig (Recording's snapshot): parked there, the window around it
  const atTs = Number(params.get('ts'));
  if (params.get('device') && atTs) {
    S.park = { device: params.get('device'), ts: atTs };
    if (now() - atTs > span * 0.9) { view.follow = false; view.to = atTs + span / 2; view.from = view.to - span; $('follow').classList.remove('on'); }
  }
  window.CaptureTimelineState = { S, view, fmt };   // read by js/lane-stats.js (avg · 10 s min / max)
  refresh(true);
})();
