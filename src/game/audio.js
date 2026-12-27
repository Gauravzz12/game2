/**
 * Procedural SFX (ZzFX v1.4.0) and WebAudio medieval music engine for Four Gates!
 *
 * Exports:
 *   - unlockAudio()
 *   - playSfx(name, settings)
 *   - setMusicState(mode, settings)   // 'off' | 'day' | 'night'
 *   - SFX_KEYS
 *
 * Safe in headless browsers, SSR, and Vitest (lazy AudioContext + dynamic zzfx import).
 */

/** Per-key throttle window (ms) so simultaneous hits never clip or distort. */
const SFX_COOLDOWN_MS = 45

/** Master gain targets. */
const SFX_MASTER_VOL = 0.28
const DAY_MUSIC_VOL = 0.16
const NIGHT_MUSIC_VOL = 0.18

/**
 * ZzFX v1.4.0 parameter arrays:
 * [vol, rand, freq, att, sus, rel, shape, curve, slide, deltaSlide,
 *  pitchJump, pitchJumpTime, repeatTime, noise, mod, bitCrush, delay,
 *  sustainVol, decay, tremolo, filter]
 *
 * Shapes: 0 sin, 1 tri, 2 saw, 3 tan, 4 noise, 5 square-duty.
 * Filter: >0 high-pass Hz, <0 low-pass Hz.
 */
const SFX_DEFS = {
  // UI & Town actions
  click: [0.55, 0.04, 520, 0.002, 0.015, 0.045, 1, 1.2, -3, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 0.01, 0, -2400],
  summon: [0.75, 0.04, 340, 0.01, 0.08, 0.28, 1, 1.1, 4, 0, 140, 0.09, 0.14, 0, 0, 0, 0.06, 0.7, 0.04, 0.2, -2600],
  summon_rare: [0.85, 0.02, 440, 0.01, 0.12, 0.42, 0, 1.0, 2, 0, 220, 0.08, 0.11, 0, 0, 0, 0.09, 0.75, 0.06, 0.25, -3600],
  merge: [0.8, 0.03, 392, 0.004, 0.06, 0.24, 1, 1.3, 6, 0, 196, 0.07, 0, 0.05, 0, 0, 0.05, 0.65, 0.04, 0, -3000],
  upgrade: [0.78, 0.04, 494, 0.003, 0.04, 0.2, 5, 0.8, 3, 0, 247, 0.05, 0, 0.06, 0, 0, 0.04, 0.6, 0.04, 0, -2200],
  deploy: [0.72, 0.05, 185, 0.005, 0.04, 0.14, 1, 1.5, 4, 0, 95, 0.05, 0, 0.08, 0, 0, 0, 0.65, 0.03, 0, -1400],
  coin: [0.7, 0.03, 988, 0.002, 0.04, 0.18, 0, 1.0, 0, 0, 330, 0.055, 0, 0, 0, 0, 0.03, 0.6, 0.02, 0, -4200],
  quest: [0.82, 0.02, 523, 0.006, 0.09, 0.34, 1, 1.0, 1, 0, 262, 0.075, 0.12, 0, 0, 0, 0.08, 0.72, 0.04, 0.15, -3400],

  // Hero attacks
  sword: [0.68, 0.08, 420, 0.002, 0.02, 0.11, 4, 1.2, -16, 0, -90, 0.02, 0, 0.55, 0, 0, 0, 0.45, 0.03, 0, 650],
  arrow: [0.6, 0.07, 680, 0.002, 0.015, 0.09, 1, 1.8, -22, 0, 0, 0, 0, 0.25, 0, 0, 0, 0.4, 0.02, 0, -2600],
  axe: [0.82, 0.06, 155, 0.004, 0.04, 0.15, 2, 1.6, -12, 0, -35, 0.03, 0, 0.45, 0, 0, 0, 0.55, 0.04, 0, -900],
  spear: [0.64, 0.07, 560, 0.002, 0.02, 0.09, 2, 1.2, -18, 0, 120, 0.025, 0, 0.32, 0, 0, 0, 0.45, 0.025, 0, -2400],
  fire: [0.76, 0.08, 195, 0.01, 0.08, 0.22, 4, 1.1, -6, 0, -40, 0.06, 0, 0.9, 6, 0, 0, 0.6, 0.05, 0, -820],
  heal: [0.66, 0.03, 587, 0.018, 0.07, 0.26, 0, 1.0, 2, 0, 196, 0.08, 0, 0, 0, 0, 0.07, 0.72, 0.04, 0.2, -3200],
  frost: [0.68, 0.05, 1180, 0.006, 0.05, 0.24, 0, 1.2, -4, 0, 310, 0.05, 0.09, 0.12, 0, 0, 0.06, 0.55, 0.03, 0.2, -4500],
  lightning: [0.74, 0.09, 860, 0.001, 0.03, 0.16, 3, 1.3, -24, 0, -320, 0.04, 0.05, 0.65, 14, 0.2, 0, 0.55, 0.03, 0, -2800],
  holy: [0.8, 0.03, 440, 0.008, 0.08, 0.32, 1, 1.1, 1, 0, 220, 0.07, 0, 0.08, 0, 0, 0.08, 0.7, 0.05, 0.15, -3000],
  dragon: [0.88, 0.06, 130, 0.015, 0.16, 0.32, 2, 1.5, -5, 0, -28, 0.08, 0, 0.72, 9, 0.1, 0.04, 0.68, 0.06, 0.15, -720],

  // Enemies & Battle events
  goblin_hit: [0.6, 0.12, 340, 0.002, 0.02, 0.085, 1, 1.7, -14, 0, 75, 0.025, 0, 0.2, 0, 0, 0, 0.45, 0.02, 0, -1900],
  slime: [0.64, 0.1, 240, 0.006, 0.03, 0.14, 0, 1.2, 14, -4, -65, 0.05, 0, 0.06, 12, 0, 0, 0.6, 0.03, 0, -1600],
  boss_slam: [0.95, 0.05, 92, 0.004, 0.08, 0.3, 1, 2.0, -7, 0, -20, 0.04, 0, 0.52, 0, 0.15, 0.03, 0.6, 0.06, 0, -480],
  gate_hit: [0.76, 0.08, 128, 0.003, 0.03, 0.14, 1, 1.6, -8, 0, 0, 0, 0, 0.36, 0, 0, 0, 0.5, 0.03, 0, -640],
  horn: [0.85, 0.015, 220, 0.06, 0.32, 0.38, 2, 1.2, 0.5, 0, 110, 0.19, 0, 0.03, 2, 0, 0.08, 0.8, 0.06, 0.12, -1350],
  dawn: [0.88, 0.015, 392, 0.015, 0.16, 0.5, 1, 1.0, 0.5, 0, 196, 0.12, 0.18, 0, 0, 0, 0.1, 0.78, 0.05, 0.15, -3400],
  defeat: [0.82, 0.02, 293, 0.02, 0.16, 0.45, 2, 1.1, -3.2, -0.4, -75, 0.18, 0, 0.04, 3, 0, 0.07, 0.72, 0.06, 0.2, -1100],
}

