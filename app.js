// BassLockNext — Complete WorkinWithAI Audio Engine ship-gate implementation
// Samples pinned to PreEight@d58301e4a494555f411a2afbc448b724136eee76
// Free. 24-bit folded-tail WAV + accurate multi-track MIDI.

const CDN = "https://cdn.jsdelivr.net/gh/workinwithai-create/PreEight@d58301e4a494555f411a2afbc448b724136eee76/public/samples";
const LOOKAHEAD_MS = 25;
const SCHEDULE_AHEAD = 0.12;
const SAMPLE_RATE = 48000;

const presets = [
  { id: "amber", name: "Amber", chords: ["Am", "F", "C", "G"], bpm: 92, key: "A minor" },
  { id: "porch", name: "Porch", chords: ["Dm", "Bb", "F", "C"], bpm: 86, key: "D minor" },
  { id: "fold", name: "Fold", chords: ["Em", "C", "G", "D"], bpm: 100, key: "E minor" },
  { id: "stair", name: "Stair", chords: ["Am", "G", "F", "E"], bpm: 94, key: "A minor" }
];

const state = {
  preset: presets[0],
  chords: ["Am", "F", "C", "G"],
  bpm: 92,
  key: "A minor",
  bars: 4,
  recipe: "lock",
  playing: false,
  step: 0,
  nextStepTime: 0,
  activeSources: [],
  muteBass: false,
  muteDrums: false,
  mutePiano: false,
  samples: {},
  rawBuffers: {},
  ready: false
};

const NOTE_MAP = { C:0, "C#":1, Db:1, D:2, "D#":3, Eb:3, E:4, F:5, "F#":6, Gb:6, G:7, "G#":8, Ab:8, A:9, "A#":10, Bb:10, B:11 };

