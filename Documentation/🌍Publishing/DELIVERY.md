# TIME.CaptureTimeline delivery

- Lives at `PODS/POD.THIN/Softapps/TIME/TIME.CaptureTimeline`, a submodule of the APK.audio root (`.gitmodules`); its GitHub repo `LikeDotAudio/APK.softapp.TIME.CaptureTimeline` waits on the repository-creation limit (ROAD-3515).
- Served from the WEB.Frontend-Assets image (every softapp is baked there; Storage-Portal :8080 proxies it). After an edit: `up-stack.sh WEB.Frontend-Assets`.
- Opened in the OS through `OS/Capture Timeline/display.json` (Artifacts ▸ Captured), which `app`-points at this page.
- The alias storage is WEB.OsApi's (`capture_setups.py`); a change there needs `up-stack.sh WEB.OsApi`.

## Releases
- **Released `2.0.0`, tag `v2.0.0`** (2026-11-05, ROAD-3452, the owner's V2) — no SDK pin; every manifest says 2.0.0; GitHub release `v2.0.0`.
