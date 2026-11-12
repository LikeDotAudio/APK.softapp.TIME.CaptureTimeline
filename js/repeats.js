// Part of the APK.audio project — http://APK.audio — made by Anthony Kuzub
// MIT Licence. Free, for everyone, for ever. Full text in LICENSE at the root.
/*
 * REPEATING READINGS — the lane's badge (owner 2026-11-12: "the recorder should be aware
 * that its values are repeating and suggest muting the record of it").
 *
 * The recorder decides, not this page (CAPTURE.Recorder src/repeats.rs): a reading whose
 * stored value was the same repeat_count times in a row (10; a NULL counts) is REPEATING,
 * and GET /api/os/captures/repeats is its word — {repeating: [...], muted: [...]}. This
 * page only shows it and relays a press (POST /api/os/captures/mute {device, leaf, on}):
 *
 *   repeating   "repeating ×N — mute?"  [Mute]
 *   muted       "muted · changes only"  [Unmute]  — still read and shown live; stored only
 *               when it changes plus one row an hour; asked alone every 10 min
 *   pressed     hazed ("muting…") until the recorder's word says so — haze until proven —
 *               and "not honoured" after ASK_TIMEOUT_S without it
 *
 * Pure functions only, so `npm test` (test/repeats.test.js) proves them.
 * Loaded as a plain script (window.RepeatBadges) and as a CommonJS module for node.
 */
(function (root) {
  'use strict';

  /* How long a press may stay unproven before the badge says it was not honoured. */
  const ASK_TIMEOUT_S = 15;

  const keyOf = (device, leaf) => `${device}\u0000${leaf}`;

  /** The recorder's word as one Map: key -> { state: 'repeating' | 'muted', … }. */
  function index(said) {
    const out = new Map();
    for (const r of (said && said.repeating) || []) {
      out.set(keyOf(r.device, r.leaf), { state: 'repeating', count: r.count, value: r.value, since: r.since });
    }
    for (const m of (said && said.muted) || []) {
      out.set(keyOf(m.device, m.leaf), { state: 'muted', since: m.since, why: m.why || '', by: m.by || '', value: m.value });
    }
    return out;
  }

  const shown = (v) => (v == null ? 'NULL' : String(v).length > 32 ? `${String(v).slice(0, 31)}…` : String(v));
  const when = (ts) => (ts ? new Date(ts * 1000).toLocaleString() : '—');

  /**
   * One lane's badge, or null when there is nothing to say.
   *   entry  index(...).get(key) — what the recorder says of this reading
   *   asked  { on, at } of this page's last press on it, or null
   * Returns { cls, text, button (label or null), on (what the button asks), title }.
   */
  function badge(entry, asked, now) {
    const muted = !!(entry && entry.state === 'muted');
    if (asked && asked.on !== muted) {
      if (now - asked.at > ASK_TIMEOUT_S) {
        return { cls: 'refused', text: asked.on ? 'mute not honoured' : 'unmute not honoured', button: asked.on ? 'Mute' : 'Unmute',
                 on: asked.on, title: 'The recorder never said so — is Agent-CAPTURE_RECORDER up? Press to ask again' };
      }
      return { cls: 'haze', text: asked.on ? 'muting…' : 'unmuting…', button: null, on: asked.on,
               title: 'Asked the recorder — hazed until it says so' };
    }
    if (muted) {
      return { cls: 'muted', text: 'muted · changes only', button: 'Unmute', on: false,
               title: `Muted ${when(entry.since)}${entry.by ? ` by ${entry.by}` : ''}${entry.why ? ` (${entry.why})` : ''}: still read and shown live, `
                 + 'stored only when it changes plus one row an hour, asked alone every 10 min · Unmute keeps every reading again' };
    }
    if (entry && entry.state === 'repeating') {
      return { cls: 'repeating', text: `repeating ×${entry.count} — mute?`, button: 'Mute', on: true,
               title: `The same value (${shown(entry.value)}) stored ${entry.count} times in a row since ${when(entry.since)}. `
                 + 'Mute keeps only its changes plus one row an hour; it is still read and shown live, and leaves the stacked query (asked alone every 10 min)' };
    }
    return null;
  }

  /** Presses the recorder has now proven (or that timed out long ago) are forgotten; true while one still waits. */
  function settle(asked, idx, now) {
    let waiting = false;
    for (const [key, a] of [...asked]) {
      const muted = !!(idx.get(key) && idx.get(key).state === 'muted');
      if (a.on === muted || now - a.at > ASK_TIMEOUT_S * 20) asked.delete(key);
      else if (now - a.at <= ASK_TIMEOUT_S) waiting = true;
    }
    return waiting;
  }

  const RB = { ASK_TIMEOUT_S, keyOf, index, badge, settle };
  if (typeof module !== 'undefined' && module.exports) module.exports = RB;
  else root.RepeatBadges = RB;
})(typeof window !== 'undefined' ? window : this);