export const SFX_KEYS = Object.freeze(Object.keys(SFX_DEFS))

let audioCtx = null
let musicGain = null
let zzfxModule = null
let zzfxLoadPromise = null
const sampleCache = new Map()
const lastPlayedAt = new Map()

let desiredMusicMode = 'off'
let activeMusicMode = 'off'
let lastMusicSettings = { music: true, muted: false }
let musicTimer = null
let musicStep = 0
let noiseBuffer = null

function getAudioCtor() {
  if (typeof globalThis === 'undefined') return null
  return globalThis.AudioContext || globalThis.webkitAudioContext || null
}

function nowMs() {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now()
  }
  return Date.now()
}

function ensureContext() {
  if (audioCtx) return audioCtx
  const Ctor = getAudioCtor()
  if (!Ctor) return null
  try {
    audioCtx = new Ctor()
    musicGain = audioCtx.createGain()
    musicGain.gain.value = 0.0001
    musicGain.connect(audioCtx.destination)
    return audioCtx
  } catch {
    audioCtx = null
    musicGain = null
    return null
  }
}

function ensureNoiseBuffer(ctx) {
  if (noiseBuffer) return noiseBuffer
  const len = Math.floor(ctx.sampleRate * 0.25)
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1
  }
  noiseBuffer = buf
  return noiseBuffer
}

