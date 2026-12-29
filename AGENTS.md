# AGENTS.md — Graveyard Defense (game2)

Orc Problem-style skeleton horde defense. Phaser 4 + Vite, landscape phone-first.
Four Gates (previous game) lives on branch `four-gates-archive`.

## Commands
- Dev: `npm run dev` • Build: `npm run build` • Lint: `npm run lint`
- QA: `node scripts/verify.mjs` (headless Chromium play-through + screenshots)

## Architecture (see CONTRACT.md)
- `src/data/gameData.js` — maps/weapons/enemies/abilities/meta/balance. No stats hardcoded elsewhere.
- `src/art/textures.js` — procedural canvas textures + map rendering; `src/art/fx/` Pixelfx sheets.
- `src/audio/sfx.js` — WebAudio synth SFX + generative music.
- `src/ui/menus.js` + `style.css` — DOM overlay menus/HUD.
- `src/game/engine.js` — Phaser scene, state machine, placement, combat, mechanics.
- `src/game/save.js` — localStorage save; bump version + migrate on shape change.

## Rules
- Flat muted earthy art. NO neon, NO gradients, no emojis as game art.
- Placement only in build phase; abilities during wave. Turrets sweep arcs, no lock-on (except zap/frost/nova kinds).
- Before calling work done: `npm run build` clean + headless play-through title → map → build → battle with zero page errors + screenshots.
- Pushes to main auto-deploy production (Vercel). Verify live URL actually flipped after pushing.
