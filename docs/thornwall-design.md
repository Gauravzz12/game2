# Thornwall — Design & Balance Spec

Original 3D fantasy horde tower defense. Phone portrait, angled top-down camera.
Player builds towers on fixed plots beside a winding path; towers auto-target.
No sweep arcs, no trench lines — placement, coverage overlap at bends, and
elemental combos are the game.

## 0. Core constants

| Constant | Value |
|---|---|
| Map size | 36 × 52 world units (portrait) |
| Path width | 2.4 u; enemies jitter ±0.7 u laterally inside it |
| Path length | 115–145 u depending on map (see §5) |
| Build plots | 16–19 per map, all beside the path, none on it |
| Gate HP | **20** on every map |
| Sell refund | 70% of total gold invested in that tower |
| Targeting modes | First (default) / Strong / Close, per tower, free to switch |
| Slow rule | Slows never stack; strongest applies; total slow capped at 60% |
| Interest / early-call | No interest. Calling a wave early: +1 gold/sec remaining, cap +30 |
| Enemy cap | Design for 600 alive; pool objects, spatial grid for splash/chain queries |

**Damage-budget model (how everything below is tuned).** A tower's contribution
over a wave ≈ `effective DPS × stream duration × coverage`, where stream
duration is how long the enemy column files past it (≈ spawn duration) and
coverage is the fraction of that time it actually has a target in range.
Good placement (bends, overlapping ranges, flank angles) gives coverage ≈ 0.8;
sloppy placement (clustered at the entrance, straight sections only) ≈ 0.5.
That gap is the whole difficulty dial: the same gold spent well clears,
spent badly leaks ~25–35% of the wave's HP pool.

---

## 1. Towers

Costs in gold. Range in world units. DPS is single-target unless noted.
Unlocks are permanent across maps once earned.

| Tower | Cost | Range | Dmg | Rate/s | DPS | Special | Unlock |
|---|---:|---:|---:|---:|---:|---|---|
| Archer | 120 | 7.5 | 16 | 1.50 | 24 | Cheap, fast, reliable vs runners. No gimmick. | Start |
| Cannon | 190 | 6.5 | 45 | 0.50 | 22.5 | Splash r2.2; knockback 0.3 u (not vs brute/ogre/chief). Splash ignores shield facing. | Start |
| Frost | 160 | 6.0 | 8 | 1.00 | 8 | Applies **Chill**: −35% speed for 1.6 s. The combo enabler. | Clear M1 W2 |
| Ballista | 240 | 10.5 | 120 | 0.45 | 54 | Bolt pierces all enemies in a 0.8 u-wide line. Ignores shield facing. **+50% dmg vs Heavy** (brute/ogre/chief). | Clear M1 W4 |
| Goldmine | 220 | — | — | — | 0 | Pays **55 gold at wave end** (50% if built mid-wave). Occupies a plot: economy vs firepower. | Clear M1 W6 |
| Firemage | 260 | 6.5 | 20 | 1.00 | 20 + burn | **Burn** 10 dmg/s for 3 s (refreshes, never stacks). **+50% all fire dmg vs Chilled** (Thermal Shock). Ignites oil slicks. | Start of M2 |
| Lightning | 280 | 7.0 | 30 | 0.85 | 25.5 | Chains to **4** targets, −25% dmg per jump. Vs Chilled: **+1 chain and 0.4 s stun** on first target (Shatter). | Clear M2 W3 |
| Catapult | 340 | 11.0 (min 3.5) | 95 | 0.30 | 28.5 | Splash r3.2, ignores shield facing. Leaves **oil slick** r3.0 for 4 s: −15% speed, ignitable (see combos). | Start of M3 |

### Upgrades (every tower, levels 2 and 3)

