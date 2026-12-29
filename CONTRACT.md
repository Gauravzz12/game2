# Graveyard Defense — module contracts (overnight build)

Phaser 4 + Vite, landscape 960x540 logical, world 1920x1080 per map.
Flat muted earthy art. NO neon, NO gradients (CSS or canvas), no emojis as art.
DOM overlay UI over Phaser canvas. All placement before wave; abilities during wave.

## Files & owners
- `src/data/gameData.js` — design/data child
- `src/art/textures.js` — art child
- `src/audio/sfx.js` — audio child
- `src/ui/menus.js`, `src/ui/style.css` — menus/UX child
- `src/main.js`, `src/game/engine.js`, `src/game/save.js` — coordinator
- `docs/research.md` — design/data child (internet references, cited)

## Data API (`src/data/gameData.js`)
```js
export const MAPS = [{ id, name, desc, waves, startCoins, health, unlockAfter /*map id|null*/,
  palette: { wall, wallDark, path, pathEdge, pathLight, accent, decor },
  routes: [ [[x,y],...], ... ],   // each full spawn->exit polyline, world 1920x1080
  islands: [[x,y,r], ...] }]
export const WEAPONS = [{ id, name, kind, cost, range, damage, rate /*shots/sec*/, arc /*deg*/,
  sweep /*deg/sec*/, projSpeed, aoe, slow /*0..1*/, slowDur, dot, dotDur, chain, pierce,
  unlock /*{map:'id'} or {meta:'id'} or null*/, color, desc }]
  // kind: 'stream'|'shell'|'zap'|'cone'|'frost'|'mortar'|'beam'|'nova'
export const ENEMIES = [{ id, name, hp, speed, reward, damage, scale, fromWave,
  behavior: 'normal'|'runner'|'armored'|'brute'|'shield'|'bomber'|'necro'|'ghost'|'boss',
  armor /*flat dmg reduction*/, desc }]
export const ABILITIES = [{ id, name, kind, cooldown, radius, damage, desc }]
  // kind: 'missile'|'nova'|'freeze'|'meteor'
export const META_UPGRADES = [{ id, name, max, baseCost, growth, desc, perLevel }]
  // effect keys used by engine: startCoins, health, damagePct, ratePct, rangePct,
  // coinPct, abilityCdPct, sellPct, interestPct, unlockWeapon:<id>
export function wavePlan(map, wave, endless) // -> { total, interval, mix: [{enemy, weight}], hpMul, speedMul, boss }
export function turretStats(weapon, level) // level 1..5 -> scaled {damage, range, rate, aoe,...}
export function upgradeCost(weapon, level) // cost to go level -> level+1
```

## Art API (`src/art/textures.js`)
```js
export function createTextures(scene, data) // all sprite textures, idempotent
export function drawMapTexture(scene, map)  // creates `map_<id>` (1920x1080) + `minimap_<id>` (192x108)
```
Texture keys: `enemy_<id>` spritesheet 4 walk frames (frame names 0..3, frame size ~36x44 scaled by enemy.scale in engine),
`turret_<id>` (~56x56, pointing right), `proj_stream|shell|frost|mortar`, `corpse`, `explosion`, `zap`, `flame`,
`frostNova`, `ghostRing`. Dark outlines + drop shadows baked in; skeletons must read on dirt (dark tunics).

## Audio API (`src/audio/sfx.js`)
```js
export class SoundBank {
  resume(); setVolumes(music, sfx); play(name, opts={}); startMusic(mode); stopMusic();
}
```
Names: click, place, invalid, sell, upgrade, shoot, cannon, zap, flame, frost, laser, explosion,
death, leak, horn, waveClear, victory, defeat, ability, coin, boss, freeze, meteor.
Throttle repeated names internally. Music: generative loop, mode 'menu'|'battle'|'boss'.

## UI API (`src/ui/menus.js`)
```js
export class UI {
  constructor(rootEl, cb) // cb: onPlay,onMap(mapId,mode),onMetaBuy(id),onSettings(s),onHowTo,
    // onSelectWeapon(id),onStartWave,onAbility(id),onSpeed(n),onPause,onResume,onRestart,
    // onQuit,onUpgradeTurret,onSellTurret,onRotateAim(dir),onClosePanel,onMetaOpen,onBack
  showTitle(save); showMapSelect(save, maps); showMeta(save, metaUpgrades); showSettings(settings);
  showHowTo(); hideScreens();
  showHUD(); updateHUD({coins,health,maxHealth,wave,wavesTotal,remaining,kills,state,mode,speed,metaEarned});
  showHotbar(weapons, selectedId, coins, unlockedIds); updateHotbar(coins, selectedId);
  showAbilities(abilities, cooldowns /*{id:0..1 ready fraction}*/, armedId);
  showTurretPanel(turret /*{name,level,damage,range,rate,upgradeCost,sellValue,maxed}*/);
  hideTurretPanel(); showPause(); hidePause();
  showReport(report /*{victory,waves,kills,coinsEarned,metaEarned,stars,mapName,mode}*/);
  toast(msg); setHint(msg);
}
```
Save shape: `{ meta, metaLevels:{}, unlockedMaps:[], stars:{}, bestWave:{}, settings:{music,sfx,quality}, weaponsUnlocked:[] }`
UI must be phone-landscape friendly (844x390), big tap targets, readable numbers, flat colors, no gradients.