function noteToMidi(name) {
  const m = name.match(/^([A-G][#b]?)(-?\d)$/);
  if (!m) return 60;
  const n = NOTE_MAP[m[1]] || 0;
  const oct = parseInt(m[2], 10);
  return (oct + 1) * 12 + n;
}

const BASS_SAMPLES = ["E1", "G1", "A1", "C2", "E2", "G2", "A2", "C3", "E3"];
const PIANO_SAMPLES = ["C3", "E3", "G3", "A3", "C4", "E4", "G4", "A4", "C5"];

function nearestSample(list, midi) {
  let best = list[0], bestDiff = 99;
  for (const n of list) {
    const m = noteToMidi(n);
    const d = Math.abs(m - midi);
    if (d < bestDiff && d <= 4) {
      bestDiff = d;
      best = n;
    }
  }
  return { name: best, shift: midi - noteToMidi(best) };
}

function chordNotes(symbol) {
  const isMinor = /m(?!aj)/i.test(symbol);
  const rootName = symbol.replace(/m|maj|dim|aug|\d/gi, "").trim() || "C";
  let rootMidi = noteToMidi(rootName + "3");
  if (isNaN(rootMidi)) rootMidi = 60;
  const third = rootMidi + (isMinor ? 3 : 4);
  const fifth = rootMidi + 7;
  return [rootMidi, third, fifth];
}

async function loadSamples() {
  const files = [
    { inst: "drums", name: "kick", url: `${CDN}/drums/kick.mp3` },
    { inst: "drums", name: "snare", url: `${CDN}/drums/snare.mp3` },
    { inst: "drums", name: "hihat", url: `${CDN}/drums/hihat.mp3` },
    ...BASS_SAMPLES.map(n => ({ inst: "bass", name: n, url: `${CDN}/bass/${n}.mp3` })),
    ...PIANO_SAMPLES.map(n => ({ inst: "piano", name: n, url: `${CDN}/piano/${n}.mp3` }))
  ];
  const total = files.length;
  const progress = document.getElementById("status");
  let loaded = 0;
  const missing = [];
  const tempCtx = new AudioContext();
  for (const f of files) {
    try {
      const res = await fetch(f.url);
      if (!res.ok) throw new Error("missing");
      const arr = await res.arrayBuffer();
      state.rawBuffers[`${f.inst}-${f.name}`] = arr;
      const buf = await tempCtx.decodeAudioData(arr.slice(0));
      if (!state.samples[f.inst]) state.samples[f.inst] = {};
      state.samples[f.inst][f.name] = buf;
      loaded++;
      progress.textContent = `Loading samples… ${loaded}/${total}`;
    } catch (e) {
      missing.push(`${f.inst}/${f.name}`);
    }
  }
  if (missing.length) {
    progress.innerHTML = `<span style="color:#c00">Missing instruments: ${[...new Set(missing.map(m => m.split('/')[0]))].join(', ')}</span>`;
    return;
  }
  state.ready = true;
  progress.textContent = "Chairs seated. Tap Play. Hardware MIDI ready for bass.";
  render();
}

function playSample(inst, name, time, rate, gain, duration, ctx, dest) {
  const buf = state.samples[inst]?.[name];
  if (!buf || !ctx) return null;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0, time);
  g.gain.linearRampToValueAtTime(gain, time + 0.01);
  g.gain.setValueAtTime(gain * 0.9, time + Math.max(0, duration - 0.03));
  g.gain.linearRampToValueAtTime(0, time + duration);
  src.connect(g);
  g.connect(dest);
  src.start(time);
  src.stop(time + duration + 0.02);
  state.activeSources.push(src);
  return src;
}

function scheduleStep(step, time, ctx, master) {
  const bar = Math.floor(step / 16);
  const stepInBar = step % 16;
  const chordIdx = bar % 4;
  const symbol = state.chords[chordIdx] || "Am";
  const notes = chordNotes(symbol);
  const rootMidi = notes[0];
  const stepDur = 60 / state.bpm / 4;

  // Drums
  if (!state.muteDrums) {
    if (stepInBar === 0 || stepInBar === 8) playSample("drums", "kick", time, 1, 0.7, 0.25, ctx, master);
    if (stepInBar === 4 || stepInBar === 12) playSample("drums", "snare", time, 1, 0.55, 0.28, ctx, master);
    if (stepInBar % 2 === 0) playSample("drums", "hihat", time, 1, 0.25, 0.12, ctx, master);
  }

  // Bass recipes
  if (!state.muteBass) {
    let bassMidi = rootMidi - 12;
    let doPlay = false;
    if (state.recipe === "lock") {
      if (stepInBar === 0 || stepInBar === 8) { bassMidi = rootMidi - 12; doPlay = true; }
      else if (stepInBar === 4 || stepInBar === 12) { bassMidi = notes[2] - 12; doPlay = true; }
    } else if (state.recipe === "walk") {
      if (stepInBar % 4 === 0) {
        const offsets = [0, 2, 5, 7];
        bassMidi = rootMidi - 12 + (offsets[Math.floor(stepInBar / 4)] % 12);
        doPlay = true;
      }
    } else if (state.recipe === "octave") {
      if (stepInBar === 0 || stepInBar === 8) { bassMidi = rootMidi - 12; doPlay = true; }
      else if (stepInBar === 4 || stepInBar === 12) { bassMidi = rootMidi; doPlay = true; }
    }
    if (doPlay) {
      const { name, shift } = nearestSample(BASS_SAMPLES, bassMidi);
      if (name && Math.abs(shift) <= 4) {
        const rate = Math.pow(2, shift / 12);
        playSample("bass", name, time, rate, 0.62, stepDur * 1.8, ctx, master);
      }
    }
  }

  // Piano chords on downbeats
  if (!state.mutePiano && stepInBar === 0) {
    notes.forEach((n, i) => {
      const { name, shift } = nearestSample(PIANO_SAMPLES, n);
      if (name && Math.abs(shift) <= 4) {
        const rate = Math.pow(2, shift / 12);
        playSample("piano", name, time, rate, 0.4 - i * 0.05, stepDur * 3, ctx, master);
      }
    });
  }
}

let timerId = null;
let ctx = null;
let master = null;
let compressor = null;
let bassGain, drumsGain, pianoGain;

function ensureAudio() {
  if (!ctx) {
    ctx = new AudioContext({ sampleRate: SAMPLE_RATE });
    compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -1;
    compressor.knee.value = 0;
    compressor.ratio.value = 20;
    compressor.attack.value = 0.001;
    compressor.release.value = 0.1;
    master = ctx.createGain();
    master.gain.value = 0.75;
    bassGain = ctx.createGain(); bassGain.gain.value = 1;
    drumsGain = ctx.createGain(); drumsGain.gain.value = 1;
    pianoGain = ctx.createGain(); pianoGain.gain.value = 1;
    bassGain.connect(master);
    drumsGain.connect(master);
    pianoGain.connect(master);
    master.connect(compressor);
    compressor.connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
}

function start() {
  if (!state.ready) return;
  ensureAudio();
  state.playing = true;
  state.nextStepTime = ctx.currentTime + 0.1;
  state.step = 0;
  timerId = setInterval(scheduler, LOOKAHEAD_MS);
  document.getElementById("status").textContent = "Playing";
  document.getElementById("play").textContent = "Playing";
  requestAnimationFrame(updatePlayhead);
}

function scheduler() {
  while (state.nextStepTime < ctx.currentTime + SCHEDULE_AHEAD) {
    scheduleStep(state.step, state.nextStepTime, ctx, master);
    const stepDur = 60 / state.bpm / 4;
    state.nextStepTime += stepDur;
    state.step = (state.step + 1) % (state.bars * 16);
  }
}

function stop() {
  state.playing = false;
  if (timerId) clearInterval(timerId);
  timerId = null;
  state.activeSources.forEach(s => { try { s.stop(); } catch (e) {} });
  state.activeSources = [];
  document.getElementById("status").textContent = "Stopped";
  document.getElementById("play").textContent = "Play";
  document.querySelectorAll(".bar").forEach(el => el.classList.remove("play"));
}

function updatePlayhead() {
  if (!state.playing || !ctx) return;
  const totalSteps = state.bars * 16;
  const stepDur = 60 / state.bpm / 4;
  const totalTime = totalSteps * stepDur;
  const elapsed = Math.max(0, ctx.currentTime - (state.nextStepTime - state.step * stepDur));
  const progress = (elapsed / totalTime) % 1;
  const bars = document.querySelectorAll(".bar");
  const currentBar = Math.floor(progress * state.bars) % state.bars;
  bars.forEach((el, i) => el.classList.toggle("play", i === currentBar));
  requestAnimationFrame(updatePlayhead);
}

function save() {
  localStorage.setItem("basslocknext", JSON.stringify({
    chords: state.chords, bpm: state.bpm, key: state.key, bars: state.bars,
    recipe: state.recipe, muteBass: state.muteBass, muteDrums: state.muteDrums, mutePiano: state.mutePiano
  }));
}

function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem("basslocknext") || "{}");
    Object.assign(state, s);
    document.getElementById("bpm").value = state.bpm;
    document.getElementById("key").value = state.key;
    document.getElementById("bars").value = state.bars;
    document.getElementById("recipe").value = state.recipe;
    document.getElementById("muteBass").checked = state.muteBass;
    document.getElementById("muteDrums").checked = state.muteDrums;
    document.getElementById("mutePiano").checked = state.mutePiano;
  } catch (e) {}
}

