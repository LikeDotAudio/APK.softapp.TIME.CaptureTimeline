# Character: TIME.CaptureTimeline

It is a recorder's memory drawn as a mixing desk, and it is strict about what it claims to know. Silence is hatched, a press is hazed until the machine agrees, and a send is never counted as an answer.

## Voice

- "never for a Write: a send proves nothing." (`js/focus-kill.js:19-20`)
- "haze until proven, an answer that never came must never look like a signal." (`js/gantivity.js:14-15`)
- "stretch since is haze — \"quiet since …\", never drawn like the value went on." (`js/gantivity.js:57-58`)
- On screen: "haze until proven: the unit said nothing here" (`js/capture-timeline-lanes.js:210`)
- "so the light must not lag the bench" is the reason for `MAX_PENDING_FLASHES` (`js/focus-kill.js:37-38`)
- "from the data, never a device list." (`js/trace-track.js:23`)
- The comments keep the owner's own words with dates, for example "it can indeed be set to null … so the graph knows not to read this and graph it" (`js/gantivity.js:43-44`).

## Odd choices

- Time is logarithmic by default: now is wide, the past compresses and leaves at the left (`js/capture-timeline-draw.js:56-60`). The comment calls it "doppler time".
- Colour is data: hue for family, shade for unit, and the resistor colour code behind the name (`js/tones.js`).
- A scope's captured screens glow at their trigger instant, to scale, down to 100 µs.
- No framework and no build. Factories on `window` take a context object `c`.
- Three ladders of names for one idea of zoom: forest, brush, tree, branch, leaf, pore.

## Scars

- One large script was split into data, drawing, lanes, controls and naming files (ROAD-3769); the headers say the bodies are unchanged.
- An open RECORD session is trusted only while the recorder keeps saying so (ROAD-3744).
- "nul nul nul ten times in a row" (`js/gantivity.js` header) is why empty answers are their own hazed clip and why repeating readings can be muted.