| | L2 cost | L3 cost | Dmg | Rate | Range | Special scaling |
|---|---:|---:|---|---|---|---|
| Archer | 108 | 192 | ×1.7 / ×2.9 | ×1.05 / ×1.12 | +0.5 / +1.0 | — |
| Cannon | 171 | 304 | ×1.7 / ×2.9 | — | +0.5 / +1.0 | Splash r2.2 → 2.5 → 2.9; knockback 0.3 → 0.4 → 0.5 |
| Frost | 144 | 256 | ×1.7 / ×2.9 | ×1.05 / ×1.12 | +0.5 / +1.0 | Chill −35% → −45% → −55%, dur 1.6 → 2.0 → 2.4 s; L2+ chill splashes r1.2, L3 r1.6 |
| Ballista | 216 | 384 | ×1.7 / ×2.9 | — | +0.5 / +1.0 | Pierce width 0.8 → 1.0 → 1.2; Heavy bonus +50% → +65% → +80% |
| Goldmine | 198 | 352 | — | — | — | Payout 55 → 95 → 150 gold/wave |
| Firemage | 234 | 416 | ×1.7 / ×2.9 | ×1.05 / ×1.12 | +0.5 / +1.0 | Burn 10 → 17 → 29 dmg/s; Thermal Shock +50% → +60% → +75% |
| Lightning | 252 | 448 | ×1.7 / ×2.9 | ×1.05 / ×1.12 | +0.5 / +1.0 | Chain 4 → 5 → 7; falloff −25% → −22% → −18% per jump |
| Catapult | 306 | 544 | ×1.7 / ×2.9 | — | +0.5 / +1.0 | Splash r3.2 → 3.5 → 3.9; oil dur 4 → 5 → 6 s, oil slow −15% → −20% → −25% |

Rules of thumb baked into the numbers:

- L2 costs 90% of base, L3 costs 160% of base. A maxed tower costs
  3.5× its base price for ~3.0× damage plus special scaling — upgrading a
  well-placed tower beats a new tower on a bad plot; a new tower on a good
  plot beats upgrading. That tension is intentional.
- Goldmine payback is ~4 waves at L1 (220 / 55). Built on wave 1 of a map it
  returns ~550 over the map (net +330, minus the plot). Built after wave 6
  it never pays back — sell it before the boss wave if the plot matters.
- Effective DPS vs a dense column (the real late-game number): L3 cannon
  ≈ 130 dmg × 0.5/s × ~7 splash hits ≈ **455**; L3 catapult ≈ 275 × 0.3 ×
  ~9 ≈ **740** plus oil zone; L3 lightning ≈ **285** across 7 chained
  targets; L3 archer ≈ **79** single-target. AoE carries the horde,
  single-target carries brutes/ogres/boss. A build of only one kind fails.

### Elemental combos (the core synergy layer)

1. **Chill → Fire (Thermal Shock).** Firemage deals +50/60/75% (by level)
   direct + burn damage to Chilled enemies. Frost tower up-path of a
   firemage is the single strongest two-tower pairing in the game.
2. **Oil → Fire (Ignition).** A firemage hit (or a burning enemy dying) on an
   oil slick ignites it: burning zone dealing **0.35 × catapult dmg per
   second** (≈33/s at L1, ≈96/s at L3) to everything standing in it for the
   slick's remaining duration. Unignited oil only slows.
3. **Chill → Lightning (Shatter).** Lightning gains +1 chain and stuns its
   first target 0.4 s when that target is Chilled. Stun-immune enemies
   (ogre, chief) take a 30% slow for 1 s instead.
4. **Anti-combo:** none. Chill does not extinguish burn; keeping both up is
   rewarded, not punished. Combos should feel like a gift, not homework.

---

## 2. Enemies

HP below is **base HP at Map 1 Wave 1**; actual HP = base × HP multiplier
(§3). Speed in units/sec. Leak = gate damage if it reaches the gate.
Gold = kill reward (flat; does not scale with wave — income growth comes
from enemy count and mix).