function loadZzfx() {
  if (zzfxModule) return Promise.resolve(zzfxModule)
  if (zzfxLoadPromise) return zzfxLoadPromise
  // Only import zzfx when globalThis.AudioContext exists (ZzFX constructs one at module eval).
  if (typeof globalThis === 'undefined' || typeof globalThis.AudioContext !== 'function') {
    return Promise.resolve(null)
  }
  zzfxLoadPromise = import('zzfx')
    .then((mod) => {
      if (mod?.ZZFX) {
        zzfxModule = mod.ZZFX
        if (audioCtx) {
          zzfxModule.audioContext = audioCtx
          zzfxModule.sampleRate = audioCtx.sampleRate || 44100
        }
        zzfxModule.volume = SFX_MASTER_VOL
      }
      return zzfxModule
    })
    .catch(() => null)
  return zzfxLoadPromise
}

function playZzfxWithModule(mod, name, ctx) {
  const params = SFX_DEFS[name]
  if (!params) return
  try {
    mod.audioContext = ctx
    mod.volume = SFX_MASTER_VOL
    const randomness = params[1] ?? 0.04
    let samples = sampleCache.get(name)
    if (!samples) {
      const baseParams = [...params]
      baseParams[1] = 0
      samples = mod.buildSamples(...baseParams)
      sampleCache.set(name, samples)
    }
    const rate = 1 + randomness * (Math.random() * 2 - 1)
    if (typeof StereoPannerNode === 'function' && typeof mod.playSamples === 'function') {
      mod.playSamples([samples], 1, rate, 0, false)
      return
    }
    // Fallback without StereoPannerNode (older Android WebViews)
    const buffer = ctx.createBuffer(1, samples.length, mod.sampleRate || ctx.sampleRate || 44100)
    buffer.getChannelData(0).set(samples)
    const src = ctx.createBufferSource()
    src.buffer = buffer
    src.playbackRate.value = rate
    const g = ctx.createGain()
    g.gain.value = SFX_MASTER_VOL
    src.connect(g)
    g.connect(ctx.destination)
    src.start()
  } catch {
    // Ignore transient WebAudio errors gracefully.
  }
}

/**
 * Unlocks/resumes the shared AudioContext on the first user gesture,
 * preloads ZzFX, and starts any queued music track.
 */
export function unlockAudio() {
  try {
    const ctx = ensureContext()
    if (!ctx) return false
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {})
    }
    loadZzfx()
    syncMusicEngine()
    return true
  } catch {
    return false
  }
}

/**
 * Plays a procedural ZzFX sound effect by semantic key.
 * Gracefully no-ops if muted, sfx disabled, throttled, or AudioContext unavailable.
 */
export function playSfx(name, settings) {
  if (!name || !SFX_DEFS[name]) return
  if (settings?.muted || settings?.sfx === false) return

  const t = nowMs()
  const prev = lastPlayedAt.get(name) ?? -Infinity
  if (t - prev < SFX_COOLDOWN_MS) return
  lastPlayedAt.set(name, t)

  try {
    const ctx = ensureContext()
    if (!ctx) return
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {})
    }
    if (zzfxModule) {
      playZzfxWithModule(zzfxModule, name, ctx)
      return
    }
    loadZzfx().then((mod) => {
      if (mod && audioCtx && !settings?.muted && settings?.sfx !== false) {
        playZzfxWithModule(mod, name, audioCtx)
      }
    })
  } catch {
    // Graceful no-op in headless/restricted environments.
  }
}

// ---------------------------------------------------------------------------
// Procedural Medieval WebAudio Music Loop ('day' | 'night' | 'off')
// ---------------------------------------------------------------------------

function midiToHz(midi) {
  return 440 * 2 ** ((midi - 69) / 12)
}

/** Warm lute/harp pluck for the sunny Day loop. */
function playLutePluck(ctx, out, midi, time, dur = 0.55, vol = 0.22) {
  const osc = ctx.createOscillator()
  const filter = ctx.createBiquadFilter()
  const gain = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(midiToHz(midi), time)
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(2200, time)
  filter.frequency.exponentialRampToValueAtTime(680, time + dur)
  gain.gain.setValueAtTime(0.0001, time)
  gain.gain.linearRampToValueAtTime(vol, time + 0.012)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + dur)
  osc.connect(filter)
  filter.connect(gain)
  gain.connect(out)
  osc.start(time)
  osc.stop(time + dur + 0.02)
}

