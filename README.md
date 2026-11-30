# Humans vs Aliens

**NO TERRA** — a landscape slot battler for Android & web.

Spin the Rift to summon human fighters (Teenager & Drunkard up to NO TERRA — The Last Human), Absorb-merge them to evolve, and hold 3 sectors × 10 waves against 25 alien types and 3 bosses: Broodlord, Hive Tyrant, Overmind Avatar.

> This is the **proper repo build** — Vite + React + Capacitor. Not a single-HTML artifact. The earlier TERRA SPIN prototypes were design exploration; this repo is the production foundation, reusing the proven Idle Slapper (These Hands) stack.

## Tech stack

| Layer | Choice | Why |
|---|---|---|
| App | Vite 8 + React 19 | Same stack as Idle Slapper — fast HMR, small bundles, known-good |
| Android | Capacitor 8 | Wraps the web build into a real APK/AAB (`com.humansvsaliens.game`) |
| Rendering | React UI + Canvas-ready battlefield | UI in React (hub/shop/slot), battle layer ready for Canvas sprites |
| State / Save | localStorage (`src/game/save.js`) | Firebase cloud save plugs into the same shape later, like Idle Slapper |
| Audio | WebAudio synth (planned) | No audio assets needed, tiny APK |
| Deploy (web) | Vercel | GitHub-connected — push to `main` auto-deploys |
| Deploy (Android) | Play Console via AAB | `npm run build:bundle` |

## Run it

```bash
npm install
npm run dev        # web dev server
npm run build      # production web build -> dist/
npm run preview    # check the production build
```

## Android

```bash
npm run cap:add:android   # first time only — creates android/
npm run cap:sync          # build web + sync into android/
npm run cap:open          # open in Android Studio
npm run build:apk         # debug APK
npm run build:bundle      # release AAB for Play Console
```

Requires JDK 17+ and Android Studio / SDK on your PC (same as These Hands).

## Project structure

```
src/
  game/       config.js (rosters, rarities, sectors, balance) • engine.js (Rift Spin logic) • save.js
  screens/    TitleScreen • HubScreen • BattleScreen
  components/ shared UI (added as game grows)
  services/   nativeBridge.js (Capacitor: status bar, splash, back button)
  assets/     sprites/ + audio/ (generated sprite sheets land here)
docs/         GAME_DESIGN.md • TECH_STACK.md • AGENTS_AND_SKILLS.md
```

## Game design in one page

See [docs/GAME_DESIGN.md](docs/GAME_DESIGN.md). Core loop:

1. **Rift Spin** — 3×3 grid, 8 paylines. A trait line summons that fighter class with a separately rolled rarity (Common 68% → Unique 0.3%).
2. **Rift-Touched** — 2× same trait + Alien Eye = hybrid at +30% stats. Eyes also build **Contamination** → at 100%, a forced **Invasion Spin** defects an alien to your side.
3. **Signal Hold / Boost** — lock a column (+25g) or free-nudge one column per wave.
4. **Absorb** — merge two same fighters: +1 level, +35% stats, evolution choice at Lv3 / Lv5.
5. **Jackpot** — all 9 cells one trait = guaranteed Unique.

## Status

v0.1.0 — **setup build**: repo, stack, Capacitor + Vercel config, full roster/config, working Title → Hub → Battle flow with a playable Rift Spin summon loop and persistent save. Sprites, full battle simulation, and meta systems land in the next milestones.
