# Horde Defense — Phase 1 Systems & Balance Spec

Prototype audited: `~/workspace/your_files/graveyard-shift/game.js` + `README.md`
(16×24 grid, 30px cells, 480×800 portrait, BFS flow field, mazing, landscapes rotate
every 5 waves with refund, chief boss every 5 waves).

Units used below: range/splash in **cells** (1 cell = 30px), speed in px/s
(30px/s = 1 cell/s), rate in shots/s, DPS = dmg × rate before splash/chain.
Damage types: **Physical** (archer, cannon, catapult, ballista) and **Magic**
(frost, lightning, fire burn). Armor only reduces Physical.

---

## 0. What is wrong with the current numbers (why this spec changes them)

Measured from the current code, not guessed:

| Problem | Current | Consequence |
|---|---|---|
| Count saturates too early | `min(520, 70+55w)` → 520 cap from wave 9 | No count growth left; only HP scaling carries difficulty |
| Spawn interval collapses | `max(0.025, 0.15−0.011w)` → 520 enemies in 13s from w12 | Density/perf spike, unreadable, leak wall rather than a fight |
| HP scaling too steep | `1+0.38(w−1)+0.012·w^1.6` → ×4.9 @w10, ×9.7 @w20, ×14.8 @w30 | Effective HP pool ≈53k @w10, ≈105k @w20 vs a board that stops growing (space-capped) |
| Gold floods | avg ~2.15 gold/kill × 520 + bonus ≈ 1,400/wave from w10 | Cumulative gold saturates the board by ~w10; choices stop mattering |
| Refund loses upgrades | Landscape refund and demolish pay base cost only (50% / 100% of base) | Upgrading before a rotation is punished; players learn not to upgrade |
| Advertised behaviours missing | Bomber explosion and orc-archer shooting are in the README but not in `game.js`; frost slow is hardcoded 50% ignoring `slow:0.45`; shaman heal is flat 2.2 hp/s (irrelevant by w10) | Two enemy types are currently just stat variants |
| Chief spawns last | Appended to end of queue | Boss arrives after the wave is already won; no escort pressure |

Everything below keeps the identity (huge horde, mazing, 2×2 towers, rotation
rebuild, boss every 5) and fixes the curves.

---

## 1. Towers

### 1.1 Roster (existing 5 retuned + 4 new unlockables)

| Tower | Cost | Foot | Range | Dmg | Rate | Single DPS | Special | Unlock |
|---|---:|---|---:|---:|---:|---:|---|---|
| 🏹 Archer | 50 | 2×2 | 4.6 | 5 | 2.4 | 12.0 | Fast projectile (520px/s), cheap filler, best anti-warg/goblin per gold | start |
| 💣 Cannon | 90 | 2×2 | 5.0 | 16 | 0.60 | 9.6/target | Splash r1.9, flight 0.7s | start |
| ❄️ Frost | 70 | 2×2 | 3.9 | 2.0/s aura | — | 2.0/target | Aura: **35% slow** (was 50%), Magic dmg, slow does not stack (strongest applies) | start |
| ⚡ Lightning | 120 | 2×2 | 4.3 | 9 | 1.1 | 8.4 first target | Instant hit, chain 5, −25% dmg per jump, jump range 3.2 cells, Magic | start |
| 🪨 Catapult | 140 | 2×2 | 6.2 | 38 | 0.30 | 11.4/target | Splash r2.6, flight 1.05s, **min range 1.5** (dead zone), huge vs clumps, whiffs fast movers | start |
| 🛢️ **Oil Slick** (new) | 35 | 1×1 trap | — | — | — | — | Non-blocking, placed on empty cell (not on obstacle/tower). Enemies on it: 25% slow + **Flammable 4s (+40% burn dmg taken)**. Permanent until rotation/sold. Max 12 on board | after w2 |
| 🏹 **Ballista** (new) | 160 | 2×2 | 7.0 | 55 | 0.45 | 24.8 | Bolt **pierces up to 3 enemies in a line** (−30% per pierce), **ignores armor, ×2 dmg vs ogre/chief**. Default targeting: Strongest | after w5 (boss) |
| 🔥 **Fire Mage** (new) | 150 | 2×2 | 4.3 | 10 | 0.9 | 9.0/target | Splash r1.4 + **Burn 6 dps for 3s** (refresh, no stack, Magic, ignores armor). Anti-shield/shaman | after w7 |
| ⛏️ **Gold Mine** (new) | 150 | 2×2 | — | — | — | — | **+5 gold / 5s while a wave is running** (≈60/wave), max 2 on board, no attack | after w9 |
| 🪵 Barricade | 20 | 1×1 | — | — | — | — | Blocks movement+building, indestructible (Phase 1: no enemy attacks structures) | start |
| 🧨 Demolish/sell | 0 | — | — | — | — | — | See §1.3 | start |

