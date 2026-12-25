# TIME.CaptureTimeline principles

- **A data recorder, drawn.** Every lane is a value the capture recorder kept at a capture point — nothing here is logged by the app itself (`capture_recorder.py`, owner 2026-11-04: "this is NOT a logger of the application").
- **A value is named for what it measures.** The alias is the lane's name; the leaf (`Reading/RoundRobin/VOLT`) is only where it came from. Default = the leaf's last words (`capture_setups.auto_alias`, mirrored in `autoAlias`), so an unnamed lane reads the same on every page.
- **Nothing is asked.** A lane exists because the device reported it; a name is typed only when a person wants one (`save` in `js/capture-timeline.js`). No setup forms.
- **The history is the record.** Each naming is a new timestamped setup (`capture_setups.Store.save`); a later name never rewrites an earlier one, and a save keeps every field it did not send.
- **Kept up.** Values now every 3 s, series every 30 s, the drawing scrolls with the clock while LIVE; a value with no live answer is shown dim, never as if it were current.
- **The server's rules, not a copy of a list.** What is a reading and what is a setting is `routes_capture_setups.describe`'s rule (`roleOf`); no device or leaf names are written into the page.
- **Haze until proven.** In the Gantivity chart a run of readings that said nothing is a hatched, dashed "no answer ×N" clip, never a value; time the fetched reads do not reach is hatched on the activity lane; a clip never stretches across silence (`js/gantivity.js`).
- **A press is not a state.** F, K, R, Mute and Rec are hazed until the recorder reports them (`stateOf` in `js/focus-kill.js`, `badge` in `js/repeats.js`).
- **Cheap to watch.** One animation frame for all draws, decimated lines, no work while the tab is hidden (`js/capture-timeline.js`).
- **A device is named by the recorder's key, never an IP** (`js/focus-kill.js`, `js/tones.js`).
