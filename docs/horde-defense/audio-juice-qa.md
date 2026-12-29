# Horde Defense — Phase 1: Audio, Juice & QA

Scope: top-down fantasy horde TD, canvas, hundreds of enemies, phone portrait
(logical 480×800), 60 fps. Grounded in the prototype at
`~/workspace/your_files/graveyard-shift/game.js` (pixelfx vendored in
`pixelfx/`, synth WebAudio `beep()`).

Current prototype facts this spec reacts to:

- One `beep(freq, dur, type, vol, slide)` helper wired **straight to
  `audio.destination`** — no master gain, no compressor, no buses, no voice
  cap, no throttling. In a horde fight this clips and turns to mush.
- Arrows are silent; frost is silent; enemy deaths are silent; cannon and
  catapult share one sound; sell/demolish, upgrade, invalid, leak, wave horn,
  game over exist but are single raw tones.
- Pixelfx list is capped (`fxList.length > 10` returns) — good instinct, keep
  and tighten. But the fx canvas does `clearFrame + composite + putImageData`
  over the full 480×800 **every frame, even when `fxList` is empty**.
- Hit flash uses `ctx.filter = "brightness(3)"` per flashing enemy per frame —
  one of the most expensive things you can do on a phone canvas.
- `speedMul` re-runs the **whole** `update(dt)` 2–3× per frame (separation,
  targeting, everything). 3× speed = 3× CPU. Fix in §3.
- Separation only checks the enemy's **own** bucket (misses neighbours across
  bucket borders → visible overlap seams), allocates a fresh `Map` + arrays
  every frame, and uses `Math.hypot` in inner loops. Towers, frost, splash,
  lightning chains and shaman healing are all O(towers × enemies) or worse
  with `hypot`.
- Ground checkerboard (16×24 = 384 cells), 130 stones, obstacles and gate are
  redrawn from scratch every frame. Enemies are re-sorted by `y` every frame.
  `enemies.filter(...)` and `shots.splice(...)` run inside the frame loop.
- Shake already exists (leak 5, chief death 8, mortar impact 2.5, decay
  24/s) and a red leak flash — keep the idea, retune amounts in §2.
