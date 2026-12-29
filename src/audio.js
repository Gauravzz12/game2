// Thornwall — original procedural audio. Pure WebAudio, no assets.
//
// Usage:
//   const audio = new GameAudio();
//   button.onclick = () => { audio.init(); audio.startMusic("menu"); };
//   audio.play("archer", { volume: 0.8, pan: -0.3 });
//   audio.setMuted(true); audio.setVolume(0.7);
//
// play()/startMusic() before init() are safe: play() no-ops, startMusic()
// remembers the theme and begins once init() runs on a user gesture.

// ---------------------------------------------------------------------------
// Music themes: root note (MIDI), pentatonic-ish scale (semitones), tempo.
// ---------------------------------------------------------------------------
const THEMES = {
  menu:   { root: 60, tempo: 72, scale: [0, 2, 4, 7, 9],  density: 0.70, wave: "triangle", padFilter: 650,  pluckFilter: 2600, melodyVol: 0.050 },
  meadow: { root: 62, tempo: 96, scale: [0, 2, 4, 7, 9],  density: 0.90, wave: "triangle", padFilter: 800,  pluckFilter: 3200, melodyVol: 0.055 },
  desert: { root: 57, tempo: 84, scale: [0, 1, 4, 7, 8],  density: 0.80, wave: "triangle", padFilter: 700,  pluckFilter: 2400, melodyVol: 0.052 },
  frost:  { root: 65, tempo: 76, scale: [0, 2, 3, 7, 9],  density: 0.55, wave: "sine",     padFilter: 1200, pluckFilter: 4200, melodyVol: 0.045 },
  swamp:  { root: 55, tempo: 66, scale: [0, 3, 5, 6, 10], density: 0.65, wave: "triangle", padFilter: 450,  pluckFilter: 1600, melodyVol: 0.050 },
};

// 16-step (one bar of 8th notes) melody contour; -1 = rest, numbers are
// scale degrees (5 wraps to the octave). Rests keep it gentle, not busy.
const MELODY = [0, -1, 2, -1, 4, -1, 3, 2, 0, -1, 2, 4, 5, -1, 4, 3];
// Pad chord roots per bar, as scale degrees: I – IV-ish – V-ish – iii-ish.
const CHORDS = [0, 3, 4, 2];

// Per-sound minimum interval (ms) between repeats. Horde combat fires the
// same sound many times a second; this keeps it from turning to mush.
const INTERVALS = {
  click: 30, place: 60, error: 120, upgrade: 150, sell: 80, unlock: 200,
  horn: 0, archer: 55, cannon: 140, frost: 120, lightning: 110, fire: 130,
  catapult: 160, hit: 60, death_goblin: 80, death_orc: 90, death_big: 150,
  explosion: 0, heal: 150, ability_meteor: 0, ability_frostnova: 0,
  ability_rally: 0, leak: 200, victory: 500, defeat: 500, coin: 45, star: 120,
};

// Approximate audible length (s); used to count concurrent voices.
const DURATIONS = {
  click: 0.08, place: 0.25, error: 0.3, upgrade: 0.5, sell: 0.25, unlock: 0.7,
  horn: 0.9, archer: 0.25, cannon: 0.7, frost: 0.6, lightning: 0.35, fire: 0.45,
  catapult: 0.6, hit: 0.12, death_goblin: 0.3, death_orc: 0.4, death_big: 0.8,
  explosion: 1.0, heal: 0.7, ability_meteor: 1.1, ability_frostnova: 0.9,
  ability_rally: 0.9, leak: 0.6, victory: 1.2, defeat: 1.4, coin: 0.18, star: 0.6,
};

// These always play, ignoring throttling and the concurrency cap.
const PRIORITY = new Set([
  "horn", "explosion", "ability_meteor", "ability_frostnova", "ability_rally",
]);
// These duck the music briefly so the moment lands.
const DUCKERS = new Set([
  ...PRIORITY, "cannon", "death_big", "leak", "victory", "defeat",
]);
// Musical sounds get only a whisper of pitch variation; the rest get more.
const TUNED = new Set([
  "horn", "upgrade", "unlock", "heal", "ability_rally", "victory", "defeat",
  "coin", "star", "sell",
]);

const MAX_VOICES = 6;      // concurrent SFX cap (priority sounds exempt)
const MUSIC_LEVEL = 0.4;   // music bus level before master volume
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);
// Semitone offset of a scale degree, wrapping into higher octaves.
const degreeSemi = (theme, deg) =>
  theme.scale[deg % theme.scale.length] + 12 * Math.floor(deg / theme.scale.length);

