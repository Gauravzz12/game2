# Game Design — Four Gates!

> **"A living town. Four gates. When the horn sounds, heroes rush out!"**
>
> **OVERHAUL 2026-12-28 (owner-ordered):** pixel art retired. Smooth, glossy,
> chunky Clash-Royale-style vector diorama (anti-aliased Phaser Graphics, no
> pixel sprites). Gameplay redesigned around a living town + pre-arranged
> gate defense + random raids. This section is the current truth; older
> sections below are legacy reference for heroes/enemies/balance tables.

## Core loop (current)

1. **Peace (living town):** civilians walk, kids play in the park, workers
   carry 🪵 wood / 🌾 food / 🪨 stone from forest, fields and quarry.
   Heroes are NOT shown — they wait in the keep. Townsfolk pay passive gold
   income (population × happiness × market). Food is eaten over time.
   **Happiness** (food, housing, park, market) drives population: happy
   towns attract newcomers, miserable/overcrowded towns lose people.
   A visible **raid-risk meter** fills over a random 75–150s window
   (50s for the very first raid) — fair warning, never an ambush.
2. **Horn + setup (20s):** civilians rush indoors, assigned heroes man
   their gates. Player may adjust assignments, or fight immediately.
   Defense is **pre-arranged**: tap a gate / Defense panel, assign heroes,
   per-gate guard capacity starts at 2 and upgrades to 3/4/5 with
   gold+wood(+stone). Auto-assign spreads strongest heroes evenly.
3. **Raid (auto-battle):** gates open, heroes rush out to their posts and
   fight automatically (melee chase in-lane, ranged hold, healers mend,
   clear lanes reinforce neighbours). Enemies fight guards, then batter
   the gate, then the keep. Player verb: **Rally** (+35% hero damage 5s,
   25s cooldown). No supply/elixir, no card hand, no mid-battle deployment.
   Difficulty Cozy/Standard/Brave = enemy HP 80/100/120%, loot rules as
   before; defeat twice offers a Cozy retry. Victory advances the raid
   number; defeat loots food/wood, happiness and population drop.
4. **Gather:** workers surge out to resource nodes and bring back a mix of
   wood/food/stone (6 per worker, workers = population/4 clamped 3–10),
   then peace resumes.
5. **Grow:** spend resources on Expand Town (+12 people cap, new houses/walls), Market (+income),
   Park (+happiness), Gate Walls (+gate/keep HP), Festivals (+happiness),
   gate guard slots, hero buildings, summons. Town stages 1–4 still unlock
   gates W → E → N → S. **Unique heroes:** one of each type; duplicate
   summons become shards (2 shards = rank up), never a second copy.

Defaults chosen in the overhaul live in `TOWN_LIFE` (config.js): capacities
2→5 (120g+20🪵 / 260g+45🪵+25🪨 / 520g+80🪵+60🪨), income 0.55
gold/person/min at 100% happiness, food use 0.22/person/min, housing 30
+14/level, raid peace 75–150s, setup 20s, gather 14s. Save v7 migrates
v6 (gold/gems/heroes/stage preserved, duplicates collapse to shards,
defense auto-assigned). Sim: `game/town.js` + `game/raid.js` (pure,
unit-tested); rendering: `phaser/SmoothTownScene.js`.

---

## 2. World Layout & Four-Gate Dispatch

- Logical arena: `1440 × 920` centered at `(720, 460)`.
- Walled town courtyard half-extents: `THW = 215`, `THH = 160` (`x: 505..935`, `y: 300..620`).
- **Four Cardinal Gates (`GATE_KEYS = ['N', 'E', 'S', 'W']`):**
  - **North Gate (`N`):** gate `(720, 292)`, spawn `(720, 36)`, shorter urgent approach (`256px`).
  - **East Gate (`E`):** gate `(943, 460)`, spawn `(1404, 460)`, wide sightline (`461px`).
  - **South Gate (`S`):** gate `(720, 628)`, spawn `(720, 884)`, shorter urgent approach (`256px`).
  - **West Gate (`W`):** gate `(497, 460)`, spawn `(36, 460)`, wide sightline (`461px`).
