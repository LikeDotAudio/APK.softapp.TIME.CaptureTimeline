# 🎚️ Capture Timeline

The capture recorder (WEB.OsApi `capture_recorder.py`) laid out like a DAW arrange window.

| DAW | here |
| --- | --- |
| timelines | on top, every track at a glance: one tick per captured rig, red where it turned dead (moved here from Recording). Click a tick: the **playhead parks on that rig** and every lane shows its value then; Esc or ● LIVE lets go. Click a name: its track |
| track | one recorded device (`visa/DMM/34401A/DevttyUSB0`), named by a person or by family · model · port; its own row is one tick per captured rig, red where it turned dead |
| lane | one value at that capture point — a reading (`Reading/…`) or a setting NAB ALL read (`Nab/…`). Numbers: min/max band + mean line; words: clips, one per value held |
| track name | the **alias** — what that value is measuring ("Rail +12 V"). Type it in the lane's head; it is saved into the device's setup, timestamped (`POST /api/os/captures/setup {device, aliases: {leaf: alias}}`), `''` forgets it |
| transport | 10m · 1h · 6h · 24h · 7d, ● LIVE (right edge = now, values keep arriving), zoom, ▤ Gantivity |
| **Gantivity chart** | (owner 2026-11-12: "gantt and activity") an edit window for recorded data. Every run of readings that held one value is one **clip** named by it, from its first reading to the reading that changed it (numbers the same within `RUN_TOLERANCE`, words exactly; never stretched across silence). A run of readings that **said nothing** (null, empty, `null`) is a **hazed clip**, hatched and dashed, "no answer ×N" — haze until proven. Each track opens with an **Activity** lane: every exchange (Write / Read / Reply) a tick, ticks closer than `ACTIVITY_GAP_S` one busy bar, an error Reply red; the gaps are the unit idle. Hover a clip: value, start – end, how long, how many readings. ▤ Gantivity off (or `?gantivity=0`) draws the summary alone |

Hover anywhere on the lanes: every head shows what its value was at that moment. Drag on the ruler to zoom into a stretch, double-click it for the whole window; Ctrl/⌘ + wheel zooms about the cursor, Shift + wheel pans. **S** solos a track, ▾ folds it. `?match=` filters, `?span=` (seconds) picks the window, `?device=…&ts=…` opens parked on that rig.

Reads only `/api/os/captures*`: `timeline` (devices, ticks), `peak` (each value's series), `reads` (the raw rows behind the Gantivity clips, the newest `READS_LIMIT` per device — further back than those, a lane draws the summary and the activity lane is hazed), `setups` (aliases), `recording` (values now, every 3 s). No server of its own.

Record sessions are not drawn: the recorder keeps only whether RECORD is on now (its status row, overwritten every 10 s), no on/off history, so there is nothing true to draw them from.

`npm test` — node unit tests of the Gantivity arithmetic (`js/gantivity.js`: runs, haze, activity), no dependencies.

Opened in the OS as **Artifacts ▸ Captured ▸ Capture Timeline** (`OS/Capture Timeline/display.json`). Baked into WEB.Frontend-Assets: after an edit, `up-stack.sh WEB.Frontend-Assets`.

<!-- wiki:smoke -->
**Smoke test** — ✅ PASS 3/3 since 2026-11-12 00:15 EST — [results](Documentation/%F0%9F%A7%A9Manual%20and%20Artifacts/SMOKE.md)
<!-- /wiki:smoke -->