Design intent per new item (each answers a specific pressure, none is strictly better):
- **Oil Slick** — cheap maze-corner amplifier; makes Frost/Fire placement a combo decision. Slow does not stack with Frost (take max), Flammable does stack with burn.
- **Ballista** — the anti-tank the roster lacks. Without it, ogre/chief TTK relies on splash incidental damage. Weak vs trash (slow rate, overkill).
- **Fire Mage** — Magic splash + DoT answers shield armor and shaman healing (burn outpaces heal, §2). Burn no-stack caps Fire-Mage spam: 2 is good, 6 is waste.
- **Gold Mine** — the economy bet: 150g locked in a 2×2 that could hold a tower, payback ≈2.5 waves, profit only if you survive the waves where you are one tower down. Cap 2 prevents printer builds. Full refund at rotation (§1.3) means re-buying it each landscape is a fresh decision.

Build bar: 11 items no longer fit one row. Use a **two-row tray**: row 1 = 7 towers
(archer/cannon/frost/lightning/catapult/ballista/fire), row 2 = barricade/oil/mine/
demolish. Locked items shown greyed with "WAVE n" so unlocks are a visible goal.
Canvas scales down to fit; do not use a horizontally scrolling tray (discoverability
on phone is poor).

Targeting: tap a placed tower → small panel (Upgrade cost / Sell value / Target:
First·Strongest·Fastest). Defaults: First for all except Ballista (Strongest).
Frost/Mine/Oil/Barricade have no targeting.

### 1.2 Upgrades, levels 1–4

Same curve for every 2×2 tower (readable, one rule to learn):

| Level | Upgrade cost (× base) | Total invested (× base) | Dmg multiplier | Range | Extra |
|---|---|---:|---:|---|---|
| 1 | — | 1.0 | ×1.0 | base | — |
| 2 | 0.8 | 1.8 | ×1.7 | +0.2 | — |
| 3 | 1.4 | 3.2 | ×2.9 | +0.4 | tower special +1 step (below) |
| 4 | 2.4 | 5.6 | ×4.8 | +0.6 | named L4 special (below) |

Example, Archer (50): L2 = 40, L3 = 70, L4 = 120; total invested at L4 = 280.
Catapult (140): 112 / 196 / 336; L4 total 784. Ballista (160): 128 / 224 / 384; L4 total 896.

Economics of the curve: a new tower is always slightly better DPS/gold; upgrading is
better DPS per 2×2 footprint and keeps a proven funnel position. That tension is the
point — early game spread, late game (space-capped) upgrade.

Per-tower L3 step / L4 special / visible change:

| Tower | L3 step | L4 special | Visible change L2 → L3 → L4 |
|---|---|---|---|
| Archer | rate +10% | Every 4th shot is a double-shot (2 arrows, same target) | Banner colour → second archer figure / taller tower → gold trim + twin bow |
| Cannon | splash +0.2 | Splash leaves burning ground 2s (4 dps, Magic) | Iron bands → bigger barrel → gold-rimmed muzzle + ember particles |
| Frost | slow 35%→42% | Slow 50% + aura pulses freeze trash (goblin/grunt/bomber) 0.6s every 6s | Pale crystal → larger crystal + snow ring → bright core + permanent frost ring on ground |
| Lightning | chain 5→6 | Chain 8, no falloff on first 3 jumps | Coil bands → taller spire → arcing idle sparks |
| Catapult | splash +0.3 | Second rock at 60% dmg, offset 1 cell | Timber frame → reinforced frame + bigger rock → gold counterweight |
| Ballista | pierce 3→4 | Pierce 5, ×2.5 vs ogre/chief | Steel limbs → double bowstring → gold bolt tips, longer bolt |
| Fire Mage | burn 6→9 dps | Burning enemies explode on death (12 Magic dmg, r1.2, no chain) | Brazier → taller brazier + robe trim → floating ember orb |
| Gold Mine | income +5→+8 /5s at L2, +11 at L3 | +15 /5s (≈180/wave, max L4) | Timber shaft → stone shaft → gold cart → glowing gold pile |
| Oil Slick | L2 only: 45g, slow 40%, Flammable +60% | — (max L2) | Dark puddle → rainbow sheen edge |
| Barricade | L2 only: **Spiked**, 30g, 4 dps to adjacent enemies | — (max L2) | Logs → iron spikes |

Slow rules (global): slows never stack (strongest wins); ogre/chief take half slow
magnitude; warg takes half Oil slow; freeze does not affect ogre/chief/shield.

### 1.3 Sell / refund

- **Sell (demolish) a tower/mine: 70% of total invested** (base + all upgrades), any time, including mid-wave.
- **Barricade/Oil: 50% of invested** (cheap reshape tools; spiked/oil upgrades included).
- **Landscape rotation: 100% of total invested, everything** (fixes current base-only refund). The rotation is forced, so it must never be a loss. Banner shows the exact refund total before the rebuild.
- Track `invested` per structure; sell value shown in the tap panel before confirming. No confirm dialog needed at 70% (mistap cost is bounded), but demolish tool must not trigger on the same tap that selects it.

---

## 2. Enemies

Base stats at wave 1 scale; HP and gold scale per §3, speed +0.7%/wave capped at +20%
(boss excluded). Leak = lives lost (start 50).

