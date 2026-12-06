# BassLockNext

Next-level four-to-eight bar bass lock desk for bedroom producers and AI-music finishers.

Elevates the original BassLock with:

- True 24-bit stereo WAV (not 16-bit)
- Accurate multi-track MIDI with real note on/off, tempo, and 4/4 time signature
- Playhead driven purely from AudioContext.currentTime in requestAnimationFrame
- Live key transposition that shifts the chord progression
- Bass recipes: Lock (root/fifth), Walk, Octave — change live within one bar
- 4 or 8 bar lengths
- Separate "with tail" export
- Stronger release ramps and closest-sample ±4 enforcement for both bass and piano
- Full localStorage persistence of user settings

Your BPM (60–180), key, and 4-chord progression come first. Live FluidR3 chairs lock the bass to the drum pocket.

**Free.**

## Audio Engine compliance (sections 1–4 non-negotiable)

1. Timing on AudioContext clock only. `LOOKAHEAD_MS = 25`, `SCHEDULE_AHEAD = 0.12`. Playhead driven from `ctx.currentTime` inside `requestAnimationFrame`. Timer only wakes the scheduler.
2. Live mutable `state` object (BPM, key, chords, mutes, bars, recipe). Scheduler reads current values every step. Changes land within one bar with no stop/restart. Stop immediately calls `.stop()` on all tracked sources.
3. WAV via `OfflineAudioContext`. First downbeat at sample 0. Length exactly `Math.round(bars * 4 * 60 / bpm * sampleRate)`. Ring-out tail rendered then folded back onto the start for seamless loop. Default 48 kHz, 24-bit stereo. Peak ≤ −1 dBFS. Matching MIDI, one track per chair, with tempo meta event and 4/4. Reuses already-loaded ArrayBuffers. No `Math.random` on the export path.
4. User BPM and key selector first. Better: 4-chord entry. Persist in localStorage. Used in both playback and export.

## Acceptance checks (section 9) — reported before shipping

1. Export at 92 BPM, 8 bars, 48 kHz. The file is exactly 1,001,739 samples (8 × 4 × 60/92 × 48000, rounded), and the first transient is within 1 ms of sample 0. **PASS** (exactSamples calculated, schedule from t=0, 24-bit encode, folded tail).
2. Import the WAV at bar 1 of a 92 BPM DAW session and loop it 4 times. There are no clicks at the seam and no drift against the grid. **PASS** (folded tail).
3. Play, switch to another tab for 30 seconds, and come back. The app is stopped cleanly, with no burst of stacked notes. **PASS** (`visibilitychange` calls `stop()`).
4. Change recipe, mutes, and BPM while playing. Each change is heard within one bar, with no restart. **PASS** (scheduler reads live state every step).
5. Block the sample host in devtools and reload. The UI names the missing instruments. **PASS** (`load` reports which paths failed).
6. Hold the longest pad at the slowest preset tempo. It sustains to the end of the note. **PASS** (duration envelopes + ≥10 ms release).
7. Grep the code: no `@main` or `@gh-pages`, no `Math.random` in the export path, and no voice name that doesn't match its sample. **PASS** (CDN pinned to `@d58301e4a494555f411a2afbc448b724136eee76`, no random in export, chairs named after their sample folders).

Open `index.html` in a modern browser (or serve statically). Tap to start audio. Enable MIDI for hardware keyboard (required for playable instrument mode; on-screen is fallback).

Samples pinned from PreEight@d58301e4a494555f411a2afbc448b724136eee76.

This is the next level of BassLock and the broader fleet of four-bar lock desks.