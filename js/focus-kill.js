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
 * THE TRACK'S THICKNESS (owner 2026-11-12: "the F button makes the height of
 * the track 4x in size and increases the frequency of the poll of that device
 * by the scale of the track … when a track is normal height a sash should then
 * focus it"). A track's reading lanes are `scale` times their normal height;
 * the FOCUS press carries that scale and the recorder reads the unit that many
 * times as often (read_active_every_s / scale), 10× being back to back. F is
 * 4×; dragging the sash at a track's foot sets any 1..10; dragged back to its
 * normal height (under SNAP_BELOW) the focus is let go.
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

  /* F's own thickness, the sash's ceiling (back to back), and how close to normal a drag snaps to it. */
  const F_SCALE = 4;
  const MAX_SCALE = 10;
  const SNAP_BELOW = 1.15;

  /** A sash dragged `dy` px from a track `startPx` tall at `startScale`: its new scale, 1..MAX_SCALE in quarters. */
  function dragScale(startScale, startPx, dy) {
    const px = Math.max(1, startPx);
    const x = Math.min(MAX_SCALE, Math.max(1, startScale * (px + dy) / px));
    return x < SNAP_BELOW ? 1 : Math.round(x * 4) / 4;
  }

  /**
   * The thickness a track is drawn at: a sash in the hand first; then a scale this
   * page asked for and the recorder has not said yet ({scale, at}, until
   * ASK_TIMEOUT_S); then the recorder's honoured scale of a focused unit (none said:
   * MAX_SCALE, back to back); unfocused, 1.
   */
  function shownScale(dragging, asked, focused, honoured, now) {
    if (dragging != null) return dragging;
    if (asked && now - asked.at <= ASK_TIMEOUT_S) return asked.scale;
    if (!focused) return 1;
    return Number.isFinite(honoured) ? honoured : MAX_SCALE;
  }

  /** Whether the recorder's word proves an asked scale: focused at it, or let go when 1 was asked. */
  function scaleProven(asked, focused, honoured) {
    if (!asked) return true;
    if (asked.scale <= 1) return !focused;
    return focused && Math.abs((Number.isFinite(honoured) ? honoured : MAX_SCALE) - asked.scale) < 0.01;
  }

  /* Ⓡ RECORD-ARM (owner 2026-11-12: "record should really capture only the ones with
     the record enabled … everything else should be a best effort when idle"). A track's
     arm is null (disarmed: best effort when idle), [] (the whole track) or [leaf, …]
     (those items). An armed unit is asked on its cadence (CAPTURE.Recorder bench.rs). */
  function armNext(state, leaf, lanes) {
    if (leaf == null) return state ? null : [];
    const set = state == null ? new Set() : state.length === 0 ? new Set(lanes) : new Set(state);
    if (set.has(leaf)) set.delete(leaf); else set.add(leaf);
    if (!set.size) return null;
    if (lanes.length && lanes.every((l) => set.has(l))) return [];
    return [...set].sort();
  }
  const leafArmed = (state, leaf) => state != null && (state.length === 0 || state.includes(leaf));
  const sameArm = (a, b) => (a == null || b == null ? a == b
    : a.length === b.length && [...a].sort().every((x, i) => x === [...b].sort()[i]));

  const FK = { armNext, leafArmed, sameArm, MAX_PENDING_FLASHES, ASK_TIMEOUT_S, F_SCALE, MAX_SCALE, SNAP_BELOW, isAnswer, answered, queue, stateOf, nextOn,
    dragScale, shownScale, scaleProven };
  if (typeof module !== 'undefined' && module.exports) module.exports = FK;
  else root.FocusKill = FK;
})(typeof window !== 'undefined' ? window : this);