| Enemy | Base HP | Speed | Leak | Gold | First seen | Special / counter-play |
|---|---:|---:|---:|---:|---|---|
| Goblin runner | 34 | 3.0 | 1 | 1 | M1 W1 | **Zigzag**: lateral sine, amplitude 0.9 u, period 1.2 s. Emergent ~30% fewer splash/pierce hits. Counter: frost, archers, burn zones. |
| Orc grunt | 55 | 1.7 | 1 | 2 | M1 W1 | The baseline. Everything works; nothing is free. |
| Shield brute | 175 | 1.2 | 2 | 7 | M1 W2 | **Front armor**: −70% damage from the frontal 120° arc. Counter: towers on bends shooting its flank/rear, splash, catapult, lightning, ballista (all ignore facing). Slow effectiveness halved. |
| Powder bomber | 65 | 2.0 | 4 | 4 | M1 W3 | **Explodes on death**: 55 × HP-mult dmg to enemies in r2.5 — chain detonations reward killing it inside the pack. If it leaks: 4 gate dmg + stuns towers in r5 for 2 s. Counter: kill it early/at range, or deliberately pop it mid-pack. |
| Shaman | 115 | 1.6 | 2 | 9 | M1 W4 | **Heal aura**: 8 × HP-mult HP/s to up to 6 allies in r4 (not self, not other shamans). Counter: Strong targeting, ballista burst, lightning chain through the pack. Unchecked shamans out-heal an archer. |
| Warg rider | 95 | 3.6 | 2 | 6 | M2 W5 | Fastest thing in the game; crosses an archer's full range window in ~4 s. Counter: frost first, archers second; cannons whiff. |
| Spider | 135 | 2.2 | 2 | 7 | M2 W6 | **Splits on death** into 4 spiderlings (24 base HP, speed 2.9, leak 1, gold 0). Counter: splash/fire zone on the death spot; single-target builds get swarmed by the split. |
| Wraith | 165 | 2.4 | 3 | 12 | M3 W7 | **Phases**: 3.3 s solid / 2.2 s invulnerable (0.5 s visual telegraph). Direct hits wasted while phased; burn ticks keep working; Chill slows the phase timer, extending the solid window. Counter: firemage DoT, frost, sustained fire — not burst. |
| Ogre | 620 | 1.0 | 5 | 45 | M2 W8 | Tank. Knockback/stun resistant (slow capped at 25% on it). Below 30% HP: +25% speed (enrage). Counter: ballista on Strong, Thermal Shock focus, meteor. |
| Chief (boss) | see §5 | 1.05 | 20 | 300 + 100×map | Every W10 | Summons 12 goblins + 4 orcs at 75/50/25% HP. Warcry every 20 s: allies in r6 +20% speed for 5 s. Slow effectiveness −65%, knockback/stun immune. Below 30% HP: +30% speed. Counter: Strong targeting on ballistas/archers, frost coverage along the whole path, save meteor + rally for sub-30%. |

**Elites:** from M2 W6, 4% of non-boss spawns (+1% per later map, so 6% on
M4) are elite: ×2.2 HP, ×3 gold, +1 leak, +20% size, gold trim. Included in
the wave count, not extra.

---

## 3. Waves, scaling, economy

### Enemy count and spawn rate

```
Count(m, w)      = 70 + 10w + (m−1)(10 + 12w)        enemies per wave
Spawn rate(m, w) = 1.10 + 0.15w + 0.55(m−1)          enemies/sec (average, incl. pack gaps)
```

| | W1 | W5 | W10 | Map total |
|---|---:|---:|---:|---:|
| M1 Meadow | 80 | 120 | 170 | 1,250 |
| M2 Desert | 102 | 190 | 300 | 2,010 |
| M3 Frost | 124 | 260 | 430 | 2,770 |
| M4 Swamp | 146 | 330 | 560 | 3,530 |

M4 W10 spawns 560 from the formula + ~40 chief summons = **600 enemies**,
at 4.25/s ≈ 132 s of spawning. M1 W1: 80 enemies at 1.25/s ≈ 64 s.
Spawning is in packs of 10–16 of one type with a 0.8 s gap between packs;
pack order is shuffled with a per-map seed so compositions are learnable
but not identical run to run. Ogres replace orcs 1-for-1 (counts below);
spiderlings and chief summons are extra.

### HP scaling

```
HP mult(m, w) = (1 + 0.55(m−1)) × 1.13^(w−1)
Enemy HP = base HP × HP mult      (chief uses fixed per-map HP, §5)
```

| HP mult | W1 | W5 | W10 |
|---|---:|---:|---:|
| M1 | 1.00 | 1.63 | 3.00 |
| M2 | 1.55 | 2.53 | 4.65 |
| M3 | 2.10 | 3.43 | 6.30 |
| M4 | 2.65 | 4.32 | 7.96 |

