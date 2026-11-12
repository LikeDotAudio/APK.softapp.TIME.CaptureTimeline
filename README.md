# 🎚️ Capture Timeline

The capture recorder (WEB.OsApi `capture_recorder.py`) laid out like a DAW arrange window.

| DAW | here |
| --- | --- |
| timelines | on top, every track at a glance: one tick per captured rig, red where it turned dead (moved here from Recording). Click a tick: the **playhead parks on that rig** and every lane shows its value then; Esc or ● LIVE lets go. Click a name: its track |
| track | one recorded device (`visa/DMM/34401A/DevttyUSB0`), named by a person or by family · model · port; its own row is one tick per captured rig, red where it turned dead |
| lane | one value at that capture point — a reading (`Reading/…`) or a setting NAB ALL read (`Nab/…`). Numbers: min/max band + mean line; words: clips, one per value held |
| track name | the **alias** — what that value is measuring ("Rail +12 V"). Type it in the lane's head; it is saved into the device's setup, timestamped (`POST /api/os/captures/setup {device, aliases: {leaf: alias}}`), `''` forgets it |
| transport | 10m · 1h · 6h · 24h · 7d, ● LIVE (right edge = now, values keep arriving), zoom |

Hover anywhere on the lanes: every head shows what its value was at that moment. Drag on the ruler to zoom into a stretch, double-click it for the whole window; Ctrl/⌘ + wheel zooms about the cursor, Shift + wheel pans. **S** solos a track, ▾ folds it. `?match=` filters, `?span=` (seconds) picks the window, `?device=…&ts=…` opens parked on that rig.

Reads only `/api/os/captures*`: `timeline` (devices, ticks), `peak` (each value's series), `setups` (aliases), `recording` (values now, every 3 s). No server of its own.

Opened in the OS as **Artifacts ▸ Captured ▸ Capture Timeline** (`OS/Capture Timeline/display.json`). Baked into WEB.Frontend-Assets: after an edit, `up-stack.sh WEB.Frontend-Assets`.

<!-- wiki:smoke -->
**Smoke test** — ✅ PASS 3/3 since 2026-11-12 00:15 EST — [results](Documentation/%F0%9F%A7%A9Manual%20and%20Artifacts/SMOKE.md)
<!-- /wiki:smoke -->
