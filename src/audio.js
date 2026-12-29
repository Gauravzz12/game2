// Synth SFX — no audio assets. Throttled so horde combat stays pleasant.
let ctx = null, master = null, muted = false;
const lastPlayed = {};
export function initAudio() {
  if (ctx) { if (ctx.state === "suspended") ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.9;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
  } catch { ctx = null; }
}
export function setMuted(m) { muted = m; if (master) master.gain.value = m ? 0 : 0.9; }
export function isMuted() { return muted; }

function tone(freq, dur, type = "square", vol = 0.04, slide = 0, delay = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(28, freq + slide), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 0.05, freq = 900, delay = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + delay;
  const len = Math.max(1, (ctx.sampleRate * dur) | 0);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = ctx.createBufferSource(); src.buffer = buf;
  const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = freq;
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(master); src.start(t);
}
function throttle(key, ms) {
  const now = performance.now();
  if (lastPlayed[key] && now - lastPlayed[key] < ms) return false;
  lastPlayed[key] = now; return true;
}
export const sfx = {
  tap() { tone(660, 0.05, "sine", 0.03); },
  select() { tone(520, 0.06, "triangle", 0.04, 160); },
  place() { tone(300, 0.1, "triangle", 0.07, -120); noise(0.08, 0.04, 700); },
  invalid() { tone(150, 0.14, "square", 0.045, -40); },
  upgrade() { tone(660, 0.12, "sine", 0.06); tone(880, 0.16, "sine", 0.06, 0, 0.08); tone(1320, 0.2, "sine", 0.05, 0, 0.16); },
  sell() { tone(990, 0.1, "sine", 0.05, -300); tone(1320, 0.12, "sine", 0.04, 0, 0.06); },
  arrow() { if (throttle("arrow", 90)) noise(0.05, 0.014, 2600); },
  ballista() { if (throttle("ballista", 160)) { tone(180, 0.12, "sawtooth", 0.04, -90); noise(0.07, 0.03, 1800); } },
  cannon() { if (throttle("cannon", 180)) { tone(95, 0.22, "square", 0.07, -45); noise(0.16, 0.06, 500); } },
  boom() { if (throttle("boom", 150)) { tone(70, 0.3, "square", 0.08, -30); noise(0.28, 0.08, 420); } },
  catapult() { if (throttle("cat", 250)) tone(240, 0.18, "triangle", 0.05, 320); },
  zap() { if (throttle("zap", 170)) tone(1600, 0.08, "sawtooth", 0.028, -1100); },
  frost() { if (throttle("frost", 400)) tone(1180, 0.25, "sine", 0.02, 500); },
  fire() { if (throttle("fire", 200)) noise(0.18, 0.035, 1100); },
  pop() { if (throttle("pop", 70)) tone(320 + Math.random() * 240, 0.05, "triangle", 0.02, -140); },
  leak() { tone(140, 0.28, "sawtooth", 0.07, -60); tone(140, 0.28, "sawtooth", 0.06, -60, 0.16); },
  horn() { tone(196, 0.45, "sawtooth", 0.055, 40); tone(294, 0.45, "sawtooth", 0.04, 30, 0.05); },
  boss() { tone(98, 0.7, "sawtooth", 0.08, -20); tone(147, 0.7, "sawtooth", 0.06, -15, 0.1); noise(0.5, 0.03, 300); },
  clear() { [523, 659, 784].forEach((f, i) => tone(f, 0.22, "triangle", 0.055, 0, i * 0.11)); },
  unlock() { [659, 784, 988, 1319].forEach((f, i) => tone(f, 0.24, "sine", 0.06, 0, i * 0.1)); },
  coin() { if (throttle("coin", 300)) tone(1568, 0.09, "sine", 0.03); },
  over() { [392, 330, 262, 196].forEach((f, i) => tone(f, 0.4, "triangle", 0.07, -20, i * 0.24)); },
};