export class GameAudio {
  constructor({ volume = 0.9, muted = false } = {}) {
    this.muted = !!muted;
    this.volume = clamp(volume, 0, 1);
    this.currentTheme = null;

    this.ctx = null;
    this.master = null;    // -> compressor -> destination
    this.sfxGain = null;   // SFX bus
    this.musicGain = null; // music bus (ducked under big SFX)
    this._noiseBuf = null; // shared 2s white-noise buffer

    this._lastPlay = {};   // name -> performance.now() of last play
    this._active = 0;      // currently sounding SFX voices
    this._pitch = 1;       // per-play() modifiers, read by _tone/_noise
    this._vol = 1;
    this._pan = 0;

    this._pendingTheme = null; // startMusic() called before init()
    this._musicTimer = null;
    this._nextNoteTime = 0;
    this._step = 0;
  }

  // Create (or resume) the AudioContext. Call from a user gesture.
  // Returns true if audio is available; never throws.
  init() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return false;
        this.ctx = new AC();

        const comp = this.ctx.createDynamicsCompressor();
        comp.threshold.value = -18;
        comp.knee.value = 24;
        comp.ratio.value = 8;
        comp.attack.value = 0.003;
        comp.release.value = 0.24;
        comp.connect(this.ctx.destination);

        this.master = this.ctx.createGain();
        this.master.gain.value = this.muted ? 0 : this.volume;
        this.master.connect(comp);

        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = 0.9;
        this.sfxGain.connect(this.master);

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0;
        this.musicGain.connect(this.master);

