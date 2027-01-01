// Graveyard Defense — SoundBank
// Pure WebAudio synthesis. No audio files, no dependencies.
//
// API (per CONTRACT.md):
//   const bank = new SoundBank();
//   bank.resume();                    // call on first user gesture (creates ctx)
//   bank.setVolumes(music, sfx);      // 0..1 each
//   bank.play(name, opts);            // opts: { volume=1, pitch=1, pan=0 }
//   bank.startMusic('menu'|'battle'|'boss');
//   bank.stopMusic();
//
// Design notes:
// - The AudioContext is created lazily inside resume() so we never trip
//   autoplay policies. startMusic() before resume() just remembers the mode
//   and begins as soon as resume() lands.
// - One pre-rendered white-noise buffer is shared by every noise-based sound
//   (random read offset per voice), so hundreds of skeleton deaths cost a
//   handful of short-lived nodes, not allocations.
// - Every name has a minimum retrigger interval + a polyphony cap, plus a
//   global voice cap. High-frequency names (shoot/death/coin) get pitch
//   jitter so repeats don't phase into a buzz. Important one-shots
//   (horn/victory/boss/...) bypass the global cap, never their own.
// - Signal chain: voices -> sfxGain --+
//                   voices -> musicBus -> musicGain --+-> master -> compressor -> out
//   The compressor is a safety limiter for horde moments (many explosions).
// - Music is a generative lookahead scheduler (25 ms timer, 0.15 s horizon)
//   on a 16th-note grid. Mode switches take effect on the next scheduled
//   step, so menu -> battle -> boss transitions are immediate but click-free;
//   the chord progression position is preserved across switches.
// - Everything is defensive: no AudioContext (old browser, Node, SSR) means
//   every method is a silent no-op.

const clamp01 = (v) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const rand = (a, b) => a + Math.random() * (b - a);
const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// Per-name throttle table.
//   gap:    minimum ms between two plays of this name
//   voices: max simultaneous voices of this name
//   dur:    seconds a voice occupies its slot (approx. audible length)
//   jitter: random pitch spread, as a fraction (0.1 = +/-10%)
//   prio:   bypass the global voice cap (story beats, never dropped)
const THROTTLE = {
  click:     { gap: 45,   voices: 2, dur: 0.06, jitter: 0.05 },
  place:     { gap: 60,   voices: 3, dur: 0.25, jitter: 0.08 },
  invalid:   { gap: 140,  voices: 2, dur: 0.22, jitter: 0.03 },
  sell:      { gap: 80,   voices: 3, dur: 0.30, jitter: 0.06 },
  upgrade:   { gap: 160,  voices: 2, dur: 0.55, jitter: 0.02 },
  shoot:     { gap: 40,   voices: 6, dur: 0.10, jitter: 0.14 },
  cannon:    { gap: 70,   voices: 4, dur: 0.45, jitter: 0.10 },
  zap:       { gap: 50,   voices: 5, dur: 0.22, jitter: 0.16 },
  flame:     { gap: 110,  voices: 3, dur: 0.42, jitter: 0.10 },
  frost:     { gap: 70,   voices: 4, dur: 0.40, jitter: 0.10 },
  laser:     { gap: 60,   voices: 4, dur: 0.24, jitter: 0.08 },
  explosion: { gap: 80,   voices: 4, dur: 0.85, jitter: 0.12 },
  death:     { gap: 65,   voices: 5, dur: 0.35, jitter: 0.20 },
  leak:      { gap: 260,  voices: 2, dur: 0.50, jitter: 0.03, prio: true },
  horn:      { gap: 700,  voices: 1, dur: 1.10, jitter: 0.01, prio: true },
  waveClear: { gap: 900,  voices: 1, dur: 1.00, jitter: 0.00, prio: true },
  victory:   { gap: 1200, voices: 1, dur: 2.20, jitter: 0.00, prio: true },
  defeat:    { gap: 1200, voices: 1, dur: 2.40, jitter: 0.00, prio: true },
  ability:   { gap: 220,  voices: 2, dur: 0.70, jitter: 0.04, prio: true },
  coin:      { gap: 55,   voices: 4, dur: 0.22, jitter: 0.07 },
  boss:       { gap: 900,  voices: 1, dur: 1.80, jitter: 0.01, prio: true },
  freeze:     { gap: 450,  voices: 2, dur: 1.10, jitter: 0.04, prio: true },
  meteor:     { gap: 320,  voices: 2, dur: 1.20, jitter: 0.06, prio: true },
  sniper:     { gap: 110,  voices: 3, dur: 0.36, jitter: 0.05 },
  acid:       { gap: 90,   voices: 3, dur: 0.38, jitter: 0.12 },
  shredder:   { gap: 85,   voices: 3, dur: 0.18, jitter: 0.12 },
  holyBell:   { gap: 320,  voices: 2, dur: 1.15, jitter: 0.02, prio: true },
  missile:    { gap: 280,  voices: 2, dur: 0.90, jitter: 0.04, prio: true },
  pitFall:    { gap: 90,   voices: 3, dur: 0.28, jitter: 0.16 },
  rotate:     { gap: 45,   voices: 2, dur: 0.05, jitter: 0.08 },
  ready:      { gap: 350,  voices: 1, dur: 0.45, jitter: 0.00, prio: true },
  killGolden: { gap: 240,  voices: 2, dur: 0.70, jitter: 0.03, prio: true },
  airstrike:  { gap: 380,  voices: 2, dur: 0.80, jitter: 0.04, prio: true },
  vortex:     { gap: 400,  voices: 2, dur: 0.90, jitter: 0.03, prio: true },
  snap:       { gap: 55,   voices: 3, dur: 0.16, jitter: 0.07 },
  warning:    { gap: 600,  voices: 1, dur: 0.70, jitter: 0.01, prio: true },
  harpoon:    { gap: 85,   voices: 3, dur: 0.28, jitter: 0.08 },
  hydro:      { gap: 90,   voices: 3, dur: 0.34, jitter: 0.10 },
  torpedo:    { gap: 110,  voices: 3, dur: 0.38, jitter: 0.09 },
  magma:      { gap: 120,  voices: 3, dur: 0.50, jitter: 0.08 },
  scatter:    { gap: 80,   voices: 4, dur: 0.32, jitter: 0.10 },
  quake:      { gap: 260,  voices: 2, dur: 0.95, jitter: 0.05, prio: true },
  heal:       { gap: 180,  voices: 2, dur: 0.55, jitter: 0.05 },
  overclock:  { gap: 240,  voices: 2, dur: 0.95, jitter: 0.01, prio: true },
  split:      { gap: 90,   voices: 4, dur: 0.30, jitter: 0.14 },
  surge:      { gap: 900,  voices: 1, dur: 0.60, jitter: 0.10 },
  surgeDrum:  { gap: 800,  voices: 1, dur: 0.72, jitter: 0.03, prio: true },
  heartbeat:  { gap: 450,  voices: 1, dur: 0.42, jitter: 0.02, prio: true },
  legendary:  { gap: 450,  voices: 1, dur: 1.05, jitter: 0.01, prio: true },
  draftOpen:  { gap: 400,  voices: 1, dur: 0.70, jitter: 0.02, prio: true },
  draftPick:  { gap: 200,  voices: 2, dur: 0.60, jitter: 0.03, prio: true },
  squeak:     { gap: 70,   voices: 6, dur: 0.12, jitter: 0.35 },
};
const GLOBAL_VOICE_CAP = 36;

// Chord progressions (root MIDI note + chord-tone semitone offsets).
// A minor throughout: graveyard-appropriate, and every mode shares the key
// so switching modes mid-progression never clashes.
const AM = { root: 45, tones: [0, 3, 7] };
const F = { root: 41, tones: [0, 4, 7] };
const C = { root: 48, tones: [0, 4, 7] };
const G = { root: 43, tones: [0, 4, 7] };
const E = { root: 40, tones: [0, 4, 7] };   // major V — harmonic-minor pull
const BB = { root: 46, tones: [0, 4, 7] };  // Neapolitan bII — boss dread

const MODES = {
  menu:   { bpm: 76,  prog: [AM, F, C, G] },
  battle: { bpm: 136, prog: [AM, AM, F, E] },
  boss:   { bpm: 156, prog: [AM, AM, BB, E] },
};

