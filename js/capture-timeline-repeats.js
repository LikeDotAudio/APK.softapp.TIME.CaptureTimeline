// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.

/*
 * CAPTURE TIMELINE — REPEATING READINGS on the lanes: the recorder's word
 * (GET /api/os/captures/repeats) painted as each lane's badge, and a Mute /
 * Unmute press relayed (POST /api/os/captures/mute). The badge's words and
 * states are js/repeats.js (pure, `npm test`); this only draws them and asks
 * the recorder's word again soon after a press. It asks no instrument.
 *
 * Same factory shape as its siblings: js/capture-timeline.js calls it once
 * with what it reads (`c`) and takes back what the rest of it calls. Loaded
 * before js/capture-timeline.js.
 */
window.CaptureTimelineRepeats = function (c) {
  'use strict';
  const { API, S, esc, getJson, tracksEl } = c;
  const R = window.RepeatBadges;
  const nowS = () => Date.now() / 1000;
  S.repeats = { said: new Map(), asked: new Map() };

  let timer = null;
  async function loadRepeats() {
    const body = await getJson(`${API}/repeats`);
    S.repeats.said = R.index(body);
    const waiting = R.settle(S.repeats.asked, S.repeats.said, nowS());
    paintRepeats();
    clearTimeout(timer);
    if (waiting) timer = setTimeout(() => loadRepeats().catch(() => {}), 1000);
  }

  function paintRepeats() {
    tracksEl.querySelectorAll('.row.lane').forEach((rowEl) => {
      const el = rowEl.querySelector('.rep');
      const trackEl = rowEl.closest('.track');
      if (!el || !trackEl) return;
      const key = R.keyOf(trackEl.dataset.device, rowEl.dataset.leaf);
      const b = R.badge(S.repeats.said.get(key), S.repeats.asked.get(key) || null, nowS());
      const html = b ? `<span class="rep-text">${esc(b.text)}</span>${b.button
        ? `<button class="rep-btn" data-mute="${b.on ? 1 : 0}">${esc(b.button)}</button>` : ''}` : '';
      if (el.innerHTML !== html) el.innerHTML = html;
      el.className = `rep${b ? ` ${b.cls}` : ''}`;
      if (el.title !== (b ? b.title : '')) el.title = b ? b.title : '';
    });
  }

  tracksEl.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-mute]');
    if (!btn) return;
    const rowEl = btn.closest('.row.lane');
    const device = btn.closest('.track').dataset.device;
    const leaf = rowEl.dataset.leaf;
    const on = btn.dataset.mute === '1';
    const key = R.keyOf(device, leaf);
    S.repeats.asked.set(key, { on, at: nowS() });
    paintRepeats();
    try {
      await getJson(`${API}/mute`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ device, leaf, on, by: 'capture-timeline' }) });
    } catch (err) {
      S.repeats.asked.delete(key);
      const el = rowEl.querySelector('.rep-text');
      if (el) el.textContent = `${on ? 'mute' : 'unmute'} not sent — ${err.message}`;
      return;
    }
    clearTimeout(timer);
    timer = setTimeout(() => loadRepeats().catch(() => {}), 600);
  });

  return { loadRepeats, paintRepeats };
};