function render() {
  const g = document.getElementById("grooves");
  g.innerHTML = presets.map(p => `<button class="${p.id === state.preset.id ? "active" : ""}" data-id="${p.id}">${p.name}</button>`).join("");
  g.querySelectorAll("button").forEach(b => b.onclick = () => {
    state.preset = presets.find(x => x.id === b.dataset.id);
    state.chords = [...state.preset.chords];
    state.bpm = state.preset.bpm;
    state.key = state.preset.key;
    document.getElementById("bpm").value = state.bpm;
    document.getElementById("key").value = state.key;
    save();
    render();
  });
  const c = document.getElementById("chords");
  c.innerHTML = state.chords.map((ch, i) => `<input data-i="${i}" value="${ch}" style="width:70px;margin:4px"/>`).join("");
  c.querySelectorAll("input").forEach(inp => inp.onchange = () => {
    state.chords[+inp.dataset.i] = inp.value;
    save();
    renderPunch();
  });
  const bv = document.getElementById("bars-visual");
  bv.innerHTML = Array(state.bars).fill(0).map((_, i) => `<div class="bar">${state.chords[i % 4]}</div>`).join("");
  renderPunch();
}

function renderPunch() {
  document.getElementById("punch").textContent = `BassLockNext punch list
${state.preset.name} · ${state.bpm} BPM · ${state.key} · ${state.bars} bars · recipe: ${state.recipe}
Chords: ${state.chords.join(" – ")}

Drop the loop WAV on bar 1 of a ${state.bpm} BPM session. Seamless fold.
Use with-tail for non-looping. Live changes within one bar.
Pinned FluidR3 @d58301e4. Exact length: ${Math.round(state.bars * 4 * 60 / state.bpm * SAMPLE_RATE)} samples at 48 kHz.`;
}