export class SoundBank {
  constructor() {
    this._ctx = null;
    this._master = null;
    this._musicGain = null; // volume control (setVolumes)
    this._sfxGain = null;
    this._musicBus = null;  // fade in/out on start/stop, under musicGain
    this._delayIn = null;   // feedback-delay send for arpeggios
    this._noiseBuf = null;

    this._musicVol = 0.55;
    this._sfxVol = 0.9;

    this._lastPlay = new Map(); // name -> ctx time of last accepted play
    this._voices = new Map();   // name -> array of voice expiry ctx times

    this._musicWanted = false;  // startMusic called (maybe before ctx exists)
    this._mode = 'menu';
    this._timer = null;         // scheduler interval id
    this._step = 0;             // global 16th-note counter
    this._nextTime = 0;         // ctx time of next step to schedule
    this._hordeIntensity = 0;   // 0..1 from ALIVE count
    this._hordeGain = null;
    this._hordeFilter = null;
    this._squeakTimer = null;
    this._silenced = false;     // true while page hidden/blurred/game over
    // SOUND-NEVER-STOPS FIX: the horde bed is a looped noise source + LFO
    // and music/squeaks run on setInterval — none of that stops by itself
    // when the run ends or the browser is minimised. Silence everything
    // (timers cleared, gains 0, context suspended) on hide/blur/pagehide,
    // and only come back on visible/focus.
    if (typeof document !== 'undefined' && typeof window !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) this.silence();
        else this.unsilence();
      });
      window.addEventListener('pagehide', () => this.silence());
      window.addEventListener('blur', () => this.silence());
      window.addEventListener('focus', () => this.unsilence());
    }
  }

  /** Hard-stop every loop/timer and suspend the context. Idempotent. */
  silence() {
    try {
      this._silenced = true;
      if (this._squeakTimer !== null) { clearInterval(this._squeakTimer); this._squeakTimer = null; }
      if (this._timer !== null) { clearInterval(this._timer); this._timer = null; }
      this._hordeIntensity = 0;
      if (this._ctx) {
        const t = this._ctx.currentTime;
        if (this._hordeGain) this._hordeGain.gain.setTargetAtTime(0, t, 0.03);
        if (this._musicBus) this._musicBus.gain.setTargetAtTime(0, t, 0.03);
        if (this._master) this._master.gain.setTargetAtTime(0, t, 0.03);
        if (this._ctx.state === 'running') {
          const p = this._ctx.suspend();
          if (p && p.catch) p.catch(() => {});
        }
      }
    } catch { /* no-op */ }
  }

  /** Come back from silence — only when the page is actually visible. */
  unsilence() {
    try {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (!this._silenced) return;
      this._silenced = false;
      if (this._ctx) {
        const t = this._ctx.currentTime;
        if (this._master) this._master.gain.setTargetAtTime(0.9, t, 0.05);
        if (this._ctx.state === 'suspended' || this._ctx.state === 'interrupted') {
          const p = this._ctx.resume();
          if (p && p.catch) p.catch(() => {});
        }
        if (this._musicWanted) this._startScheduler();
      }
    } catch { /* no-op */ }
  }

  /** Stop just the horde bed + squeaks (run end / pause / build phase). */
  stopHorde() {
    try {
      this._hordeIntensity = 0;
      if (this._squeakTimer !== null) { clearInterval(this._squeakTimer); this._squeakTimer = null; }
      if (this._ctx && this._hordeGain) {
        this._hordeGain.gain.setTargetAtTime(0, this._ctx.currentTime, 0.08);
      }
    } catch { /* no-op */ }
  }

  /** QA hook: is anything still capable of making sound? */
  audioState() {
    return {
      ctxState: this._ctx ? this._ctx.state : 'none',
      silenced: this._silenced,
      squeakTimer: this._squeakTimer !== null,
      musicTimer: this._timer !== null,
      hordeIntensity: this._hordeIntensity,
      hordeGain: this._hordeGain ? this._hordeGain.gain.value : 0,
      masterGain: this._master ? this._master.gain.value : 0,
    };
  }

  // ------------------------------------------------------------------ setup

  _ensure() {
    if (this._ctx) return true;
    try {
      const AC = typeof window !== 'undefined'
        ? (window.AudioContext || window.webkitAudioContext)
        : null;
      if (!AC) return false;
      const ctx = new AC();
      this._ctx = ctx;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 18;
      comp.ratio.value = 6;
      comp.attack.value = 0.003;
      comp.release.value = 0.24;
      comp.connect(ctx.destination);

      this._master = ctx.createGain();
      this._master.gain.value = 0.9;
      this._master.connect(comp);

      this._musicGain = ctx.createGain();
      this._musicGain.gain.value = this._musicVol;
      this._musicGain.connect(this._master);

      this._sfxGain = ctx.createGain();
      this._sfxGain.gain.value = this._sfxVol;
      this._sfxGain.connect(this._master);

      this._musicBus = ctx.createGain();
      this._musicBus.gain.value = 0; // faded up by _startScheduler
      this._musicBus.connect(this._musicGain);

      // Cheap space for arpeggios: dotted-feel feedback delay, lowpassed
      // each repeat so echoes darken instead of stacking up.
      const delay = ctx.createDelay(1);
      delay.delayTime.value = 0.29;
      const fb = ctx.createGain();
      fb.gain.value = 0.34;
      const fbFilter = ctx.createBiquadFilter();
      fbFilter.type = 'lowpass';
      fbFilter.frequency.value = 1800;
      const wet = ctx.createGain();
      wet.gain.value = 0.5;
      this._delayIn = ctx.createGain();
      this._delayIn.gain.value = 0.4;
      this._delayIn.connect(delay);
      delay.connect(fbFilter);
      fbFilter.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      wet.connect(this._musicBus);

      // Shared 2 s white-noise buffer for every noise voice.
      const len = Math.floor(ctx.sampleRate * 2);
      this._noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this._noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

      // HORDE AMBIENCE BED (signature): looped noise through bandpass+lowpass,
      // gain/filter driven by ALIVE count; random goblin squeaks layered on top
      // by the squeak scheduler. Mass chatter, not a tone.
      const bedSrc = ctx.createBufferSource();
      bedSrc.buffer = this._noiseBuf;
      bedSrc.loop = true;
      bedSrc.playbackRate.value = 0.7;
      this._hordeFilter = ctx.createBiquadFilter();
      this._hordeFilter.type = 'bandpass';
      this._hordeFilter.frequency.value = 650;
      this._hordeFilter.Q.value = 0.55;
      const bedLow = ctx.createBiquadFilter();
      bedLow.type = 'lowpass';
      bedLow.frequency.value = 2400;
      this._hordeGain = ctx.createGain();
      this._hordeGain.gain.value = 0;
      bedSrc.connect(this._hordeFilter);
      this._hordeFilter.connect(bedLow);
      bedLow.connect(this._hordeGain);
      this._hordeGain.connect(this._sfxGain);
      bedSrc.start();
      // Slow filter wander so the mass breathes instead of sitting static.
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 0.13;
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 220;
      lfo.connect(lfoGain);
      lfoGain.connect(this._hordeFilter.frequency);
      lfo.start();

      return true;
    } catch {
      this._ctx = null;
      return false;
    }
  }

  /** Create/resume the context. Call from the first user gesture. */
  resume() {
    try {
      if (typeof document !== 'undefined' && document.hidden) return;
      if (this._silenced) { this.unsilence(); return; }
      if (!this._ensure()) return;
      if (this._ctx.state === 'suspended' || this._ctx.state === 'interrupted') {
        const p = this._ctx.resume();
        if (p && p.catch) p.catch(() => {});
      }
      if (this._musicWanted) this._startScheduler();
    } catch { /* audio is never allowed to break the game */ }
  }

  setVolumes(music, sfx) {
    try {
      if (music !== undefined && music !== null) this._musicVol = clamp01(music);
      if (sfx !== undefined && sfx !== null) this._sfxVol = clamp01(sfx);
      if (this._ctx) {
        const t = this._ctx.currentTime;
        // Short smoothing ramp: slider drags shouldn't zipper.
        this._musicGain.gain.setTargetAtTime(this._musicVol, t, 0.03);
        this._sfxGain.gain.setTargetAtTime(this._sfxVol, t, 0.03);
      }
    } catch { /* no-op */ }
  }

  // ------------------------------------------------------------- primitives

  // One oscillator voice with an amplitude envelope.
  // opts: type, f, f1 (glide target), t, dur, vol, attack, detune (cents),
  //       sustain (hold level, then release) vs pluck decay,
  //       filter (lowpass Hz), filterF1, q. dest may be a node or [nodes].
  _tone(dest, o) {
    const ctx = this._ctx;
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(Math.max(20, o.f), o.t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), o.t + o.dur);
    if (o.detune) osc.detune.value = o.detune;

    const g = ctx.createGain();
    const attack = Math.min(o.attack ?? 0.005, o.dur * 0.5);
    g.gain.setValueAtTime(0.0001, o.t);
    g.gain.linearRampToValueAtTime(o.vol, o.t + attack);
    if (o.sustain) {
      const release = Math.min(o.release ?? 0.08, o.dur * 0.6);
      g.gain.setValueAtTime(o.vol, Math.max(o.t + attack, o.t + o.dur - release));
      g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur);
    } else {
      g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur);
    }

    let head = osc;
    if (o.filter) {
      const flt = ctx.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(o.filter, o.t);
      if (o.filterF1) flt.frequency.exponentialRampToValueAtTime(o.filterF1, o.t + o.dur);
      flt.Q.value = o.q ?? 0.7;
      osc.connect(flt);
      head = flt;
    }
    head.connect(g);
    if (Array.isArray(dest)) dest.forEach((d) => g.connect(d));
    else g.connect(dest);
    osc.start(o.t);
    osc.stop(o.t + o.dur + 0.05);
  }

  // One filtered-noise voice from the shared buffer, random read offset.
  // opts: t, dur, vol, type (filter type), f, f1 (filter sweep), q,
  //       attack, sustain, rate (playbackRate).
  _noise(dest, o) {
    const ctx = this._ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    src.loop = true;
    src.playbackRate.value = o.rate ?? 1;

    const flt = ctx.createBiquadFilter();
    flt.type = o.type || 'lowpass';
    flt.frequency.setValueAtTime(Math.min(16000, Math.max(40, o.f || 1000)), o.t);
    if (o.f1) flt.frequency.exponentialRampToValueAtTime(Math.max(40, o.f1), o.t + o.dur);
    flt.Q.value = o.q ?? 0.7;

    const g = ctx.createGain();
    const attack = Math.min(o.attack ?? 0.004, o.dur * 0.5);
    g.gain.setValueAtTime(0.0001, o.t);
    g.gain.linearRampToValueAtTime(o.vol, o.t + attack);
    if (o.sustain) {
      const release = Math.min(o.release ?? 0.08, o.dur * 0.6);
      g.gain.setValueAtTime(o.vol, Math.max(o.t + attack, o.t + o.dur - release));
      g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur);
    } else {
      g.gain.exponentialRampToValueAtTime(0.0001, o.t + o.dur);
    }

    src.connect(flt);
    flt.connect(g);
    if (Array.isArray(dest)) dest.forEach((d) => g.connect(d));
    else g.connect(dest);
    src.start(o.t, Math.random() * 1.5);
    src.stop(o.t + o.dur + 0.05);
  }

  // Short melodic sequence: notes = [[midi, offsetSec, durSec], ...]
  _seq(dest, notes, o) {
    for (const [midi, off, dur] of notes) {
      this._tone(dest, {
        type: o.type || 'triangle',
        f: midiHz(midi) * (o.pitch || 1),
        t: o.t + off,
        dur,
        vol: o.vol,
        attack: o.attack ?? 0.008,
        sustain: o.sustain,
        release: o.release,
        filter: o.filter,
        detune: o.detune,
      });
    }
  }

  // Called by engine ~2.5x/sec with ALIVE count. Bed swells with the river,
  // thins as it dies; squeak density follows the same curve.
  setHordeIntensity(alive, active) {
    try {
      if (this._silenced || (typeof document !== 'undefined' && document.hidden)) {
        this.stopHorde();
        return;
      }
      const target = active ? Math.min(1, Math.pow(Math.max(0, alive) / 2600, 0.6)) : 0;
      this._hordeIntensity = target;
      if (!this._ctx || !this._hordeGain) return;
      const t = this._ctx.currentTime;
      this._hordeGain.gain.setTargetAtTime(target * 0.16, t, 0.45);
      this._hordeFilter.frequency.setTargetAtTime(480 + target * 750, t, 0.5);
      if (target > 0.03 && this._squeakTimer === null) {
        this._squeakTimer = setInterval(() => this._squeakTick(), 85);
      } else if (target <= 0.03 && this._squeakTimer !== null) {
        clearInterval(this._squeakTimer);
        this._squeakTimer = null;
      }
    } catch { /* no-op */ }
  }

  _squeakTick() {
    try {
      if (!this._ctx || this._ctx.state !== 'running') return;
      const density = this._hordeIntensity;
      // Expected squeaks per tick scales with mass; each is a tiny pitch-
      // varied yip at random pan — thousands of goblins chattering.
      let n = density * 2.6;
      while (n > 0) {
        if (Math.random() < Math.min(1, n)) {
          const t = this._ctx.currentTime + Math.random() * 0.07;
          const f = 900 + Math.random() * 1500;
          const out = this._ctx.createGain();
          out.gain.value = 0.5 + Math.random() * 0.7;
          if (this._ctx.createStereoPanner) {
            const pan = this._ctx.createStereoPanner();
            pan.pan.value = Math.random() * 1.7 - 0.85;
            out.connect(pan); pan.connect(this._sfxGain);
          } else out.connect(this._sfxGain);
          this._tone(out, {
            type: Math.random() < 0.5 ? 'square' : 'triangle',
            f, f1: f * (1.25 + Math.random() * 0.7),
            t, dur: 0.05 + Math.random() * 0.07, vol: 0.028, filter: 3800,
          });
        }
        n -= 1;
      }
    } catch { /* no-op */ }
  }

  // ------------------------------------------------------------------- play

  play(name, opts = {}) {
    try {
      if (this._silenced || (typeof document !== 'undefined' && document.hidden)) return;
      const cfg = THROTTLE[name];
      if (!cfg || !this._ctx) return; // unknown name, or resume() not called yet
      const ctx = this._ctx;
      if (ctx.state !== 'running') {
        // Don't queue a burst of stale sounds for when audio unlocks;
        // drop this one and nudge the context awake for the next.
        this.resume();
        return;
      }
      const now = ctx.currentTime;

      // Per-name retrigger gap.
      const last = this._lastPlay.get(name);
      if (last !== undefined && (now - last) * 1000 < cfg.gap) return;

      // Per-name + global polyphony caps (expiry lists pruned lazily).
      let total = 0;
      for (const [n, expiries] of this._voices) {
        let alive = 0;
        for (let i = expiries.length - 1; i >= 0; i--) {
          if (expiries[i] <= now) expiries.splice(i, 1);
          else alive++;
        }
        if (n === name && alive >= cfg.voices) return;
        total += alive;
      }
      if (!cfg.prio && total >= GLOBAL_VOICE_CAP) return;

      this._lastPlay.set(name, now);
      if (!this._voices.has(name)) this._voices.set(name, []);
      this._voices.get(name).push(now + cfg.dur);

      const volume = Number.isFinite(opts.volume)
        ? Math.min(2, Math.max(0, opts.volume)) : 1;
      if (volume === 0) return;
      const pitch = (Number.isFinite(opts.pitch) && opts.pitch > 0 ? opts.pitch : 1)
        * (1 + rand(-cfg.jitter, cfg.jitter));

      // Output node: volume, plus optional stereo pan.
      let dest = this._sfxGain;
      const out = ctx.createGain();
      out.gain.value = volume;
      const pan = Number.isFinite(opts.pan) ? Math.min(1, Math.max(-1, opts.pan)) : 0;
      if (pan !== 0 && ctx.createStereoPanner) {
        const panner = ctx.createStereoPanner();
        panner.pan.value = pan;
        out.connect(panner);
        panner.connect(dest);
      } else {
        out.connect(dest);
      }
      dest = out;

      this._dispatch(name, now, pitch, dest);
    } catch { /* no-op */ }
  }

  _dispatch(name, t, p, d) {
    switch (name) {
      case 'click':
        this._tone(d, { type: 'sine', f: 1250 * p, f1: 900 * p, t, dur: 0.05, vol: 0.12 });
        this._noise(d, { t, dur: 0.03, vol: 0.05, type: 'highpass', f: 3000 });
        break;

      case 'place': // stone thunk + grit
        this._tone(d, { type: 'sine', f: 190 * p, f1: 68 * p, t, dur: 0.22, vol: 0.5 });
        this._noise(d, { t, dur: 0.12, vol: 0.22, f: 900, f1: 250 });
        this._noise(d, { t: t + 0.02, dur: 0.05, vol: 0.1, type: 'bandpass', f: 2400 * p, q: 2 });
        break;

      case 'invalid': // dull double buzz
        this._tone(d, { type: 'square', f: 165 * p, f1: 140 * p, t, dur: 0.1, vol: 0.1, filter: 700 });
        this._tone(d, { type: 'square', f: 147 * p, f1: 124 * p, t: t + 0.11, dur: 0.13, vol: 0.1, filter: 700 });
        break;

      case 'sell': // coins sliding away, pitch falling
        this._tone(d, { type: 'square', f: 1319 * p, t, dur: 0.09, vol: 0.07, filter: 5000 });
        this._tone(d, { type: 'square', f: 988 * p, t: t + 0.07, dur: 0.14, vol: 0.07, filter: 5000 });
        this._noise(d, { t, dur: 0.18, vol: 0.04, type: 'bandpass', f: 5000, f1: 2500, q: 1.5 });
        break;

      case 'upgrade': // rising forge-chime arpeggio
        this._seq(d, [[69, 0, 0.22], [73, 0.08, 0.22], [76, 0.16, 0.34]],
          { t, pitch: p, vol: 0.16, type: 'triangle' });
        this._noise(d, { t: t + 0.16, dur: 0.3, vol: 0.035, type: 'highpass', f: 7000 });
        break;

      case 'shoot': // generic stream-turret tick: short, cheap, repeatable
        this._noise(d, { t, dur: 0.07, vol: 0.16, type: 'bandpass', f: 2600 * p, f1: 1400 * p, q: 1.2 });
        this._tone(d, { type: 'square', f: 880 * p, f1: 520 * p, t, dur: 0.06, vol: 0.06, filter: 2600 });
        break;

      case 'cannon': // deep tight thump + punchy body + muzzle blast crack
        this._tone(d, { type: 'sine', f: 175 * p, f1: 42 * p, t, dur: 0.32, vol: 0.66, attack: 0.002 });
        this._tone(d, { type: 'triangle', f: 320 * p, f1: 90 * p, t, dur: 0.07, vol: 0.22, attack: 0.001 });
        this._noise(d, { t, dur: 0.28, vol: 0.38, f: 1700, f1: 160, attack: 0.002 });
        this._noise(d, { t, dur: 0.042, vol: 0.28, type: 'highpass', f: 2900, attack: 0.001 });
        break;

      case 'zap': // electric crackle: saw with random stepped pitch + sparkle
        this._zapSaw(d, t, p);
        this._noise(d, { t, dur: 0.16, vol: 0.12, type: 'highpass', f: 4500, rate: rand(0.9, 1.3) });
        break;

      case 'flame': // breathy roar burst; retriggering overlaps into a stream
        this._noise(d, { t, dur: 0.4, vol: 0.26, type: 'bandpass', f: 620 * p, f1: 950 * p, q: 0.6, attack: 0.06, sustain: true, release: 0.16 });
        this._noise(d, { t, dur: 0.4, vol: 0.16, f: 320, f1: 200, attack: 0.05, sustain: true, release: 0.16 });
        this._noise(d, { t: t + 0.03, dur: 0.3, vol: 0.05, type: 'highpass', f: 3800, attack: 0.08 });
        break;

      case 'frost': // icy shimmer gliding up
        this._tone(d, { type: 'sine', f: 880 * p, f1: 1760 * p, t, dur: 0.36, vol: 0.13 });
        this._tone(d, { type: 'sine', f: 1320 * p, f1: 2640 * p, t: t + 0.05, dur: 0.3, vol: 0.06 });
        this._noise(d, { t, dur: 0.32, vol: 0.07, type: 'highpass', f: 6500, attack: 0.03 });
        break;

      case 'laser': // smooth beam sweep (vs zap's crackle)
        this._tone(d, { type: 'sawtooth', f: 1650 * p, f1: 380 * p, t, dur: 0.2, vol: 0.11, filter: 3200, filterF1: 900, q: 4 });
        this._tone(d, { type: 'sine', f: 3300 * p, f1: 760 * p, t, dur: 0.18, vol: 0.045 });
        break;

      case 'explosion': // crisp crack + tight sub slam + mid punch + roaring blast
        this._noise(d, { t, dur: 0.78, vol: 0.52, f: 1250, f1: 68, attack: 0.003 });
        this._tone(d, { type: 'sine', f: 135 * p, f1: 28 * p, t, dur: 0.64, vol: 0.68, attack: 0.002 });
        this._tone(d, { type: 'triangle', f: 210 * p, f1: 52 * p, t, dur: 0.12, vol: 0.22, attack: 0.001 });
        this._noise(d, { t, dur: 0.07, vol: 0.32, type: 'highpass', f: 2200, attack: 0.001 });
        break;

      case 'death': { // crisp shatter snap + tight pop thump + staggered bone clatter
        this._noise(d, { t, dur: 0.03, vol: 0.17, type: 'highpass', f: 3100 * p, attack: 0.001 });
        this._tone(d, { type: 'sine', f: 195 * p, f1: 58 * p, t, dur: 0.09, vol: 0.16, attack: 0.002 });
        const hits = 3 + (Math.random() < 0.5 ? 1 : 0);
        for (let i = 0; i < hits; i++) {
          this._noise(d, {
            t: t + i * rand(0.035, 0.07),
            dur: rand(0.035, 0.06),
            vol: rand(0.1, 0.2) * (1 - i * 0.18),
            type: 'bandpass',
            f: rand(1700, 4200) * p,
            q: rand(4, 9),
            rate: rand(0.85, 1.25),
          });
        }
        if (Math.random() < 0.4) { // skull thud on the dirt
          this._tone(d, { type: 'sine', f: 150 * p, f1: 70 * p, t: t + 0.05, dur: 0.11, vol: 0.11, attack: 0.002 });
        }
        break;
      }

      case 'leak': // a skeleton got through: harsh descending alarm + thud
        this._tone(d, { type: 'square', f: 392 * p, t, dur: 0.16, vol: 0.14, filter: 1600, sustain: true, release: 0.04 });
        this._tone(d, { type: 'square', f: 311 * p, t: t + 0.17, dur: 0.24, vol: 0.14, filter: 1400, sustain: true, release: 0.06 });
        this._tone(d, { type: 'sine', f: 120 * p, f1: 55 * p, t, dur: 0.35, vol: 0.35 });
        break;

      case 'horn': // war horn: two brass calls, detuned saws through lowpass
        this._brass(d, 50, t, 0.42, 0.2, p);        // D3
        this._brass(d, 57, t + 0.34, 0.68, 0.23, p); // A3, longer
        break;

      case 'waveClear': // relieved resolve: Am arpeggio up
        this._seq(d, [[69, 0, 0.3], [72, 0.11, 0.3], [76, 0.22, 0.42], [81, 0.36, 0.6]],
          { t, pitch: p, vol: 0.15, type: 'triangle' });
        this._tone(d, { type: 'sine', f: midiHz(45) * p, t, dur: 0.8, vol: 0.1 });
        break;

      case 'victory': // brass fanfare over a held A-minor chord
        this._seq(d, [[69, 0, 0.32], [69, 0.3, 0.32], [72, 0.6, 0.32], [76, 0.9, 0.85]],
          { t, pitch: p, vol: 0.17, type: 'sawtooth', filter: 1500, attack: 0.02, sustain: true, release: 0.18 });
        for (const m of [57, 60, 64]) {
          this._tone(d, { type: 'triangle', f: midiHz(m) * p, t: t + 0.9, dur: 1.15, vol: 0.09, attack: 0.05, sustain: true, release: 0.4 });
        }
        this._noise(d, { t: t + 0.9, dur: 0.7, vol: 0.03, type: 'highpass', f: 8000, attack: 0.1 });
        break;

      case 'defeat': // slow descent into the grave
        this._seq(d, [[69, 0, 0.55], [67, 0.5, 0.55], [64, 1.0, 0.55], [57, 1.5, 1.0]],
          { t, pitch: p, vol: 0.16, type: 'triangle', attack: 0.03, sustain: true, release: 0.3 });
        this._tone(d, { type: 'sine', f: midiHz(33) * p, f1: midiHz(31) * p, t: t + 1.5, dur: 1.0, vol: 0.22, attack: 0.05 });
        this._noise(d, { t, dur: 2.1, vol: 0.035, f: 500, f1: 150, attack: 0.4, sustain: true, release: 0.8 });
        break;

      case 'ability': // generic cast: rising magic sweep + chime
        this._tone(d, { type: 'sine', f: 520 * p, f1: 1560 * p, t, dur: 0.42, vol: 0.14 });
        this._seq(d, [[76, 0.18, 0.3], [81, 0.3, 0.42]],
          { t, pitch: p, vol: 0.11, type: 'sine' });
        this._noise(d, { t, dur: 0.45, vol: 0.06, type: 'bandpass', f: 900, f1: 3600, q: 2, attack: 0.05 });
        break;

      case 'coin': // bright two-tone blip
        this._tone(d, { type: 'square', f: 988 * p, t, dur: 0.07, vol: 0.06, filter: 6000 });
        this._tone(d, { type: 'square', f: 1319 * p, t: t + 0.055, dur: 0.16, vol: 0.06, filter: 6000 });
        break;

      case 'boss': // doom bell + minor-2nd brass cluster + sub swell
        this._tone(d, { type: 'sine', f: 196 * p, t, dur: 1.6, vol: 0.3, attack: 0.004 });
        this._tone(d, { type: 'sine', f: 196 * 2.76 * p, t, dur: 0.7, vol: 0.1 });
        this._tone(d, { type: 'sine', f: 196 * 5.4 * p, t, dur: 0.3, vol: 0.045 });
        this._brass(d, 45, t + 0.05, 1.3, 0.13, p); // A2
        this._brass(d, 46, t + 0.05, 1.3, 0.1, p);  // Bb2 — the grind
        this._tone(d, { type: 'sine', f: 55 * p, f1: 41 * p, t, dur: 1.6, vol: 0.4, attack: 0.08 });
        break;

      case 'freeze': // big frost nova: crystal cascade + cold wash
        this._seq(d, [[88, 0, 0.5], [84, 0.09, 0.5], [79, 0.18, 0.55], [76, 0.27, 0.7]],
          { t, pitch: p, vol: 0.11, type: 'sine' });
        this._noise(d, { t, dur: 0.95, vol: 0.13, type: 'highpass', f: 5200, attack: 0.04, sustain: true, release: 0.45 });
        this._tone(d, { type: 'sine', f: 660 * p, f1: 220 * p, t, dur: 0.8, vol: 0.12 });
        break;

      case 'meteor': // falling whistle, then tight sub slam + crisp impact crack
        this._tone(d, { type: 'sine', f: 1750 * p, f1: 210 * p, t, dur: 0.5, vol: 0.13 });
        this._noise(d, { t, dur: 0.5, vol: 0.12, type: 'bandpass', f: 2600, f1: 480, q: 1.6, attack: 0.06 });
        this._noise(d, { t: t + 0.48, dur: 0.68, vol: 0.48, f: 1150, f1: 62, attack: 0.002 });
        this._tone(d, { type: 'sine', f: 130 * p, f1: 28 * p, t: t + 0.48, dur: 0.6, vol: 0.68, attack: 0.002 });
        this._tone(d, { type: 'triangle', f: 220 * p, f1: 55 * p, t: t + 0.48, dur: 0.11, vol: 0.22, attack: 0.001 });
        this._noise(d, { t: t + 0.48, dur: 0.065, vol: 0.3, type: 'highpass', f: 2300, attack: 0.001 });
        break;

      case 'sniper': // razor rail crack + high metallic ring
        this._noise(d, { t, dur: 0.14, vol: 0.34, type: 'highpass', f: 2200, f1: 700 });
        this._tone(d, { type: 'sawtooth', f: 1900 * p, f1: 180 * p, t, dur: 0.22, vol: 0.14, filter: 4200, filterF1: 600, q: 2.2 });
        this._tone(d, { type: 'sine', f: 2640 * p, f1: 1320 * p, t: t + 0.015, dur: 0.28, vol: 0.07 });
        break;

      case 'acid': // wet splat + sizzling bubble hiss
        this._tone(d, { type: 'sine', f: 420 * p, f1: 160 * p, t, dur: 0.16, vol: 0.16 });
        this._noise(d, { t, dur: 0.34, vol: 0.18, type: 'bandpass', f: 1400 * p, f1: 3200 * p, q: 3.2, attack: 0.03 });
        this._tone(d, { type: 'sine', f: 680 * p, f1: 1040 * p, t: t + 0.09, dur: 0.11, vol: 0.08 });
        break;

      case 'shredder': // fast metallic saw clang/whirr
        this._tone(d, { type: 'sawtooth', f: 340 * p, f1: 210 * p, t, dur: 0.13, vol: 0.09, filter: 2200, q: 3 });
        this._noise(d, { t, dur: 0.11, vol: 0.12, type: 'bandpass', f: 3400 * p, q: 4 });
        break;

      case 'holyBell': // resonant chapel bell chime + warm harmonic overtones
        this._tone(d, { type: 'sine', f: 392 * p, t, dur: 1.1, vol: 0.24, attack: 0.004 });
        this._tone(d, { type: 'sine', f: 392 * 2.0 * p, t, dur: 0.8, vol: 0.11, attack: 0.004 });
        this._tone(d, { type: 'sine', f: 392 * 2.756 * p, t, dur: 0.45, vol: 0.06, attack: 0.004 });
        this._tone(d, { type: 'triangle', f: 784 * p, t: t + 0.06, dur: 0.65, vol: 0.08, attack: 0.01 });
        break;

      case 'missile': // rocket whoosh swoop down
        this._noise(d, { t, dur: 0.36, vol: 0.26, type: 'bandpass', f: 650, f1: 2600, q: 1.4, attack: 0.04 });
        this._tone(d, { type: 'sawtooth', f: 520 * p, f1: 190 * p, t, dur: 0.34, vol: 0.11, filter: 1600, filterF1: 420 });
        break;

      case 'pitFall': // earthy dirt tumble + dull bone clatter
        this._tone(d, { type: 'sine', f: 160 * p, f1: 54 * p, t, dur: 0.18, vol: 0.26 });
        this._noise(d, { t, dur: 0.2, vol: 0.18, f: 520, f1: 160 });
        this._noise(d, { t: t + 0.06, dur: 0.06, vol: 0.1, type: 'bandpass', f: 2400 * p, q: 5 });
        break;

      case 'rotate': // crisp wooden ratchet tick
        this._tone(d, { type: 'triangle', f: 520 * p, f1: 310 * p, t, dur: 0.04, vol: 0.09 });
        this._noise(d, { t, dur: 0.02, vol: 0.05, type: 'bandpass', f: 1800, q: 2.5 });
        break;

      case 'ready': // gentle two-note chime when ability recharges
        this._seq(d, [[76, 0, 0.16], [83, 0.09, 0.28]],
          { t, pitch: p, vol: 0.09, type: 'sine' });
        break;

      case 'killGolden': // sparkling golden coin-burst arpeggio
        this._seq(d, [[76, 0, 0.14], [81, 0.06, 0.14], [85, 0.12, 0.18], [88, 0.18, 0.36]],
          { t, pitch: p, vol: 0.12, type: 'triangle' });
        this._noise(d, { t: t + 0.12, dur: 0.26, vol: 0.04, type: 'highpass', f: 6500 });
        break;

      case 'airstrike': // descending-then-passing turbine roar + low doppler hum (0.75s)
        this._airstrike(d, t, p);
        break;

      case 'vortex': // swirling LFO bandpass wind + eerie minor fifth shimmer (0.85s)
        this._vortex(d, t, p);
        break;


      case 'snap': // crisp mechanical stone-and-iron lock clack (0.14s)
        this._tone(d, { type: 'sine', f: 280 * p, f1: 95 * p, t, dur: 0.085, vol: 0.34, attack: 0.002 });
        this._noise(d, { t, dur: 0.055, vol: 0.2, type: 'bandpass', f: 1800 * p, f1: 650 * p, q: 2.2, attack: 0.002 });
        this._noise(d, { t: t + 0.042, dur: 0.08, vol: 0.17, type: 'bandpass', f: 3600 * p, q: 7, attack: 0.001 });
        this._tone(d, { type: 'triangle', f: 1480 * p, f1: 1080 * p, t: t + 0.042, dur: 0.095, vol: 0.085, attack: 0.001 });
        break;

      case 'warning': // tense two-pulse horn/bell alert (0.65s)
        this._brass(d, 57, t, 0.26, 0.15, p);
        this._tone(d, { type: 'sine', f: 440 * p, t, dur: 0.28, vol: 0.14, attack: 0.003 });
        this._tone(d, { type: 'sine', f: 440 * 2.76 * p, t, dur: 0.16, vol: 0.06, attack: 0.003 });
        this._tone(d, { type: 'sine', f: 110 * p, f1: 55 * p, t, dur: 0.14, vol: 0.18, attack: 0.003 });
        this._brass(d, 58, t + 0.3, 0.33, 0.17, p);
        this._tone(d, { type: 'sine', f: 466.16 * p, t: t + 0.3, dur: 0.35, vol: 0.16, attack: 0.003 });
        this._tone(d, { type: 'sine', f: 466.16 * 2.76 * p, t: t + 0.3, dur: 0.2, vol: 0.07, attack: 0.003 });
        this._tone(d, { type: 'sine', f: 116 * p, f1: 58 * p, t: t + 0.3, dur: 0.14, vol: 0.2, attack: 0.003 });
        break;

      case 'harpoon': // heavy metallic thwack + cable zip
        this._tone(d, { type: 'triangle', f: 240 * p, f1: 65 * p, t, dur: 0.11, vol: 0.36, attack: 0.002 });
        this._tone(d, { type: 'sine', f: 1580 * p, f1: 920 * p, t, dur: 0.16, vol: 0.11, attack: 0.002 });
        this._noise(d, { t: t + 0.015, dur: 0.22, vol: 0.17, type: 'bandpass', f: 1400 * p, f1: 4200 * p, q: 2.8, attack: 0.015 });
        this._noise(d, { t, dur: 0.035, vol: 0.22, type: 'highpass', f: 2800, attack: 0.001 });
        break;

      case 'hydro': // pressurized water rush
        this._noise(d, { t, dur: 0.32, vol: 0.28, type: 'bandpass', f: 950 * p, f1: 2200 * p, q: 0.9, attack: 0.03, sustain: true, release: 0.12 });
        this._noise(d, { t, dur: 0.3, vol: 0.2, f: 420, f1: 260, attack: 0.04, sustain: true, release: 0.12 });
        this._noise(d, { t: t + 0.02, dur: 0.26, vol: 0.09, type: 'highpass', f: 4200, attack: 0.03 });
        break;

      case 'torpedo': // bubble launch whoosh
        this._tone(d, { type: 'sine', f: 140 * p, f1: 48 * p, t, dur: 0.22, vol: 0.36, attack: 0.005 });
        this._noise(d, { t, dur: 0.34, vol: 0.24, type: 'bandpass', f: 360 * p, f1: 1300 * p, q: 1.8, attack: 0.04 });
        for (let i = 0; i < 3; i++) {
          const bf = rand(320, 620) * p;
          this._tone(d, { type: 'sine', f: bf, f1: bf * 1.8, t: t + 0.05 + i * 0.07, dur: 0.06, vol: 0.08, attack: 0.004 });
        }
        break;

      case 'magma': // deep volcanic lob thump
        this._tone(d, { type: 'sine', f: 120 * p, f1: 34 * p, t, dur: 0.42, vol: 0.58, attack: 0.004 });
        this._noise(d, { t, dur: 0.34, vol: 0.32, f: 680, f1: 140, attack: 0.003 });
        this._noise(d, { t: t + 0.04, dur: 0.42, vol: 0.12, type: 'bandpass', f: 1800 * p, f1: 900 * p, q: 1.6, attack: 0.05 });
        break;

      case 'scatter': // punchy blunderbuss boom
        this._noise(d, { t, dur: 0.045, vol: 0.32, type: 'highpass', f: 2600, attack: 0.001 });
        this._noise(d, { t, dur: 0.26, vol: 0.42, f: 2100, f1: 220, attack: 0.002 });
        this._tone(d, { type: 'sine', f: 185 * p, f1: 48 * p, t, dur: 0.24, vol: 0.56, attack: 0.002 });
        this._noise(d, { t: t + 0.015, dur: 0.14, vol: 0.15, type: 'bandpass', f: 3200 * p, f1: 1600 * p, q: 1.2, attack: 0.01 });
        break;

      case 'quake': // massive earth-slam sub impact
        this._tone(d, { type: 'sine', f: 115 * p, f1: 24 * p, t, dur: 0.85, vol: 0.78, attack: 0.003 });
        this._tone(d, { type: 'triangle', f: 160 * p, f1: 38 * p, t, dur: 0.28, vol: 0.34, attack: 0.002 });
        this._noise(d, { t, dur: 0.82, vol: 0.52, f: 920, f1: 58, attack: 0.004 });
        this._noise(d, { t, dur: 0.06, vol: 0.28, type: 'highpass', f: 1800, attack: 0.001 });
        break;

      case 'heal': // shaman chime swell
        this._seq(d, [[72, 0, 0.32], [76, 0.07, 0.32], [79, 0.14, 0.38]],
          { t, pitch: p, vol: 0.1, type: 'triangle', attack: 0.04, sustain: true, release: 0.16 });
        this._tone(d, { type: 'sine', f: 1046 * p, f1: 1319 * p, t: t + 0.06, dur: 0.42, vol: 0.06, attack: 0.08 });
        this._noise(d, { t, dur: 0.36, vol: 0.035, type: 'bandpass', f: 2200, f1: 3600, q: 2.5, attack: 0.08 });
        break;

      case 'overclock': // triumphant metallic power-up chord
        this._tone(d, { type: 'sawtooth', f: 220 * p, f1: 660 * p, t, dur: 0.22, vol: 0.11, filter: 2400, filterF1: 4200, attack: 0.02 });
        this._seq(d, [[69, 0.14, 0.72], [73, 0.14, 0.72], [76, 0.14, 0.72], [81, 0.20, 0.70]],
          { t, pitch: p, vol: 0.11, type: 'sawtooth', filter: 2800, attack: 0.015, sustain: true, release: 0.24 });
        this._tone(d, { type: 'sine', f: 880 * p, t: t + 0.14, dur: 0.75, vol: 0.12, attack: 0.005 });
        this._tone(d, { type: 'sine', f: 1760 * p, t: t + 0.14, dur: 0.4, vol: 0.06, attack: 0.005 });
        this._noise(d, { t: t + 0.16, dur: 0.45, vol: 0.05, type: 'highpass', f: 6800, attack: 0.02 });
        break;

      case 'split': // cracking basalt pop
        this._noise(d, { t, dur: 0.07, vol: 0.28, type: 'bandpass', f: 2400 * p, f1: 900 * p, q: 3.0, attack: 0.001 });
        this._tone(d, { type: 'sine', f: 290 * p, f1: 95 * p, t, dur: 0.12, vol: 0.3, attack: 0.002 });
        this._noise(d, { t: t + 0.05, dur: 0.05, vol: 0.18, type: 'bandpass', f: 1900 * p, q: 3.5, attack: 0.001 });
        this._noise(d, { t: t + 0.10, dur: 0.05, vol: 0.14, type: 'bandpass', f: 1500 * p, q: 3.5, attack: 0.001 });
        break;
      case 'surge': // divergence surge: rising chatter swell
        this._noise(d, { t, dur: 0.55, vol: 0.10, type: 'bandpass', f: 700 * p, f1: 1900 * p, q: 1.1, attack: 0.12, sustain: true, release: 0.25 });
        for (let i = 0; i < 5; i++) {
          const f = (1100 + Math.random() * 1100) * p;
          this._tone(d, { type: 'square', f, f1: f * 1.5, t: t + i * 0.06 + Math.random() * 0.03, dur: 0.07, vol: 0.03, filter: 3600 });
        }
        break;
      case 'surgeDrum': // war-drum triple beat cue for surge / elite spike
        this._tone(d, { type: 'sine', f: 118 * p, f1: 48 * p, t, dur: 0.22, vol: 0.42, attack: 0.003 });
        this._noise(d, { t, dur: 0.07, vol: 0.12, f: 720, f1: 220 });
        this._tone(d, { type: 'sine', f: 126 * p, f1: 50 * p, t: t + 0.17, dur: 0.22, vol: 0.46, attack: 0.003 });
        this._noise(d, { t: t + 0.17, dur: 0.07, vol: 0.14, f: 780, f1: 240 });
        this._tone(d, { type: 'sine', f: 146 * p, f1: 44 * p, t: t + 0.34, dur: 0.34, vol: 0.56, attack: 0.003 });
        this._noise(d, { t: t + 0.34, dur: 0.12, vol: 0.16, f: 920, f1: 200 });
        break;
      case 'heartbeat': // tense low lub-dub pulse during near-breach
        this._tone(d, { type: 'sine', f: 78 * p, f1: 42 * p, t, dur: 0.16, vol: 0.44, attack: 0.008 });
        this._tone(d, { type: 'sine', f: 68 * p, f1: 36 * p, t: t + 0.18, dur: 0.20, vol: 0.34, attack: 0.008 });
        break;
      case 'legendary': // resonant golden fanfare chime for legendary draft reveal/pick
        this._seq(d, [[69, 0, 0.45], [73, 0.06, 0.48], [76, 0.12, 0.55], [81, 0.19, 0.72], [88, 0.28, 0.78]],
          { t, pitch: p, vol: 0.14, type: 'triangle' });
        this._tone(d, { type: 'sine', f: 1760 * p, t: t + 0.28, dur: 0.65, vol: 0.08, attack: 0.01 });
        this._noise(d, { t: t + 0.18, dur: 0.5, vol: 0.04, type: 'highpass', f: 6500, attack: 0.04 });
        break;
      case 'draftOpen': // satisfying chime arpeggio
        this._seq(d, [[69, 0, 0.5], [73, 0.07, 0.5], [76, 0.14, 0.65], [81, 0.21, 0.8]], { t, vol: 0.11, type: 'triangle' });
        this._noise(d, { t, dur: 0.4, vol: 0.03, type: 'highpass', f: 7000, attack: 0.05 });
        break;
      case 'draftPick':
        this._seq(d, [[76, 0, 0.35], [81, 0.06, 0.45], [88, 0.12, 0.6]], { t, vol: 0.13, type: 'triangle' });
        this._tone(d, { type: 'sine', f: 220 * p, f1: 110 * p, t, dur: 0.25, vol: 0.18 });
        break;
      case 'squeak': {
        const f = 1000 * p;
        this._tone(d, { type: 'square', f, f1: f * 1.6, t, dur: 0.08, vol: 0.05, filter: 3800 });
        break;
      }

      default:
        break;
    }
  }

  // Zap's saw: pitch jumps in random steps instead of gliding, which reads
  // as electrical arcing rather than a laser.
  _zapSaw(dest, t, p) {
    const ctx = this._ctx;
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    const dur = 0.2;
    let f = rand(1100, 1600) * p;
    osc.frequency.setValueAtTime(f, t);
    for (let i = 1; i <= 5; i++) {
      f *= rand(0.55, 0.9);
      osc.frequency.setValueAtTime(Math.max(120, f), t + (dur * i) / 6);
    }
    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.value = 2200 * p;
    flt.Q.value = 1.1;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.14, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(flt);
    flt.connect(g);
    g.connect(dest);
    osc.start(t);
    osc.stop(t + dur + 0.05);
  }

  // Brass-ish note: three detuned saws, lowpassed, with a swell attack and
  // a slight upward pitch scoop like a real horn call.
  _brass(dest, midi, t, dur, vol, p) {
    const f = midiHz(midi) * p;
    for (const detune of [-7, 0, 7]) {
      this._tone(dest, {
        type: 'sawtooth', f: f * 0.985, f1: f, t, dur,
        vol: vol / 2.2, attack: 0.055, sustain: true, release: 0.14,
        filter: 1150, detune,
      });
    }
    this._tone(dest, { type: 'sine', f: f / 2, t, dur, vol: vol * 0.5, attack: 0.05, sustain: true, release: 0.14 });
  }

  // Descending-then-passing flyover: bandpass turbine sweep + low doppler saw.
  _airstrike(dest, t, p) {
    const ctx = this._ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    src.loop = true;

    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.Q.value = 1.6;
    flt.frequency.setValueAtTime(Math.min(16000, Math.max(40, 2600 * p)), t);
    flt.frequency.exponentialRampToValueAtTime(Math.max(40, 1150 * p), t + 0.34);
    flt.frequency.exponentialRampToValueAtTime(Math.max(40, 320 * p), t + 0.75);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.36, t + 0.28);
    g.gain.exponentialRampToValueAtTime(0.26, t + 0.42);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);

    src.connect(flt);
    flt.connect(g);
    g.connect(dest);
    src.start(t, Math.random() * 1.5);
    src.stop(t + 0.8);

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(Math.max(20, 148 * p), t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, 108 * p), t + 0.34);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, 56 * p), t + 0.74);

    const humFlt = ctx.createBiquadFilter();
    humFlt.type = 'lowpass';
    humFlt.Q.value = 1.8;
    humFlt.frequency.setValueAtTime(780, t);
    humFlt.frequency.exponentialRampToValueAtTime(210, t + 0.74);

    const humG = ctx.createGain();
    humG.gain.setValueAtTime(0.0001, t);
    humG.gain.linearRampToValueAtTime(0.15, t + 0.28);
    humG.gain.exponentialRampToValueAtTime(0.1, t + 0.44);
    humG.gain.exponentialRampToValueAtTime(0.0001, t + 0.75);

    osc.connect(humFlt);
    humFlt.connect(humG);
    humG.connect(dest);
    osc.start(t);
    osc.stop(t + 0.8);

    this._noise(dest, { t, dur: 0.75, vol: 0.22, f: 920, f1: 240, attack: 0.24, sustain: true, release: 0.34 });
    this._tone(dest, { type: 'sine', f: 74 * p, f1: 34 * p, t, dur: 0.75, vol: 0.24, attack: 0.22, sustain: true, release: 0.34 });
    this._tone(dest, { type: 'sine', f: 920 * p, f1: 350 * p, t, dur: 0.74, vol: 0.05, attack: 0.22, sustain: true, release: 0.34 });
  }

  // Swirling wind vortex: LFO-modulated bandpass noise + eerie A-minor fifth shimmer.
  _vortex(dest, t, p) {
    const ctx = this._ctx;
    const src = ctx.createBufferSource();
    src.buffer = this._noiseBuf;
    src.loop = true;

    const flt = ctx.createBiquadFilter();
    flt.type = 'bandpass';
    flt.Q.value = 3.6;
    flt.frequency.setValueAtTime(Math.min(16000, Math.max(40, 560 * p)), t);
    flt.frequency.exponentialRampToValueAtTime(Math.min(16000, Math.max(40, 1020 * p)), t + 0.35);
    flt.frequency.exponentialRampToValueAtTime(Math.max(40, 480 * p), t + 0.85);

    const lfo = ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(5.5, t);
    lfo.frequency.exponentialRampToValueAtTime(9.8, t + 0.42);
    lfo.frequency.exponentialRampToValueAtTime(4.6, t + 0.85);

    const lfoGain = ctx.createGain();
    lfoGain.gain.setValueAtTime(170 * p, t);
    lfoGain.gain.linearRampToValueAtTime(260 * p, t + 0.4);
    lfoGain.gain.linearRampToValueAtTime(110 * p, t + 0.85);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.3, t + 0.16);
    g.gain.exponentialRampToValueAtTime(0.24, t + 0.52);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);

    lfo.connect(lfoGain);
    lfoGain.connect(flt.frequency);
    src.connect(flt);
    flt.connect(g);
    g.connect(dest);

    lfo.start(t);
    lfo.stop(t + 0.9);
    src.start(t, Math.random() * 1.5);
    src.stop(t + 0.9);

    this._noise(dest, { t, dur: 0.85, vol: 0.16, f: 280, f1: 140, attack: 0.16, sustain: true, release: 0.34 });
    this._noise(dest, { t, dur: 0.82, vol: 0.065, type: 'highpass', f: 3200, attack: 0.14, sustain: true, release: 0.35 });
    this._tone(dest, { type: 'triangle', f: midiHz(69) * p, f1: midiHz(69) * 1.03 * p, t, dur: 0.82, vol: 0.065, attack: 0.16, sustain: true, release: 0.36, filter: 1600 });
    this._tone(dest, { type: 'sine', f: midiHz(72) * p, f1: midiHz(72) * 1.03 * p, t: t + 0.04, dur: 0.78, vol: 0.042, attack: 0.18, sustain: true, release: 0.36 });
    this._tone(dest, { type: 'sine', f: midiHz(76) * p, f1: midiHz(76) * 1.03 * p, t, dur: 0.84, vol: 0.048, attack: 0.18, sustain: true, release: 0.38, detune: -10 });
    this._tone(dest, { type: 'sine', f: midiHz(76) * p, f1: midiHz(76) * 1.03 * p, t, dur: 0.84, vol: 0.048, attack: 0.18, sustain: true, release: 0.38, detune: 10 });
  }

  // ------------------------------------------------------------------ music

  startMusic(mode) {
    try {
      if (MODES[mode]) this._mode = mode;
      this._musicWanted = true;
      // If the context doesn't exist yet, resume() will start us. If the
      // scheduler is already running, the new mode simply takes over from
      // the next scheduled step — no restart, no gap.
      if (this._ctx) this._startScheduler();
    } catch { /* no-op */ }
  }

  stopMusic() {
    try {
      this._musicWanted = false;
      if (this._timer !== null) {
        clearInterval(this._timer);
        this._timer = null;
      }
      if (this._ctx && this._musicBus) {
        // Fade the bus so already-scheduled pads don't ring on after stop.
        this._musicBus.gain.setTargetAtTime(0, this._ctx.currentTime, 0.06);
      }
    } catch { /* no-op */ }
  }

  _startScheduler() {
    if (!this._ctx || this._timer !== null) return;
    if (this._silenced || (typeof document !== 'undefined' && document.hidden)) return;
    const now = this._ctx.currentTime;
    this._step = 0;
    this._nextTime = now + 0.06;
    this._musicBus.gain.cancelScheduledValues(now);
    this._musicBus.gain.setTargetAtTime(1, now, 0.12);
    this._timer = setInterval(() => this._schedule(), 25);
    this._schedule();
  }

  _schedule() {
    try {
      if (!this._ctx) return;
      const now = this._ctx.currentTime;
      // Tab was hidden / long stall: don't fire a burst of overdue notes.
      if (this._nextTime < now - 0.25) this._nextTime = now + 0.06;
      while (this._nextTime < now + 0.15) {
        const stepDur = 60 / MODES[this._mode].bpm / 4; // 16th note
        this._scheduleStep(this._step, this._nextTime, stepDur);
        this._nextTime += stepDur;
        this._step++;
      }
    } catch { /* keep the timer alive; next tick retries */ }
  }

  _scheduleStep(step, t, stepDur) {
    const mode = this._mode;
    const bar = Math.floor(step / 16);
    const s = step % 16; // step within bar
    const chord = MODES[mode].prog[bar % 4];
    const barDur = stepDur * 16;
    const bus = this._musicBus;
    const arpDest = [bus, this._delayIn];

    if (mode === 'menu') {
      // Sparse and mournful: pad + soft root bass + occasional plucked arp
      // through the echo, a distant bell every other bar. No drums.
      if (s === 0) {
        this._pad(chord, t, barDur + 0.3, 0.045, 'triangle', 750);
        this._tone(bus, { type: 'triangle', f: midiHz(chord.root), t, dur: barDur * 0.55, vol: 0.13, attack: 0.02 });
        if (bar % 2 === 0) {
          this._tone(bus, { type: 'sine', f: midiHz(chord.root + 24), t, dur: 2.2, vol: 0.028 });
          this._tone(bus, { type: 'sine', f: midiHz(chord.root + 24) * 2.76, t, dur: 0.8, vol: 0.01 });
        }
      }
      if (s === 8) {
        this._tone(bus, { type: 'triangle', f: midiHz(chord.root + 7), t, dur: barDur * 0.4, vol: 0.08, attack: 0.02 });
      }
      const arpSteps = [0, 3, 6, 10, 12];
      const idx = arpSteps.indexOf(s);
      if (idx >= 0 && (s === 0 || Math.random() < 0.85)) {
        const toneIdx = [0, 1, 2, 1, 2][idx];
        const oct = idx === 4 && Math.random() < 0.4 ? 12 : 0;
        this._tone(arpDest, {
          type: 'triangle', f: midiHz(chord.root + 24 + chord.tones[toneIdx] + oct),
          t, dur: 0.55, vol: 0.075,
        });
      }
      return;
    }

    if (mode === 'battle') {
      // Driving: four-on-the-floor kick, backbeat snare, offbeat hats,
      // 8th-note saw bass (root/octave/fifth), 16th arpeggio on top.
      if (s === 0) this._pad(chord, t, barDur + 0.15, 0.03, 'sawtooth', 620);
      if (s % 4 === 0) this._kick(t, 0.5);
      // Tribal tom pulse grows with horde mass.
      if (this._hordeIntensity > 0.25 && (s === 6 || s === 14)) this._tom(t, 165);
      if (this._hordeIntensity > 0.55 && (s === 3 || s === 11)) this._tom(t, 132);
      if (this._hordeIntensity > 0.8 && s % 2 === 1) this._tom(t, 98 + (s % 4) * 14);
      if (s === 4 || s === 12) this._snare(t, 0.16);
      if (s % 4 === 2) this._hat(t, 0.055, false);
      else if (s % 2 === 1 && bar % 2 === 1) this._hat(t, 0.022, false);
      if (s % 2 === 0) {
        const off = [0, 0, 12, 0, 0, 12, 0, 7][s / 2];
        this._tone(bus, {
          type: 'sawtooth', f: midiHz(chord.root + off), t,
          dur: stepDur * 1.9, vol: 0.15, attack: 0.004, filter: 520, q: 2,
        });
      }
      const toneIdx = [0, 1, 2, 1][s % 4];
      const oct = s === 14 && Math.random() < 0.5 ? 12 : 0;
      this._tone(arpDest, {
        type: 'triangle', f: midiHz(chord.root + 24 + chord.tones[toneIdx] + oct),
        t, dur: stepDur * 1.6, vol: 0.042,
      });
      return;
    }

    // boss: faster, darker — 16th bass grinding on the minor 2nd, syncopated
    // double kicks, dissonant brass stabs, tom fill every fourth bar.
    if (s === 0) {
      this._pad(chord, t, barDur + 0.15, 0.034, 'sawtooth', 430);
      this._tone(bus, { type: 'sawtooth', f: midiHz(chord.root + 13), t, dur: barDur * 0.8, vol: 0.016, attack: 0.1, sustain: true, release: 0.3, filter: 500 });
    }
    if (s === 0 || s === 3 || s === 6 || s === 8 || s === 11 || s === 14) this._kick(t, 0.52);
    if (s === 4 || s === 12) this._snare(t, 0.18);
    if (s === 15 && bar % 2 === 1) this._snare(t, 0.07);
    if (s % 2 === 0) this._hat(t, 0.045, s === 14);
    {
      const off = [0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 0, 0][s];
      this._tone(bus, {
        type: 'sawtooth', f: midiHz(chord.root + off), t,
        dur: stepDur * 0.95, vol: s % 4 === 0 ? 0.15 : 0.11,
        attack: 0.003, filter: 680, q: 2.5,
      });
    }
    const toneIdx = [2, 1, 0, 1][s % 4];
    this._tone(arpDest, {
      type: 'triangle', f: midiHz(chord.root + 24 + chord.tones[toneIdx]),
      t, dur: stepDur * 1.4, vol: 0.045,
    });
    if ((s === 0 || s === 8) && bar % 2 === 0) {
      // Minor-2nd stab: root + b9 brass, short and ugly.
      this._brass(bus, chord.root + 12, t, 0.32, 0.07, 1);
      this._brass(bus, chord.root + 13, t, 0.32, 0.055, 1);
    }
    if (bar % 4 === 3 && s >= 12) {
      this._tom(t, [150, 128, 108, 88][s - 12]);
    }
  }

  // Detuned chord pad, one bar long.
  _pad(chord, t, dur, vol, type, filterHz) {
    for (const tone of chord.tones) {
      for (const detune of [-6, 6]) {
        this._tone(this._musicBus, {
          type, f: midiHz(chord.root + 12 + tone), t, dur,
          vol, attack: Math.min(0.5, dur * 0.25), sustain: true,
          release: Math.min(0.5, dur * 0.3), filter: filterHz, detune,
        });
      }
    }
  }

  _kick(t, vol) {
    this._tone(this._musicBus, { type: 'sine', f: 130, f1: 42, t, dur: 0.24, vol });
    this._noise(this._musicBus, { t, dur: 0.03, vol: vol * 0.25, type: 'highpass', f: 3000 });
  }

  _snare(t, vol) {
    this._noise(this._musicBus, { t, dur: 0.14, vol, type: 'bandpass', f: 1900, q: 0.8 });
    this._tone(this._musicBus, { type: 'triangle', f: 195, f1: 150, t, dur: 0.09, vol: vol * 0.6 });
  }

  _hat(t, vol, open) {
    this._noise(this._musicBus, {
      t, dur: open ? 0.22 : 0.045, vol, type: 'highpass', f: 7500,
    });
  }

  _tom(t, f) {
    this._tone(this._musicBus, { type: 'sine', f, f1: f * 0.62, t, dur: 0.28, vol: 0.3 });
    this._noise(this._musicBus, { t, dur: 0.06, vol: 0.06, f: 900, f1: 300 });
  }
}