        // One reusable noise buffer for every whoosh/boom/crackle.
        const len = this.ctx.sampleRate * 2;
        this._noiseBuf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this._noiseBuf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      }
      if (this.ctx.state !== "running") {
        const p = this.ctx.resume();
        if (p && p.catch) p.catch(() => {});
      }
      if (this._pendingTheme && !this._musicTimer) {
        this.startMusic(this._pendingTheme);
      }
      return true;
    } catch {
      return false;
    }
  }

  setMuted(muted) {
    this.muted = !!muted;
    this._applyMaster();
  }

  setVolume(volume) {
    this.volume = clamp(Number(volume) || 0, 0, 1);
    this._applyMaster();
  }

  _applyMaster() {
    if (!this.ctx || !this.master) return;
    const target = this.muted ? 0 : this.volume;
    this.master.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
  }

  // Play a named sound. opts: { volume/gain 0..1.5, pitch, pan -1..1 }.
  // Returns true if it sounded; safe no-op before init() or when muted.
  play(name, opts = {}) {
    if (!this.ctx || this.muted || !(name in DURATIONS)) return false;
    try {
      const priority = PRIORITY.has(name);
      const now = performance.now();
      if (!priority) {
        if (now - (this._lastPlay[name] || -Infinity) < INTERVALS[name]) return false;
        if (this._active >= MAX_VOICES) return false;
      }
      this._lastPlay[name] = now;

      // Slight random pitch variation so repeats don't sound stamped out.
      const spread = TUNED.has(name) ? 0.01 : 0.06;
      this._pitch = clamp(opts.pitch ?? 1, 0.25, 4) * (1 + (Math.random() * 2 - 1) * spread);
      this._vol = clamp(opts.volume ?? opts.gain ?? 1, 0, 1.5);
      this._pan = clamp(opts.pan ?? 0, -1, 1);
      if (this._vol <= 0) return false;

      this._active++;
      setTimeout(() => { this._active = Math.max(0, this._active - 1); },
        DURATIONS[name] * 1000);

      if (DUCKERS.has(name)) this._duck();
      this._sfx(name);
      return true;
    } catch {
      return false;
    }
  }

  // -------------------------------------------------------------------------
  // Synthesis primitives. Without an explicit `dest` they are SFX and pick
  // up the current play() pitch/volume/pan; music passes its own bus.
  // -------------------------------------------------------------------------
  _out(dest, pan) {
    const target = dest || this.sfxGain;
    if (pan && this.ctx.createStereoPanner) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.value = clamp(pan, -1, 1);
      panner.connect(target);
      return panner;
    }
    return target;
  }

  _envelope(gainNode, t, dur, vol, attack) {
    const g = gainNode.gain;
    g.setValueAtTime(0.0001, t);
    g.exponentialRampToValueAtTime(Math.max(vol, 0.0002), t + Math.min(attack, dur * 0.9));
    g.exponentialRampToValueAtTime(0.0001, t + dur);
  }

  _filter(type, freq, freqEnd, q, t, dur) {
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(Math.max(30, freq), t);
    if (freqEnd) {
      f.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), t + dur);
    }
    return f;
  }

  // One oscillator voice: optional pitch slide, filter, detune, pan.
  _tone(o = {}) {
    const isSfx = !o.dest;
    const t = o.at ?? this.ctx.currentTime + (o.delay || 0);
    const dur = o.dur ?? 0.2;
    const pitch = isSfx ? this._pitch : 1;
    const osc = this.ctx.createOscillator();
    osc.type = o.type || "sine";
    osc.detune.value = o.detune || 0;
    osc.frequency.setValueAtTime(Math.max(20, (o.f || 440) * pitch), t);
    if (o.f2) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f2 * pitch), t + dur);
    }
    const gain = this.ctx.createGain();
    this._envelope(gain, t, dur, (o.vol ?? 0.1) * (isSfx ? this._vol : 1), o.attack ?? 0.005);
    let node = osc;
    if (o.filter) {
      const f = this._filter(o.filter, o.ff || 4000, o.ff2, o.q ?? 0.7, t, dur);
      node.connect(f);
      node = f;
    }
    node.connect(gain);
    gain.connect(this._out(o.dest, o.pan ?? (isSfx ? this._pan : 0)));
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // One filtered-noise voice: whooshes, booms, crackles, thuds.
  _noise(o = {}) {
    const isSfx = !o.dest;
    const t = o.at ?? this.ctx.currentTime + (o.delay || 0);
    const dur = o.dur ?? 0.2;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    src.loop = true;
    // Random offset so repeated noise never sounds identical.
    src.playbackRate.value = isSfx ? this._pitch : 1;
    const filter = this._filter(o.filter || "lowpass", o.ff || 1000, o.ff2, o.q ?? 0.7, t, dur);
    const gain = this.ctx.createGain();
    this._envelope(gain, t, dur, (o.vol ?? 0.1) * (isSfx ? this._vol : 1), o.attack ?? 0.004);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(this._out(o.dest, o.pan ?? (isSfx ? this._pan : 0)));
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.05);
  }

  // -------------------------------------------------------------------------
  // Sound recipes: layered osc + noise + filter, all original synthesis.
  // -------------------------------------------------------------------------
  _sfx(name) {
    const tone = (o) => this._tone(o);
    const noise = (o) => this._noise(o);
    // Staggered note run (arpeggios / stingers).
    const run = (freqs, step, o) =>
      freqs.forEach((f, i) => tone({ ...o, f, delay: (o.delay || 0) + i * step }));

    switch (name) {
      case "click":
        tone({ type: "triangle", f: 880, f2: 660, dur: 0.06, vol: 0.05 });
        noise({ filter: "highpass", ff: 4000, dur: 0.02, vol: 0.015 });
        break;

      case "place": // wooden thunk as a tower seats into the ground
        tone({ f: 160, f2: 65, dur: 0.18, vol: 0.16 });
        tone({ type: "triangle", f: 330, f2: 220, dur: 0.1, vol: 0.06 });
        noise({ ff: 500, dur: 0.12, vol: 0.1 });
        break;

      case "error":
        tone({ type: "square", f: 185, f2: 165, dur: 0.11, vol: 0.055, filter: "lowpass", ff: 900 });
        tone({ type: "square", f: 185, f2: 140, dur: 0.14, vol: 0.055, delay: 0.13, filter: "lowpass", ff: 900 });
        break;

      case "upgrade":
        run([523, 659, 784, 1047], 0.07, { type: "triangle", dur: 0.22, vol: 0.07 });
        noise({ filter: "highpass", ff: 6000, dur: 0.25, vol: 0.02, delay: 0.1 });
        break;

      case "sell":
        tone({ f: 1319, f2: 988, dur: 0.12, vol: 0.06 });
        tone({ f: 1760, dur: 0.16, vol: 0.045, delay: 0.07 });
        break;

      case "unlock":
        run([659, 880, 1109, 1319], 0.09, { type: "triangle", dur: 0.35, vol: 0.065 });
        tone({ f: 2637, dur: 0.4, vol: 0.02, delay: 0.3 });
        noise({ filter: "highpass", ff: 7000, dur: 0.35, vol: 0.018, delay: 0.15 });
        break;

      case "horn": { // wave-start war horn: detuned saw stack through a lowpass
        const brass = { type: "sawtooth", dur: 0.8, attack: 0.07, filter: "lowpass", ff: 1100 };
        tone({ ...brass, f: 174.6, vol: 0.09, detune: -6 });
        tone({ ...brass, f: 174.6, vol: 0.09, detune: 6 });
        tone({ ...brass, f: 261.6, vol: 0.06, delay: 0.03 });
        tone({ ...brass, f: 349.2, vol: 0.045, delay: 0.06 });
        noise({ filter: "bandpass", ff: 600, q: 1.2, dur: 0.5, vol: 0.015, attack: 0.08 });
        break;
      }

      case "archer": // bowstring twang + arrow whoosh
        tone({ type: "triangle", f: 620, f2: 140, dur: 0.12, vol: 0.07 });
        noise({ filter: "bandpass", ff: 2600, ff2: 700, q: 1.5, dur: 0.18, vol: 0.05, delay: 0.02 });
        noise({ filter: "highpass", ff: 5000, dur: 0.03, vol: 0.02 });
        break;

      case "cannon":
        tone({ f: 120, f2: 35, dur: 0.55, vol: 0.28 });
        noise({ ff: 900, ff2: 120, dur: 0.45, vol: 0.22 });
        noise({ filter: "highpass", ff: 2500, dur: 0.05, vol: 0.08 });
        break;

      case "frost": // ice chime cluster
        run([1568, 2093, 2637], 0.05, { dur: 0.45, vol: 0.045 });
        noise({ filter: "highpass", ff: 6500, dur: 0.3, vol: 0.025 });
        break;

      case "lightning":
        tone({ type: "sawtooth", f: 1500, f2: 180, dur: 0.16, vol: 0.06, filter: "highpass", ff: 800 });
        noise({ filter: "highpass", ff: 3500, dur: 0.22, vol: 0.1 });
        noise({ filter: "bandpass", ff: 2200, q: 2, dur: 0.08, vol: 0.06, delay: 0.07 });
        noise({ filter: "bandpass", ff: 1600, q: 2, dur: 0.07, vol: 0.045, delay: 0.15 });
        break;

      case "fire": // rising then falling whoosh
        noise({ filter: "bandpass", ff: 400, ff2: 1400, q: 0.9, dur: 0.4, vol: 0.11, attack: 0.06 });
        noise({ filter: "bandpass", ff: 900, ff2: 450, q: 0.9, dur: 0.35, vol: 0.07, delay: 0.06, attack: 0.05 });
        tone({ f: 90, f2: 55, dur: 0.35, vol: 0.05 });
        break;

      case "catapult": // arm creaks up, then the release thunk
        tone({ type: "sawtooth", f: 85, f2: 155, dur: 0.28, vol: 0.04, filter: "bandpass", ff: 500, q: 4 });
        tone({ type: "sawtooth", f: 125, f2: 90, dur: 0.16, vol: 0.03, delay: 0.18, filter: "bandpass", ff: 650, q: 4 });
        tone({ f: 110, f2: 45, dur: 0.22, vol: 0.16, delay: 0.34 });
        noise({ ff: 600, dur: 0.14, vol: 0.1, delay: 0.34 });
        noise({ filter: "bandpass", ff: 1800, ff2: 600, q: 1.2, dur: 0.2, vol: 0.035, delay: 0.38 });
        break;

      case "hit":
        noise({ filter: "bandpass", ff: 1000, q: 1, dur: 0.06, vol: 0.07 });
        tone({ f: 210, f2: 95, dur: 0.08, vol: 0.08 });
        break;

      case "death_goblin": // indignant squeak, up then down
        tone({ type: "square", f: 950, f2: 1500, dur: 0.09, vol: 0.045, filter: "lowpass", ff: 2400 });
        tone({ type: "square", f: 1400, f2: 480, dur: 0.15, vol: 0.045, delay: 0.09, filter: "lowpass", ff: 2400 });
        break;

      case "death_orc": // low grunt
        tone({ type: "sawtooth", f: 150, f2: 62, dur: 0.3, vol: 0.13, filter: "lowpass", ff: 600 });
        noise({ ff: 400, dur: 0.2, vol: 0.07 });
        break;

      case "death_big": // deep collapse
        tone({ type: "sawtooth", f: 95, f2: 38, dur: 0.7, vol: 0.15, filter: "lowpass", ff: 400 });
        tone({ f: 70, f2: 30, dur: 0.8, vol: 0.22 });
        noise({ ff: 320, ff2: 80, dur: 0.6, vol: 0.14, attack: 0.02 });
        break;

      case "explosion":
        noise({ ff: 3500, ff2: 90, dur: 0.85, vol: 0.28 });
        tone({ f: 95, f2: 27, dur: 0.9, vol: 0.3 });
        noise({ filter: "highpass", ff: 3000, dur: 0.08, vol: 0.12 });
        break;

      case "heal": // shaman chime, soft and rising
        run([587, 740, 880], 0.11, { dur: 0.45, vol: 0.055, attack: 0.03 });
        tone({ f: 1175, dur: 0.5, vol: 0.025, delay: 0.33, attack: 0.04 });
        noise({ filter: "highpass", ff: 6000, dur: 0.4, vol: 0.012, delay: 0.1 });
        break;

      case "ability_meteor": // screaming descent, then impact
        noise({ filter: "bandpass", ff: 2400, ff2: 280, q: 2, dur: 0.45, vol: 0.12, attack: 0.05 });
        tone({ f: 800, f2: 120, dur: 0.45, vol: 0.045 });
        noise({ ff: 3200, ff2: 80, dur: 0.7, vol: 0.3, delay: 0.42 });
        tone({ f: 100, f2: 26, dur: 0.75, vol: 0.32, delay: 0.42 });
        break;

      case "ability_frostnova": // expanding ring of ice
        noise({ filter: "highpass", ff: 2500, ff2: 7500, dur: 0.7, vol: 0.09, attack: 0.03 });
        run([1319, 1760, 2093, 2637, 3136], 0.06, { dur: 0.55, vol: 0.04 });
        tone({ f: 196, f2: 98, dur: 0.6, vol: 0.1 });
        break;

      case "ability_rally": // bright brass call to arms
        run([261.6, 329.6, 392, 523.3], 0.09,
          { type: "sawtooth", dur: 0.45, vol: 0.065, attack: 0.03, filter: "lowpass", ff: 1500 });
        tone({ type: "sawtooth", f: 261.6, dur: 0.55, vol: 0.05, delay: 0.36, attack: 0.03, filter: "lowpass", ff: 1300 });
        tone({ type: "sawtooth", f: 523.3, dur: 0.55, vol: 0.05, delay: 0.36, attack: 0.03, filter: "lowpass", ff: 1500 });
        break;

      case "leak": // gate splintering under a hit, with a dissonant clang
        noise({ ff: 900, ff2: 200, dur: 0.3, vol: 0.18 });
        tone({ f: 130, f2: 50, dur: 0.4, vol: 0.2 });
        tone({ type: "triangle", f: 523, dur: 0.35, vol: 0.05 });
        tone({ type: "triangle", f: 554, dur: 0.35, vol: 0.05 });
        tone({ f: 100, f2: 45, dur: 0.3, vol: 0.14, delay: 0.18 });
        break;

      case "victory":
        run([523, 659, 784, 1047], 0.13,
          { type: "triangle", dur: 0.5, vol: 0.09, attack: 0.02 });
        run([261.6, 329.6, 392, 523.3], 0.13,
          { type: "sawtooth", dur: 0.5, vol: 0.035, attack: 0.02, filter: "lowpass", ff: 1400 });
        tone({ f: 1319, dur: 0.6, vol: 0.04, delay: 0.52 });
        break;

      case "defeat":
        run([440, 392, 349, 329.6], 0.24,
          { type: "triangle", dur: 0.55, vol: 0.09, attack: 0.03 });
        tone({ type: "sawtooth", f: 110, f2: 82, dur: 1.1, vol: 0.05, filter: "lowpass", ff: 500 });
        break;

      case "coin":
        tone({ f: 988, dur: 0.07, vol: 0.055 });
        tone({ f: 1319, dur: 0.18, vol: 0.055, delay: 0.07 });
        break;

      case "star":
        run([1319, 1568, 2093, 2637], 0.06, { dur: 0.35, vol: 0.05 });
        noise({ filter: "highpass", ff: 8000, dur: 0.3, vol: 0.02, delay: 0.1 });
        break;
    }
  }

  // -------------------------------------------------------------------------
  // Music: gentle generated loop — plucked pentatonic arpeggio over a soft
  // pad, scheduled lookahead-style so timing stays sample-accurate.
  // -------------------------------------------------------------------------

  // theme: "menu" | "meadow" | "desert" | "frost" | "swamp".
  // Before init() the theme is remembered and starts on init().
  startMusic(theme) {
    if (!THEMES[theme]) return false;
    if (!this.ctx) {
      this._pendingTheme = theme;
      return true;
    }
    this._pendingTheme = null;
    if (this.currentTheme === theme && this._musicTimer) return true;
    this.currentTheme = theme;
    this._step = 0;
    this._nextNoteTime = this.ctx.currentTime + 0.06;
    this._fadeMusic(MUSIC_LEVEL, 0.4);
    if (this._musicTimer) clearInterval(this._musicTimer);
    this._musicTimer = setInterval(() => this._scheduleMusic(), 90);
    this._scheduleMusic();
    return true;
  }

  stopMusic() {
    this._pendingTheme = null;
    this.currentTheme = null;
    if (this._musicTimer) {
      clearInterval(this._musicTimer);
      this._musicTimer = null;
    }
    if (this.ctx && this.musicGain) this._fadeMusic(0, 0.12);
  }

  _fadeMusic(level, timeConstant) {
    const g = this.musicGain.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(level, now, timeConstant);
  }

  // Dip the music under a big SFX, then let it swell back.
  _duck() {
    if (!this._musicTimer || !this.musicGain) return;
    const g = this.musicGain.gain;
    const now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(MUSIC_LEVEL * 0.3, now, 0.03);
    g.setTargetAtTime(MUSIC_LEVEL, now + 0.35, 0.3);
  }

  _scheduleMusic() {
    if (!this.ctx || !this.currentTheme) return;
    const theme = THEMES[this.currentTheme];
    const stepDur = 60 / theme.tempo / 2; // 8th notes
    // Schedule ~0.28s ahead; the 90ms timer keeps the queue topped up.
    while (this._nextNoteTime < this.ctx.currentTime + 0.28) {
      this._scheduleStep(theme, this._step, this._nextNoteTime, stepDur);
      this._nextNoteTime += stepDur;
      this._step++;
    }
  }

  _scheduleStep(theme, totalStep, at, stepDur) {
    const bar = Math.floor(totalStep / 16);
    const step = totalStep % 16;
    const barDur = stepDur * 16;
    const chordMidi = theme.root - 12 + degreeSemi(theme, CHORDS[bar % CHORDS.length]);
    const dest = this.musicGain;

    // Soft pad: one slow-swelling chord per bar, two detuned voices a note.
    if (step === 0) {
      const chord = [0, theme.scale[2], theme.scale[4]];
      for (const semi of chord) {
        for (const detune of [-6, 6]) {
          this._tone({
            dest, at, type: "triangle", f: midiHz(chordMidi + semi),
            dur: barDur + 0.4, vol: 0.026, attack: barDur * 0.3,
            detune, filter: "lowpass", ff: theme.padFilter,
          });
        }
      }
    }

    // Low plucked root on beats 1 and 3 to anchor the bar.
    if (step === 0 || step === 8) {
      this._pluck(midiHz(chordMidi + (step === 8 ? 7 : 0)), at, theme, 0.07);
    }

    // Melody pluck, thinned by the theme's density (frost is sparse,
    // meadow is busy). Deterministic pattern, no Math.random in timing.
    const degree = MELODY[step];
    if (degree < 0) return;
    if (((step * 7 + bar * 3) % 10) / 10 >= theme.density) return;
    const midi = theme.root + 12 + degreeSemi(theme, degree);
    this._pluck(midiHz(midi), at, theme, theme.melodyVol);
  }

  // Plucked string-ish voice: fundamental + quiet octave harmonic, fast
  // attack, long exponential decay.
  _pluck(freq, at, theme, vol) {
    const dest = this.musicGain;
    this._tone({
      dest, at, type: theme.wave, f: freq, dur: 0.55, vol,
      attack: 0.003, filter: "lowpass", ff: theme.pluckFilter,
    });
    this._tone({
      dest, at, type: "sine", f: freq * 2, dur: 0.3, vol: vol * 0.35,
      attack: 0.003, filter: "lowpass", ff: theme.pluckFilter,
    });
  }
}
