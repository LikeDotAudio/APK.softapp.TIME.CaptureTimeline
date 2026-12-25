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
| `GET /api/os/captures/reads?device=&since=&limit=500` | the focus light, every 400 ms per focused unit | `js/capture-timeline-controls.js:193` |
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
| `TRACE_SCALE`, `MIN_SPAN`, `OPEN_PX`, `KEEP` | 2, 100 µs, 8 px, 600 | trace-track |
| `MAX_PENDING_FLASHES` | 6 | focus-kill |
| `WINDOW_S`, `LIFE_EVERY_S` | 10 s, 120 s | lane-stats |
| `READS_LIMIT`, `FLASH_MS` | 8000 rows, 90 ms | capture-timeline |
| `TRACE_LIMIT`, `TRACE_EVERY_MS` | 200 rows per leaf, 10 s | capture-timeline-data |
| `LIVE_EVERY_MS`, `SERIES_EVERY_MS`, `FLASH_POLL_MS` | 3 s, 30 s, 400 ms | capture-timeline |

## Commands

`npm test` = `node --test test/*.test.js`: 55 tests of the pure modules.

## Not used

The page has no `describe()` call, no MQTT client and no server of its own.

## Response fields the page reads

| Route | Fields | Read in |
|---|---|---|
| `/captures` | `devices[{device, readings, last}]`; `recorder.counts.rigs`; `recorder.offline{key: {since, why}}`; `recorder.traces{key: {channels, zoom: {levels[]}}}` | `js/capture-timeline-data.js:32-49`, `js/capture-timeline.js:544` |
| `/timeline` | `lanes{key: [ts]}`; `attention{key: [{ts}]}` | `js/capture-timeline-data.js:32-38` |
| `/setups`; `POST /setup` | `{setups: {key: {name, aliases{leaf: alias}}}}`; the answer of the POST is one setup | `:31`, `js/capture-timeline-save.js:41-42` |
| `/peak` | `records[{recording: {device, leaf, kind, unit, series[[ts, mean, min, max]], bucket_seconds, changes[[ts, word]], distinct, now, last_ts}}]`; with `since=0&points=1` also `mean`, `numeric_count`, `first_ts` | `js/capture-timeline-data.js:69-81`, `js/lane-stats.js:50-52` |
| `/recording` | `devices[{device, ts, readings[{leaf, value, unit}], settings[...], traces{leaf: ...}}]` | `js/capture-timeline-data.js:90-97` |
| `/reads` | `reads[{ts, leaf, value}]`, oldest first | `js/capture-timeline-data.js:133` |
| `/sessions` | `sessions[{from, to, open, unproven, why}]`, `said`, `running` | `js/capture-timeline.js:375`, `js/gantivity.js:272` |
| `/controls` | `focus[]`, `killed[]`, `focus_scale{key: n}`, `armed{key: [leaf]}` (`[]` = whole track) | `js/capture-timeline-controls.js:134-137` |
| `/repeats` | `repeating[{device, leaf, count, value, since}]`, `muted[{device, leaf, since, why, by, value}]` | `js/repeats.js:30-39` |
| `/bench/record` | `recording`, `running` | `js/capture-timeline.js:721-724` |

## Stored value formats

- Reading payload (`Gantivity.valueOf`, `js/gantivity.js:61-99`): JSON with `value` and `unit`, JSON with `raw`, a bare number or word (quotes stripped), a boolean (1 or 0). `""`, `null`, `none`, `nil`, `undefined` mean "said nothing" (haze).
- Wire rows: `Write` is an ask, `Read` and `Reply` are answers. JSON with `command` and `error` marks an error. An empty `Write` is not an exchange (`exchangeOf`).
- Trace row (`Trace/CHAN<n>`, `Trace/Zoom/<level>/CHAN<n>`, or a sweep leaf), JSON: `source`, `points[]` (0..255, at least 2), `start`, `stop`, `x_increment`, `x_unit` (absent or `s` = time; `Hz` = sweep), `y_increment`, `y_origin`, `y_reference`, optional `level` (0..5), `zoom`. Zoom levels: `forest, brush, tree, branch, leaf, pore` (`js/trace-track.js:58-59`, `:134-166`). Volts = `(p - y_reference) * y_increment + y_origin`.
- A channel number comes from the leaf name: `CHAN<n>`, `measure_<n>`, `channel settings <n>`, `CH<n>` (`js/trace-track.js:63-73`).

## Page-internal and host interfaces

| Name | Contract | Kept by |
|---|---|---|
| `window.CaptureTimelineData`, `...Draw`, `...Lanes`, `...Controls`, `...Repeats`, `...Save` | factories; `js/capture-timeline.js` calls each once with its dependencies | first lines of each `js/capture-timeline-*.js` |
| `window.CaptureTimelineState` | `{S, view, fmt}`, read by `js/lane-stats.js` | `js/capture-timeline.js:817` |
| `window.APKTraceGraph.draw(host, {leaf: doc}, {small: true})` | the scope screen in a trace head | `js/capture-timeline-lanes.js:147-148` |
| `window.APKGraphPuck.attach({el, name, plotRect, getView, setView, reset, anchorX})` | SpaceMouse on the time axis | `js/capture-timeline.js:688-704` |
| Class `apk-embedded` on `<html>` | set inside a frame; hides the page title | `index.html:32`, `css/capture-timeline.css` |
| CSS variables `--apk-accent`, `--apk-state-dead` | optional theme from the host, with fallbacks | `css/capture-timeline.css:6` |
| Keys and pointer | Esc leaves a parked playhead or restores a name field; Enter saves a field; Ctrl/Cmd+wheel zooms; Shift+wheel pans; drag and double-click on the ruler | `js/capture-timeline.js:344`, `:652-682` |

A name or alias equal to the automatic one is saved as `''` (`js/capture-timeline-save.js:30-37`). The automatic alias rule copies the server's (`js/capture-timeline.js:164-179`).

## Audit coverage

Line-by-line audit, 2026-12-24.

Files read: `index.html`, `css/capture-timeline.css`, all 12 files in `js/`, all 6 files in `test/`, `display.json`, `package.json`, `.gitignore`, `README.md`.

First-party files not read: none. `vendor/apk-graph-puck/` (generated copy) was not read line by line; only its message and `attach` lines were searched. The pages outside this repository that the code loads or calls (WEB.OsApi routes, `APK:OS/Recording/trace-graph.js`, CAPTURE.Recorder) were not audited: server fields above are what this page reads. Other `Documentation/` pages are not part of this audit.
