# Graveyard Defense

Orc Problem-style skeleton horde defense, built overnight 2026-12-30.
Landscape, phone-first. Live: https://game2-eta-self.vercel.app

## Play
- **Build phase:** drag to scroll the 1920x1080 tunnel map (minimap bottom-left),
  pick a weapon from the hotbar, tap any **wall or hex island** to place it —
  placement on the skeleton path is rejected. Turrets sweep an arc; rotate aim
  with Q/E or the turret panel. Tap a turret to upgrade/sell. Then START WAVE.
- **Battle:** hundreds of skeletons stream through curves and branches to the
  exit. Leaks damage HEALTH. Kills pay coins and leave corpse piles. Use
  abilities (missile, meteor, freeze, holy nova) during the wave. Speed 1x/2x/3x.
- **Campaign:** 5 graveyard maps, each with a unique mechanic (burrow pits,
  floodgate, haunted bell, moonlight zones, collapsing bridge + golden
  skeletons), 10 waves each, stars for health kept. **Endless** on any map.
- **Meta:** bones earned win or lose buy permanent upgrades and weapon unlocks
  in the Bone Shop. Progress saves in localStorage.

## Tech
Phaser 4 + Vite. DOM overlay menus/HUD. Procedural canvas textures and
Pixelfx sprite-sheet VFX (MIT, patch-gg/pixelfx — see credits). WebAudio
synth SFX + generative music, no audio files.

## Develop
- `npm run dev` / `npm run build` / `npm run lint`
- Module contracts: `CONTRACT.md`. Design references: `docs/research.md`.
- Four Gates (previous game) is preserved on branch `four-gates-archive`.

## Credits
- Pixelfx VFX library by patch-gg (MIT) — effects exported as sprite sheets.
- Inspired by "Sir, We Have an Orc Problem" (original art/code here).