Bomber explosion damage and shaman healing scale with the same multiplier,
so their threat stays proportional instead of fading out.

### Wave composition (% of count, full roster)

| Wave | Goblin | Orc | Brute | Bomber | Shaman | Warg | Spider | Wraith | Ogres (replace orcs) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 70 | 30 | — | — | — | — | — | — | 0 |
| 2 | 58 | 36 | 6 | — | — | — | — | — | 0 |
| 3 | 50 | 34 | 8 | 8 | — | — | — | — | 0 |
| 4 | 44 | 30 | 9 | 9 | 8 | — | — | — | 0 |
| 5 | 38 | 26 | 9 | 9 | 8 | 10 | — | — | 0 |
| 6 | 32 | 22 | 10 | 9 | 8 | 10 | 9 | — | 0 |
| 7 | 27 | 19 | 11 | 10 | 8 | 10 | 9 | 6 | 0 |
| 8 | 24 | 18 | 12 | 10 | 8 | 10 | 9 | 9 | 2 + (m−2) |
| 9 | 20 | 16 | 13 | 11 | 9 | 11 | 10 | 10 | 3 + (m−2) |
| 10 | 20 | 15 | 13 | 11 | 9 | 11 | 10 | 11 | 4 + 2(m−2), + chief |

Locked types substitute downward so early maps stay gentler:
warg → goblin, spider → orc, wraith → orc, ogre → brute (M1 only).

### Gold economy

```
Start gold      = 350 / 700 / 950 / 1,200   (M1 / M2 / M3 / M4)
Wave-clear bonus = 50 + 10w + 20(m−1)        (M1 W1: 60 … M4 W10: 210)
Kill gold        = per enemy table; elites ×3; spiderlings 0
```

- **Wave 1, M1:** 350 gold buys archer + cannon (310) with 40 left, or
  2 archers + change — ~2 towers, as intended. Wave 1 pays 56×1 + 24×2 =
  104 kill gold + 60 bonus = 164, so wave 2 affords a third tower or an
  upgrade. Growth is steady, never a flood.
- **Whole-map income** (kills + bonuses + start, no goldmine):
  M1 ≈ 3,800 · M2 ≈ 6,300 · M3 ≈ 9,200 · M4 ≈ 11,800.
  Reference spend: M1 fields ~10 towers mostly L2 with a few L3 (cannot max
  all 16 plots); M4 can nearly max 16 towers **only** with a goldmine or
  two running from wave 1 and few leaks. There is always one more upgrade
  you can't afford — that's the economy working.
- Leaked enemies pay no kill gold, so leaking compounds: gate damage now,
  weaker defense next wave. Sloppy play spirals gently instead of ending
  the run on the spot.

---

## 4. Abilities

Cooldowns tick during waves only; all three start each map ready.
Unlocks are permanent.

| Ability | Effect | Cooldown | Unlock |
|---|---|---:|---|
| **Meteor** | 320 × (1 + 0.55(m−1)) dmg in r4.0 (M1: 320, M4: 848), 0.8 s telegraph shadow. Ignites oil slicks in the blast. | 45 s | Clear M1 W3 |
| **Frost Nova** | Global: all enemies frozen 1.2 s, then Chilled −60% for 4 s. Chief/ogre: no freeze, −30% for 4 s. Sets up Thermal Shock/Shatter everywhere at once. | 60 s | Clear M2 W2 |
| **Rally Horn** | All towers +40% fire rate and +15% range for 8 s. Goldmines unaffected. Best saved for boss sub-30% or a shaman pack. | 50 s | Clear M3 W2 |

Meteor is a panic button, not a wave-clear: at M4 it deals 848 to ~20
enemies in the blast (≈17k total) against a W10 pool of ~496k. It saves a
leak, it doesn't win the wave.

---

## 5. Maps

Sequential unlock: winning a map unlocks the next. No star gate.