| Enemy | HP | Speed | Leak | Gold | Intro | Behaviour | Counter |
|---|---:|---:|---:|---:|---|---|---|
| Goblin | 7 | 62 | 1 | 0.5 | w1 | Zigzag (±30px/s lateral), trash flood | Splash, Frost |
| Grunt | 15 | 44 | 1 | 0.5 | w1 | Baseline walker | Anything |
| Bomber | 11 | 70 | 4 | 1 | w2 | **Explodes on death: 25 dmg to enemies within r1.6, chains other bombers** (implement — currently missing). No explosion if it leaks | Kill it inside the pack = free splash; don't let it leak |
| Shield Orc | 48 | 36 | 3 | 2 | w3 | **Armor: −55% Physical dmg**, Magic full | Fire, Lightning, Frost, Ballista (pierces) |
| Warg Rider | 24 | 98 | 3 | 2.5 | w4 | Very fast, half Oil slow | Archer, Lightning (instant), Frost |
| Ogre | 190 | 27 | 9 | 8 | w6 | Tank, half slow, freeze-immune, HP bar shown | Ballista, Catapult focus |
| Shaman | 28 | 40 | 2 | 4 | w7 | Heal aura r3.2: **3 hp/s × √hpMul**, allies only (not self, not boss), heal ring shown | Burst/fire burn, kill first (Strongest/Fastest targeting won't — player must focus via placement) |
| Orc Archer | 17 | 48 | 2 | 1.5 | w8 | Stops at range 4.0 of nearest tower, **pins it (disabled 2s) every 5s**; if no tower in range, keeps walking. Max 1 pin per tower at a time (implement — currently missing; towers have no HP in Phase 1, pin is the threat) | Kill fast, spread towers so one pin ≠ funnel dead |
| **Orc Chief (boss)** | 900 base, §3.3 | 21 | 20 | 80 | w5,10,15… | See §3.3 | Ballista + slow + clear escort |

Gold is fractional internally (accumulator, HUD shows floor). With 100–380 kills/wave,
integer gold per trash kill is what floods the current economy; 0.5/kill keeps the
coin tick frequent without the flood. Elite/boss gold stays chunky and visible.

Shaman heal check: at w10 hpMul≈3.84, heal = 3×1.96 ≈ 5.9 hp/s per ally in aura.
A grunt there has 15×3.84 ≈ 58 HP, so a shaman undoes ~10% of a grunt per second —
meaningful if ignored, beaten by one Fire Mage burn (6 dps at L1, before Flammable).

---

## 3. Waves, scaling, boss

### 3.1 Formulas (code-ready)

```
count(w)    = min(380, 86 + 23*w)          // w1=109, w5=201, w10=316, cap from w13
              boss wave: floor(count * 0.72) // escort cut, boss is the wave
hpMul(w)    = 1 + 0.23*(w-1) + 0.0095*(w-1)^2
              // w5=2.07, w10=3.84, w15=6.08, w20=8.80, w25=11.99, w30=15.66
goldMul(w)  = 1 + 0.03*(w-1)               // applied to kill gold + boss gold
speedMul(w) = min(1.20, 1 + 0.007*(w-1))   // boss excluded
spawnWindow = min(55, 38 + 1.2*w) seconds  // interval = window / count
aliveCap    = 170                          // spawning pauses at cap (backpressure)
```

Why this shape: count caps at 380 (perf + readability on phone; current 520 in 13s is
a wall, not a wave), so late difficulty comes from hpMul (quadratic, gentle) and
composition shift (§3.2), not from more bodies. Spawn window stretches so wave
duration stays ~60–80s at 1× (spawn window + ~22s travel tail) instead of collapsing.

Spawning structure: **packs, not uniform random.** Queue is built from the composition
shares, then emitted in same-type packs of 6–14 with a 1.2s breather every ~25 enemies.
This creates readable moments (bomber pack = opportunity, shield pack = threat) and
stops pure-RNG unfair waves (e.g. 8 shamans in a row). Boss inserted at 55% of queue.

### 3.2 Composition by band (share of count)

| Band | Gob | Grunt | Bomber | Shield | Warg | Ogre | Shaman | OrcArch | Notes |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| w1 | 55 | 45 | – | – | – | – | – | – | Teach build + maze |
| w2 | 42 | 42 | 16 | – | – | – | – | – | Bomber intro; Oil unlocks after |
| w3 | 36 | 38 | 12 | 14 | – | – | – | – | Shield intro (armor lesson) |
| w4–5 | 32 | 36 | 11 | 11 | 10 | – | – | – | Warg intro w4; w5 = boss |
| w6 | 30 | 34 | 11 | 10 | 10 | 5 | – | – | Ogre intro; Ballista just unlocked |
| w7 | 28 | 32 | 11 | 10 | 10 | 4 | 5 | – | Shaman intro; Fire unlocks after |
| w8–12 | 24 | 30 | 11 | 10 | 8 | 3 | 5 | 9 | Orc Archer intro w8; Mine unlocks after w9 |
| w13+ | 20 | 28 | 11 | 12 | 10 | 5 | 5 | 9 | Elite shift; count capped, hpMul carries |

Special waves (flavour within the bands, same count/pool budget ±10%):
w8 Warg Rush (warg+goblin = 65% of wave, count ×0.85), w13 Bomber Swarm (bomber 30%),
w18 Shield Wall (shield 28%, ogre 7%), w23 Shaman Court (shaman 10%, escort-heavy).
Banner names the special wave so the player can mid-wave build the counter.

### 3.3 Boss — Orc Chief every 5 waves

```
chiefHP(w) = 900 * hpMul(w)^0.95   // w5≈1,800  w10≈3,230  w15≈5,000  w20≈7,100  w25≈9,530
```
- Spawns at **55% of the queue** (escort in front and behind), portal FX + banner + HP bar.
- **Enrage <35% HP: +55% speed** (keep current). **Roar at 50% HP (once): enemies within r4 get +30% speed for 4s.**
- Half slow magnitude, freeze-immune, shaman cannot heal him, leak 20, gold 80×goldMul.
- Variants cycle so repeat bosses aren't identical: w5 plain Chief; w10 Chief + 2 ogre guards spawned with him; w15 Warlord (armor −30% Physical, roar radius r6 instead of r4); w20 Chief + 3 shaman escort (they heal the escort, not him); w25+ plain scaling, enrage starts at 45%.
- TTK sanity: w5 chief 1,800 HP crossing a ~40-cell maze at 21px/s ≈ 57s transit (≈40s after enrage). A w5 board's focused single-target DPS (3 archers + lightning first-hit + frost, some at L2 ≈ 50–70) kills him in ~26–36s of focus — comfortable if the escort is cleared, a leak if the player built only splash. w20 chief 7,100 HP vs 2× L3 Ballista anti-boss alone (2 × 24.8 × 2.9 × 2 ≈ 288 dps) + archers/fire ≈ 450–600 focused → 12–16s. Ballista investment is rewarded, not mandatory.

### 3.4 DPS vs HP-pool sanity (the core check)

Effective HP pool = count × avg effective HP (shield counted ×1.45 to reflect a mixed
Physical/Magic board) × hpMul, + chief on boss waves.
Required effective DPS = pool ÷ (spawn window + 22s tail).

Reference board: towers a competent player owns at that point (funded by §4 economy),
avg funnel-effective DPS/tower at L1 ≈ 40 (mix-weighted: archer 12, lightning ~30
full-chain, frost ~36 aura over ~18 targets, ballista ~42 with pierce, cannon ~58 at
6 targets/splash, fire ~84 direct+burn, catapult ~114 at 10 targets/splash — optimal
mix is capped by min-range, burn no-stack and aura overlap, hence 40 not 54),
× avg upgrade multiplier, × **0.42 realised factor** (range coverage along the maze,
overkill on trash, armor, pins, shaman healing, targets out of range).

| Wave | Count | hpMul | HP pool | Required eff. DPS | Reference board | Board eff. DPS | Margin |
|---:|---:|---:|---:|---:|---|---:|---:|
| 1 | 109 | 1.00 | 1,155 | 19 | 3 towers, L1 | 50 | 2.7 (tutorial-easy) |
| 3 | 155 | 1.50 | 4,478 | 70 | 6 towers, avg ×1.15 | 116 | 1.65 |
| 5 👑 | 144+boss | 2.07 | 7,439 | 113 | 8 towers, avg ×1.35 | 181 | 1.61 |
| 10 👑 | 227+boss | 3.84 | 24,933 | 346 | 14 towers, avg ×1.9 | 447 | 1.29 |
| 15 👑 | 273+boss | 6.08 | 54,800 | 712 | 18 towers, avg ×2.6 | 786 | 1.10 |
| 18 | 380 | 7.66 | 87,249 | 1,133 | 20 towers, avg ×3.1 | 1,042 | 0.92 (leaks expected) |
| 20 👑 | 273+boss | 8.80 | 79,152 | 1,028 | 21 towers, avg ×3.5 | 1,235 | 1.20 |
| 23 | 380 | 10.66 | 121,469 | 1,578 | 22 towers, avg ×4.2 | 1,552 | 0.98 |
| 25 👑 | 273+boss | 11.99 | 107,720 | 1,399 | 22 towers, all L4 ×4.8 | 1,774 | 1.27 |
| 28 | 380 | 14.14 | 161,102 | 2,092 | 22 towers, all L4 (maxed) | 1,774 | 0.85 (death ~w26–28) |

Reading: boss waves are pool-easier but boss-TTK/leak-20 is their real constraint;
non-boss pressure spikes (w18 Shield Wall, w23) are where lives are spent. A maxed
board (22 towers ≈ practical space cap with a real maze) falls behind around w26–28 —
that is the intended endless arc: best-wave chasing, not infinite survival. Margins
assume decent maze placement; bad placement leaks several waves earlier, which is the
skill expression. These are planning numbers — §6 lists what to measure to correct them.

---

## 4. Economy

- **Start gold 260** (keep). Real opening choices: 2 Archer + Cannon + 3 Barricade = 250; Catapult + Archer + 3 Barricade = 250; Frost + 2 Archer + Cannon = 260 (no barricades — greedy). All viable vs w1 margin 2.7.
- **Kill gold:** per §2 table × goldMul, fractional accumulator.
- **Wave-clear bonus:** 35 + 8w. **Flawless bonus** (zero leaks that wave): +15 + 2w.
- **Interest: none.** It rewards not building, fights mid-wave building, and is one more system to explain on phone. The Gold Mine is the economy bet instead — visible, spatial, risky.
- **Early-call bonus: none** (build phase is untimed; nothing to call early).
- Mid-wave building allowed (keep) — kill gold arriving during the wave is a core pleasure; sell at 70% mid-wave allows emergency reshapes.

Sanity check (flawless, all kills; leakers earn less — that is the death spiral working as intended):

| Checkpoint | Income that wave | Cumulative gold (incl. 260 start) | Typical invested board | What it buys |
|---|---:|---:|---:|---|
| After w1 | ~114 | ~374 | ~250 | Opening build + 1 barricade/tower next |
| After w5 👑 | ~338 | ~1,336 | ~1,050 | 8 towers, first L2s, barricade maze |
| After w10 👑 | ~642 | ~4,145 | ~3,400 | 14 towers avg L2, Ballista+Fire online, maybe 1 Mine |
| After w15 👑 | ~924 | ~8,665 | ~7,600 | 18 towers avg ~L2.6, first L4s |
| After w20 👑 | ~1,051 | ~14,195 | ~12,800 | 21 towers avg ~L3.5 |
| Board max | — | — | ~14,800 (22 towers all L4 ≈14,200 + barricades/oil) | Reached ~w21–23; surplus after that is buffer, not power |

Income growth (114 → ~1,050/wave by w20) tracks hpMul-driven need without the current
flood (which hands out ~1,400/wave already at w10). A Gold Mine bought at w10 returns
~60×11 waves ≈ 660 by w20 for 150 invested — strong, but it cost a tower slot during
w10–12 when margins are 1.1–1.3, and the 2-mine cap bounds it.

Landscape rotation and economy: 100% refund means cumulative gold is never destroyed
by rotation; the only sinks are sell losses (30%/50%) and leaks (lost kill gold +
flawless bonus). Death spiral is therefore gentle — a leaking player can still rebuild
each landscape, they just fall behind the hpMul curve.

---

## 5. Landscape modifiers

Rotation every 5 waves after the boss (keep), order Meadows → Desert → Frozen → Swamp
→ repeat. Each landscape has **one buff + one nerf**, shown on the rebuild banner and
in the build tray header. Magnitudes are deliberately moderate: adapting your build
is rewarded, ignoring the modifier is survivable. The full refund is what makes
adapting fair.

| Landscape | Waves | Modifier | Build nudge |
|---|---|---|---|
| 🌳 Green Meadows (trees) | 1–5, 21–25… | None (baseline) | Learn the game |
| 🏜️ Scorched Desert (rocks) | 6–10, 26–30… | **Burn +40% dmg; Frost slow magnitude −15 pts** (35%→20% at L1) | Fire Mage just unlocked after w7 — desert is its showcase; Oil slow unaffected |
| ❄️ Frozen Fields (pines) | 11–15 | **Enemies −12% speed; Frost aura range +25% and slow +10 pts; Burn −40%** | Frost-centric maze, longer exposure for Catapult |
| 🌊 Swamp Crossing (water) | 16–20 | **Mud: enemies in cells adjacent to water −15% speed; Lightning chain +2** | Route the maze past water; Lightning carries |

Obstacle density: keep ~26–39 cells but guarantee (a) no obstacle in rows 0–1 or the
gate row, (b) at least one 2×2-clear pocket in each board quadrant (so a rebuild is
never bricked by obstacle RNG), (c) obstacles never seal the path on their own
(verify with the existing BFS before accepting a layout; reseed if sealed).

---

## 6. Meta, tutorial, tuning

### 6.1 Meta (localStorage, Phase 1 scope)
- **Best wave** (+ kills that run), total chiefs killed, total runs. Game-over screen: "Survived to wave X · best Y" with a "NEW BEST" state.
- Unlocks are **per-run** (Oil w3, Ballista w6, Fire w8, Mine w10 usable waves) — pacing/teaching is part of each run, and a returning player re-earns them in minutes. Best-wave is the persistent chase. (Permanent unlocks are a Phase 2 decision; per-run keeps balance identical for every run, which the §3.4 math assumes.)
- No currency, no permanent power upgrades in Phase 1 — they would invalidate the balance table for new vs returning players.

### 6.2 Tutorial beats (first run only, each dismissible, never modal-blocking)
1. Build phase w1: ghost-suggest Archer + Cannon spots near the gate half; "Towers shoot the horde. Tap a tile to build."
2. After first tower: "Barricades bend the path. Longer path = more time under fire." Show path preview line while barricade tool is selected (also a permanent QoL feature, not just tutorial).
3. Start button pulses: "▶ WAVE 1 — you can keep building during the wave."
4. First time gold ≥ upgrade cost mid-run: "Tap a tower to upgrade it."
5. w2 clear: "🛢️ Oil Slick unlocked — slow them where they bunch up."
6. w5 start: "⚔ ORC CHIEF — he enrages when wounded. Slow him, focus him."
7. First rotation: "New land! Everything refunded — rebuild for the desert: fire burns hotter, frost bites less."
8. First shield pack (w3): "🛡️ Shield orcs shrug off arrows and shells — magic hurts them." (Fire/Lightning/Frost/Ballista.)

### 6.3 Implementation notes / fixes bundled with this spec
1. Implement bomber chain explosion + orc-archer pin (README already promises both).
2. `invested` per structure; sell 70%/50%, rotation refund 100% of invested.
3. Frost slow from def (35%), strongest-slow-wins, boss/ogre half magnitude.
4. Shaman heal `3×√hpMul`, not flat; cannot heal boss/self.
5. Pack-based spawn queue, boss at 55%, alive cap 170 backpressure, spawn window formula (kill the 0.025s interval).
6. Fractional gold accumulator; HUD floor; boss/elite kill shows "+N🪙" popup, trash does not.
7. Damage types + armor only vs Physical; Ballista armor-pierce flag.
8. Path preview while barricade/oil tool selected; sealing still rejected with banner.
9. Two-row build tray with locked states; tap-tower panel (upgrade/sell/target).

### 6.4 Tuning knobs & playtest targets (measure, then adjust one knob at a time)
Log per wave: leaks, clear time, gold at wave start/end, towers by type/level, chief TTK.
Targets for a first-time player: first leak w3–6, first boss kill w5 (maybe with leaks),
death w12–18. For a returning player: death w22–28.
- Dying before w10 → soften hpMul linear term 0.23→0.20 (do not add gold; gold is already calibrated to board growth).
- Clearing w25+ comfortably → raise hpMul quadratic 0.0095→0.011.
- Catapult/Fire dominating picks → their funnel-effective DPS is the lever (splash radius / burn), not cost.
- Mine always/never bought → adjust income 5→4 or 6 per 5s; payback window 2–3 waves is the target.
- Chief leaking while escort dies → chiefHP exponent 0.95→0.90; chief dying before enrage matters → 0.95→1.0.

---

## 7. One-page summary of the curves

```
Start: 260 gold, 50 lives. Sell 70% (barricade/oil 50%), rotation refund 100%.
Towers: Archer 50 · Cannon 90 · Frost 70 · Lightning 120 · Catapult 140
        Oil 35 (w3) · Ballista 160 (w6) · Fire 150 (w8) · Mine 150 (w10) · Barricade 20
Upgrades L2/L3/L4 cost ×0.8/×1.4/×2.4 of base; dmg ×1.7/×2.9/×4.8; L4 = named special.
Count:  min(380, 86+23w), boss waves ×0.72 + chief at 55% of queue.
HP:     ×(1 + 0.23(w−1) + 0.0095(w−1)²)   Chief: 900 × hpMul^0.95, leak 20.
Gold:   trash 0.5/kill ×(1+0.03(w−1)), clear 35+8w, flawless +15+2w, no interest.
Arc:    margins 2.7 → 1.6 (w5) → 1.3 (w10) → 1.1 (w15) → leaks at spikes w18/23
        → maxed board falls behind ~w26–28. Best-wave chase, ~60–80s waves.
```
