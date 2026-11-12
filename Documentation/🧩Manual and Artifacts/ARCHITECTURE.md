# TIME.CaptureTimeline architecture

One static page (`index.html`, `css/capture-timeline.css`, `js/capture-timeline.js`, `js/gantivity.js`), no build, no server of its own. Same-origin calls to WEB.OsApi through the portal (`/api/os/` is forwarded):

| call | gives | when |
| --- | --- | --- |
| `GET /api/os/captures` | devices kept, counts | every refresh |
| `GET /api/os/captures/timeline?since=&readings=1` | rig ticks + attention per device (the track rows) | every refresh |
| `GET /api/os/captures/peak?device=&since=&until=&points=` | each leaf's series `[ts, mean, min, max]` or word `changes` (`capture_peak.py`) | on load, on zoom/pan out of the fetched range, every 30 s while LIVE |
| `GET /api/os/captures/reads?device=&since=&limit=8000` | the raw rows (`ts, leaf, value`) behind the Gantivity clips and the activity lane | with the series, then only rows newer than the last one, every 3 s while LIVE |
| `GET /api/os/captures/setups` | each device's newest setup: `name`, `aliases` | every refresh |
| `GET /api/os/captures/recording` | the value now of every reading and setting, with units | every 3 s |
| `POST /api/os/captures/setup {device, name}` / `{device, aliases: {leaf: alias}}` | a new timestamped setup; aliases merge, `''` forgets one | on leaving a name field |

Drawing: one canvas per lane, sized to the device pixel ratio; the DOM is rebuilt only when the set of lanes changes and never while a name field has focus. SCPI's overload answer (9.9E+37) is drawn red and kept out of the scale.

GANTIVITY chart: `js/gantivity.js` holds the arithmetic as pure functions (`runs`, `activity`, `valueOf`, `exchangeOf`), loaded as a plain script and tested by `npm test` (`test/gantivity.test.js`). The raw reads are grouped per leaf (a NAB ALL row expands into its `Nab/…` settings) into runs → clips; the wire leaves `Write` / `Read` / `Reply` into exchanges → busy bars (a Reply with an `error` is red). Tunables are named constants at the top of that module: `RUN_TOLERANCE` (relative, numbers), `RUN_GAP_FACTOR` / `RUN_GAP_MIN_S` (a clip never spans silence), `ACTIVITY_GAP_S`. Where the fetched reads begin later than the view (`READS_LIMIT` cut them), a dashed line marks the edge, lanes draw the summary left of it and the activity lane is hatched.