- Palette rule stands: flat, earthy, chunky pixel. No neon, no gradients.
  Juice colours below are dust/leaf/wood/iron tones, not glow-stick tones.
  (Lightning/frost may be pale — that's elemental, not neon styling.)

---

## 1. SFX design

### 1.1 Architecture (build this first, recipes plug into it)

```
voices ──► busGain (ui / combat / ambient) ──► masterGain (0.9)
        ──► DynamicsCompressor ──► destination
```

- **Master chain**: `masterGain.gain = 0.9` →
  `DynamicsCompressor { threshold: -14 dB, knee: 18, ratio: 8,
  attack: 0.003, release: 0.18 }`. This is the single most important change:
  30 simultaneous pops get squashed instead of clipping. Do not rely on it
  alone — throttling below keeps us out of heavy compression most of the time
  (constant pumping sounds worse than quiet).
- **Buses**: `ui` (tap/place/invalid/upgrade/sell/fanfare), `combat`
  (weapons/deaths/leak/horn), `ambient`. Independent gains so combat can be
  ducked under fanfare/horn and ambient under everything. Mute = master gain
  ramp to 0 in 30 ms (no click), persisted in `localStorage`.
- **Voice cap**: max **24 simultaneous voices** total, max **10 combat**
  voices started in any 100 ms window. Each event has a priority
  (P0 = must-hear: leak, horn, boss, game over, invalid; P1 = player action:
  place/upgrade/sell/tap; P2 = combat flavour: weapons, deaths). When the cap
  is hit, drop the lowest-priority new voice; never steal a P0/P1 voice for a
  P2. Track voices with a counter incremented on start, decremented in
  `onended` — no arrays of nodes to leak.
- **Per-event cooldown + token bucket**: every P2 event has a minimum
  interval (table below). On top, a global combat token bucket: refill
  14 tokens/s, bucket size 8, each P2 sound costs 1. A 200-kill splash second
  therefore produces ~8–14 pops, not 200. When a sound is throttled, **fold
  its energy into the next allowed one**: e.g. count suppressed deaths and
  make the next pop up to +40% gain / slightly lower pitch. The player hears
  "big slaughter" without 200 oscillators.
- **Pitch/gain jitter**: every repeated combat sound gets ±6–10% random pitch
  and ±15% gain. Identical repeated samples are what make synth audio
  annoying; jitter is free.
- **Pan (optional, cheap)**: `StereoPannerNode` with pan = clamp((x/W)*2-1)
  × 0.5 for cannon/explosion/lightning/death-pop only, and only if voice
  count is low. Skip pan for arrows/UI. If it complicates the pool, drop it —
  phone speakers are near-mono anyway.
- **Noise buffers, pre-rendered once** at audio init (never per sound):
  - `whiteNoise`: 1.5 s buffer, random ±1.
  - `brownNoise`: 2 s buffer, integrated white noise, normalised — for wind,
    rumble, explosion body.
  - Play via `AudioBufferSourceNode` with random `playbackRate` 0.9–1.1 and
    random start offset so repeats don't phase-lock.
- **Envelopes**: attack 2–5 ms linear (never 0 — clicks), decay exponential
  to 0.0001. Frequency envelopes exponential. Every recipe below assumes
  `gain` is peak gain **before** bus/master; with the compressor these are
  safe. Keep individual P2 peaks ≤ 0.12; only P0/P1 may reach 0.2.
- **Unlock/resume**: create/resume `AudioContext` on first pointerdown
  anywhere (not only Play button). On `visibilitychange` hidden: suspend
  context + stop ambient; on visible: resume only if it was running and not
  muted. iOS Safari requires the resume inside a user-gesture handler —
  also re-attempt resume on the next tap if `state !== "running"`.
- **Speed multiplier**: at 2×/3× game speed, do **not** scale pitch. Instead
  tighten throttles (cooldowns ×1.5 at 3×) and drop P2 gain by 20% — faster
  game, calmer audio. Ambient and UI unaffected.

Helper shape (replaces `beep`):

```js
// tone({type, f0, f1, dur, gain, bus, attack})  — one osc + gain env
// noise({buf, dur, gain, bus, filterType, f0, f1, q}) — buffer src + biquad + gain env
// sfx(eventName, x?) — lookup table, cooldown/token/priority gate, then recipe
```

### 1.2 SFX table

Notation: `f0→f1` = exponential freq ramp over the duration. Gains are peak,
pre-bus. "CD" = per-event cooldown (min interval between starts).

| Event | Recipe | Dur | Gain | Throttle / priority |
|---|---|---|---|---|
| **UI tap** (tool select, buttons) | `triangle` 660→520 Hz, no noise. Short, woody. | 0.045 s | 0.05 | CD 40 ms. P1. Different pitch per tool? No — one tap, consistency reads as "the UI". |
| **Place tower/barricade** | Two layers: (a) `sine` 180→70 Hz thump; (b) white noise, lowpass 900→300 Hz, tiny. Reads as wood/stone set down. Barricade: pitch ×1.3, shorter. | 0.14 s | 0.14 / 0.05 | CD 60 ms (drag-placing barricades shouldn't machine-gun). P1. |
| **Invalid** (blocked / can't seal / not enough gold) | `square` 150→110 Hz, two pulses (0 ms, 90 ms), lowpass 700 Hz to de-harsh. Distinct from leak alarm (lower, slower, double-buzz). | 0.09 s ×2 | 0.06 | CD 250 ms — mashing a blocked cell must not buzz continuously. P0 (player must hear the refusal) but quiet. |
| **Upgrade** | Arpeggio `triangle` 523 → 659 → 784 Hz, notes 55 ms apart, last note + `sine` octave shimmer 1568 Hz at 0.02. Level 3: add 1047 Hz fourth note. | 0.32 s | 0.09/note | CD 120 ms. P1. Duck combat bus to 60% for 300 ms. |
| **Sell / demolish** | Coin-ish: `square` 988→1319 Hz blip (0.05 s) + noise crunch lowpass 500 Hz under it + `sine` 240→120 Hz thud. Refund amount ≥ 100 gold: second coin blip +80 ms. | 0.22 s | 0.06 / 0.05 | CD 100 ms. P1. |
| **Arrow volley** (archer fire) | White noise, bandpass 2400→900 Hz sweep, Q 1.2 — a "thwip", no osc. One sound represents a volley, not one arrow. | 0.09 s | 0.035 | **CD 110 ms + token bucket.** With 10 archers at rate 3/s that's 30 shots/s → we play ≤9 thwips/s, gain +10% per suppressed shot (cap +50%). P2. Never per-arrow. |
| **Cannon fire** | (a) `sine` 120→45 Hz; (b) brown noise lowpass 400→120 Hz. Muzzle thump, body not crack. | 0.28 s | 0.16 / 0.10 | CD 140 ms. P2 but high within P2 (cannons are few and slow; player should hear each). Pan by x. |
| **Explosion** (cannon/catapult impact, bomber death) | (a) brown noise lowpass 900→80 Hz; (b) `sine` 90→32 Hz sub drop; (c) first 30 ms white noise highpass 1500 Hz at low gain for the crack. Bomber death: same recipe ×0.6 dur/gain, pitch ×1.4. | 0.45 s | 0.14 / 0.16 / 0.03 | CD 90 ms; if >3 explosions in 300 ms, subsequent ones gain ×0.6 and CD stretches to 160 ms. P2-high. Pan by x. This + shake is the main "weight" signal — protect it from arrow/death spam via tokens. |
| **Lightning** (chain zap) | (a) white noise highpass 2500 Hz, fast decay; (b) `sawtooth` 1800→300 Hz through bandpass 1200 Hz Q 4, gain low — the sizzle body. Randomise f0 1400–2000. | 0.16 s | 0.05 / 0.03 | CD 130 ms regardless of chain length (one zap per cast, not per jump). P2. Harshness risk on phone speakers: keep gain low, highpass not too bright. |
| **Frost** (pulse / slow apply) | (a) `sine` 1320→880 Hz with slow attack 30 ms — glassy; (b) white noise bandpass 5000 Hz Q 2, very low, crystalline hiss. Pulse version only; **no per-enemy slow sound**. | 0.35 s | 0.045 / 0.015 | CD 400 ms (frost pulses ~1/s/tower; with several frost towers cap at ~2.5/s). P2-low. First thing to drop when voice cap hits. |
| **Catapult launch** | (a) white noise bandpass 500→1400 Hz rising sweep — whoosh up; (b) `triangle` 90→160 Hz creak under it; (c) tiny wood knock `sine` 300→140 Hz at t=0. Distinct from cannon (rising vs falling). Impact = explosion recipe, bigger: dur ×1.3, sub 75→28 Hz. | 0.4 s | 0.06 / 0.04 / 0.05 | CD 200 ms. P2-high. The whoosh also telegraphs the long flight time — gameplay information, keep audible. |
| **Enemy death pop** | `sine` pitch by size: goblin 520→180, grunt 420→150, ogre 200→70, chief = boss recipe below. + 20 ms noise tick lowpass 1200 Hz. Squashy, not gory. | 0.09 s (ogre 0.2) | 0.05 (ogre 0.1) | **CD 70 ms + token bucket (the big one).** Suppressed deaths accumulate: next pop gain += 4% per suppressed, cap +60%, pitch −2% each cap −15%. P2-low. At horde scale this becomes a rhythmic patter ~8–12/s max, which reads as slaughter; 100/s reads as static. |
| **Leak alarm** (enemy reaches gate) | Two-tone gate bell: `triangle` 392 Hz then 311 Hz, 140 ms apart, + `sine` 98 Hz thud. Leak ≥ 5 lives (ogre/chief): add third lower tone 233 Hz, gain ×1.3. | 0.4 s | 0.13 | CD 500 ms — a stream of leaks must not become a siren; suppressed leaks just re-trigger after CD if still leaking. **P0**, ducks combat 50% for 400 ms. Pairs with red flash + shake (§2). |
| **Wave horn** (wave start) | Horn-ish: `sawtooth` 196 Hz + `sawtooth` 196×1.005 (detune chorus) through lowpass 900 Hz, attack 60 ms swell, hold, release; + `sine` 98 Hz root. Boss wave: root 146.8 Hz (D3), add fifth 220 Hz, longer. | 0.9 s (boss 1.3) | 0.11 | Once per wave. P0. Duck ambient + combat during horn. This replaces the current single 196 Hz saw beep. |
| **Boss arrival** (chief spawn) | Low drum: `sine` 65→40 Hz ×3 hits (0 / 350 / 700 ms) + brown noise rumble lowpass 200 Hz under, slow attack. No melody — dread is low and slow. | 1.2 s | 0.18 / 0.06 | Once per boss. P0. |
| **Boss death** | Explosion recipe ×1.6 dur + descending `triangle` 392→196→98 Hz tolls (200 ms apart) + coin shower: 5 square blips 1175–1760 Hz random, 60 ms apart, low gain. | 1.4 s | 0.16 peak | Once. P0. Duck combat to 40% for 800 ms. Sync with slow-mo (§2.6) if adopted. |
| **Unlock fanfare** (new tower/enemy type, landscape clear, wave clear) | Wave clear (small): `triangle` 659→784→1047, 70 ms apart. Unlock/landscape (big): 523→659→784→1047 with `sine` harmony a third below each note at 0.03, last note held 0.5 s + soft noise sparkle highpass 6000 Hz 0.01. | 0.35 / 0.9 s | 0.09/note | P0/P1. Duck combat. Don't play wave-clear fanfare if next wave auto-starts < 1 s later (demo mode) — overlap annoys. |
| **Game over** | Descending `triangle` 330→262→196→131 Hz, 260 ms apart, lowpass closing 1200→400 Hz; final `sine` 65 Hz toll 1.2 s decay; ambient fades out over 1.5 s. | ~2.2 s | 0.11 | Once. P0. Stop all P2 voices (ramp combat bus to 0 in 100 ms, restore on restart). Replaces current single saw slide. |
| **Gold tick** (optional, HUD) | `square` 1568 Hz, 0.03 s, gain 0.015. Only when a gold-fly coin lands (§2.5), max 4/s. | 0.03 s | 0.015 | CD 250 ms. P2-lowest. Cut first if annoying in playtest; visual fly may be enough. |

Anti-annoyance rules of thumb, to verify in playtest with phone speaker
(not headphones): nothing P2 above 0.12 peak; no pure square/saw above
1 kHz at gain > 0.04 (phone speakers exaggerate harshness); every repeating
sound jittered; total P2 starts ≤ ~14/s sustained. If the mix still feels
busy, cut arrow + death-pop gains first — they are texture, not information.
Information sounds (leak, invalid, horn, place) never get cut.

### 1.3 Ambient loop (optional, Phase 1.5)

All synth, no assets, total gain ≤ 0.03 — felt, not heard:

- **Wind**: brown noise loop → lowpass with cutoff LFO 300–700 Hz (0.07 Hz
  sine LFO on filter frequency) → gain 0.02, slow gain LFO 0.012–0.028
  (0.05 Hz, different phase). Two layers detuned playbackRate 0.9 / 1.13 to
  avoid obvious looping.
- **Birds** (meadows landscape only): schedule chirps every 4–11 s random:
  `sine` 2800→3400→2600 Hz over 0.12 s, gain 0.012, sometimes double-chirp.
  Desert: no birds, wind gain ×1.4, cutoff higher. Frozen: wind only, gain
  ×0.7, add faint high hiss. Swamp: frogs instead — `sine` 180→120 Hz
  croak pair, gain 0.02, every 3–8 s. Ambient identity per landscape is
  cheap charm; keep each landscape to wind + one creature layer.
- **Distant horde murmur** during wave: brown noise bandpass 300 Hz,
  gain scaled by alive-enemy count (0 at 0, cap 0.025 at 250+), smoothed
  with `setTargetAtTime`. Gives scale feedback when the screen is full.
  Optional; cut if it muddies explosions.
- Duck ambient to 40% during horn/fanfare/game-over; fade in 2 s on game
  start, out on game over / mute / tab hidden. Ambient nodes are persistent
  (created once, gain-gated) — never create/destroy per wave.

---

## 2. Juice

Budget first: juice is capped like audio. Global particle cap **600** live
particles (pooled, §3.5), pixelfx concurrent cap **6** (down from 10 —
pixelfx is per-pixel CPU work, see §3.4), damage numbers cap **24**,
gold-fly coins cap **12**. When caps hit, oldest/lowest-value juice is
recycled silently. Juice must never be the reason a frame drops.

### 2.1 Particles beyond pixelfx

One pooled particle system, drawn as filled rects/circles in batched paths
by colour (no per-particle `save/restore`, no gradients, no shadowBlur).
Fields: x, y, vx, vy, life, size, colour index, gravity, drag, shape
(rect/circle/line). Emitters:

| Effect | Spec | Cap / throttle |
|---|---|---|
| **Dust puff** (place, demolish, mortar impact ring, ogre/chief footfall) | 8–14 particles, tan/earth tones (`#c9b18a`, `#a98f66`), vx/vy radial 20–70 px/s, vy −10, gravity −15 (rises slightly then settles — actually use drag 2.5/s, no gravity), size 3→7 px growing, alpha 0.5→0, life 0.4–0.7 s. Place: ring at footprint edge. Impact: faster, flatter. | Emitter CD 50 ms global for footfalls; place/impact uncapped but pool-capped. |
| **Leaves / debris** (ambient + tree-obstacle shake when enemy passes? no — ambient only) | 1 leaf per 0.8 s from top edge, olive/rust rects 3×2 px rotating (store angle, draw rotated rect — or pre-rotated 4 variants to avoid transform cost; 20 leaves max so transform is fine), sway vx = sin(t·2+phase)·30, vy 25–45 px/s, life until off-screen. Landscape-tinted: desert = sand motes (smaller, paler, faster sideways), frozen = snow (white, slow, more of them, cap 40), swamp = spores/fireflies (pale yellow dots, alpha pulsing). | Ambient layer drawn **under** enemies. First thing disabled if fps dips (auto-quality, §3.6). |
| **Muzzle flash** (cannon/catapult/archer) | Cannon: 5 particles pale yellow-white `#f5e6b8` + grey smoke 4 particles rising, life 0.12/0.5 s, at barrel tip along aim angle. Catapult: dust only, at base. Archer: none (too frequent) — arrow trail covers it. No star/flash sprite, no additive glow. | Cannon CD per tower natural (rate 0.65/s). |
| **Projectile trails** | Arrow: 1 particle per 24 ms per arrow, cream `#e8dcc0`, size 2, life 0.15 s, no velocity. Mortar: smoke particle per 40 ms, grey, growing 3→6, life 0.5 s — sells the arc. Lightning: none (beam is the effect). | Trail particles are lowest priority in pool; recycled first. Cap arrows contributing: if > 60 arrows alive, only every 2nd arrow trails. |
| **Impact rings** (splash, frost pulse, shaman heal, leak at gate) | Expanding stroked circle, radius 6→splash radius, lineWidth 3→1, alpha 0.55→0, 0.28 s. Colours: splash dust-brown, frost pale blue `#bcd9e8`, heal muted green, leak red-brown at gate. Drawn as arc path per ring; cap 16 concurrent rings (separate small pool). Frost tower already draws a pulse ring — unify into this system, delete per-tower ring math. | Ring per splash even if explosion sound throttled — visual info > audio. |
| **Death burst** (non-pixelfx default) | 5–8 particles in enemy's palette colour + 2 bone-cream, radial 40–110 px/s, gravity 220 px/s², size 2–4, life 0.3–0.5 s. Ogre: 16 particles + dust ring. Chief: pixelfx pow + 30 particles + ring. | **This replaces the current 25%-chance pixelfx pow on every death.** Pixelfx reserved for: chief death, upgrade, mortar impact (throttled, see below), boss spawn portal, unlock. Everything else = cheap particles. |
| **Pixelfx use** | Keep vendored effects for hero moments only: `cartoon-pow` (mortar impact, chief death, upgrade), `lightning-strike` (lightning cast, 30% chance as now), `spawn-portal` (boss), `level-up` (unlock), `snowflake-burst` (frost tower place/upgrade only, not pulses), `collect-burst` (landscape clear). | Concurrent cap 6; mortar pow CD 120 ms (other impacts get ring+dust). Skip fx update/composite entirely when list empty. |

### 2.2 Screen shake

Trauma-based: `trauma` 0–1, offset = trauma² × maxOffset × noise,
decay trauma 1.6/s. Smoother and self-limiting vs current linear `shake`.
Use smooth noise (sum of two sines at incommensurate frequencies per axis),
not `Math.random()` per frame (jitter reads as vibration, not weight).
Max offset 10 px at 480 wide. Never shake the HUD/DOM, only canvas world;
ground is pre-rendered with 12 px bleed margin so shake never reveals edges
(prototype already overfills by 12 px — keep that margin in the offscreen).

| Event | Trauma add | Feel |
|---|---|---|
| Mortar impact (cannon) | +0.18 | Thud you feel in peripheral vision |
| Catapult impact | +0.28 | Bigger, slower decay feel via larger trauma |
| Leak (small) | +0.35 | Alarm — must notice even looking at build bar |
| Leak (ogre/chief, ≥5 lives) | +0.55 | |
| Boss death | +0.7 | Celebration, pairs with slow-mo |
| Place / upgrade / sell | 0 | Player actions don't shake; dust + sound is enough |
| Arrow/death/lightning/frost | 0 | Never. Constant micro-shake = nausea + unreadable horde |

Cap trauma at 1; repeated mortar impacts saturate around 0.4–0.5 in heavy
fire, which is right. Add a settings toggle "Reduce shake" (×0.35) — cheap
accessibility, some players get motion sick. Respect
`prefers-reduced-motion` as default-on for that toggle.

### 2.3 Hit flash

- Keep flash duration 70 ms, but **kill `ctx.filter`**. Pre-render a white
  silhouette variant of each enemy sprite at load (draw sprite to offscreen,
  `globalCompositeOperation = "source-in"`, fill white; also a pale-blue
  variant for frost-slow tint if wanted). Flash = draw silhouette at
  alpha 0.65 over sprite. Same drawImage cost as the sprite itself.
- Throttle: an enemy flashes at most every 120 ms (frost aura re-hitting
  every frame must not strobe the whole horde white). Under heavy fire most
  enemies simply won't flash — correct; flash is for reading individual
  hits early-game.
- Boss/ogre: flash + tiny knockback (2 px opposite hit direction, decays)
  and HP bar already exists — extend HP bars to ogre/chief only, as now.
  Never HP bars on the horde (visual noise + draw cost); instead, damaged
  regular enemies get a darker tint variant at < 40% HP? Optional — test
  readability first; skip if it muddies the palette.

### 2.4 Death pop

- On death: enemy sprite scales 1.0 → 1.25 → 0 over 160 ms with slight
  rotation (±0.3 rad random) and alpha 1 → 0, drawn from a "dying" pool
  (cap 40 concurrent; overflow deaths skip straight to particles+corpse).
  Squash: scaleX 1.3 / scaleY 0.7 at midpoint — cartoon pop, matches
  pixelfx pow language.
- Corpse stain: keep current ellipse blood/dirt stain, cap 60 (down from
  90), fade 5 s. Draw stains batched in one path per alpha bucket (3
  buckets) instead of per-corpse fillStyle changes. Stains are ground
  layer — could bake into a fading decal canvas, but batched ellipses at
  ≤60 are fine; only optimise if profiling says so.
- Gold value ≥ 5 (shaman/ogre/chief): pop is bigger (scale 1.45) + gold
  fly (§2.5). Regular 1-gold deaths: particles only, no fly, no number.

### 2.5 Gold fly-to-HUD

- Coin sprite (pre-rendered 14 px, two-frame spin via scaleX cos) spawns at
  death/upgrade-refund/wave-clear position, arcs (quadratic bezier, control
  point lifted 60 px) to the gold counter position over 0.55 s with ease-in,
  shrinks to 8 px, HUD gold counter pulses (scale 1.15 → 1, CSS transform)
  and ticks up on arrival — **but gold is spendable immediately**; only the
  displayed number animates. Never gate economy on animation.
- Aggregation: max 12 coins alive; deaths while cap full add their gold to
  the next coin's value (coin slightly bigger). Wave-clear bonus: burst of
  8 coins from gate. Sell refund: 3 coins from structure.
- Target position: read HUD element rect once per resize, convert to canvas
  coords; don't query DOM per coin.
- If HUD is DOM above canvas (as now), coins fly to canvas top edge under
  the counter and fade — close enough visually, avoids cross-layer math.

### 2.6 Damage numbers policy (horde scale)

Default: **off for regular hits.** At 200 enemies and 30 towers, numbers are
confetti that hides the game and costs text rendering (fillText is slow).
Show numbers only for:

- Boss/ogre hits ≥ 25 damage (throttled 150 ms per boss, aggregate damage
  in window into one number).
- Crits if/when crits exist (bigger, ochre `#e8a33d`, scale pop).
- Leak: "−3 ❤" at gate, red, rises and fades 0.9 s. Always — it's the
  most important number in the game.
- Gold gains ≥ 10: "+16 🪙" at death position, gold colour, 0.8 s.
- Wave-clear bonus banner already covers the rest.

Implementation: pooled texts cap 24, pre-set font once per draw batch
(`bold 13px sans-serif`), strokeText only for leak/boss (outline doubles
cost). Numbers rise 34 px/s, alpha fade last 40%. Add settings toggle
"Damage numbers: Off / Big only (default) / All" — All is for the player's
fun, capped at 40 with aggregation, and labelled as costing performance.
Actually shipping "All" is optional; Big-only + leak/gold is the spec.

### 2.7 Slow-mo on boss death

Yes, but short and rare: on chief death, timescale 0.35 for 0.9 s real time,
easing back to 1 over 0.3 s. During slow-mo: audio combat bus lowpass
sweeps down to 800 Hz and back (cheap drama), shake trauma +0.7, pixelfx
pow + particle burst + gold fly ×6. Rules:

- Only boss (chief) death, never ogre. Max once per wave by construction.
- Player input still responsive: placement allowed during slow-mo, UI/audio
  taps at normal speed. Simulation dt scaled, render dt not.
- If player is at 3× speed, slow-mo overrides to 0.35× then returns to 3× —
  or simpler, skip slow-mo at 3× (player has signalled "hurry up"). Spec:
  skip at 3×, half duration at 2×.
- Game-over during slow-mo cancels it instantly.
- Implementation: single `timeScale` multiplier on sim dt in the loop;
  ensure spawn timers, cooldowns, particles all consume scaled dt
  consistently (particles may use unscaled dt × 0.6 for extra drama —
  decide in playtest, default scaled).

Also consider micro hit-stop (40 ms freeze) on catapult impact killing ≥ 8
enemies — juicy, but risky at horde scale (frequent = stuttery). Spec:
**no** for Phase 1; revisit after playtest.

### 2.8 Other cheap juice

- **Placement ghost + range ring**: while a tool is selected and finger
  hovers/drags, show footprint cells (green tint valid / red-brown invalid),
  tower sprite at 60% alpha, range ring (dashed circle, earthy cream,
  alpha 0.35). On touch devices: ghost follows finger offset 40 px above
  touch point so the finger doesn't hide it; release to place, or tap-tap
  (tap cell = preview, tap again = confirm) — pick one in UX pass, but
  ghost+ring is mandatory either way; blind placement feels broken.
- **Tower recoil/squash**: cannon/catapult sprite kicks back 3 px along
  −aim and scales 1.06→1 over 120 ms on fire; archer 1 px. Store per-tower
  `recoilT`. Cheap, huge life.
- **Enemy walk bob**: keep current hop/squash; add per-type bob rate
  (goblin fast, ogre slow heavy with dust footfall every other step,
  chief slower + dust). Warg: lean into movement direction (rotate ±0.15
  by vx). Shaman: keep heal ring but via ring pool, throttled.
- **Gate feedback**: gate flag waves faster + gate shakes 2 px for 200 ms
  on leak; lives HUD pulses red. Wave-clear: gate banner + coin burst.
- **Build bar feedback**: unaffordable tools dim (exists), selected tool
  lifts (CSS transform), gold counter shakes tiny on invalid-not-enough-gold.
- **Banner**: keep DOM banner; add slight scale-in. Never banner more than
  once per 1.2 s (queue/replace, don't stack).

---

## 3. Performance budget

Target: **60 fps on a mid-range Android phone** (think 2021–23 device,
Chrome, portrait), 480×800 logical canvas. Frame budget 16.7 ms:
sim ≤ 5 ms, draw ≤ 7 ms, fx/composite ≤ 2 ms, headroom ≥ 2.7 ms.
DPR: cap backing store at **min(devicePixelRatio, 2)** and consider 1.5 —
sprites are chunky pixel art with `imageSmoothingEnabled = false`; DPR 3
triples fill cost for zero visual gain. 480×800 @ DPR 2 = 960×1600 backing,
already generous. Test DPR 1.5 vs 2 visually on device.

### 3.1 Caps (hard numbers)

| Thing | Soft cap | Hard cap | On hitting cap |
|---|---|---|---|
| Alive enemies | 280 | 320 | Spawn queue holds; spawn interval effectively stretches. Wave total can still be 520 — they arrive over time. Never drop queued enemies (wave must be winnable/losable honestly). |
| Towers/structures | — | grid-bound (~60 max realistic) | n/a |
| Projectiles (arrows+mortars) | 220 | 300 | Oldest arrow resolves instantly (apply damage, remove) — invisible at horde scale. |
| Particles | 450 | 600 | Recycle oldest trail/ambient first. |
| Pixelfx concurrent | 4 | 6 | Skip new fx (particles/ring still fire). |
| Dying-pop sprites | 30 | 40 | Skip pop, particles only. |
| Corpses/stains | 45 | 60 | Oldest removed. |
| Damage/gold texts | 16 | 24 | Aggregate/drop smallest. |
| Gold coins | 8 | 12 | Aggregate value into next coin. |
| Beams | 24 | 40 | Oldest removed (they live 130 ms anyway). |
| Audio voices | 16 | 24 | Drop lowest priority (§1.1). |

Enemy cap rationale: 300 enemies × (move + separation + draw sprite +
shadow) is the dominant cost. Beyond ~320, readability also collapses —
the horde becomes soup and individual towers stop mattering visually.
Difficulty past that point should come from HP/speed/composition, not
count. If design wants 500 alive, that's a different rendering strategy
(instancing/WebGL) — out of Phase 1 scope, flag it if requested.

### 3.2 Simulation cost

- **Separation**: spatial hash grid, cell 34 px (≈ max enemy diameter),
  check 3×3 neighbouring cells. Current code checks only own bucket —
  fix to 3×3 or enemies overlap at bucket seams. Implementation for zero
  per-frame allocation: preallocated `Int16Array` head/next linked lists
  over a fixed grid (15×25 cells), rebuilt each frame by iterating enemies
  once. Separation force only from neighbours within `r1+r2`, squared
  distances, `sqrt` only for actual overlaps. Expected cost at 300 enemies:
  ~300 × ~6 neighbour checks = 1.8k distance checks — trivial. Naive
  all-pairs would be 45k — never do that.
  - Stagger: separation for half the enemies on alternate frames (parity
    by index) if profiling demands; movement still every frame. Visual
    difference nil at horde density. Keep as a lever, don't pre-apply.
- **Tower targeting**: current O(towers × enemies) with `hypot`:
  30 × 300 = 9k `hypot`/frame — actually fine, but switch to squared
  distance and early-out on range²; only compute progress comparison for
  in-range enemies. Reuse the spatial hash for range queries if tower
  count grows: query cells overlapping range circle. Frost aura: same
  query, apply slow + damage tick; don't iterate all enemies per frost
  tower. Lightning chain: spatial hash nearest-unhit within 95 px
  instead of full scan per jump. Splash: hash query by radius. Shaman
  heal: hash query radius 95, tick heal 4×/s not per frame, and cap
  shamans considered (nearest shaman only — healing doesn't stack).
- **Flow field**: BFS over 384 cells on placement only — already correct,
  keep. `computeFlow` allocates arrays + uses `q.shift()` (O(n) per pop);
  at 384 cells it's nothing, but placement happens mid-wave under load:
  preallocate queue as `Int16Array` ring buffer, reuse dist array. Also
  `pathExists` runs a full BFS then placement runs another — merge: one
  BFS with tentative block, keep result if path exists.
- **Speed multiplier**: replace "run update N times" with
  `simDt = dt × speedMul`, substepped so no substep exceeds 1/30 s
  (at 3× and 60 fps: dt 16.7 ms × 3 = 50 ms → 2 substeps of 25 ms).
  Separation/targeting run per substep; rendering once. Net: 3× speed
  costs ~2× sim, not 3× everything. Projectile collision at 25 ms steps:
  arrow speed 520 px/s → 13 px/step vs hit radius 14 — ok; keep hit
  check `d < 16` or swept check if arrows tunnel in tests.
- **No per-frame allocation in hot loops**: replace `enemies.filter(...)`
  (3× per frame now) with in-place swap-remove compaction; replace
  `shots.splice(indexOf)` with swap-remove; avoid `[...shots]` copies,
  closures in sort comparators per frame, `new Set` per lightning cast
  (use a `hitStamp` integer field on enemies vs cast id). Object pools
  §3.5. GC pauses on phones are the classic cause of "mostly 60, random
  40 ms hitch" — allocation discipline is the fix.
- **HUD DOM**: `updateHud()` currently rewrites text + toggles classes on
  all build buttons, called from kills path (`kills % 5`). Throttle: dirty
  flags per field, flush at most every 100 ms, only changed textContent.
  Class toggles only when affordability/selection actually changes.

### 3.3 Draw cost / draw calls

Canvas 2D has no literal "draw calls" but each state change + path +
drawImage has cost; budget ~**450 draw operations/frame** at full horde:

| Layer | Ops | Notes |
|---|---|---|
| Ground (offscreen blit) | 1 drawImage | §3.4. Includes checker, stones, decor, obstacles, gate base, spawn strip. |
| Corpses/stains | ≤3 batched paths | By alpha bucket. |
| Rings | ≤16 arc strokes | Pool-capped. |
| Shadows (enemies+towers) | 1 batched path | All ellipses into one path, one fill. Currently per-enemy beginPath/fill — batch it. |
| Structures | ≤60 drawImage | + level stars as one text batch or pre-rendered star sprite. |
| Enemies | ≤320 drawImage | The bulk. Sorted by y (see below). Flash overlay only for flashing subset (≤ ~40). |
| Dying pops | ≤40 drawImage | |
| Projectiles | arrows: 1 batched path stroke; mortars ≤30 drawImage/circle | Arrows as line segments in one path, one stroke — currently per-arrow stroke. |
| Beams | ≤24 paths (or 1 batched) | Batch into one path, one stroke; midpoint jitter per beam still fine. |
| Particles | ≤6 batched paths (by colour) | Rects accumulated per colour, one fill each. |
| Texts | ≤24 fillText | Font set once. |
| Gold coins | ≤12 drawImage | |
| Pixelfx composite | 1 putImageData (only when fx active) | §3.4. |
| Flash/vignette overlays | 1 fillRect | Leak flash. |

Rules: no `ctx.filter`, no `shadowBlur`, no gradients, no per-entity
`save/restore` in the enemy loop (compute draw position arithmetically;
only towers that rotate and dying pops that rotate/scale use transforms,
and they're ≤100). Enemy bob squash via drawImage dest w/h arithmetic,
not `ctx.scale`. Sort: enemies mostly maintain y-order frame to frame —
use insertion sort on the existing array (nearly-sorted = ~O(n)) or bucket
by row (24 rows, counting sort) instead of `[...enemies].sort()` allocating
+ O(n log n) with comparator closures. Alternatively draw in spawn order
and accept occasional overlap errors — test visually; y-sort matters when
ogres overlap goblins. Spec: counting-sort by row into a preallocated
index array.

### 3.4 Offscreen ground, sprite caching, pixelfx

- **Ground offscreen**: render once per landscape (and on resize/DPR
  change) into an offscreen canvas at backing resolution: checker, stones,
  decor, obstacles (trees/rocks/water base), spawn strip, gate. Per frame:
  one `drawImage`. Animated bits (water shimmer, flag) drawn live on top —
  they're ≤ ~30 small rects. Shake: draw ground at shake offset with
  12 px bleed baked in. Expected saving vs current: ~400 path/fill ops.
- **Sprite cache at load**: for each enemy/tower sprite pre-render:
  (a) normal at exact draw size (avoid per-frame scaling maths — minor),
  (b) white silhouette (hit flash), (c) pale-blue tint (frost slow —
  replaces ❄️ emoji text per slowed enemy, which is a fillText per enemy
  per frame today — kill that), (d) darkened <40% HP variant if adopted.
  Cannon/catapult rotation: pre-render 16 rotation steps or keep
  transform-rotate (≤ ~20 towers, transform is fine — don't over-engineer).
  Shadow ellipse: single pre-rendered sprite, drawImage scaled per enemy,
  or batched path ellipses — whichever profiles faster; batched path first.
- **Atlas**: sprites are separate PNGs/data-URLs; decode once at load,
  gate game start on all loaded (or placeholder rect until loaded — never
  draw broken-image icons mid-wave). If sprite count grows, pack into one
  atlas image with source-rect drawImage; Phase 1 count (~20) doesn't
  need it.
- **Pixelfx**: full-screen 480×800 `putImageData` = 1.5 MB memory write +
  composite per frame. Optimisations: (1) skip entirely when `fxList`
  empty and clear fx canvas once on transition to empty; (2) cap
  concurrent 6; (3) if still hot, render fx at half resolution (240×400)
  and upscale with smoothing off — pixel fx tolerates this perfectly and
  quarters the cost. Measure before/after (§3.6). Also note `putImageData`
  ignores canvas transform/DPR scaling — fx canvas must match backing
  store or be CSS-scaled deliberately; verify alignment at DPR 2.

### 3.5 Object pools

Pool everything spawned per-frame: enemies, arrows, mortars, beams,
particles, rings, texts, coins, dying pops, corpses. Pattern: fixed array
+ alive count, swap-remove on death, fields reset on acquire. Particles as
struct-of-arrays (`Float32Array` x/y/vx/vy/life/size, `Uint8Array`
colour/shape) for cache friendliness; other pools as object arrays with
preallocated objects (300 enemies × plain object is fine). No `push` of
fresh literals in update/draw hot paths. Spawn queue: preallocated array
of type ids per wave (already effectively this).

### 3.6 Measuring fps headless

Headless Chromium (Playwright, already on this machine) measures CPU cost
honestly but GPU/compositing is SwiftShader software rendering — treat
absolute fps as pessimistic, frame-time breakdown as truth.

1. **Bench mode** (`?bench=1`): deterministic seed (mulberry32, replace
   `Math.random` in sim paths or inject seeded RNG), preset maze + mixed
   towers (archer/cannon/frost/lightning/catapult), spawn to 300 alive
   and hold (respawn on death/leak, lives infinite), speed 1×. Expose
   `window.__bench = { frames, simMs[], drawMs[], fxMs[], enemies,
   particles, voices }` ring buffers, plus `window.__game` getters
   (already exists — extend with particles/fx/voices counts).
2. **Instrument the loop**: `performance.now()` around sim, draw, fx;
   record rAF delta. Report **p50/p95/p99 frame time**, not average fps
   (averages hide hitches). Also count frames > 25 ms and > 50 ms.
3. **Run**: Playwright, viewport 390×844, deviceScaleFactor 2, CPU
   throttling via CDP `Emulation.setCPUThrottlingRate` at 4× (approximates
   mid phone CPU vs desktop), run 30 s bench after 3 s warmup, dump
   `__bench` stats + `Performance.getMetrics` (JS heap, task duration).
   Repeat at DPR 1.5 and throttling 1×/6× for the curve.
4. **Pass bars** (4× throttle, 300 enemies, full juice):
   p95 frame ≤ 16.7 ms, p99 ≤ 25 ms, zero frames > 50 ms in steady state,
   sim p95 ≤ 5 ms, draw p95 ≤ 7 ms, heap growth < 5 MB over 60 s
   (allocation leak check), audio voices ≤ 24, particles ≤ 600.
   If p95 misses, degrade in order: ambient leaves off → trails off →
   pixelfx half-res → DPR 1.5 → enemy soft cap 240. Implement as
   **auto-quality**: rolling p95 over 120 frames; step down one tier if
   > 18 ms for 3 consecutive windows, step up only in build phase
   (never oscillate mid-wave). Log tier changes to `__bench`.
5. **Real-device check is still mandatory**: headless cannot validate
   phone GPU fill, thermal throttling over a 5-minute session, touch
   latency, or speaker harshness. One mid-range Android + one iPhone,
   5-minute wave-8+ session, watch fps overlay (dev toggle: frame ms
   graph, enemy/particle/voice counts) and battery/heat feel.
6. Regression: keep bench scenario + seed fixed; run before/after any
   perf-touching change; numbers in the commit/PR description. A change
   that improves desktop fps but worsens 4×-throttled p95 is a regression.

---

## 4. QA checklist

### 4.1 Functional — verify headless (Playwright + `window.__game` hooks)

Extend `__game` with test hooks: `placeAt(tool,c,r)`, `startWave()`,
`setGold(n)`, `setLives(n)`, `spawn(type,n)`, `killAll()`, `state`
snapshot (gold/lives/wave/enemies/kills/structures count). Drive via
`page.evaluate`, assert on snapshot + canvas pixel probes where needed.
Seeded RNG (`?seed=`) so wave composition is deterministic in tests.

**Building / economy**
- [ ] Place each tower + barricade: gold deducted exactly, footprint cells
      blocked, flow field reroutes enemies (spawn one, watch path change).
- [ ] Insufficient gold: no placement, no deduction, invalid sound/banner,
      gold never negative.
- [ ] Occupied cell / obstacle cell / out-of-bounds / footprint hanging
      off edge (2×2 at last col/row): rejected cleanly, no partial block.
- [ ] Sealing the path fully: rejected, tentative blocks rolled back,
      enemies still path. Sealing except one cell: allowed, horde funnels.
- [ ] Upgrade to lvl 2/3: cost curve, damage/range actually increase
      (measure time-to-kill on a spawned target), lvl 3 cap enforced,
      barricade not upgradeable.
- [ ] Sell/demolish: refund = 50% (spec value), cells freed, flow updates,
      enemies re-path through freed cells. Sell during wave with enemies
      standing on/adjacent to footprint: no stuck enemies.
- [ ] Place during wave (allowed?) — whichever design says, test it;
      placing on a cell an enemy currently occupies: enemy not trapped
      inside tower (push out or placement rejected — pick, test).
- [ ] Rapid tap/drag placement: no double-charge, no duplicate structure
      in same cells, audio cooldown holds (voice count assertion).

**Combat**
- [ ] Each tower kills a lone goblin in expected time (±20%): archer,
      cannon (splash hits clustered group), frost (slow factor + duration
      measured via enemy speed), lightning (chain count = 5+lvl−1,
      falloff 0.75ⁿ, no re-hit same enemy), catapult (long flight, big
      splash, misses fast movers sometimes — expected).
- [ ] Targeting: tower picks highest-progress enemy in range, switches
      when target dies/leaves range, doesn't fire at out-of-range/dead.
- [ ] Arrow vs target dying mid-flight: arrow fizzles or retargets per
      spec, no crash, no damage to corpse, gold awarded once.
- [ ] Armor (shield), shaman heal (doesn't overheal, doesn't stack from
      2 shamans, shaman doesn't heal itself — or does, per spec),
      bomber leak = 4, chief enrage < 35% HP, ogre/chief HP bars.
- [ ] Slow stacking: two frost towers — slow doesn't compound to freeze
      (cap total slow), refresh extends duration.
- [ ] Gold/kills accounting over a full wave: kills + leaks = spawned;
      gold = start − spend + kill gold + wave bonus. Exact, seeded.
- [ ] Enemy cap: spawn queue holds at 320 alive, resumes as space frees,
      wave still completes, "enemies left" counter = alive + queued.

**Waves / flow**
- [ ] Wave start → spawn count/composition per formula, unlock waves
      introduce types on schedule, chief every 5th wave, boss banner/horn.
- [ ] Wave clear: bonus paid once, state → build, landscape transition
      every 5 waves refunds structures fully, obstacles regenerate,
      gate cells never blocked by obstacles, new landscape path exists.
- [ ] Leak: lives decrease by leak value, flash/shake/alarm fire, lives
      clamp at 0, game over exactly once, overlay shows wave/kills,
      play again resets everything (gold/lives/wave/structures/particles/
      audio buses restored, no leftover enemies/fx/voices).
- [ ] Speed 1×/2×/3×: sim outcomes equivalent (same seeded wave, kills
      within tolerance), no projectile tunnelling at 3×, audio throttles
      tighten, slow-mo skipped at 3×.
- [ ] Pause on tab hidden: sim halts (no mass leak on return), audio
      suspended, resume clean. Long frame (simulate 500 ms stall): dt
      clamp prevents enemy teleport-through-gate.
- [ ] Demo/bench mode still runs unattended 3 waves without errors
      (console error listener fails the test on any pageerror).

**Audio (assert via hooks, listen on device)**
- [ ] No audio before first gesture; context resumes on first tap;
      mute toggles master gain, persists across reload, unmute restores.
- [ ] Voice count never exceeds 24 and P2 starts ≤ ~14/s during bench
      horde; leak/horn/fanfare always audible over combat (ducking).
- [ ] Every event in §1.2 table fires its recipe (spy on `sfx()` calls
      in test mode) — including arrow volley and death pop throttling
      counters incrementing under load.

**Juice caps**
- [ ] Particles ≤ 600, pixelfx ≤ 6, texts ≤ 24, coins ≤ 12 during bench;
      gold display catches up to true gold after fly animations;
      shake decays to 0 and never offsets HUD; damage numbers only for
      spec'd events (count fillText calls in test mode if feasible).

### 4.2 Phone-specific risks

- [ ] **Touch placement**: finger occludes cell — ghost offset works;
      tap targets ≥ 44 px for build bar/buttons; no accidental placement
      when tapping UI over canvas; multi-touch (second finger) doesn't
      place/zoom; `touch-action: none` on canvas, no scroll/pull-refresh
      during play, no double-tap zoom.
- [ ] **Viewport/safe areas**: notch/home-indicator insets respected
      (`env(safe-area-inset-*)`), build bar reachable by thumb, canvas
      scales to width without distortion on tall (19.5:9) and short
      (16:9) screens, landscape rotation shows rotate prompt or letterbox
      (portrait-only game — decide, test both rotations mid-wave).
- [ ] **Browser chrome**: URL bar show/hide on scroll doesn't resize
      canvas mid-wave (use `100dvh` carefully / fixed layout); Android
      back gesture doesn't exit mid-game unexpectedly; iOS Safari
      rubber-banding disabled.
- [ ] **Audio on device**: iOS unlock after gesture, silent-switch
      behaviour (WebAudio ignores it — acceptable? note it), phone
      speaker harshness check for lightning/invalid, Bluetooth headphone
      latency doesn't desync leak alarm from flash (it will a bit — fine),
      incoming call/notification ducking and recovery.
- [ ] **Performance on device**: 5-min session thermal check (fps at
      minute 1 vs 5), low-battery mode, DPR 2 vs 1.5 visual/perf,
      background-tab return, memory pressure (other apps) reload state —
      game state loss on reload acceptable for Phase 1? If not, persist
      wave/gold/structures to localStorage on wave clear.
- [ ] **Readability at arm's length**: enemy types distinguishable at
      28–38 px in a 300-horde, frost tint vs normal, boss visible in
      crowd, range ring readable over all 4 landscapes, text ≥ 12 px,
      colour-blind check: leak red vs heal green not the only signal
      (icons/position also differ).
- [ ] **Haptics** (optional): `navigator.vibrate(30)` on leak, 60 ms on
      boss death — behind settings toggle, off by default on iOS (no-op
      there anyway). Never vibrate per death/shot.
- [ ] **First-run**: sprites/audio load failure (offline, slow network)
      shows loading state, not broken game; first tap-to-place tutorial
      hint; mute + shake + damage-number settings reachable before wave 1.

### 4.3 Ship gate for Phase 1

Bench pass bars (§3.6) met at 4× CPU throttle; functional checklist green
headless; one Android + one iPhone 5-minute session at wave 8+ holding
~60 fps with no audio clipping/annoyance verdict from a human listener;
no console errors in a full landscape cycle (waves 1–6 incl. chief).
Phone verdict overrides headless numbers where they disagree.
