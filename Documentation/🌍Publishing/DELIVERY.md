# TIME.CaptureTimeline delivery

- Lives at `PODS/POD.THIN/Softapps/TIME/TIME.CaptureTimeline`, a submodule of the APK.audio root (`.gitmodules`); its GitHub repo `LikeDotAudio/APK.softapp.TIME.CaptureTimeline` waits on the repository-creation limit (ROAD-3515).
- Served from the WEB.Frontend-Assets image (every softapp is baked there; Storage-Portal :8080 proxies it). After an edit: `up-stack.sh WEB.Frontend-Assets`.
- Opened in the OS through `OS/Capture Timeline/display.json` (Artifacts ▸ Captured), which `app`-points at this page.
- The alias storage is WEB.OsApi's (`capture_setups.py`); a change there needs `up-stack.sh WEB.OsApi`.

## Delivered 2026-11-11 – 2026-11-12

From this repository's own commits (the commit message is the record):

- Capture Timeline: SpaceMouse flies the time axis (vendor/apk-graph-puck, owner 2026-11-11: "anything with a graph") (`376fea6`)
- vendor/apk-graph-puck: re-vendored from WEB.Frontend-Assets (ROAD-3698: the rock's direction is a SpaceMouse setting, consumers.graphs_rock; a shell surface takes the puck buttons) (`4374491`)
- Capture Timeline: log time axis (default, remembered, ?log=0) — now wide, the past compresses; decade minor grid (`e505862`)
- Capture Timeline: the log-time grid flows with the data (`e3f51ed`)
- Capture Timeline: the Timelines (one tick per captured rig, every track at a glance) moved here from Recording — the multitrack recorder; click a tick parks the playhead on that rig, every lane shows its value then (Esc / LIVE lets go); ?device=&ts= opens parked (owner 2026-11-12) (`81611ed`)
- Capture Timeline: the GANTIVITY chart — Gantt + activity, an edit window for recorded data (owner 2026-11-12) (`500a148`)

## Releases
- **Released `2.0.0`, tag `v2.0.0`** (2026-11-05, ROAD-3452, the owner's V2) — no SDK pin; every manifest says 2.0.0; GitHub release `v2.0.0`.
