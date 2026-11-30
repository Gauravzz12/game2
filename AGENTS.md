# AGENTS.md — Humans vs Aliens

How to work in this repo. Read `docs/GAME_DESIGN.md` and `docs/TECH_STACK.md` first.

## Commands
- Dev: `npm run dev` • Build: `npm run build` • Android sync: `npm run cap:sync`
- Lint: `npm run lint`

## Rules
- All balance/rosters live in `src/game/config.js`. Components never hardcode stats.
- Game logic (`src/game/engine.js`) stays pure and React-free so it can be unit-tested.
- Native/Capacitor calls go through `src/services/nativeBridge.js` only.
- Save shape changes must bump `version` in `src/game/save.js` and migrate old saves.
- Before calling work done: `npm run build` clean + click Title → Hub → Battle on the served build.
- Visuals (UI, sprites, logo): options first, user picks. Sprites: white background → strip → self-review, one unit at a time, full walk/attack/death sets.
- Nothing is pushed/deployed without the user's review; he merges PRs himself.