/** Soft airy flute/recorder accent note for Day village charm. */
function playFluteNote(ctx, out, midi, time, dur = 0.65, vol = 0.09) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(midiToHz(midi), time)
  gain.gain.setValueAtTime(0.0001, time)
  gain.gain.linearRampToValueAtTime(vol, time + 0.07)
  gain.gain.setValueAtTime(vol * 0.85, time + dur * 0.65)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + dur)
  osc.connect(gain)
  gain.connect(out)
  osc.start(time)
  osc.stop(time + dur + 0.03)
}

/** Punchy cozy war-drum hit for the Night defense loop. */
function playWarDrum(ctx, out, time, accent = false) {
  const osc = ctx.createOscillator()
  const gain = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(accent ? 132 : 108, time)
  osc.frequency.exponentialRampToValueAtTime(46, time + 0.14)
  gain.gain.setValueAtTime(0.0001, time)
  gain.gain.linearRampToValueAtTime(accent ? 0.42 : 0.28, time + 0.006)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.19)
  osc.connect(gain)
  gain.connect(out)
  osc.start(time)
  osc.stop(time + 0.22)
}

/** Crisp frame-drum / tambourine tick for Night groove. */
function playDrumTick(ctx, out, time, vol = 0.09) {
  const src = ctx.createBufferSource()
  src.buffer = ensureNoiseBuffer(ctx)
  const filter = ctx.createBiquadFilter()
  filter.type = 'bandpass'
  filter.frequency.setValueAtTime(2900, time)
  filter.Q.setValueAtTime(1.6, time)
  const gain = ctx.createGain()
  gain.gain.setValueAtTime(0.0001, time)
  gain.gain.linearRampToValueAtTime(vol, time + 0.004)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + 0.065)
  src.connect(filter)
  filter.connect(gain)
  gain.connect(out)
  src.start(time)
  src.stop(time + 0.08)
}

/** Warm low-passed medieval brass pulse for the Night loop. */
function playBrassPulse(ctx, out, midi, time, dur = 0.28, vol = 0.14) {
  const osc = ctx.createOscillator()
  const sub = ctx.createOscillator()
  const filter = ctx.createBiquadFilter()
  const gain = ctx.createGain()
  osc.type = 'sawtooth'
  sub.type = 'triangle'
  const hz = midiToHz(midi)
  osc.frequency.setValueAtTime(hz, time)
  sub.frequency.setValueAtTime(hz / 2, time)
  filter.type = 'lowpass'
  filter.frequency.setValueAtTime(340, time)
  filter.frequency.linearRampToValueAtTime(980, time + 0.045)
  filter.frequency.exponentialRampToValueAtTime(420, time + dur)
  gain.gain.setValueAtTime(0.0001, time)
  gain.gain.linearRampToValueAtTime(vol, time + 0.02)
  gain.gain.exponentialRampToValueAtTime(0.0001, time + dur)
  osc.connect(filter)
  sub.connect(filter)
  filter.connect(gain)
  gain.connect(out)
  osc.start(time)
  sub.start(time)
  osc.stop(time + dur + 0.03)
  sub.stop(time + dur + 0.03)
}

// Cozy G-major village progression (8 steps per bar, 4 bars = 32 steps)
const DAY_CHORDS = [
  [55, 59, 62, 67], // G
  [52, 55, 59, 64], // Em
  [48, 52, 55, 60], // C
  [50, 54, 57, 62], // D
]
const DAY_ARP_PATTERN = [0, 1, 2, 3, 2, 1, 3, 2]
const DAY_MELODY = {
  0: 74,
  4: 71,
  8: 72,
  12: 71,
  16: 76,
  20: 74,
  24: 74,
  26: 72,
  28: 69,
}

// Upbeat D-minor siege progression (8 eighth-note steps per bar, 4 bars = 32 steps)
const NIGHT_ROOTS = [50, 46, 48, 50] // Dm, Bb, C, Dm
const NIGHT_LEAD = {
  0: 62,
  3: 65,
  6: 69,
  8: 67,
  11: 65,
  14: 62,
  16: 60,
  19: 64,
  22: 67,
  24: 69,
  27: 67,
  30: 65,
}