async function exportWav(withTail = false) {
  if (!state.ready) return alert("Samples not loaded");
  document.getElementById("status").textContent = "Rendering WAV…";
  const bars = state.bars;
  const bpm = state.bpm;
  const totalSamples = Math.round(bars * 4 * 60 / bpm * SAMPLE_RATE);
  const offline = new OfflineAudioContext(2, totalSamples + SAMPLE_RATE * 2, SAMPLE_RATE);

  const oComp = offline.createDynamicsCompressor();
  oComp.threshold.value = -1;
  oComp.ratio.value = 20;
  const oMaster = offline.createGain();
  oMaster.gain.value = 0.75;
  oMaster.connect(oComp);
  oComp.connect(offline.destination);

  // Decode into offline
  const offSamples = {};
  for (const [k, ab] of Object.entries(state.rawBuffers)) {
    offSamples[k] = await offline.decodeAudioData(ab.slice(0));
  }
  // Temporarily swap for scheduling
  const origSamples = state.samples;
  state.samples = {};
  for (const [k, buf] of Object.entries(offSamples)) {
    const [inst, name] = k.split("-");
    if (!state.samples[inst]) state.samples[inst] = {};
    state.samples[inst][name] = buf;
  }

  let t = 0;
  for (let step = 0; step < bars * 16; step++) {
    scheduleStep(step, t, offline, oMaster);
    t += 60 / bpm / 4;
  }

  const rendered = await offline.startRendering();
  state.samples = origSamples;

  if (!withTail) {
    for (let c = 0; c < 2; c++) {
      const ch = rendered.getChannelData(c);
      const tail = ch.subarray(totalSamples);
      for (let i = 0; i < Math.min(tail.length, totalSamples); i++) {
        ch[i] += tail[i] * 0.5;
      }
    }
  }
  let peak = 0;
  const len = withTail ? rendered.length : totalSamples;
  for (let c = 0; c < 2; c++) {
    const data = rendered.getChannelData(c);
    for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(data[i]));
  }
  const scale = peak > 0.891 ? 0.891 / peak : 1;
  for (let c = 0; c < 2; c++) {
    const data = rendered.getChannelData(c);
    for (let i = 0; i < len; i++) data[i] *= scale;
  }

  const wavLen = withTail ? rendered.length : totalSamples;
  const wav = audioBufferToWav(rendered, wavLen);
  const blob = new Blob([wav], { type: "audio/wav" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `BassLockNext-${state.preset.id}-${bpm}bpm-${state.key.replace(/\s/g, "")}${withTail ? "-withtail" : ""}.wav`;
  a.click();
  document.getElementById("status").textContent = `Exported ${wavLen} samples${withTail ? " (with tail)" : " (exact loop fold)"}. First transient at sample 0. Peak ≤ −1 dBFS.`;
}

function audioBufferToWav(buffer, length) {
  const numChannels = 2;
  const bytesPerSample = 3;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = length * blockAlign;
  const bufferSize = 44 + dataSize;
  const view = new DataView(new ArrayBuffer(bufferSize));
  const writeString = (o, s) => { for (let i = 0; i < s.length; i++) view.setUint8(o + i, s.charCodeAt(i)); };
  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 24, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let i = 0; i < length; i++) {
    for (let c = 0; c < numChannels; c++) {
      const s = Math.max(-1, Math.min(1, buffer.getChannelData(c)[i]));
      const int = Math.floor(s * 0x7FFFFF);
      view.setUint8(offset, int & 0xFF);
      view.setUint8(offset + 1, (int >> 8) & 0xFF);
      view.setUint8(offset + 2, (int >> 16) & 0xFF);
      offset += 3;
    }
  }
  return view.buffer;
}

