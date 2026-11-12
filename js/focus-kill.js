// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
/*
 * F (FOCUS) and K (KILL) — the two small buttons beside a track's name, stacked
 * between the name and its lane (owner 2026-11-12: "FOCUS turns the device
 * button yellow and makes that API call as fast as it can; this flashes the
 * focus light. The K is the KILL: this should kill the recording and playing
 * of this, and should kill the recording and the ability to record it.").
 *
 * The recorder honours them, not this page (CAPTURE.Recorder src/bench.rs):
 * POST /api/os/captures/{focus,kill} {device, on} puts each retained on the
 * recorder's own topic, and GET /api/os/captures/controls says what the
 * recorder's status says it honours. Between the press and that word the
 * button is HAZED — haze until proven: a press is shown pressed only once the
 * recorder says so.
 *
 * The FOCUS LIGHT flashes once per exchange the unit ANSWERED — a row the
 * recorder kept from a reply (READ ALWAYS's Read, ROUND ROBIN's
 * Reading/RoundRobin/…, NAB ALL's Nab, a Reply) — never for a Write: a send
 * proves nothing.
 *
 * Pure functions only, so `npm test` (test/focus-kill.test.js) proves them.
 * Loaded as a plain script (window.FocusKill) and as a CommonJS module for node.
 */
(function (root) {
  'use strict';

  /* At most this many flashes wait to be shown: a fast unit answers faster
     than a flash can be seen, and the light must not lag the bench. */
  const MAX_PENDING_FLASHES = 6;
  /* How long a press may stay unproven before the button says it was not honoured. */
  const ASK_TIMEOUT_S = 15;

  /** A kept row that an answer put there (proven by the unit's reply), not a send. */
  function isAnswer(row) {
    const leaf = row && typeof row.leaf === 'string' ? row.leaf : '';
    return leaf === 'Read' || leaf === 'Nab' || leaf === 'Reply' || leaf.startsWith('Reading/');
  }

  /**
   * New answers since `cursor` (the newest ts already counted; null = first look,
   * which only sets the cursor — what was kept before the focus is not flashed).
   * Returns { flashes, cursor }.
   */
  function answered(rows, cursor) {
    let newest = cursor;
    let flashes = 0;
    for (const r of rows || []) {
      if (typeof r.ts !== 'number') continue;
      if (cursor != null && r.ts <= cursor) continue;
      if (newest == null || r.ts > newest) newest = r.ts;
      if (cursor != null && isAnswer(r)) flashes += 1;
    }
    return { flashes, cursor: newest };
  }

  /** Flashes waiting, capped: the light shows that answers come, not every one late. */
  function queue(pending, more) {
    return Math.min(MAX_PENDING_FLASHES, Math.max(0, pending) + Math.max(0, more));
  }

  /**
   * One button's state: 'on' | 'off' (honoured), 'asking-on' | 'asking-off'
   * (pressed, the recorder has not said so yet: hazed), 'refused' (pressed
   * longer ago than ASK_TIMEOUT_S and never honoured).
   *   honoured  whether the recorder's status lists the unit
   *   asked     { on, at } of the last press on this page, or null
   */
  function stateOf(honoured, asked, now) {
    if (!asked || asked.on === honoured) return honoured ? 'on' : 'off';
    if (now - asked.at > ASK_TIMEOUT_S) return 'refused';
    return asked.on ? 'asking-on' : 'asking-off';
  }

  /** What a press asks for: the opposite of what the button shows now. */
  function nextOn(state) {
    return !(state === 'on' || state === 'asking-on');
  }

  const FK = { MAX_PENDING_FLASHES, ASK_TIMEOUT_S, isAnswer, answered, queue, stateOf, nextOn };
  if (typeof module !== 'undefined' && module.exports) module.exports = FK;
  else root.FocusKill = FK;
})(typeof window !== 'undefined' ? window : this);