- Dispatched heroes spawn at the Town Keep `(720, 460)` and march out to their assigned gate post (spreading laterally to avoid stacking).
- Heroes prioritize enemies in their assigned gate lane and automatically intercept enemies that breach any gate toward the Keep.

### Gate Barricades & Keep HP
- **Keep Base HP:** `350` (`+120` per Town Keep upgrade level).
- **Gate Barricade Base HP:** `180` each (`+50` per Town Keep upgrade level).
- When a gate barricade drops to `0 HP`, it breaks (`quake` VFX + camera shake) and enemies rush directly into the courtyard to strike the Keep.

---

## 3. Dual Economy: Supply vs Gold & Gems

| Currency | Where Used | Earned From |
| --- | --- | --- |
| **Supply** *(in-Night tactical energy)* | Deploying heroes during a Night (`16–48` per hero) | Starts at `72%` of Max (`100`, `+14/lv` Barracks); regens `4.8/s` (`+0.7/s/lv` Grain Mill) |
| **Gold** *(town economy)* | 1×/5× Portal Summons (`60g` / `270g`), Rank Merges (`65/160/320g`), Fusion Recipes (`140/320g`), Building Upgrades, Chapter Unlocks | Enemy Bounties, Dawn Clear Bonus (`× Mill mult`), Quests, Defeat Consolation (`50%` bounty) |
| **Gems** *(rare bonus currency)* | Discounted 5× Portal Summon (`15` gems) | Dawn Victory (`3`, `+4` on boss nights), Quests |

---

## 4. Rally Horn & Wounded Retreat

### Rally Horn
- Starts at `40/100` charge each Night; gains `+2.2/s` passively, `+8` per enemy kill, and `+24` per boss kill.
- When full (`100`), activating the **Rally Horn** resets charge to `0` and triggers:
  - `4.5s` team buff: **`+35%` ATK** and **`+30%` Attack Speed** on all deployed heroes.
  - Immediate **`15%` Max HP** morale heal pulse across all active heroes.
  - Horn SFX, celebratory `collect_burst` + `healing_bloom` VFX, camera shake, and a cozy quip!

### Wounded Retreat (No Permadeath!)
- Heroes reaching `0 HP` retreat in a funny dizzy pose (`poof` VFX) instead of dying permanently.
- Recovery cooldown starts at **`11.0s`**, reduced by:
  - **Barracks:** `-0.8s` per level above 1.
  - **Wind Boots (`swift` artifact):** `-30%` recovery time.
  - Floor: `3.0s` minimum.
- Once healed, the hero returns to `ready` in the dispatch tray and can be redeployed with Supply.

---

## 5. Hero Roster (11 Heroes)

Base stats live solely in `src/game/config.js` (`HERO_DEFS`).

| ID | Name | Rarity | Role | Supply | HP | DMG | Rate | Range | Unique Mechanic | FX / SFX |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| `militia` | Militia | Common | Tank | 18 | 240 | 22 | 1.15 | 44 | Every 3rd hit raises buckler (`-40%` dmg taken, `2s`) | `sword_slash` / `shield_block` / `sword` |
| `slinger` | Archer | Common | Sniper | 16 | 115 | 26 | 1.25 | 235 | `20%` crit chance for `1.8×` damage | `hit_spark` / `crit_hit` / `arrow` |
| `woodsman` | Woodsman | Common | Cleave | 20 | 195 | 30 | 0.85 | 54 | Cleaves up to `4` foes (`58px`) + knockback | `heavy_cleave` / `axe` |
| `spearman` | Pike Guard | Rare | Slow | 24 | 210 | 28 | 1.05 | 92 | Long reach sweep (`2` foes) + `40%` slow (`2.5s`) | `spear_sweep` / `spear` |
| `pyro` | Pyromancer | Rare | Fire AoE | 28 | 130 | 34 | 0.85 | 215 | Magic `62px` fireball AoE + `3s` burn DoT | `fireball` / `small_explosion` / `fire` |
| `herbalist` | Cleric | Rare | Healer | 22 | 150 | 18 | 1.00 | 195 | Herb bolts + lane AoE heal bloom (`140px`, every `3.2s`) | `heal_aoe` / `healing_bloom` / `heal` |
| `frost` | Frost Mage | Mythic | Freeze | 34 | 155 | 36 | 0.85 | 220 | Magic `68px` nova (`55%` chill); every 3rd cast freezes `1.4s` | `frost_nova` / `ice_spikes` / `frost` |
| `storm` | Storm Bow | Mythic | Chain | 34 | 140 | 44 | 1.05 | 245 | Armor-piercing chain lightning (`3` targets, `0.72×` drop) | `chain_lightning` / `zap_hit` / `lightning` |
| `paladin` | Paladin | Mythic | Holy Tank | 38 | 380 | 46 | 0.90 | 64 | Magic hammer cleave (`66px` smite) + self-heal per swing | `holy_smite` / `hammer_smash` / `holy` |
| `sunknight` | Sun Knight | Legendary | Sun Wave | 48 | 480 | 66 | 0.95 | 76 | Tall; `86px` solar spin-slash + knockback + pillar + self-heal | `holy_pillar` / `spin_slash` / `holy` |
| `dragon` | Dragon Tamer | Legendary | Inferno | 48 | 310 | 58 | 0.92 | 215 | Tall; `98px` fire breath + burn; every 3rd cast drops meteor | `fire_breath` / `meteor` / `dragon` |

