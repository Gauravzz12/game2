# Four Gates!

> **"A living town. Four gates. When the horn sounds, heroes rush out!"**

A living-town / gate-defense game with smooth Clash-Royale-style vector
graphics. Civilians live, work and play in your town; you pre-assign heroes
to guard each gate (capacity upgradeable). Raids strike at random — the horn
sounds, civilians rush indoors, heroes rush out and fight on their own.
Afterwards workers gather wood, food and stone. Keep townsfolk fed and
happy or they leave; a happy town pays passive gold and grows.

Live web build: https://game2-eta-self.vercel.app

## How it plays

- **Town Stages 1→4:** start defending the **West Gate** only. Survive nights
  and spend gold to grow: Village (+East Gate, 120g), Town (+North Gate, 320g),
  Gatehold (+South Gate, 650g). Each stage raises the building level cap and
  visibly expands the town.
- **Peace:** watch the raid-risk meter, assign gate guards, summon unique
  heroes (duplicates = rank-up shards), upgrade town/buildings, claim quests.
- **Raid:** 20s setup countdown, then auto-battle — your only verb is Rally.
  Defeat loots resources and costs happiness/population.
- **Camera:** drag to pan the map, pinch/scroll to zoom, ⌂ button recenters.
  Selecting a gate at night pans the camera toward it.
- 11 heroes with unique mechanics, 6 enemy types incl. 2 bosses, 5 fusion
  recipes, 5 artifacts, 10 quests, 3 chapters, endless nights after Night 9.

Full design/balance doc: [`docs/GAME_DESIGN.md`](docs/GAME_DESIGN.md).

## Tech stack

| Layer | Choice |
|---|---|
| App | Vite 8 + React 19 |
| Game scene | Phaser 4 (canvas) + pure JS simulation in `src/game/` |
| Android | Capacitor 8 (`com.game2.game` — package id TBD before Play launch) |
| State / Save | localStorage, versioned + migrated (`src/game/save.js`, v3) |
| Deploy (web) | Vercel (`vercel.json`, GitHub-connected; pushes to `main` auto-deploy) |
| Audio | Procedural WebAudio/ZzFX — zero audio downloads |

## Run it

```bash
npm install
npm run dev        # web dev server
npm test           # vitest unit tests (sim/meta/save)
npm run lint       # oxlint
npm run build      # production build -> dist/
npm run cap:sync   # build + sync into android/
npm run build:apk  # debug APK (needs JDK 17+ / Android SDK)
npm run build:bundle  # release AAB for Play Console
```

## Structure

```
src/
  game/       config.js (ALL balance/data) • simulation.js (pure night combat)
              meta.js (portal/merge/fusion/buildings/stages/quests)
              save.js (versioned save) • audio.js • eventBus.js
  phaser/     TownBattleScene (rendering, camera pan/zoom) • BootScene
  screens/    TitleScreen • HubScreen
  components/ Day/Night HUD, summon screen, squad/town/chapters/quests modals
  services/   nativeBridge.js (Capacitor)
  assets/     sprites/ (units, portraits, world, fx)
docs/         GAME_DESIGN.md • TECH_STACK.md
e2e/          Playwright smoke tests
```

## Status

v1.0.0 — complete playable game (web live on Vercel). Android shell ready via
Capacitor; Play launch still needs a final package id, store listing, and
monetisation decision (no ads/IAP yet).
