// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.

/*
 * CAPTURE TIMELINE — the lanes: building the tracks and their lane heads, the
 * value at a moment (scrub, park or now) written into every head, and the
 * hover description of a clip.
 *
 * Split out of js/capture-timeline.js (ROAD-3769), whose IIFE these were
 * closures of. It calls this factory once, handing over what the code reads
 * of it (`c`), and takes back what the rest of it calls; the bodies are
 * unchanged. Loaded before js/capture-timeline.js.
 */
window.CaptureTimelineLanes = function (c) {
  'use strict';
  const {
    G, LIVE_EVERY_MS, OVERLOAD, S, TONES, TT, X, aliasOf, aliasesOf, bandStyle, clipLabel, esc, fkButtons, fmt, openBtn,
    laneWidth, nameOf, now, num, paintRepeats, runsOf, stamp, timeAtFrac, tracksEl, visible,
  } = c;

  function build() {
    const shown = visible();
    const signature = (S.gantivity ? 'G|' : '') + shown.map(({ d, lanes, ch }) => `${d.key}${ch != null ? `#${ch}` : ''}${d.traces && d.traces.length ? '~' : ''}${S.folded.has(d.key) ? '-' : '+'}:${lanes.map((l) => l.leaf).join(',')}`).join('|');
    if (signature === S.signature) return;
    if (tracksEl.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;   // never under a hand
    S.signature = signature;
    if (!shown.length) {
      tracksEl.innerHTML = `<div class="empty">${S.devices.size ? 'Nothing matches.' : 'Nothing recorded in this window yet.'}</div>`;
      return;
    }
    tracksEl.innerHTML = shown.map(({ d, lanes, ch }, i) => {
      const named = !!(S.setups[d.key] && S.setups[d.key].name);
      const chan = ch != null ? `<span class="chan" title="Channel ${ch} of ${esc(nameOf(d))} — its own track: its traces and readings">CH${ch}</span>` : '';
      return `<div class="track${S.folded.has(d.key) ? ' folded' : ''}${ch != null ? ' channel' : ''}" data-device="${esc(d.key)}"${ch != null ? ` data-channel="${ch}"` : ''} style="${bandStyle(d.key, ch)}">
        <div class="row dev"><div class="head">
          <div class="line1">
            <button class="arm-btn" data-arm="track" aria-pressed="false" title="Ⓡ RECORD-ARM">R</button>
            ${openBtn(d.key)}
            <button class="fold" title="Fold / unfold its lanes">${S.folded.has(d.key) ? '▸' : '▾'}</button>
            <input class="name${named ? '' : ' auto'}" data-field="name" value="${esc(nameOf(d))}" title="What you call this device — saved, timestamped">${chan}
            <button class="solo${S.solo.has(d.key) ? ' on' : ''}" title="Solo: show only soloed tracks">S</button>
          </div>${fkButtons()}
          <div class="key">${esc(d.key)} · ${lanes.length} lanes</div><span class="off"></span><span class="said"></span>
        </div><canvas data-kind="ticks"></canvas></div>
        ${S.gantivity ? `<div class="row act"><div class="head">
            <div class="line1"><span class="act-name" title="When the unit was being asked or answering: every exchange the recorder heard (Write / Read / Reply) a tick, exchanges closer than ${G.ACTIVITY_GAP_S} s one busy bar, an error red; the gaps are the unit idle">Activity</span><span class="value"></span></div>
          </div><canvas data-kind="activity"></canvas></div>` : ''}
        ${(d.traceLeaves && d.traceLeaves.size) ? `<div class="row trace"><div class="head">
            <div class="line1"><span class="trace-name" title="TRACE — every screen the recorder captured${ch != null ? ` of CH${ch}` : ''}, glowing at its trigger instant and drawn TO SCALE: zoom in (Linear t) and the waveform opens out at its own time base; the zoom ladder (forest → pore) nested inside it, the finest on top. The screen here: the snapshot at the playhead, or the newest — redrawn from its data">◆ Trace${ch != null ? ` CH${ch}` : ''}</span><span class="value"></span></div>
            <div class="trace-screen"></div>
          </div><canvas data-kind="trace"></canvas></div>` : ''}
        ${lanes.map((l) => {
          const aliased = !!aliasesOf(d)[l.leaf];
          return `<div class="row lane ${l.role}" data-leaf="${esc(l.leaf)}"><div class="head">
            <div class="line1">
              <button class="arm-btn" data-arm="item" aria-pressed="false" title="Ⓡ RECORD-ARM">R</button>
              <input class="name${aliased ? '' : ' auto'}" data-field="alias" value="${esc(aliasOf(d, l.leaf))}"
                     title="What this value is measuring — type to name it, empty to forget (${esc(l.leaf)})">
              <span class="value"></span>
            </div>
            <div class="leaf">${esc(l.leaf)}</div><div class="rep"></div><span class="said"></span>
          </div><canvas data-kind="${l.kind}"></canvas></div>`;
        }).join('')}
        <div class="sash" title="Drag: the track taller, and the unit read that many times as often (F is 4×, 10× back to back) · back to normal height or double-click: let the focus go"></div>
      </div>`;
    }).join('');
    if (paintRepeats) paintRepeats();   // the recorder's word on repeating / muted readings, at once
  }

  function laneOf(rowEl) {
    const d = S.devices.get(rowEl.closest('.track').dataset.device);
    return d && rowEl.dataset.leaf ? [d, d.lanes.get(rowEl.dataset.leaf)] : [d, null];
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
    // the TRACE head: the snapshot at the playhead (or the newest), its instant, its screen redrawn (OS Recording's trace-graph.js)
    tracksEl.querySelectorAll('.row.trace').forEach((rowEl) => {
      const trackEl = rowEl.closest('.track');
      const d = S.devices.get(trackEl.dataset.device);
      const el = rowEl.querySelector('.value');
      if (!d || !el) return;
      const ch = trackEl.dataset.channel ? Number(trackEl.dataset.channel) : null;
      const at = S.scrub != null ? S.scrub : S.park ? S.park.ts : null;
      const mine = (d.traces || []).map((x) => TT.forChannel(x, ch)).filter(Boolean);
      const snap = TT.at(mine, at);
      el.className = `value${at != null ? ' scrub' : ''}${snap ? '' : ' stale'}`;
      el.textContent = snap ? TT.stampMs(snap.ts) : (at != null ? 'none before' : 'no trace yet');
      el.title = snap ? TT.describe(snap) : '';
      const screen = rowEl.querySelector('.trace-screen');
      const said = snap ? String(snap.ts) : '';
      if (screen && screen.dataset.ts !== said) {
        screen.dataset.ts = said;
        if (!snap || !window.APKTraceGraph) screen.replaceChildren();
        else window.APKTraceGraph.draw(screen, TT.forest(snap), { small: true });
      }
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
    } else if (d && rowEl.classList.contains('trace')) {
      const ch = trackEl.dataset.channel ? Number(trackEl.dataset.channel) : null;
      const w = Math.max(1, laneWidth());
      const xt = X(t, w);
      let best = null, bestPx = 6;
      for (const s0 of d.traces || []) {
        const snap = TT.forChannel(s0, ch);
        if (!snap) continue;
        const [a, b] = TT.extent(snap);
        const px = t >= a && t <= b ? 0 : Math.min(Math.abs(X(a, w) - xt), Math.abs(X(b, w) - xt));
        if (px <= bestPx) { best = snap; bestPx = px; }
      }
      text = best ? TT.describe(best) : (d.traceCut != null && t < d.traceCut ? 'not fetched — older snapshots than the newest held; pick a shorter window' : 'no trace captured here');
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

  return {
    build, describeAt, writeValues,
  };
};
