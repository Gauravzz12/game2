// Pixelfx (MIT, patch-gg/pixelfx) sprite sheets, recolored to muted earthy
// palettes, trimmed + repacked for Graveyard Defense. No gallery/fonts assets used.
//
// Engine usage:
//   import { FX_SHEETS } from './art/fxManifest.js';
//   for (const fx of FX_SHEETS) scene.load.atlas(fx.key, fx.png, fx.json);
//   // after load, once:
//   for (const fx of FX_SHEETS) scene.anims.create({
//     key: fx.key, frameRate: fx.fps, repeat: fx.loop ? -1 : 0,
//     frames: scene.anims.generateFrameNames(fx.key),
//   });
//   const s = scene.add.sprite(x, y, fx.key).setOrigin(fx.origin.x, fx.origin.y);
//   s.play(fx.key); // destroy on 'animationcomplete' for one-shots
// origin = the effect's ground/target pivot inside each frame.

import explosionPng from './fx/fx_explosion.png';
import explosionJson from './fx/fx_explosion.json';
import frost_novaPng from './fx/fx_frost_nova.png';
import frost_novaJson from './fx/fx_frost_nova.json';
import zapPng from './fx/fx_zap.png';
import zapJson from './fx/fx_zap.json';
import flamePng from './fx/fx_flame.png';
import flameJson from './fx/fx_flame.json';
import holyPng from './fx/fx_holy.png';
import holyJson from './fx/fx_holy.json';
import acidPng from './fx/fx_acid.png';
import acidJson from './fx/fx_acid.json';
import beamPng from './fx/fx_beam.png';
import beamJson from './fx/fx_beam.json';
import meteorPng from './fx/fx_meteor.png';
import meteorJson from './fx/fx_meteor.json';
import spawnPng from './fx/fx_spawn.png';
import spawnJson from './fx/fx_spawn.json';
import deathPng from './fx/fx_death.png';
import deathJson from './fx/fx_death.json';
import coinPng from './fx/fx_coin.png';
import coinJson from './fx/fx_coin.json';
import missilePng from './fx/fx_missile.png';
import missileJson from './fx/fx_missile.json';
import frost_hitPng from './fx/fx_frost_hit.png';
import frost_hitJson from './fx/fx_frost_hit.json';
import impactPng from './fx/fx_impact.png';
import impactJson from './fx/fx_impact.json';

export const FX_SHEETS = [
  { key: 'fx_explosion', png: explosionPng, json: explosionJson, fps: 16, loop: false, frames: 30, frameWidth: 160, frameHeight: 128, origin: { x: 0.5, y: 0.82 } }, // shell/mortar impact, bomber death
  { key: 'fx_frost_nova', png: frost_novaPng, json: frost_novaJson, fps: 13, loop: false, frames: 28, frameWidth: 160, frameHeight: 106, origin: { x: 0.5, y: 0.783 } }, // frost turret nova / freeze ability
  { key: 'fx_zap', png: zapPng, json: zapJson, fps: 20, loop: false, frames: 19, frameWidth: 144, frameHeight: 112, origin: { x: 0.528, y: 0.5 } }, // tesla chain-lightning hit
  { key: 'fx_flame', png: flamePng, json: flameJson, fps: 15, loop: true, frames: 24, frameWidth: 160, frameHeight: 90, origin: { x: 0.163, y: 0.578 } }, // flamethrower cone (loop, origin at nozzle)
  { key: 'fx_holy', png: holyPng, json: holyJson, fps: 13, loop: false, frames: 28, frameWidth: 160, frameHeight: 126, origin: { x: 0.5, y: 0.841 } }, // holy bell smite
  { key: 'fx_acid', png: acidPng, json: acidJson, fps: 13, loop: false, frames: 26, frameWidth: 160, frameHeight: 100, origin: { x: 0.5, y: 0.86 } }, // acid splash / poison puddle burst
  { key: 'fx_beam', png: beamPng, json: beamJson, fps: 20, loop: true, frames: 24, frameWidth: 160, frameHeight: 60, origin: { x: 0.1, y: 0.833 } }, // laser beam (loop, origin at lens, points right)
  { key: 'fx_meteor', png: meteorPng, json: meteorJson, fps: 12, loop: false, frames: 32, frameWidth: 160, frameHeight: 136, origin: { x: 0.55, y: 0.897 } }, // meteor ability
  { key: 'fx_spawn', png: spawnPng, json: spawnJson, fps: 12, loop: false, frames: 30, frameWidth: 160, frameHeight: 114, origin: { x: 0.5, y: 0.816 } }, // spawn portal / necro raise
  { key: 'fx_death', png: deathPng, json: deathJson, fps: 16, loop: false, frames: 26, frameWidth: 112, frameHeight: 92, origin: { x: 0.5, y: 0.87 } }, // skeleton death poof
  { key: 'fx_coin', png: coinPng, json: coinJson, fps: 12, loop: false, frames: 26, frameWidth: 160, frameHeight: 88, origin: { x: 0.5, y: 0.886 } }, // coin drop pickup
  { key: 'fx_missile', png: missilePng, json: missileJson, fps: 12, loop: false, frames: 32, frameWidth: 160, frameHeight: 90, origin: { x: 0.644, y: 0.856 } }, // missile ability (flies in, dives on pivot)
  { key: 'fx_frost_hit', png: frost_hitPng, json: frost_hitJson, fps: 12, loop: false, frames: 26, frameWidth: 140, frameHeight: 120, origin: { x: 0.5, y: 0.883 } }, // frost projectile hit
  { key: 'fx_impact', png: impactPng, json: impactJson, fps: 20, loop: false, frames: 19, frameWidth: 160, frameHeight: 100, origin: { x: 0.388, y: 0.78 } }, // sniper/shredder crit impact
];
