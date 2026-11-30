# Game Design — Humans vs Aliens (NO TERRA)

## Fantasy
Earth is losing. The Rift is humanity's last weapon: a slot-machine portal that pulls *whoever is willing to fight* — from drunkards to legends — into the war. Every spin is a gamble on who shows up.

## Orientation & platform
- **Landscape-first**, Android-first. Phone is the judge; web/Vercel is the test bench.
- Session: one wave ≈ 2–4 minutes. 4 spins per wave, field cap 6.

## Core loop
Hub (Stages / Squad / Upgrades / Quests / Shop / Config) → pick sector → Rift Spin to build squad → auto-battle vs alien wave → rewards → Absorb/upgrade → next wave. Boss every wave 10, elite at wave 5.

## Systems (from the TERRA SPIN design, carried over in full)
- **Rift Spin**: 3×3, 8 paylines, symbols = 5 traits (Brawler/Gunner/Tank/Support/Runner) + Alien Eye + Wild. Trait line summons; rarity rolled separately per summon.
- **Rarity ladder**: Common 68% ×1.0 → Uncommon 18% ×1.35 → Rare 8.5% ×1.8 → Epic 3.5% ×2.5 → Legendary 1.7% ×3.6 → Unique 0.3% ×5.2.
- **Rift-Touched**: 2× trait + Eye on a line = hybrid, +30% stats, visual rift effect.
- **Contamination / Invasion Spin**: each Eye adds contamination; at 100% the next spin is forced — an alien defects to your squad.
- **Signal Hold** (lock column, +25g) and **Signal Boost** (free single-column reroll, 1/wave).
- **Absorb merge**: same fighter + same fighter → +1 Lv, +35% stats, keeps a passive imprint. Evolution choice at Lv3 and Lv5.
- **Jackpot**: all-9 same trait → guaranteed Unique (NO TERRA, Rift Child, or The Bartender Who Never Misses).

## Rosters
- **35 humans** in `src/game/config.js` — Common: Teenager, Drunkard, Grandma, Delivery Guy, Security Guard, Plumber, Farmer, Street Punk → Unique tier above.
- **25 aliens** — Grey Scout … Titanling, plus Alien Eye, Rift Defector, and bosses Broodlord (S1), Hive Tyrant (S2), Overmind Avatar (S3).
- **3 sectors × 10 waves.**

## Art direction
- Semi-pixelated sprite sheets, complete sets per unit: **walk / attack / hit / death** — never a single static pose dragged around (standing lesson from TERRA SPIN v2 rejection).
- Generate on solid white, strip to transparent, self-review every sprite before it ships. One unit at a time.
- Landscape side-view battlefield, fighters left → aliens right.

## Progression (slow, Idle Slapper-style)
Player level, gold/gems, per-fighter levels via Absorb, hub upgrades, daily quests. No spamming fighters — deployment costs and the field cap make each summon matter.
