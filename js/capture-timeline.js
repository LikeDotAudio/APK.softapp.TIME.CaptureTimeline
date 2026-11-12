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
    match: '',
    signature: '',
    scrub: null,
    park: null,               // { device, ts } the rig the playhead is parked on
    // F / K: what the recorder says it honours, and this page's presses not yet proven
    controls: { focus: new Set(), killed: new Set(), asked: { focus: new Map(), kill: new Map() }, loaded: false },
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
      d = { key, ticks: [], attention: [], lanes: new Map(), last: 0, reads: null, runs: new Map(), events: [], busy: [], gaps: new Map() };
      S.devices.set(key, d);
    }
    return d;
  }
  const nameOf = (d) => (S.setups[d.key] && S.setups[d.key].name) || autoName(d.key);
  const aliasesOf = (d) => (S.setups[d.key] && S.setups[d.key].aliases) || {};
  const aliasOf = (d, leaf) => aliasesOf(d)[leaf] || autoAlias(leaf);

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
    const c = summary.recorder && summary.recorder.counts;
    S.counts = c;
    S.offline = (summary.recorder && summary.recorder.offline) || {};
  }

  async function loadSeries() {
    const width = Math.max(200, laneWidth());
    const points = Math.max(60, Math.min(1000, Math.round(width / 2)));
    const span = view.to - view.from;
    const from = view.from - span * 0.25;   // a margin either side: a small pan needs no fetch
    const to = view.follow ? null : view.to + span * 0.25;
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
    d.gaps = gaps;
    d.events = events;
    d.busy = G.activity(events);
  }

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
          if (S.settings === 'changed' && l.distinct < 2 && l.changes.length < 2) return false;
        }
        return whole || aliasOf(d, l.leaf).toLowerCase().includes(m) || l.leaf.toLowerCase().includes(m);
      }).sort((a, b) => (a.role === b.role ? aliasOf(d, a.leaf).localeCompare(aliasOf(d, b.leaf)) : a.role === 'reading' ? -1 : 1));
      if (whole || lanes.length) out.push({ d, lanes });
    }
    return out;
  }

  // ------------------------------------------------------------- the arrange window
  const tracksEl = $('tracks');
  const laneWidth = () => $('ruler').clientWidth;

  function build() {
    const shown = visible();
    const signature = (S.gantivity ? 'G|' : '') + shown.map(({ d, lanes }) => `${d.key}${S.folded.has(d.key) ? '-' : '+'}:${lanes.map((l) => l.leaf).join(',')}`).join('|');
    if (signature === S.signature) return;
    if (tracksEl.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;   // never under a hand
    S.signature = signature;
    if (!shown.length) {
      tracksEl.innerHTML = `<div class="empty">${S.devices.size ? 'Nothing matches.' : 'Nothing recorded in this window yet.'}</div>`;
      return;
    }
    tracksEl.innerHTML = shown.map(({ d, lanes }, i) => {
      const tone = TONES[[...S.devices.keys()].sort().indexOf(d.key) % TONES.length];
      const named = !!(S.setups[d.key] && S.setups[d.key].name);
      return `<div class="track${S.folded.has(d.key) ? ' folded' : ''}" data-device="${esc(d.key)}" style="--tone:${tone}">
        <div class="row dev"><div class="head">
          <div class="line1">
            <button class="fold" title="Fold / unfold its lanes">${S.folded.has(d.key) ? '▸' : '▾'}</button>
            <input class="name${named ? '' : ' auto'}" data-field="name" value="${esc(nameOf(d))}" title="What you call this device — saved, timestamped">
            <button class="solo${S.solo.has(d.key) ? ' on' : ''}" title="Solo: show only soloed tracks">S</button>
          </div>${fkButtons()}
          <div class="key">${esc(d.key)} · ${lanes.length} lanes</div><span class="off"></span><span class="said"></span>
        </div><canvas data-kind="ticks"></canvas></div>
        ${S.gantivity ? `<div class="row act"><div class="head">
            <div class="line1"><span class="act-name" title="When the unit was being asked or answering: every exchange the recorder heard (Write / Read / Reply) a tick, exchanges closer than ${G.ACTIVITY_GAP_S} s one busy bar, an error red; the gaps are the unit idle">Activity</span><span class="value"></span></div>
          </div><canvas data-kind="activity"></canvas></div>` : ''}
        ${lanes.map((l) => {
          const aliased = !!aliasesOf(d)[l.leaf];
          return `<div class="row lane ${l.role}" data-leaf="${esc(l.leaf)}"><div class="head">
            <div class="line1">
              <input class="name${aliased ? '' : ' auto'}" data-field="alias" value="${esc(aliasOf(d, l.leaf))}"
                     title="What this value is measuring — type to name it, empty to forget (${esc(l.leaf)})">
              <span class="value"></span>
            </div>
            <div class="leaf">${esc(l.leaf)}</div><span class="said"></span>
          </div><canvas data-kind="${l.kind}"></canvas></div>`;
        }).join('')}
      </div>`;
    }).join('');
  }

  // ------------------------------------------------------------- the timelines (every track at a glance)
  const ovEl = $('ov-rows');
  const toneOf = (key) => TONES[[...S.devices.keys()].sort().indexOf(key) % TONES.length];
  let ovSignature = '';
  function buildOverview() {
    const shown = visible().map(({ d }) => d);
    const sig = shown.map((d) => `${d.key}=${nameOf(d)}`).join('|');
    if (sig === ovSignature) return;
    ovSignature = sig;
    ovEl.innerHTML = shown.length ? shown.map((d) => `<div class="ov-row" data-device="${esc(d.key)}" style="--tone:${toneOf(d.key)}">
        <div class="ov-head"><span class="ov-name" title="${esc(d.key)} — click: its track">${esc(nameOf(d))}</span><span class="off"></span>${fkButtons()}</div><canvas></canvas></div>`).join('')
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

  function laneOf(rowEl) {
    const d = S.devices.get(rowEl.closest('.track').dataset.device);
    return d && rowEl.dataset.leaf ? [d, d.lanes.get(rowEl.dataset.leaf)] : [d, null];
  }

  /* The Gantivity clips of a lane, when the raw reads speak for time t (or
     for any of the view, t omitted); null = draw and read the summary. */
  function runsOf(d, lane, t) {
    if (!S.gantivity || !d || !d.reads) return null;
    const runs = d.runs.get(lane.leaf);
    if (!runs || !runs.length) return null;
    return t == null || t >= d.reads.cover ? runs : null;
  }
  // a clip at t, with a few pixels' slop so a one-reading sliver can be hovered
  function clipNear(list, t) {
    const w = Math.max(1, laneWidth());
    const eps = Math.max(0, t - timeAtFrac(X(t, w) / w - 3 / w));   // three pixels' worth at t, either axis
    return G.runAt(list, t) || list.find((r) => r.from - eps <= t && t <= r.to + eps) || null;
  }

  // value of a lane at a time: its Gantivity clip, the bucket holding it, or the last word said before it
  function valueAt(lane, t, d) {
    const runs = runsOf(d, lane, t);
    if (runs) {
      const r = G.runAt(runs, t);
      return r ? (r.haze ? { haze: r.count } : r.value) : null;   // between clips nothing was heard
    }
    if (lane.kind === 'numeric') {
      const live = lane.live.filter((p) => p[0] <= t).pop();
      const s = lane.series;
      let lo = 0, hi = s.length - 1, at = -1;
      while (lo <= hi) { const mid = (lo + hi) >> 1; if (s[mid][0] <= t) { at = mid; lo = mid + 1; } else hi = mid - 1; }
      const b = at >= 0 && t - s[at][0] <= lane.bucket * 1.5 ? s[at] : null;
      if (live && (!b || live[0] >= b[0])) return t - live[0] <= LIVE_EVERY_MS / 1000 * 3 ? live[1] : null;
      return b ? b[1] : null;
    }
    const c = lane.changes.filter((p) => p[0] <= t).pop();
    return c ? c[1] : null;
  }

  function writeValues() {
    tracksEl.querySelectorAll('.row.lane').forEach((rowEl) => {
      const [d, lane] = laneOf(rowEl);
      const el = rowEl.querySelector('.value');
      if (!lane || !el) return;
      let value, cls = '';
      const at = S.scrub != null ? S.scrub : S.park ? S.park.ts : null;
      if (at != null) { value = valueAt(lane, at, d); cls = 'scrub'; }
      else if (S.offline[d.key]) { el.className = 'value stale'; el.textContent = 'offline'; el.title = S.offline[d.key].why; return; }
      else {
        const live = S.live[d.key];
        const r = live && live.rows[lane.leaf];
        value = r ? r.value : lane.now;
        if (!r) cls = 'stale';
      }
      if (value && typeof value === 'object' && value.haze) {   // the playhead is in a hazed clip: it said nothing then
        el.className = `value ${cls} haze`;
        el.textContent = 'no answer';
        el.title = `no answer ×${value.haze} — nothing was said here`;
        return;
      }
      const n = lane.kind === 'numeric' ? num(value) : null;
      const text = n != null ? fmt(n, lane.unit) : (value == null || value === '' ? '—' : String(value));
      const unit = n != null && Math.abs(n) < OVERLOAD ? lane.unit : '';
      el.className = `value ${cls}`;
      el.innerHTML = `${esc(text.length > 24 ? text.slice(0, 23) + '…' : text)}${unit ? `<span class="unit">${esc(unit)}</span>` : ''}`;
      el.title = String(value ?? '');
    });
    // the activity lane's head: busy or idle at the playhead, or now
    tracksEl.querySelectorAll('.row.act').forEach((rowEl) => {
      const d = S.devices.get(rowEl.closest('.track').dataset.device);
      const el = rowEl.querySelector('.value');
      if (!d || !el) return;
      const at = S.scrub != null ? S.scrub : S.park ? S.park.ts : null;
      if (!d.reads) { el.className = 'value stale'; el.textContent = '…'; return; }
      if (at != null) {
        if (at < d.reads.cover) { el.className = 'value scrub haze'; el.textContent = 'not fetched'; return; }
        const b = clipNear(d.busy, at);
        el.className = 'value scrub';
        el.textContent = b ? `busy ×${b.count}${b.errors.length ? ` · ${b.errors.length}✗` : ''}` : 'idle';
        return;
      }
      const last = d.busy[d.busy.length - 1];
      const quiet = last ? now() - last.to : null;
      el.className = `value${last && quiet <= G.ACTIVITY_GAP_S * 2 ? '' : ' stale'}`;
      el.textContent = !last ? 'nothing heard' : quiet <= G.ACTIVITY_GAP_S * 2 ? 'busy' : `idle ${G.duration(quiet)}`;
    });
  }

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
    // GANTIVITY: the clips first, the curve over them — a held value is a clip, its wobble still a line
    const runs = runsOf(d, lane);
    if (runs) drawClips(g, w, h, runs, lane, tone, Math.max(0, X(Math.max(view.from, d.reads.cover), w)));
    const inView = lane.series.filter((b) => b[0] + lane.bucket >= view.from && b[0] <= view.to);
    const live = lane.live.filter((p) => p[0] >= view.from && p[0] <= view.to);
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
    g.strokeStyle = tone; g.lineWidth = 1.5; g.beginPath();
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
    for (const seg of G.segments(points, gaps, gap)) {
      G.decimate(seg, xOf).forEach(([t, v], i) => { const x = X(t, w), y = Y(v); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    }
    g.stroke();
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

  /* THE SESSION LANE (ROAD-3744): when ⏺ RECORD was on, from the recorder's own
     RECORD / STOP edges. A session is a red clip; haze where the recorder has not
     said it is still recording; stopped time is empty. */
  async function loadSessions() {
    const span = view.to - view.from;
    S.sessions = await getJson(`${API}/sessions?since=${view.from - span * 0.25}`);
  }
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
    });
    tracksEl.querySelectorAll('.row.act > canvas').forEach((canvas) => {
      const trackEl = canvas.closest('.track');
      const d = S.devices.get(trackEl.dataset.device);
      if (!d || (only && !only.has(d.key)) || trackEl.dataset.stale || (clock && S.offline[d.key])) return;
      if (d) drawActivity(canvas, d, getComputedStyle(trackEl).getPropertyValue('--tone').trim() || '#f4902c');
    });
    writeValues();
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

  /* The CLIPS of one lane, the way an edit window draws them: a rounded
     block from the run's first reading to the reading that changed it, a
     name bar on top carrying the value, a bright in-edge. A word takes its own
     hue (the same word is the same colour on every lane); a number takes the
     track's tone. A hazed clip is hatched, dashed, dim and named "no answer". */
  function drawClips(g, w, h, runs, lane, tone, left) {
    const end = view.follow ? now() : view.to;
    g.save();
    g.beginPath(); g.rect(left, 0, w - left, h); g.clip();
    g.clearRect(left, 0, w - left, h);
    grid(g, w, h);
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

  /* Hover: the clip or busy bar under the pointer says what it was — value,
     start, end, how long, how many readings (the canvas's own title). */
  function describeAt(rowEl, t) {
    const canvas = rowEl.querySelector('canvas');
    if (!canvas) return;
    const trackEl = rowEl.closest('.track');
    const d = trackEl && S.devices.get(trackEl.dataset.device);
    let text = '';
    if (d && rowEl.classList.contains('act') && d.reads) {
      if (t < d.reads.cover) text = 'not fetched — the raw reads begin later; zoom in or pick a shorter window';
      else {
        const b = clipNear(d.busy, t);
        text = b ? [`busy ${stamp(b.from)} – ${stamp(b.to)} (${G.duration(b.to - b.from)})`,
          `${b.count} exchanges · ${b.asks} asked · ${b.answers} answered`,
          ...(b.errors.length ? [`${b.errors.length} error${b.errors.length > 1 ? 's' : ''}:`, ...b.errors.slice(0, 5).map((e) => `  ${stamp(e.ts)} ${e.what}`)] : [])].join('\n')
          : 'idle — nothing asked or answered';
      }
    } else if (d && rowEl.dataset.leaf) {
      const lane = d.lanes.get(rowEl.dataset.leaf);
      const runs = lane && runsOf(d, lane, t);
      const r = runs && clipNear(runs, t);
      if (r) {
        text = [r.haze ? `no answer ×${r.count}` : clipLabel(r, lane),
          `${stamp(r.from)} – ${stamp(r.to)} (${G.duration(r.to - r.from)})`,
          `${r.count} reading${r.count > 1 ? 's' : ''}`,
          ...(r.haze ? ['haze until proven: the unit said nothing here'] : [])].join('\n');
      } else if (runs) text = 'nothing heard here';
    }
    if (canvas.title !== text) canvas.title = text;
  }

  // ------------------------------------------------------------- the ruler
  function niceStep(w) {
    const want = (view.to - view.from) / Math.max(1, w / 110);
    return STEPS.find((s) => s >= want) || 86400 * Math.ceil(want / 86400);
  }
  function label(t, step) {
    const d = new Date(t * 1000);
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
      : a >= 60 ? `-${+(a / 60).toFixed(1)}m` : `-${a}s`);
    let lastX = Infinity;
    for (const a of [0].concat(STEPS, [259200, 604800, 1209600, 2592000])) {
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

  // ------------------------------------------------------------- moving through time
  let seriesTimer = null;
  function setView(from, to, follow) {
    const min = 10, max = 30 * 86400;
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
    const finer = f && Number.isFinite(f.to) ? (f.to - f.from) / span > 3 : (now() - (f ? f.from : 0)) / span > 3;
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
      await Promise.all([loadLive().catch(() => {}), loadReads(false).catch(() => {}), loadControls().catch(() => {}), loadSessions().catch(() => {})]);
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
      const [live, reads] = await Promise.all([loadLive(), view.follow ? loadReads(false) : new Set(), loadControls().catch(() => {}),
        loadSessions().catch(() => {})]);   // LIVE: the clips grow with the newest reads
      const changed = new Set([...live, ...reads]);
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
  const nowS = () => Date.now() / 1000;
  function fkState(key, which) {
    const honoured = which === 'focus' ? S.controls.focus.has(key) : S.controls.killed.has(key);
    return FK.stateOf(honoured, S.controls.asked[which].get(key) || null, nowS());
  }
  const FK_TITLE = {
    focus: {
      off: 'FOCUS: the recorder reads this unit as fast as the bench allows — back to back, one exchange in flight — and this light flashes per answer',
      on: 'FOCUSED: read back to back; the light flashes once per answer · press to put it back on its own cadence',
      'asking-on': 'asked the recorder to focus — hazed until it says so', 'asking-off': 'asked the recorder to let go of the focus — hazed until it says so',
      refused: 'the recorder never said it focused this unit — is Agent-CAPTURE_RECORDER up? Press to ask again',
    },
    kill: {
      off: 'KILL: stop recording and reading this unit — nothing asked of it (RECORD, NAB ALL, READ ALWAYS, ROUND ROBIN, traces), nothing it says kept — until K is pressed again',
      on: 'KILLED: not asked, not kept · press to let it be recorded again',
      'asking-on': 'asked the recorder to kill — hazed until it says so', 'asking-off': 'asked the recorder to let it record again — hazed until it says so',
      refused: 'the recorder never said it honoured this — is Agent-CAPTURE_RECORDER up? Press to ask again',
    },
  };
  /* Classes on one row (a Timelines row or a track) and its two buttons. */
  function paintControls(rowEl, key) {
    const f = fkState(key, 'focus'), k = fkState(key, 'kill');
    const killed = k === 'on';
    rowEl.classList.toggle('fk-focus', f === 'on' && !killed);
    rowEl.classList.toggle('fk-killed', killed);
    const off = S.offline[key];
    rowEl.classList.toggle('offline', !!off);
    const said = off ? `offline since ${new Date(off.since * 1000).toLocaleString()} — ${off.why}: nothing is read or kept until it answers` : '';
    rowEl.querySelectorAll(':scope > .row.dev > .head > .off, :scope > .ov-head > .off').forEach((el) => {
      if (el.textContent !== (off ? `offline since ${stamp(off.since)}` : '')) el.textContent = off ? `offline since ${stamp(off.since)}` : '';
      el.title = said;
    });
    const fl = S.flash.get(key);
    rowEl.querySelectorAll(':scope > .head [data-fk], :scope > .row.dev > .head [data-fk], :scope > .ov-head [data-fk]').forEach((b) => {
      const st = b.dataset.fk === 'focus' ? f : k;
      b.classList.toggle('on', st === 'on');
      b.classList.toggle('haze', st.startsWith('asking'));
      b.classList.toggle('refused', st === 'refused');
      b.classList.toggle('lit', b.dataset.fk === 'focus' && !!(fl && fl.lit));
      b.setAttribute('aria-pressed', String(st === 'on' || st === 'asking-on'));
      const title = FK_TITLE[b.dataset.fk][st] + (b.dataset.fk === 'focus' && killed ? ' (KILL wins while K is on)' : '');
      if (b.title !== title) b.title = title;
    });
  }
  function paintAll() {
    document.querySelectorAll('.ov-row[data-device], .track[data-device]').forEach((el) => paintControls(el, el.dataset.device));
  }

  /* What the recorder says it honours. While a press waits to be proven, asked again soon. */
  let controlsTimer = null;
  async function loadControls() {
    const body = await getJson(`${API}/controls`);
    S.controls.focus = new Set(body.focus || []);
    S.controls.killed = new Set(body.killed || []);
    S.controls.loaded = true;
    let waiting = false;
    for (const which of ['focus', 'kill']) {
      const set = which === 'focus' ? S.controls.focus : S.controls.killed;
      for (const [key, a] of [...S.controls.asked[which]]) {
        if (a.on === set.has(key)) S.controls.asked[which].delete(key);    // proven
        else if (nowS() - a.at <= FK.ASK_TIMEOUT_S) waiting = true;
      }
    }
    for (const key of [...S.flash.keys()]) if (!focusing(key)) S.flash.delete(key);
    for (const key of S.controls.focus) if (focusing(key) && !S.flash.has(key)) S.flash.set(key, { cursor: null, pending: 0, lit: false, asking: false });
    paintAll();
    status();
    clearTimeout(controlsTimer);
    if (waiting) controlsTimer = setTimeout(() => loadControls().catch(() => {}), 500);
  }
  const focusing = (key) => S.controls.focus.has(key) && !S.controls.killed.has(key);

  async function press(key, which) {
    const on = FK.nextOn(fkState(key, which));
    S.controls.asked[which].set(key, { on, at: nowS() });
    paintAll();
    try {
      await getJson(`${API}/${which}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device: key, on, by: 'capture-timeline' }) });
    } catch (err) {
      S.controls.asked[which].delete(key);
      $('status').innerHTML = `<span class="flag">${which === 'focus' ? 'FOCUS' : 'KILL'} not sent — ${esc(err.message)}</span>`;
      paintAll();
      return;
    }
    clearTimeout(controlsTimer);
    controlsTimer = setTimeout(() => loadControls().catch(() => {}), 300);
  }

  /* THE FOCUS LIGHT: each focused unit's newest kept rows, every FLASH_POLL_MS;
     one flash per answer (FocusKill.answered), never per send. */
  setInterval(() => {
    for (const [key, fl] of S.flash) {
      if (fl.asking) continue;
      fl.asking = true;
      const since = fl.cursor != null ? fl.cursor : nowS() - 2;
      getJson(`${API}/reads?device=${encodeURIComponent(key)}&since=${since}&limit=500`)
        .then((b) => { const r = FK.answered(b.reads || [], fl.cursor); fl.cursor = r.cursor ?? since; fl.pending = FK.queue(fl.pending, r.flashes); })
        .catch(() => {})
        .finally(() => { fl.asking = false; });
    }
  }, FLASH_POLL_MS);
  setInterval(() => {
    for (const [key, fl] of S.flash) {
      const lit = !fl.lit && fl.pending > 0;
      if (lit) fl.pending -= 1;
      if (lit === fl.lit) continue;
      fl.lit = lit;
      document.querySelectorAll('.ov-row[data-device], .track[data-device]').forEach((el) => {
        if (el.dataset.device !== key) return;
        el.querySelectorAll('[data-fk="focus"]').forEach((b) => b.classList.toggle('lit', lit));
      });
    }
  }, FLASH_MS);

  // ------------------------------------------------------------- naming
  async function save(input) {
    const trackEl = input.closest('.track');
    const key = trackEl.dataset.device;
    const d = S.devices.get(key);
    const rowEl = input.closest('.row');
    const said = rowEl.querySelector('.said');
    const value = input.value.trim();
    const body = { device: key };
    if (input.dataset.field === 'name') {
      if (value === nameOf(d)) return;
      body.name = value === autoName(key) ? '' : value;
    } else {
      const leaf = rowEl.dataset.leaf;
      const had = aliasesOf(d)[leaf] || '';
      const next = value === autoAlias(leaf) ? '' : value;
      if (next === had) { input.value = aliasOf(d, leaf); return; }
      body.aliases = { [leaf]: next };
    }
    said.textContent = 'saving…';
    try {
      const setup = await getJson(`${API}/setup`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      S.setups[key] = setup;
      said.textContent = 'saved';
      setTimeout(() => { if (said.textContent === 'saved') said.textContent = ''; }, 1500);
      if (input.dataset.field === 'name') { input.value = nameOf(d); input.classList.toggle('auto', !setup.name); }
      else { input.value = aliasOf(d, rowEl.dataset.leaf); input.classList.toggle('auto', !(setup.aliases || {})[rowEl.dataset.leaf]); }
    } catch (err) {
      said.textContent = `not saved — ${err.message}`;
    }
  }

  tracksEl.addEventListener('keydown', (e) => {
    if (e.target.tagName !== 'INPUT') return;
    if (e.key === 'Enter') e.target.blur();
    if (e.key === 'Escape') {
      const d = S.devices.get(e.target.closest('.track').dataset.device);
      const leaf = e.target.closest('.row').dataset.leaf;
      e.target.value = e.target.dataset.field === 'name' ? nameOf(d) : aliasOf(d, leaf);
      e.target.blur();
    }
  });
  tracksEl.addEventListener('focusout', (e) => { if (e.target.tagName === 'INPUT') save(e.target).then(() => { build(); buildOverview(); draw(); }); });

  tracksEl.addEventListener('click', (e) => {
    const trackEl = e.target.closest('.track');
    if (!trackEl) return;
    const key = trackEl.dataset.device;
    const fk = e.target.closest('[data-fk]');
    if (fk) { press(key, fk.dataset.fk); return; }
    if (e.target.classList.contains('fold')) {
      if (S.folded.has(key)) S.folded.delete(key); else S.folded.add(key);
      keep('folded', [...S.folded]);
    } else if (e.target.classList.contains('solo')) {
      if (S.solo.has(key)) S.solo.delete(key); else S.solo.add(key);
    } else return;
    S.signature = '';
    build(); buildOverview(); draw(); status();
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
    if (rowEl && S.scrub != null && S.gantivity) describeAt(rowEl, S.scrub);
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
  refresh(true);
})();
