// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.

/*
 * CAPTURE TIMELINE — naming: saving a track's name and its lane aliases into
 * the device's setup, and the inputs that edit them.
 *
 * Split out of js/capture-timeline.js (ROAD-3769), whose IIFE these were
 * closures of. It calls this factory once, handing over what the code reads
 * of it (`c`), and takes back what the rest of it calls; the bodies are
 * unchanged. Loaded before js/capture-timeline.js.
 */
window.CaptureTimelineSave = function (c) {
  'use strict';
  const {
    API, S, aliasOf, aliasesOf, autoAlias, autoName, build, buildOverview, draw, getJson, keep,
    nameOf, press, status, tracksEl,
  } = c;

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
};
