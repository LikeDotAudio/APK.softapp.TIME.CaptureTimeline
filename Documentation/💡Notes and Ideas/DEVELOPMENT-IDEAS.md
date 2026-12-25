# Development ideas: TIME.CaptureTimeline

Visible in the code, comments and history. Not a plan; roadmap items live only in the monorepo's root `roadmap.htm`. The code cites ROAD-3744 (session lane), ROAD-3769 (file split) and ROAD-3698 (SpaceMouse on graphs).

- **The recorder is a tape machine.** RECORD, arm, focus, solo and sessions borrow DAW ideas, because a bench log is a multitrack recording.
- **Recorded data as an edit window.** Runs become clips; absence becomes a clip of its own.
- **The page shows, the recorder decides.** Focus, kill, arm and mute are retained in the recorder, so every screen agrees and a reload loses nothing.
- **Attention is a budget.** F and the sash trade read rate for track height; unarmed items are read only when the bench is idle.
- **Cost matters.** Decimation, batching and per-track redraw keep a full bench cheap to watch.
- **One drawing per thing.** The scope screen is redrawn by the OS Recording page's own module and not copied.