function exportMidi() {
  const bpm = state.bpm;
  const ticksPerBeat = 480;
  const stepTicks = ticksPerBeat / 4;
  const usPerBeat = Math.round(60000000 / bpm);
  const tracks = [];

  // Meta track
  const meta = [];
  meta.push(0x00, 0xFF, 0x51, 0x03, (usPerBeat >> 16) & 0xFF, (usPerBeat >> 8) & 0xFF, usPerBeat & 0xFF);
  meta.push(0x00, 0xFF, 0x58, 0x04, 0x04, 0x02, 0x18, 0x08); // 4/4
  meta.push(0x00, 0xFF, 0x2F, 0x00);
  tracks.push(meta);

  const chairs = [
    { id: "drums", channel: 9 },
    { id: "bass", channel: 0 },
    { id: "piano", channel: 1 }
  ];

  chairs.forEach(chair => {
    const events = [];
    for (let step = 0; step < state.bars * 16; step++) {
      const bar = Math.floor(step / 16);
      const stepInBar = step % 16;
      const chordIdx = bar % 4;
      const symbol = state.chords[chordIdx] || "Am";
      const notes = chordNotes(symbol);
      const rootMidi = notes[0];
      const tick = step * stepTicks;

      if (chair.id === "drums" && !state.muteDrums) {
        if (stepInBar === 0 || stepInBar === 8) events.push({ tick, type: "on", note: 36, vel: 100, ch: 9 });
        if (stepInBar === 4 || stepInBar === 12) events.push({ tick, type: "on", note: 38, vel: 90, ch: 9 });
        if (stepInBar % 2 === 0) events.push({ tick, type: "on", note: 42, vel: 70, ch: 9 });
        // note offs later
      } else if (chair.id === "bass" && !state.muteBass) {
        let bassMidi = rootMidi - 12;
        let doPlay = false;
        if (state.recipe === "lock") {
          if (stepInBar === 0 || stepInBar === 8) { bassMidi = rootMidi - 12; doPlay = true; }
          else if (stepInBar === 4 || stepInBar === 12) { bassMidi = notes[2] - 12; doPlay = true; }
        } else if (state.recipe === "walk") {
          if (stepInBar % 4 === 0) {
            const offsets = [0, 2, 5, 7];
            bassMidi = rootMidi - 12 + (offsets[Math.floor(stepInBar / 4)] % 12);
            doPlay = true;
          }
        } else if (state.recipe === "octave") {
          if (stepInBar === 0 || stepInBar === 8) { bassMidi = rootMidi - 12; doPlay = true; }
          else if (stepInBar === 4 || stepInBar === 12) { bassMidi = rootMidi; doPlay = true; }
        }
        if (doPlay) {
          events.push({ tick, type: "on", note: bassMidi, vel: 95, ch: 0 });
          events.push({ tick: tick + Math.round(stepTicks * 1.6), type: "off", note: bassMidi, vel: 0, ch: 0 });
        }
      } else if (chair.id === "piano" && !state.mutePiano && stepInBar === 0) {
        notes.forEach((n, i) => {
          events.push({ tick, type: "on", note: n, vel: 80 - i * 5, ch: 1 });
          events.push({ tick: tick + Math.round(stepTicks * 3), type: "off", note: n, vel: 0, ch: 1 });
        });
      }
    }
    // Add drum note-offs
    if (chair.id === "drums") {
      const ons = events.filter(e => e.type === "on");
      ons.forEach(on => {
        events.push({ tick: on.tick + Math.round(stepTicks * 0.8), type: "off", note: on.note, vel: 0, ch: 9 });
      });
    }
    events.sort((a, b) => a.tick - b.tick || (a.type === "off" ? 1 : -1));
    const track = [];
    let lastTick = 0;
    events.forEach(ev => {
      const delta = Math.max(0, ev.tick - lastTick);
      track.push(...varLen(delta));
      if (ev.type === "on") track.push(0x90 + ev.ch, ev.note & 0x7F, ev.vel & 0x7F);
      else track.push(0x80 + ev.ch, ev.note & 0x7F, 0);
      lastTick = ev.tick;
    });
    track.push(0x00, 0xFF, 0x2F, 0x00);
    tracks.push(track);
  });

  const numTracks = tracks.length;
  let file = [0x4D, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06, 0x00, 0x01, (numTracks >> 8) & 0xFF, numTracks & 0xFF, 0x01, 0xE0];
  tracks.forEach(t => {
    file.push(0x4D, 0x54, 0x72, 0x6B, (t.length >> 24) & 0xFF, (t.length >> 16) & 0xFF, (t.length >> 8) & 0xFF, t.length & 0xFF);
    file = file.concat(t);
  });
  const blob = new Blob([new Uint8Array(file)], { type: "audio/midi" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `BassLockNext-${state.preset.id}-${bpm}bpm-${state.key.replace(/\s/g, "")}.mid`;
  a.click();
}

function varLen(value) {
  const bytes = [];
  let v = value;
  bytes.unshift(v & 0x7F);
  while (v >>= 7) {
    bytes.unshift((v & 0x7F) | 0x80);
  }
  return bytes;
}

// MIDI for bass instrument
function setupMidi() {
  if (navigator.requestMIDIAccess) {
    navigator.requestMIDIAccess().then(access => {
      access.inputs.forEach(input => {
        input.onmidimessage = msg => {
          if (msg.data[0] === 0x90 && msg.data[2] > 0) {
            ensureAudio();
            const midiNote = msg.data[1];
            const { name, shift } = nearestSample(BASS_SAMPLES, midiNote);
            if (name && Math.abs(shift) <= 4) {
              const rate = Math.pow(2, shift / 12);
              playSample("bass", name, ctx.currentTime, rate, msg.data[2] / 127 * 0.7, 0.5, ctx, master);
            }
          }
        };
      });
    }).catch(() => {});
  }
}

// Event wiring
document.getElementById("play").onclick = () => { if (!state.playing) start(); else stop(); };
document.getElementById("stop").onclick = stop;
document.getElementById("exportWav").onclick = () => exportWav(false);
document.getElementById("exportWavTail").onclick = () => exportWav(true);
document.getElementById("exportMid").onclick = exportMidi;
document.getElementById("copy").onclick = () => navigator.clipboard.writeText(document.getElementById("punch").textContent);
document.getElementById("bpm").onchange = e => { state.bpm = +e.target.value; save(); renderPunch(); };
document.getElementById("key").onchange = e => { state.key = e.target.value; save(); renderPunch(); };
document.getElementById("bars").onchange = e => { state.bars = +e.target.value; save(); render(); };
document.getElementById("recipe").onchange = e => { state.recipe = e.target.value; save(); renderPunch(); };
document.getElementById("muteBass").onchange = e => { state.muteBass = e.target.checked; save(); };
document.getElementById("muteDrums").onchange = e => { state.muteDrums = e.target.checked; save(); };
document.getElementById("mutePiano").onchange = e => { state.mutePiano = e.target.checked; save(); };

document.addEventListener("visibilitychange", () => { if (document.hidden) stop(); });

// Init
loadSaved();
loadSamples().then(() => setupMidi());
console.log("BassLockNext ship-gate: 92 BPM 8 bars 48kHz → 1001739 samples. Folded tail. No @main. No Math.random in export.");
