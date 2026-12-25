# Manual: Capture Timeline

This manual uses ASD-STE100 Simplified Technical English.

## Purpose

Capture Timeline shows the data of the capture recorder like an audio workstation.
Each recorded device is a track. Each value of the device is a lane. You read, name and control them.

The page stores no data itself. The recorder stores the data.

## Before you start

- The page must come from a portal that forwards `/api/os/`.
- The capture recorder must run.
- Use a current browser.

CAUTION: **Rec**, **F**, **K**, **R** and **Mute** change what the recorder does. They act on real instruments.

## Start

1. In the OS, open **Capture Timeline**.
2. As an alternative, open `/APK:Softapps/TIME/TIME.CaptureTimeline/index.html` on the portal.

## The screen

![The timeline with an empty recorder](../%F0%9F%93%B8Shots/empty-recorder.png)

The picture shows the real page with a stand-in server that returns an empty recorder. No tracks exist, and no device data is in the picture.

| Area | Contents |
|---|---|
| Transport | 10m, 1h, 6h, 24h, 7d, **Rec**, **LIVE**, zoom, Log or Linear time, **Gantivity**, Smooth, settings filter, search, clock |
| Ruler | The time axis |
| Record sessions | When RECORD was on |
| Timelines | One row for each unit, one tick for each captured rig, red where the unit died |
| Tracks | For each unit: head, activity lane, trace lane (scopes), value lanes |

## Read the data

1. Select a time span.
2. Move the pointer over the lanes. Each lane head shows its value at that time.
3. Drag on the ruler to zoom into a part of the time.
4. Double-click the ruler to show the full span again.
5. Hold Ctrl or Command and turn the wheel to zoom at the pointer.
6. Hold Shift and turn the wheel to move in time.
7. Click a tick in Timelines to hold the playhead at that rig. Press Escape to release it.
8. Click a unit name in Timelines to go to its track.

A hatched block shows time with no proven answer. It is not a value.

## Name a unit and a value

1. Click the name field of a track or of a lane.
2. Type what the value measures, for example `Rail +12 V`.
3. Press Enter. The page saves the name with a time stamp.
4. To remove a name, clear the field and press Enter.

## Control the recorder

1. Press **Rec** to start or stop RECORD.
2. Press **R** on a track or a lane to arm it for RECORD.
3. Press **F** to read a unit four times as often. The track becomes four times as tall.
4. Drag the bar at the foot of a track to set 1 to 10 times.
5. Press **K** to stop all reads and all storage for a unit.
6. Press **Mute** on a repeating lane to store only changes.

WARNING: While **K** is on, the data of that unit is lost. It is not stored.

A hazed button shows that the recorder did not yet confirm your press.

## Other controls

- **Gantivity** shows each run of one value as a named clip and adds the activity lane.
- **Smooth** adds a moving average. The readings stay visible below it.
- **S** shows only that track. The triangle folds a track.
- The square with an arrow opens the device panel in the OS.
- With a SpaceMouse, slide to move in time and push to zoom.

## Troubleshooting

| Problem | Cause | Action |
|---|---|---|
| `The recorder did not answer` | No route to `/api/os/captures` | Check that the portal and the recorder run |
| `Nothing recorded in this window yet.` | No data in the span | Select a longer span |
| A button stays hazed, then shows refused | The recorder did not confirm in 15 s | Check the recorder, then press again |
| A track is grey with `offline since` | The unit is dead or unproven for 5 minutes | Check the unit |
| A lane says `no answer` | The unit returned nothing | Check the unit and its interface |
| The activity lane is hatched at the left | The page holds only the newest raw reads | Select a shorter span |
| The open button reports no interface | The OS has no panel for this unit | None |

## Limits

- The page reads at most 8000 raw rows for each unit in one request.
- The page does not work without the recorder.
- A frequency sweep trace shows as a marker only.
- The page pauses its updates while the tab is hidden.