### Rank Merging
- Two identical heroes of the same rank (`< 4`) merge into Rank `+1`:
  - Costs: Rank 1→2 **`65g`**, Rank 2→3 **`160g`**, Rank 3→4 **`320g`**.
  - Scaling: **`+45%` HP** and **`+42%` DMG** per rank above 1.
  - Equipped artifacts automatically transfer to the merged hero (never lost).

### Portal Odds & Pity
- Base odds: **Common `60%`**, **Rare `28%`**, **Mythic `10%`**, **Legendary `2%`**.
- **Summon Portal** upgrades add `+2.5%` Rare+ odds per level; higher Chapters add `+3%` / `+6%` odds boost (Common clamped `>= 25%`).
- **Mythic Pity:** Guaranteed Mythic or Legendary on the **10th** consecutive pull without one; resets to `0` on any Mythic/Legendary pull.

---

## 6. Fusion Recipes (5)

| Recipe | Ingredients | Result | Cost |
| --- | --- | --- | ---: |
| Oath of Light | Militia + Cleric | **Paladin** (Mythic) | `140g` |
| Thunderfletch | Archer + Pyromancer | **Storm Bow** (Mythic) | `140g` |
| Winterwatch | Pike Guard + Woodsman | **Frost Mage** (Mythic) | `140g` |
| Solar Coronation | Paladin + Pyromancer | **Sun Knight** (Legendary) | `320g` |
| Tempest Hatchling | Storm Bow + Frost Mage | **Dragon Tamer** (Legendary) | `320g` |

Lowest-rank matching copies are consumed first, and any equipped artifact transfers onto the newly forged hero.

---

## 7. Enemy Roster (6)

| ID | Name | HP | DMG | SPD | Armor | Bounty | Special Trait | FX / SFX |
| --- | --- | ---: | ---: | ---: | ---: | ---: | --- | --- |
| `goblin_moss` | Moss Goblin | 104 | 12 | 36 | `0%` | `4g` | Cheeky melee swarm | `blunt_hit` / `goblin_hit` |
| `goblin_ember` | Goblin Bomber | 84 | 18 | 34 | `0%` | `6g` | Ranged firecracker (`145px`, `38px` splash) | `small_explosion` / `fire` |
| `goblin_ash` | Ash Raider | 155 | 17 | 30 | `30%` | `7g` | Cast-iron pot armor (magic/armor-pierce bypass!) | `blunt_hit` / `goblin_hit` |
| `slime_green` | Meadow Slime | 132 | 11 | 28 | `0%` | `5g` | Slime (`+45%` dmg vs Pickle-Slayer Pin) | `acid_splash` / `slime` |
| `boss_warchief` | Goblin War Chief | 720 | 34 | 24 | `20%` | `30g` | Tall Boss; AoE log slam (`74px`) + shake | `ground_slam` / `quake` / `boss_slam` |
| `boss_kingslime` | King Slime | 880 | 28 | 22 | `5%` | `40g` | Tall Boss; **splits into 2 slimes at `50%` HP** | `acid_splash` / `quake` / `slime` |

---

## 8. Town Buildings (5)

