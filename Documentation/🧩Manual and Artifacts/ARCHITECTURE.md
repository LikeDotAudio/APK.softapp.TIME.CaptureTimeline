# TIME.CaptureTimeline architecture

One static page with no build and no server of its own. All data comes from WEB.OsApi through same-origin `/api/os/` calls; the exact list is in [CONTRACTS](../%F0%9F%A4%9DStandards%20and%20Protocols/CONTRACTS.md).

## Files

| File | Holds |
|---|---|
| `js/capture-timeline.js` | state, tracks and overview, ruler, session lane, transport, REC, timers, URL parameters |
| `js/capture-timeline-data.js` | index, series, live values, raw reads, traces, sessions |
| `js/capture-timeline-draw.js` | time axis (linear and log), grid, lanes, clips, activity, trace drawing |
| `js/capture-timeline-lanes.js` | track DOM, value at a moment, hover text |
| `js/capture-timeline-controls.js` | F, K, record-arm, controls poll, focus light |
| `js/capture-timeline-repeats.js` | repeating / muted badges |
| `js/capture-timeline-save.js` | names and aliases |
| `js/gantivity.js`, `focus-kill.js`, `repeats.js`, `trace-track.js`, `tones.js` | pure arithmetic |
| `js/lane-stats.js` | lifetime mean and 10 s min/max beside values |
| `css/capture-timeline.css` | the look |

The split files are factories: `capture-timeline.js` calls each once with the parts it reads and takes back the functions it needs.

## Refresh

- Every 1 s: clock, and the scroll while LIVE.
- Every 3 s: values now, new raw rows, traces, controls, sessions, repeats, RECORD state.
- Every 30 s: the full series.
- A focused unit: its newest rows every 400 ms.
- Nothing runs while the tab is hidden. Draws are batched into one animation frame and only for changed tracks.

## Rendering

One canvas per lane, sized to the device pixel ratio. The DOM is rebuilt only when the set of lanes changes, and never while a name field has focus.
