# Horde Defense (Phase 1)

Orc-Problem-style top-down fantasy horde tower defense. Huge orc waves
(125 on wave 1, scaling past 500) flood toward your castle gate — maze them
with barricades, kill them with towers, unlock new weapons as you survive.

- **Towers:** Archer, Cannon, Frost, Ballista (W3), Oil Slick (W4),
  Lightning (W5), Fire Mage (W6), Catapult (W7), Gold Mine (W8) + Barricades.
  Every tower upgrades to ★4; sell for 70% of invested.
- **Placement UX:** ghost preview, green/red footprint, range circle,
  dashed path-reroute preview, explicit ✓ Place confirm.
- **Landscapes** rotate every 5 waves (Meadows → Desert → Frozen → Swamp),
  structures fully refunded to rebuild.
- **Enemies:** goblin, grunt, bomber (chain explosion), shield orc (armor),
  orc archer, shaman (heal aura), warg rider, ogre, orc chief boss every 5.
- Phone portrait first, canvas 2D, 60fps target, synth SFX, pixelfx (MIT).

## Run
`npm run dev` · build `npm run build` (Vite → dist/)

Balance lives in `src/config.js`. Design specs: `docs/horde-defense/`.
This branch replaces Four Gates; `main` still has Four Gates untouched.