All positioned inside the central courtyard (`[505..935, 300..620]`), max level `5`:

1. **Town Keep** (`720, 452`) — Base `90g`, `×1.55` growth — `+120 Keep HP & +50 Gate HP / lv`.
2. **Summon Portal** (`605, 392`) — Base `80g`, `×1.55` growth — `+2.5% Rare+ odds / lv`.
3. **Grain Mill** (`835, 392`) — Base `75g`, `×1.50` growth — `+18% Dawn Gold & +0.7 Supply/s / lv`.
4. **Barracks** (`605, 528`) — Base `85g`, `×1.55` growth — `+14 Max Supply & -0.8s recovery / lv`.
5. **Blacksmith Forge** (`835, 528`) — Base `95g`, `×1.60` growth — `+8% Hero ATK & +8% HP / lv`.

---

## 9. Artifacts (5)

One equipped artifact per hero; equipping swaps cleanly from any previous wearer.

| ID | Name | Rarity | Effect | Obtained |
| --- | --- | --- | --- | --- |
| `sunblade` | Sunblade Charm | Rare | `+18%` ATK damage | Starter |
| `feather` | Hawk Feather | Common | `+16%` Attack Speed | Quest: *Portal Regular* |
| `vitality` | Oakheart Amulet | Rare | `+25%` Max HP | Quest: *Village Planner* |
| `slimebane` | Pickle-Slayer Pin | Mythic | `+45%` Damage vs Slimes | Quest: *Goblin Sweeper* |
| `swift` | Wind Boots | Mythic | `+22%` Move Speed & `-30%` wounded recovery | Quest: *Crown Cracker* |

---

## 10. Chapters (3)

| Chapter | Name | Day / Night Mood | Unlock Requirement | Gold Mult | HP Mult | Odds Boost |
| --- | --- | --- | --- | ---: | ---: | ---: |
| 1 | **Emerald March** | Sunny meadows → cool starry blue | Unlocked | `1.00×` | `1.00×` | `+0%` |
| 2 | **Mossfen Bridge** | Misty river valley → deep pine dusk | Ch.1 Night `4` + `240g` | `1.35×` | `1.35×` | `+3%` |
| 3 | **Ashen Frontier** | Autumn ridges → warm ember dusk | Ch.2 Night `7` + `520g` | `1.75×` | `1.75×` | `+6%` |

Each chapter saves its own independent `night` counter (`chapterNights`) and `bestNightByChapter`.

---

## 11. Town Quests (10)

| ID | Title | Goal | Reward |
| --- | --- | --- | --- |
| `q_first_night` | Hold the Dawn | Survive `1` Night | `75g`, `5` Gems |
| `q_summon_3` | Portal Regular | Summon `3` heroes | `80g`, `5` Gems, **Hawk Feather** |
| `q_dispatch_10` | Gate Captain | Dispatch heroes `10` times | `65g`, `4` Gems |
| `q_rally_3` | Toot the Horn | Sound Rally Horn `3` times | `70g`, `5` Gems |
| `q_upgrade_2` | Village Planner | Upgrade buildings `2` times | `90g`, `5` Gems, **Oakheart Amulet** |
| `q_merge_1` | Double Trouble | Merge duplicate heroes `1` time | `100g`, `8` Gems |
| `q_slay_40` | Goblin Sweeper | Defeat `40` enemies | `110g`, `8` Gems, **Pickle-Slayer Pin** |
| `q_fuse_1` | Master Recipe | Craft `1` Fusion Recipe | `150g`, `10` Gems |
| `q_boss_1` | Crown Cracker | Defeat `1` Boss | `160g`, `12` Gems, **Wind Boots** |
| `q_night_5` | Five-Night Mayor | Survive `5` Nights | `240g`, `20` Gems |

---

## 12. Difficulty Curve & Onboarding

