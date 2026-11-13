// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.

/*
 * CAPTURE TIMELINE — F (FOCUS) and K (KILL): the per-unit states, painting the
 * buttons and rows, the recorder's controls poll, a press, and the focus light.
 *
 * Split out of js/capture-timeline.js (ROAD-3769), whose IIFE these were
 * closures of. It calls this factory once, handing over what the code reads
 * of it (`c`), and takes back what the rest of it calls; the bodies are
 * unchanged. Loaded before js/capture-timeline.js.
 */
window.CaptureTimelineControls = function (c) {
  'use strict';
  const {
    $, API, FK, FLASH_MS, FLASH_POLL_MS, S, esc, getJson, scheduleDraw, stamp, status, takeRows,
  } = c;

  const nowS = () => Date.now() / 1000;
  function fkState(key, which) {
    const honoured = which === 'focus' ? S.controls.focus.has(key) : S.controls.killed.has(key);
    return FK.stateOf(honoured, S.controls.asked[which].get(key) || null, nowS());
  }
  const FK_TITLE = {
    focus: {
      off: 'FOCUS: the track grows 4× and the recorder reads this unit 4× as often (one exchange in flight) — drag the sash at its foot for any 1–10×, 10× back to back; this light flashes per answer',
      on: 'FOCUSED: read as many times as often as the track is tall; the light flashes once per answer · press to put it back on its own cadence and height',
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
  /* THE TRACK'S THICKNESS (js/focus-kill.js): drawn at the scale shown; a change redraws it. */
  function thickness(key) {
    const drag = S.controls.drag && S.controls.drag.key === key ? S.controls.drag.scale : null;
    return FK.shownScale(drag, S.controls.askedScale.get(key) || null, focusing(key), S.controls.scale.get(key), nowS());
  }
  function paintThickness(trackEl, key) {
    const x = thickness(key);
    if (trackEl.style.getPropertyValue('--scale') === String(x)) return;
    trackEl.style.setProperty('--scale', String(x));
    trackEl.classList.toggle('thick', x > 1);
    const sash = trackEl.querySelector(':scope > .sash');
    if (sash) sash.dataset.scale = x > 1 ? `${x}×` : '';
    scheduleDraw(new Set([key]));
  }

  /* Ⓡ RECORD-ARM: what the recorder honours, or this page's unproven ask (hazed). */
  function armOf(key) {
    const a = S.controls.armAsked.get(key);
    if (a && nowS() - a.at <= FK.ASK_TIMEOUT_S) return { state: a.state, asking: true };
    return { state: S.controls.armed.has(key) ? S.controls.armed.get(key) : null, asking: false, refused: !!a };
  }
  function paintArm(trackEl, key) {
    const { state, asking, refused } = armOf(key);
    trackEl.classList.toggle('armed', state != null);
    trackEl.querySelectorAll('[data-arm]').forEach((b) => {
      const leaf = b.dataset.arm === 'item' ? b.closest('.row.lane').dataset.leaf : null;
      const on = leaf ? FK.leafArmed(state, leaf) : state != null && state.length === 0;
      const part = !leaf && state != null && state.length > 0;
      b.classList.toggle('on', on);
      b.classList.toggle('part', part);
      b.classList.toggle('haze', asking);
      b.classList.toggle('refused', refused && !asking);
      b.setAttribute('aria-pressed', String(on));
      const title = leaf
        ? (on ? 'Ⓡ ARMED: RECORD asks for this on its cadence · press to disarm (best effort when idle)'
          : 'Ⓡ RECORD-ARM this item: asked on its cadence while RECORD is on — unarmed, it is asked only when the bench is idle')
        : (on ? 'Ⓡ ARMED: RECORD asks this unit on its cadence · press to disarm (best effort when idle)'
          : part ? 'Ⓡ some items armed · press to disarm the track'
          : 'Ⓡ RECORD-ARM: RECORD asks this unit on its cadence — unarmed, only when no armed unit is being asked (best effort when idle)');
      const t = asking ? `${title} — asked, hazed until the recorder says so` : refused ? 'the recorder never said it armed this — is Agent-CAPTURE_RECORDER up? Press to ask again' : title;
      if (b.title !== t) b.title = t;
    });
  }
  async function pressArm(trackEl, leaf) {
    const key = trackEl.dataset.device;
    const lanes = [...trackEl.querySelectorAll(':scope > .row.lane')].map((r) => r.dataset.leaf);
    const state = FK.armNext(armOf(key).state, leaf, lanes);
    S.controls.armAsked.set(key, { state, at: nowS() });
    paintArm(trackEl, key);
    try {
      await getJson(`${API}/arm`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device: key, on: state != null, leaves: state || [], by: 'capture-timeline' }) });
    } catch (err) {
      S.controls.armAsked.delete(key);
      $('status').innerHTML = `<span class="flag">Ⓡ not sent — ${esc(err.message)}</span>`;
      paintArm(trackEl, key);
      return;
    }
    clearTimeout(controlsTimer);
    controlsTimer = setTimeout(() => loadControls().catch(() => {}), 300);
  }

  /* Classes on one row (a Timelines row or a track) and its two buttons. */
  function paintControls(rowEl, key) {
    if (rowEl.classList.contains('track')) { paintThickness(rowEl, key); paintArm(rowEl, key); }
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
  let controlsTimer = null, controlsWaiting = false;
  async function loadControls() {
    const body = await getJson(`${API}/controls`);
    S.controls.focus = new Set(body.focus || []);
    S.controls.killed = new Set(body.killed || []);
    S.controls.scale = new Map(Object.entries(body.focus_scale || {}).map(([k, v]) => [k, Number(v)]));
    S.controls.armed = new Map(Object.entries(body.armed || {}));
    for (const [key, a] of [...S.controls.armAsked]) {
      if (FK.sameArm(a.state, S.controls.armed.has(key) ? S.controls.armed.get(key) : null)) S.controls.armAsked.delete(key);
      else if (nowS() - a.at <= FK.ASK_TIMEOUT_S) controlsWaiting = true;
    }
    S.controls.loaded = true;
    for (const [key, a] of [...S.controls.askedScale]) {
      if (FK.scaleProven(a, focusing(key), S.controls.scale.get(key))) S.controls.askedScale.delete(key);
      else if (nowS() - a.at > FK.ASK_TIMEOUT_S) S.controls.askedScale.delete(key);
    }
    let waiting = controlsWaiting;
    controlsWaiting = false;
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

  /* A press of F or K. F on asks for F_SCALE (or `scale`, from the sash); F off puts the height back. */
  async function press(key, which, scale) {
    const on = scale != null ? scale > 1 : FK.nextOn(fkState(key, which));
    S.controls.asked[which].set(key, { on, at: nowS() });
    const x = which === 'focus' ? (on ? scale || FK.F_SCALE : 1) : null;
    if (x != null) S.controls.askedScale.set(key, { scale: x, at: nowS() });
    paintAll();
    try {
      await getJson(`${API}/${which}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device: key, on, by: 'capture-timeline', ...(x != null && on ? { scale: x } : {}) }) });
    } catch (err) {
      S.controls.asked[which].delete(key);
      S.controls.askedScale.delete(key);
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
        .then((b) => {
          const r = FK.answered(b.reads || [], fl.cursor); fl.cursor = r.cursor ?? since; fl.pending = FK.queue(fl.pending, r.flashes);
          // and played as it is recorded: the answers onto the track now (js/capture-timeline-data.js takeRows)
          if (takeRows(key, b.reads || [])) scheduleDraw(new Set([key]));
        })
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

  /* The sash let go at `scale`: focused at it, or — back at normal height — the focus let go. */
  function askScale(key, scale) {
    if (scale > 1) return press(key, 'focus', scale);
    const st = fkState(key, 'focus');
    if (st === 'on' || st === 'asking-on') return press(key, 'focus', 1);
    paintAll();
    return null;
  }

  return {
    askScale, loadControls, paintControls, press, pressArm, thickness,
  };
};
