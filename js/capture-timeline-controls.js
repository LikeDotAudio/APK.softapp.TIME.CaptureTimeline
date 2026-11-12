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
    $, API, FK, FLASH_MS, FLASH_POLL_MS, S, esc, getJson, stamp, status,
  } = c;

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

  return {
    loadControls, paintControls, press,
  };
};
