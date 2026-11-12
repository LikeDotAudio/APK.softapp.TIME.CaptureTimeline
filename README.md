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
| **F / K** | (owner 2026-11-12) two tiny buttons stacked beside every track's name, between the name and its lane — on the Timelines rows and on each track header. **F FOCUS**: the recorder reads that unit back to back (READ ALWAYS, ROUND ROBIN — one exchange in flight, behind the relay and any asker whose turn has come); the row turns yellow and the F light flashes once per **answered** exchange (a kept reply row, never a Write). **K KILL**: nothing of the recorder's own asked of the unit, nothing it says kept, until K is pressed again; the row is struck through and dimmed. Both live in the recorder, retained per unit (`POST /api/os/captures/focus|kill`); a press is hazed until `GET /api/os/captures/controls` says the recorder honours it. Keyed by the recorder's unit key, never an IP |
| **Repeating readings** | (owner 2026-11-12: "the recorder should be aware that its values are repeating and suggest muting the record of it") a lane the recorder says stored the same value 10 times in a row (a NULL counts) reads **repeating ×N — mute?** with **Mute**; a muted lane reads **muted · changes only** with **Unmute** — still read and shown live, stored only when it changes plus one row an hour, asked alone every 10 min instead of in the stack. The recorder decides (CAPTURE.Recorder `src/repeats.rs`); the page shows `GET /api/os/captures/repeats` and POSTs `mute` — hazed until the recorder says so (`js/repeats.js`) |
| **Smooth** | (owner 2026-11-12) the ≈ Smooth menu (off · 1 s … 15 m, or `?smooth=<seconds>`, remembered) puts a centred moving average over that many seconds on every numeric lane (`Gantivity.smooth`, time-weighted so an uneven cadence averages the same stretch everywhere). The readings stay drawn faint under it and the lane says "~N mean": the smoothed line is derived, never shown as what the unit said. It never averages across a gap |
| **Offline / the gap** | (owner 2026-11-12) a unit the recorder tombstoned (status `offline`: dead, or unproven for 5 min) is greyed, says "offline since …", its dead stretch hatched, no ticks. The one stored NULL the recorder writes when the gap starts is the line's end (`Gantivity.GAP`): no clip, no point, no line across it (`Gantivity.segments`) |
| **Low cost** | every draw batched into one animation frame and only for what changed: a track redraws when its own data arrives, the clock redraws only on-screen live tracks (never an offline one), lines and ticks decimated to the pixel width (`Gantivity.decimate`), an offline unit not fetched again, everything paused while the tab is hidden. Measured on the full bench (19 tracks, 267 lanes, headless Chrome, 30 s, LIVE 1 h): 4.8 % → 2.7 % CPU, script 1.6 % → 0.4 % |

Hover anywhere on the lanes: every head shows what its value was at that moment. Drag on the ruler to zoom into a stretch, double-click it for the whole window; Ctrl/⌘ + wheel zooms about the cursor, Shift + wheel pans. **S** solos a track, ▾ folds it. `?match=` filters, `?span=` (seconds) picks the window, `?device=…&ts=…` opens parked on that rig.

Reads only `/api/os/captures*`: `timeline` (devices, ticks), `peak` (each value's series), `reads` (the raw rows behind the Gantivity clips, the newest `READS_LIMIT` per device — further back than those, a lane draws the summary and the activity lane is hazed), `setups` (aliases), `recording` (values now, every 3 s), `controls` (F / K honoured), `repeats` (repeating / muted readings) — and POSTs `focus` / `kill` / `mute`. No server of its own.

Record sessions are not drawn: the recorder keeps only whether RECORD is on now (its status row, overwritten every 10 s), no on/off history, so there is nothing true to draw them from.

`npm test` — node unit tests of the Gantivity arithmetic (`js/gantivity.js`: runs, haze, activity, smoothing) of F / K (`js/focus-kill.js`: the focus light per answer, haze until proven) and of the repeating-reading badge (`js/repeats.js`), no dependencies.

Opened in the OS as **Artifacts ▸ Captured ▸ Capture Timeline** (`OS/Capture Timeline/display.json`). Baked into WEB.Frontend-Assets: after an edit, `up-stack.sh WEB.Frontend-Assets`.

<!-- wiki:smoke -->
**Smoke test** — ✅ PASS 3/3 since 2026-11-12 00:40 EST — [results](Documentation/%F0%9F%A7%A9Manual%20and%20Artifacts/SMOKE.md)
<!-- /wiki:smoke -->