function tickDayStep(ctx, out, step) {
  const t = ctx.currentTime + 0.02
  const bar = Math.floor(step / 8) % DAY_CHORDS.length
  const beat = step % 8
  const chord = DAY_CHORDS[bar]

  // Warm lute arpeggio pluck
  playLutePluck(ctx, out, chord[DAY_ARP_PATTERN[beat]], t, 0.58, beat % 4 === 0 ? 0.24 : 0.16)

  // Gentle bass pluck on downbeats
  if (beat === 0 || beat === 4) {
    playLutePluck(ctx, out, chord[0] - 12, t, 0.85, beat === 0 ? 0.24 : 0.15)
  }

  // Cheerful flute melody accents
  const mel = DAY_MELODY[step % 32]
  if (mel !== undefined) {
    playFluteNote(ctx, out, mel, t, 0.62, 0.085)
  }
}

function tickNightStep(ctx, out, step) {
  const t = ctx.currentTime + 0.02
  const bar = Math.floor(step / 8) % NIGHT_ROOTS.length
  const beat = step % 8
  const root = NIGHT_ROOTS[bar]

  // Driving war-drum pattern
  if (beat === 0 || beat === 4) playWarDrum(ctx, out, t, true)
  else if (beat === 3 || beat === 6) playWarDrum(ctx, out, t, false)

  // Off-beat tambourine/frame tick
  if (beat === 2 || beat === 6 || beat === 7) {
    playDrumTick(ctx, out, t, beat === 7 ? 0.065 : 0.1)
  }

  // Brass fifth pulse
  if (beat === 0 || beat === 3 || beat === 6) {
    playBrassPulse(ctx, out, root, t, beat === 0 ? 0.34 : 0.22, 0.14)
  } else if (beat === 4) {
    playBrassPulse(ctx, out, root + 7, t, 0.24, 0.1)
  }

  // Heroic marching motif
  const lead = NIGHT_LEAD[step % 32]
  if (lead !== undefined) {
    playBrassPulse(ctx, out, lead, t, 0.26, 0.09)
  }
}

function stopMusicTimer() {
  if (musicTimer !== null) {
    clearInterval(musicTimer)
    musicTimer = null
  }
}

function syncMusicEngine() {
  const enabled = Boolean(lastMusicSettings?.music) && !lastMusicSettings?.muted
  const targetMode = enabled ? desiredMusicMode : 'off'

  if (!audioCtx || !musicGain || targetMode === 'off') {
    stopMusicTimer()
    activeMusicMode = 'off'
    if (audioCtx && musicGain) {
      try {
        const t = audioCtx.currentTime
        musicGain.gain.cancelScheduledValues(t)
        musicGain.gain.setTargetAtTime(0.0001, t, 0.08)
      } catch {
        // Ignore fade errors.
      }
    }
    return
  }

  if (activeMusicMode === targetMode && musicTimer !== null) return

  stopMusicTimer()
  activeMusicMode = targetMode
  musicStep = 0

  const targetVol = targetMode === 'night' ? NIGHT_MUSIC_VOL : DAY_MUSIC_VOL
  const stepMs = targetMode === 'night' ? 227 : 312 // ~132 BPM 8ths vs ~96 BPM 8ths

  try {
    const t = audioCtx.currentTime
    musicGain.gain.cancelScheduledValues(t)
    musicGain.gain.setTargetAtTime(targetVol, t, 0.18)
  } catch {
    // Ignore fade errors.
  }

  const runStep = () => {
    if (!audioCtx || !musicGain || activeMusicMode !== targetMode) return
    if (audioCtx.state === 'suspended') return
    try {
      if (targetMode === 'night') tickNightStep(audioCtx, musicGain, musicStep++)
      else tickDayStep(audioCtx, musicGain, musicStep++)
    } catch {
      // Ignore scheduling glitches.
    }
  }

  runStep()
  musicTimer = setInterval(runStep, stepMs)
}

/**
 * Switches procedural background music state: 'off' | 'day' | 'night'.
 * Strictly respects settings.music && !settings.muted.
 */
export function setMusicState(mode = 'off', settings) {
  desiredMusicMode = mode === 'day' || mode === 'night' ? mode : 'off'
  lastMusicSettings = settings ?? { music: true, muted: false }

  try {
    const enabled = Boolean(lastMusicSettings?.music) && !lastMusicSettings?.muted
    if (!enabled || desiredMusicMode === 'off') {
      syncMusicEngine()
      return
    }
    const ctx = ensureContext()
    if (!ctx) return
    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      ctx.resume().catch(() => {})
    }
    syncMusicEngine()
  } catch {
    // Graceful no-op when WebAudio is unavailable.
  }
}