- **Town Stages (gate onboarding):** the town grows gate by gate; waves only
  attack unlocked gates (locked-gate groups remap, counts preserved).
  - **Stage 1 · Hamlet** (start): `W` only, buildings to Lv 2.
  - **Stage 2 · Village** (survive Night 1 + `120g`): + `E`, buildings to Lv 3, houses/plot appear.
  - **Stage 3 · Town** (survive Night 3 + `320g`): + `N`, buildings to Lv 4, market houses + fence ring.
  - **Stage 4 · Gatehold** (survive Night 5 + `650g`): + `S` (all 4 gates), buildings to Lv 5.
  - Existing saves derive their minimum stage from best night survived, so no
    already-played gate is ever lost (save v3, `townStage`).
  - **Night 1 pacing:** enemies start `240px` down the West road
    (`spawnAdvance`, tapering Nights 2–3, 0 from Night 4): first damage ~2.0s,
    first kill ~3.2s, dawn ~12.8s with starters dispatched immediately.
- **Camera:** drag to pan, pinch/scroll to zoom (clamped to the expanded map),
  ⌂ recenter button; selecting a gate at night pans toward it. Taps still work
  (drag threshold). Map surroundings (roads/fields/forest) extend well past the
  town; combat geometry is unchanged.
- **Summoning:** full-screen first-person portal scene — hero emerges toward
  the camera with rarity glow, stats, odds + pity, ×1/×5 costs.
- **Validated Economy Curve (Waves 1–9 via `td_curve_check.py --strict`):**
  - Reference: `start_gold = 240` (3 starters + 1 summon), reference hero `60g / 28 DPS`, `efficiency = 0.60`, mean `kill_zone = 360px`.
  - Result: **`0 error(s), 0 warning(s); mean pressure early 0.74, late 0.82`**.
  - Wave 5 introduces **Goblin War Chief**; Wave 9 crowns **King Slime**.
  - **Night 10+:** Endless generator scales HP (`×1.18`/night), density, bounties, and alternates War Chief / King Slime bosses.

---

## 13. Accessibility & Settings

Stored in `save.settings` (save `version: 3`, migrated seamlessly from v1/v2 / `game2_save_v1`):
- `music`: toggle procedural medieval lute (Day) / war-drum & brass (Night) loop.
- `sfx`: toggle ZzFX procedural combat & UI effects.
- `muted`: master audio mute.
- `reduceShake`: disables trauma camera shake during hits/boss slams/rally.
- `reduceFlash`: suppresses hit-flash overlays & intense screen flickers.
- Landscape layout with large touch-friendly buttons, crisp contrast, non-neon storybook palette, and clear icon+text feedback (never color-only signaling).

---

## 14. Art & Audio Pipeline

- **Unit Sprites (`src/assets/sprites/units/`):** Generated from a single locked `style_anchor.png`, stripped via border BFS flood-fill (preserving white eyes/robes), sliced into 12-frame horizontal strips (`64×64` normal = `768×64`, `96×96` tall = `1152×96`) with `idle`, `walk`, `attack`, `death` animations + matching `64×64` portraits.
- **World Structures (`src/assets/sprites/world/`):** 5 courtyard buildings + `gatehouse.png` (`128×128` transparent PNGs).
- **VFX (`src/assets/sprites/fx/`):** 27 `pixelfx` signature effects repacked via `sharp` to `<= 128px` frames with `manifest.js` metadata (`FX_MANIFEST`).
- **Audio (`src/game/audio.js`):** Zero external MP3 downloads — 25 throttled ZzFX SFX + WebAudio procedural Day/Night music loops, safely no-oping when `AudioContext` is unavailable.
- **Pure Simulation Boundary:** `src/game/` (`config.js`, `save.js`, `meta.js`, `simulation.js`, `eventBus.js`, `audio.js`) contains zero React or Phaser imports; React reads throttled snapshots through `eventBus`.

## Finished first prototype (2026-12-28)
Pre-overhaul UI/design restored (original animated pixel units, world
buildings, portraits); vector/Clash/HD-pixel passes scratched. New
mechanics kept: living town, happiness/population/income, random raid
horn + setup, pre-assigned gate defense + capacity, auto-battle,
gathering, resources, stages, unique heroes, difficulty, save v7.
Art via agent-sprite-forge: host_image sheets for civilians/props/
terrain extracted with extract_prop_pack/extract_terrain_tiles
(manifests in docs/forge/); heroes/enemies use original animated
sheets (idle/walk/attack/death). No video route for new clips
(forge_doctor: video none).
Controls: pause, 1x/2x, Rally, per-hero abilities, focus-fire tap,
worker priority, setup +10s once, tap-any-number explanations, FTUE coach.