| # | Map | Path | Plots | Start gold | Chief HP | Map modifier |
|---|---|---|---:|---:|---:|---|
| 1 | **Meadow** | S-curve, 115 u, 3 big bends | 16 | 350 | 3,000 | None. Teaches bends + flank angles vs brutes. |
| 2 | **Desert** | Switchbacks, 130 u, long straights | 17 | 700 | 6,800 | Heat: Chill duration −25%; oil burn +25%. Ballista lines shine on straights. |
| 3 | **Frost** | Spiral into center gate, 135 u | 18 | 950 | 12,000 | Chill slow +10 pts (cap still 60%); fire direct dmg −15% but Thermal Shock bonus +25 pts. Spiral = one tower covers 2–3 path passes. |
| 4 | **Swamp** | Two entrances merging mid-map, 145 u total | 19 | 1,200 | 19,000 | Conductive water: lightning +1 chain. Split spawn (50/50) until the merge — one-sided builds leak. |

Chief HP is fixed per map (not HP-mult scaled) and assumes Strong targeting
on 2+ ballistas/archers plus frost coverage; a pure-AoE build that ignores
the chief will watch him walk through at 30% HP. Leak 20 = instant loss
from full gate, by design: the boss is the exam.

---

## 6. Stars and embers (meta currency)

### Stars (per map, best result kept)

| Result | Condition |
|---|---|
| ★ | Win (clear W10, gate HP ≥ 1) |
| ★★ | Win with gate HP ≥ 12 |
| ★★★ | Win with gate HP ≥ 18 (at most one brute/bomber leak, or two runners) |
| 0 | Loss |

### Ember payout

```
Win:   embers = 30 + 15m + 10×stars + gate HP remaining
       first clear of the map: +50 bonus
       replay: 40% of the above (rounded, min 10), no first-clear bonus
Loss:  embers = 4 × waves cleared + floor(kills / 100), capped at 35
```

Examples: M1 first clear, ★★★, gate 18 → 30+15+30+18+50 = **143 embers**.
M4 first clear, ★★, gate 14 → 30+60+20+14+50 = **174**. Losing on M2 W8
with 900 kills → 4×7 + 9 = **37 → capped 35**. Price anchors for the meta
tree (out of scope here): minor node 60–120 embers, major node ~400 — so a
first clear buys one minor node, and replays fund the rest without farming
being mandatory.

---

## 7. Difficulty sanity checks

**M1 W1 (the first impression).** 80 enemies, HP pool = 56×34 + 24×55 =
3,224. Archer + cannon on a bend: archer 24 DPS, cannon ~45 effective DPS
(splash hits ~2 in the column) → 69 eff. DPS × 64 s stream × 0.8 coverage
≈ 3,530 damage. Clears with ~10% margin; a leak or two if the cannon is
placed on a straight. Same towers clustered at the entrance (coverage 0.5):
≈2,210 — about a quarter of the wave leaks. Placement is taught by wave 1
without a tutorial popup.

**M1 W10 (first boss).** 170 adds, avg base HP ≈ 70 after substitutions,
×3.00 mult → pool ≈ 35,400, plus chief 3,000. A reasonable build (~10
towers: 3 archer L2, 3 cannon L2, 2 ballista L2, frost, goldmine) sums to
≈970 eff. DPS vs the column → 970 × 65 s × 0.7 ≈ 44,100. Clears adds with
margin to focus the chief; sloppy coverage (0.45) → ≈28,400, leaks adds
*and* the chief arrives at the gate healthy. Meteor (320 AoE) + frost
coverage is the difference between ★ and a loss.

**M4 W10 (the finale).** 560 + summons, avg base HP ≈ 107, ×7.96 mult →
pool ≈ 477,000, plus chief 19,000 (≈496,000 total). Near-maxed 16-tower build with
combos running sums to ≈5,000 eff. DPS vs the dense column (AoE numbers
from §1, minus ~25% overkill waste) → 5,000 × 132 s × 0.8 ≈ 528,000.
Clears with ~6% margin *if* oil is being ignited, chill is up for Thermal
Shock, and both swamp entrances are covered. Skip the combos or one
entrance and coverage/effective DPS drops 30%+ — the wave walks through.
That is the intended endgame skill check: combos and coverage, not raw gold.

**Failure shape.** Nothing one-shots the player except the chief. Leaks cost
gate HP *and* kill gold, so a sloppy map degrades over 2–3 waves with time
to sell/reposition (70% refund) and recover — but a build that ignores
frost, flank angles, or shamans will bleed out by W7–W8 on every map.
