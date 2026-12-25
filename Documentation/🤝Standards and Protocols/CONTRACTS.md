# Contracts: TIME.CaptureTimeline

The page is a client. The server side is WEB.OsApi (`PODS/POD.THIN/WEB.OsApi/SRC/osapi/`) and the recorder agent CAPTURE.Recorder. All paths are same-origin.

## Manifests

- `display.json`: `id` `TIME-CAPTURE-TIMELINE`, `entry` `index.html`, `tech` `web`, `group` `Artifacts`, `subGroup` `Captured`, `requires.api` `["/api/os/captures", "/api/os/captures/controls"]`, `feeds` `["APK:OS/Recording"]`.
- The launcher place `PODS/POD.THIN/OS/Capture Timeline/display.json` (not in this repository) files it under Ingest & Capture, Recordings, with `topic` `APK.audio/Gui/Display/Capture_Timeline`.

## HTTP, read

| Request | Used for | Caller |
|---|---|---|
| `GET /api/os/captures` | devices, `recorder.counts`, `recorder.offline`, `recorder.traces` | `js/capture-timeline-data.js:27` |
| `GET /api/os/captures/timeline?since=&readings=1&limit=20000` | `lanes` (rig ticks), `attention` | `:28` |
| `GET /api/os/captures/setups` | newest `name` and `aliases` per device | `:29` |
| `GET /api/os/captures/peak?device=&since=&until=&points=` | series per leaf `[ts, mean, min, max]` or word `changes` | `:61` |
| `GET /api/os/captures/recording` | value now, units, `traces` | `:89` |
| `GET /api/os/captures/reads?device=&since=&limit=8000` (+`leaf=` for traces, limit 200) | raw rows `{ts, leaf, value}` | `:132`, `:244` |
| `GET /api/os/captures/sessions?since=` | RECORD sessions | `:264` |
| `GET /api/os/captures/controls` | `focus`, `focus_scale`, `killed`, `armed` | `js/capture-timeline-controls.js:133` |
| `GET /api/os/captures/repeats` | `repeating`, `muted` | `js/capture-timeline-repeats.js:24` |
| `GET /api/os/bench/record` | `recording`, `running` | `js/capture-timeline.js:722` |
| `GET /api/os/captures/peak?device=&since=0&points=1` | lifetime mean per leaf | `js/lane-stats.js:47` |

## HTTP, write

| Request body | Route | Caller |
|---|---|---|
| `{device, name}` or `{device, aliases: {leaf: alias}}` (`''` forgets) | `POST /api/os/captures/setup` | `js/capture-timeline-save.js:41` |
| `{device, on, by, scale?}` (scale 1-10) | `POST /api/os/captures/focus` | `js/capture-timeline-controls.js:173` |
| `{device, on, by}` | `POST /api/os/captures/kill` | `:173` |
| `{device, on, leaves, by}` (`leaves: []` = whole track) | `POST /api/os/captures/arm` | `:88` |
| `{device, leaf, on, by}` | `POST /api/os/captures/mute` | `js/capture-timeline-repeats.js:58` |
| `{on}` | `POST /api/os/bench/record` | `js/capture-timeline.js:748` |

`by` is `capture-timeline`. An error body `{error}` is shown in the status line.

## Data contracts

- Device key: `visa/<Family>/<Model>/<Dev…>`, never an IP address.
- Leaf roles: `Nab/…` is a setting; `Reading/…` is a reading or, for `Get_` and `Read_IDN`, a setting; `Write`/`Read`/`Reply` are wire events; `Trace/…` are screens (`js/capture-timeline.js:184`).
- A `Nab` row is JSON with `leaves: {leaf: text}` (`js/capture-timeline-data.js`, `derive`).
- A stored `null` is the gap marker, not a reading.
- SCPI overload, `|v| >= 9.9e37`, shows as `OL`.

## URL parameters (`js/capture-timeline.js:794-814`)

`match`, `span` (seconds, default 3600), `log=0`, `smooth=<s>`, `gantivity=0`, `device` with `ts` (opens held at that rig).

## Browser storage

`localStorage['capture-timeline.<key>']` for `folded`, `settings`, `logTime`, `gantivity`, `smooth` (`js/capture-timeline.js:130-134`).

## Window messages (`js/capture-timeline.js:274-283`)

- Sent to the OS shell: `{apkos:'device', action:'open-console', prefix, label}`, where `prefix` is `APK.audio/System/Protocols/<protocol>/Device/<rest of key>`.
- Received: `{apkos:'device', action:'no-console', prefix, why}`.
- SpaceMouse: `{apkos:'puck', action:'move'|'button'}` through `vendor/apk-graph-puck`.

## Shared code used

- `../../../APK:OS/Recording/trace-graph.js` (`window.APKTraceGraph`), the OS page's own scope drawing.
- `vendor/apk-graph-puck/apk-graph-puck.js`, a generated copy.

## Pure modules (global in the page, CommonJS under Node)

`gantivity.js` (`window.Gantivity`), `focus-kill.js` (`window.FocusKill`), `repeats.js` (`window.RepeatBadges`), `trace-track.js` (`window.TraceTrack`), `tones.js` (`window.Tones`), `lane-stats.js` (`window.LaneStats`).

| Tunable | Value | Module |
|---|---|---|
| `RUN_TOLERANCE` | 1e-4 | gantivity |
| `RUN_GAP_FACTOR`, `RUN_GAP_MIN_S` | 3, 30 s | gantivity |
| `ACTIVITY_GAP_S` | 5 s | gantivity |
| `QUIET_AFTER_S`, `SESSION_QUIET_S` | 10 s, 30 s | gantivity |
| `F_SCALE`, `MAX_SCALE`, `SNAP_BELOW` | 4, 10, 1.15 | focus-kill |
| `ASK_TIMEOUT_S` | 15 s | focus-kill, repeats |
| `TRACE_SCALE`, `MIN_SPAN`, `KEEP` | 2, 100 µs, 600 | trace-track |
| `LIVE_EVERY_MS`, `SERIES_EVERY_MS`, `FLASH_POLL_MS` | 3 s, 30 s, 400 ms | capture-timeline |

## Commands

`npm test` = `node --test test/*.test.js`: 55 tests of the pure modules.

## Not used

The page has no `describe()` call, no MQTT client and no server of its own.
