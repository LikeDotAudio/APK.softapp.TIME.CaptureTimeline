# Smoke test — TIME.CaptureTimeline

Is `TIME.CaptureTimeline` deployed? Written by `.apk.scripts/smoke.py` from the module's own shape; what each check means is in that script's header.

← [Wiki home](../README.md)

**❌ FAIL** — 1/3 checks, since 2026-11-04 23:43 EST

| Check | Target | Result | Detail |
|---|---|---|---|
| pushed | origin | ❌ | no upstream branch |
| web | [index.html](https://apk.audio/APK%3ASoftapps/TIME/TIME.CaptureTimeline/index.html) | ❌ | HTTPError: HTTP Error 404: Not Found |
| app | `OS/Capture Timeline` → `PODS/POD.THIN/Softapps/TIME/TIME.CaptureTimeline/index.html` | ✅ | present |

Re-run: `python3 .apk.scripts/smoke.py PODS/POD.THIN/Softapps/TIME/TIME.CaptureTimeline`

<!-- smoke:sig 7f557c096272 since 2026-11-04 23:43 EST -->
