# Smoke test — TIME.CaptureTimeline

Is `TIME.CaptureTimeline` deployed? Written by `.apk.scripts/smoke.py` from the module's own shape; what each check means is in that script's header.

← [Wiki home](../README.md)

**❌ FAIL** — 2/3 checks, since 2026-11-12 00:16 EST

| Check | Target | Result | Detail |
|---|---|---|---|
| pushed | [APK.softapp.TIME.CaptureTimeline](https://github.com/LikeDotAudio/APK.softapp.TIME.CaptureTimeline.git) | ❌ | 1 commit(s) not pushed |
| web | [index.html](https://apk.audio/APK%3ASoftapps/TIME/TIME.CaptureTimeline/index.html) | ✅ | HTTP 200 |
| app | `OS/Capture Timeline` → `PODS/POD.THIN/Softapps/TIME/TIME.CaptureTimeline/index.html` | ✅ | present |

Re-run: `python3 .apk.scripts/smoke.py PODS/POD.THIN/Softapps/TIME/TIME.CaptureTimeline`

<!-- smoke:sig 54e197d60a1a since 2026-11-12 00:16 EST -->
