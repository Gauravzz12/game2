// Horde Defense — procedural canvas art.
// Flat muted earthy palette, thick #140f0a ink outlines, baked drop shadows.
// NO canvas color sweeps, NO neon, NO emoji art. All textures are generated once and cached by Phaser.
//
//   createTextures(scene, data)                data = { WEAPONS, ENEMIES, ABILITIES } (all optional)
//   getWeaponIconDataUrl(idOrWeapon, k, col)   64x64 crisp flat-shaded PNG data URL (or null headless)
//   drawMapTexture(scene, map, opts)           creates `map_<id>` (1920x1080) + `minimap_<id>` (192x108),
//                                              or with `{ portrait: true }`: `map_<id>_p` + `minimap_<id>_p`
//
// Enemy sheets: `enemy_<id>`, 4 walk frames of 36x44 (frame names 0..3).
// Turrets:      `turret_<id>`, 72x72. Directed kinds point RIGHT (+x); aura/spin sit upright (rot 0).
// Road traps:   `trap_pit_0..3`, `trap_whirlpool_0..3`, `trap_briar_0..3` (112x84).
// Effects:      proj_*, hydro_stream, quake_ring, heal_ring, corpse, explosion, zap, flame, frostNova,
//               beam, spawnRing, ghostRing, coin, muzzle, airstrike_glider, puff_white, vortex_ring,
//               muzzle_cone, torch_pool.

import {
  WORLD_L, WORLD_P, orientMap,
  CHANNEL_BASE_W, buildSplineRoute, distToSplineSamples, MAP_GOBLINS, envConfigFor,
} from '../data/gameData.js';

const OUTLINE = '#140f0a';
const BONE = '#f2ebd6';
const BONE_SHADE = '#c9bb98';
const BONE_BRIGHT = '#f6f0de';
const BONE_BRIGHT_SHADE = '#d4c9ab';
const ALLY_BONE = '#9ce6da';
const WOOD = '#7a5636';
const WOOD_DARK = '#54391f';
const WOOD_LIGHT = '#9a744a';
const STONE = '#8b8d82';
const STONE_DARK = '#5f6259';
const IRON = '#454a4e';
const IRON_DARK = '#2c3135';
const IRON_LIGHT = '#767e84';
const BRASS = '#b08a3e';
const BRASS_DARK = '#7c5d24';
const BRASS_LIGHT = '#d8b462';
const COPPER = '#a8643a';
const COPPER_LIGHT = '#cb8454';
const TEAL_DARK = '#204854';
const TEAL_MID = '#3c7a8a';
const TEAL_LIGHT = '#84bac4';
const EMERALD_LIGHT = '#94c06c';
const LAVA_DARK = '#8e2e1c';
const LAVA_MID = '#cc5826';
const LAVA_HOT = '#eba23a';
const LAVA_CORE = '#f6dc88';
const ICE_DARK = '#567c8c';
const ICE_MID = '#88b4c4';
const ICE_LIGHT = '#c2dce4';
const ICE_WHITE = '#eaf2f2';

// ---------------------------------------------------------------- utilities

function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function hashStr(s) {
  let h = 2166136261;
  const str = String(s == null ? 'graveyard' : s);
  for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}

function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Normalize a color given as '#rgb' | '#rrggbb' | 0xrrggbb | undefined. */
function col(c, fallback) {
  if (c == null) return fallback;
  if (typeof c === 'number' && Number.isFinite(c)) return '#' + (c & 0xffffff).toString(16).padStart(6, '0');
  if (typeof c === 'string') {
    const s = c.trim();
    if (/^#[0-9a-f]{3}$/i.test(s)) return '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    if (/^#[0-9a-f]{6}$/i.test(s)) return s.toLowerCase();
    if (/^[0-9a-f]{6}$/i.test(s)) return '#' + s.toLowerCase();
  }
  return fallback;
}

/** Lighten (amt>0) or darken (amt<0) a #rrggbb color by a flat amount. */
function shade(hex, amt) {
  const h = col(hex, '#888888');
  const n = parseInt(h.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + amt * 255)));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return '#' + ((r << 16) | (g << 8) | b).toString(16).padStart(6, '0');
}

function alpha(hex, a) {
  const h = col(hex, '#888888');
  const n = parseInt(h.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function circ(ctx, x, y, r, fill, stroke, lw) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); }
}

function ell(ctx, x, y, rx, ry, fill, stroke, lw, rot) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); }
}

function poly(ctx, pts, fill, stroke, lw) {
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.lineJoin = 'round'; ctx.stroke(); }
}

function line(ctx, x1, y1, x2, y2, color, lw) {
  ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2);
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.stroke();
}

function arcStroke(ctx, x, y, r, a0, a1, color, lw) {
  ctx.beginPath(); ctx.arc(x, y, r, a0, a1);
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.stroke();
}

function ellArc(ctx, x, y, rx, ry, a0, a1, color, lw, rot) {
  ctx.beginPath(); ctx.ellipse(x, y, rx, ry, rot || 0, a0, a1);
  ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.stroke();
}

/** A bone limb: dark outline pass, then bone pass, with a knob at the end. */

function rrect(ctx, x, y, w, h, r, fill, stroke, lw) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.stroke(); }
}

function shadow(ctx, x, y, rx, ry, a) {
  ell(ctx, x, y, rx, ry, `rgba(20,14,8,${a == null ? 0.32 : a})`);
}

function addCanvas(scene, key, canvas, replace) {
  if (!scene || !scene.textures) return null;
  if (scene.textures.exists(key)) {
    if (!replace) return scene.textures.get(key);
    scene.textures.remove(key);
  }
  const tex = scene.textures.addCanvas(key, canvas);
  if (tex && tex.refresh) tex.refresh();
  return tex;
}

function addSheet(scene, key, canvas, frameWidth, frameHeight) {
  if (!scene || !scene.textures) return null;
  if (scene.textures.exists(key)) return scene.textures.get(key);
  let tex = null;
  if (typeof scene.textures.addSpriteSheet === 'function') {
    tex = scene.textures.addSpriteSheet(key, canvas, { frameWidth, frameHeight });
  } else {
    tex = scene.textures.addCanvas(key, canvas);
  }
  if (tex && tex.refresh) tex.refresh();
  return tex;
}

function drawMiniSkull(ctx, x, y, r, rot, fillColor) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rot || 0);
  ell(ctx, 0, 0, r, r * 0.9, fillColor || BONE, OUTLINE, Math.max(1.2, r * 0.2));
  rrect(ctx, -r * 0.56, r * 0.35, r * 1.12, r * 0.56, r * 0.2, shade(fillColor || BONE, -0.1), OUTLINE, Math.max(1, r * 0.16));
  ell(ctx, -r * 0.36, 0, r * 0.24, r * 0.28, OUTLINE);
  ell(ctx, r * 0.36, 0, r * 0.24, r * 0.28, OUTLINE);
  ctx.restore();
}

function drawMiniBone(ctx, x, y, len, ang, fillColor) {
  const dx = Math.cos(ang) * len * 0.5, dy = Math.sin(ang) * len * 0.5;
  line(ctx, x - dx, y - dy, x + dx, y + dy, OUTLINE, 4.4);
  line(ctx, x - dx, y - dy, x + dx, y + dy, fillColor || BONE, 2.4);
  circ(ctx, x - dx, y - dy, 2, fillColor || BONE, OUTLINE, 1);
  circ(ctx, x + dx, y + dy, 2, fillColor || BONE, OUTLINE, 1);
}

// ------------------------------------------------------------------ enemies

const ENEMY_STYLE = {
  normal: { tunic: '#4c5864', accent: '#b85a3a', eye: '#f2c05c', bodyW: 9.4 },
  runner: { tunic: '#4c5864', accent: '#c94d36', eye: '#f2c456', bodyW: 8.4, lean: 2 },
  armored: { tunic: '#454f56', accent: '#aab4bc', eye: '#f2c05c', bodyW: 10.2 },
  brute: { tunic: '#4c3a2c', accent: '#a86538', eye: '#f06a3c', bodyW: 12.2, big: 1 },
  shield: { tunic: '#4d4234', accent: '#997850', eye: '#f2c05c', bodyW: 9.4 },
  bomber: { tunic: '#525636', accent: '#cc5036', eye: '#f4a246', bodyW: 9.4 },
  necro: { tunic: '#4d3c5e', accent: '#a48ec4', eye: '#d9c8f4', bodyW: 9.4 },
  ghost: { tunic: '#b7c7c2', accent: '#728d85', eye: '#22302d', bodyW: 9.4 },
  boss: { tunic: '#522d34', accent: '#e6be52', eye: '#f46e46', bodyW: 12.4, big: 1 },
  splitter: { tunic: '#4a3c36', accent: '#e06a30', eye: '#f4b242', bodyW: 11.4, big: 1 },
  healer: { tunic: '#446040', accent: '#98cc70', eye: '#c8f0a8', bodyW: 9.4 },
  flying: { tunic: '#385670', accent: '#78d4ff', eye: '#e8f7ff', bodyW: 8.8 },
  burrower: { tunic: '#5c4430', accent: '#c48f5a', eye: '#f0cc78', bodyW: 10.6 },
};

function behaviorOf(enemy) {
  const b = String((enemy && enemy.behavior) || '').toLowerCase();
  if (ENEMY_STYLE[b]) return b;
  const id = String((enemy && enemy.id) || '').toLowerCase();
  if (/boss|king|lord|giant|champion|leviathan|titan|pharaoh/.test(id)) return 'boss';
  if (/sky|fly|wing|bat|harpy/.test(id)) return 'flying';
  if (/burrow|mole|digger|tunnel/.test(id)) return 'burrower';
  if (/ghost|wraith|spirit|spect|phantom|shade|jelly/.test(id)) return 'ghost';
  if (/necro|mage|priest|cult|lich|warlock/.test(id)) return 'necro';
  if (/shaman|healer/.test(id)) return 'healer';
  if (/golem|splitter|carrier/.test(id)) return 'splitter';
  if (/bomb|barrel|keg|powder|explod/.test(id)) return 'bomber';
  if (/shield|guard|tower|warden/.test(id)) return 'shield';
  if (/brute|ogre|hulk|heavy|yeti/.test(id)) return 'brute';
  if (/armor|knight|plate|iron|steel|crab|walker/.test(id)) return 'armored';
  if (/run|fast|scout|swift|sprinter|hound|imp|skitter|raider|scarab/.test(id)) return 'runner';
  return 'normal';
}


// ---- 16 distinct biome enemy silhouette drawers (36x44 frame) ----


// GOBLIN family — one silhouette for every enemy (Goblin Mode horde look):
// oversized pointed ears + round head + tiny body blob, saturated flat color,
// dark outline. Reads at ~14px on phone; horde = solid colored river first.
function drawEnemyFrame(ctx, ox, behavior, frame, tint, id, opts) {
  // Readable goblin figure (Orc Problem / Goblin Mode style): distinct head,
  // pointed ears, body blob, expressive marching gait, and crisp dark ink outline
  // + top-rim highlight so shoulder-to-shoulder hordes pop against dark channels.
  const bob = [0, -1.9, 0, -1.9][frame];
  const sway = [-1.15, 0, 1.15, 0][frame];
  const lStride = [2.2, 0.2, -1.9, -0.2][frame];
  const rStride = [-1.9, -0.2, 2.2, 0.2][frame];
  const earDip = [0.6, -0.5, 0.6, -0.5][frame];
  const cx = ox + 18 + sway;
  const big = behavior === 'boss' ? 1.42 : behavior === 'brute' ? 1.24 : 1;
  const body = opts?.body || null;
  const bodyFill = body || '#f2eee2';
  const bodyShade = shade(bodyFill, -0.11);
  const bodyHi = shade(bodyFill, 0.14);
  const edge = '#10141c';
  ctx.save();
  // Ground contact shadow (crisp flat ellipse)
  ell(ctx, cx, 33.8, 5.8 * big, 2.1 * big, 'rgba(6,8,14,0.44)');
  // Marching feet with alternating stride
  ell(ctx, cx - 2.8 * big, 31.6 + lStride * 0.8, 2.1 * big, 1.6 * big, bodyShade, edge, 1.15);
  ell(ctx, cx + 2.8 * big, 31.6 + rStride * 0.8, 2.1 * big, 1.6 * big, bodyShade, edge, 1.15);
  // Swinging stub arms for clear walk gait
  ell(ctx, cx - 5.6 * big, 25.8 + bob - lStride * 0.45, 1.7 * big, 2.4 * big, bodyShade, edge, 1.0);
  ell(ctx, cx + 5.6 * big, 25.8 + bob - rStride * 0.45, 1.7 * big, 2.4 * big, bodyShade, edge, 1.0);
  // Pointed ears
  poly(ctx, [[cx - 4.2 * big, 18.2 + bob], [cx - 9.8 * big, 13.0 + bob + earDip], [cx - 3.0 * big, 21.8 + bob]], bodyFill, edge, 1.25);
  poly(ctx, [[cx + 4.2 * big, 18.2 + bob], [cx + 9.8 * big, 13.0 + bob + earDip], [cx + 3.0 * big, 21.8 + bob]], bodyFill, edge, 1.25);
  // Body + lower shade crescent + Head with crisp ink outline & sunlit crown highlight
  ell(ctx, cx, 26.2 + bob, 6.0 * big, 5.3 * big, bodyFill, edge, 1.35);
  ell(ctx, cx, 28.0 + bob, 4.8 * big, 2.6 * big, bodyShade);
  circ(ctx, cx, 18.2 + bob, 5.1 * big, body || '#ffffff', edge, 1.4);
  arcStroke(ctx, cx, 18.2 + bob, 3.8 * big, Math.PI * 1.15, Math.PI * 1.85, bodyHi, 1.3);
  // Tiny dark eye dots so faces read at 8-11px on phone
  circ(ctx, cx - 1.8 * big, 18.4 + bob, 0.9 * big, '#12161e');
  circ(ctx, cx + 1.8 * big, 18.4 + bob, 0.9 * big, '#12161e');
  // Per-map marking: crisp accessory so each map's river reads distinct.
  if (opts?.mark && opts?.markType) {
    const m = opts.mark;
    if (opts.markType === 'cap') {
      ctx.beginPath(); ctx.arc(cx, 17.2 + bob, 5.2 * big, Math.PI * 1.02, Math.PI * 1.98);
      ctx.lineTo(cx + 5.2 * big, 16.2 + bob); ctx.lineTo(cx - 5.2 * big, 16.2 + bob); ctx.closePath();
      ctx.fillStyle = m; ctx.fill();
    } else if (opts.markType === 'hood') {
      ctx.beginPath(); ctx.arc(cx, 18.2 + bob, 5.6 * big, Math.PI * 0.95, Math.PI * 2.05);
      ctx.lineTo(cx + 4.2 * big, 19.4 + bob); ctx.lineTo(cx - 4.2 * big, 19.4 + bob); ctx.closePath();
      ctx.fillStyle = m; ctx.fill();
      circ(ctx, cx, 18.6 + bob, 3.2 * big, body || '#ffffff');
      circ(ctx, cx - 1.4 * big, 18.6 + bob, 0.75 * big, '#1a1e26');
      circ(ctx, cx + 1.4 * big, 18.6 + bob, 0.75 * big, '#1a1e26');
    } else if (opts.markType === 'fin') {
      poly(ctx, [[cx - 1.4, 14.5 + bob], [cx + 0.5, 9.2 + bob], [cx + 2.6, 14.8 + bob]], m, edge, 0.8);
    } else if (opts.markType === 'band') {
      ctx.fillStyle = m; ctx.fillRect(cx - 5.0 * big, 15.6 + bob, 10.0 * big, 2.2);
    } else if (opts.markType === 'stripe') {
      ctx.fillStyle = m; ctx.fillRect(cx - 5.6 * big, 24.4 + bob, 11.2 * big, 2.3);
    } else if (opts.markType === 'leaf') {
      ell(ctx, cx + 2.0, 12.8 + bob, 3.1, 1.8, m);
      ell(ctx, cx - 1.8, 13.4 + bob, 2.6, 1.5, m);
    } else if (opts.markType === 'dot') {
      circ(ctx, cx, 15.6 + bob, 2.0, m);
    } else if (opts.markType === 'horns') {
      poly(ctx, [[cx - 4.2, 15.2 + bob], [cx - 6.8, 10.2 + bob], [cx - 2.0, 13.8 + bob]], m, edge, 0.8);
      poly(ctx, [[cx + 4.2, 15.2 + bob], [cx + 6.8, 10.2 + bob], [cx + 2.0, 13.8 + bob]], m, edge, 0.8);
    }
  }
  if (behavior === 'flying') {
    // Ground shadow offset below + animated bat-wing silhouette so flying reads unmistakably
    const flap = [0, -3.2, -1.2, 2.2][frame];
    ell(ctx, cx, 36.5, 6.2, 2.4, 'rgba(6,10,16,0.42)');
    poly(ctx, [[cx - 3.2, 19 + bob], [cx - 13.5, 13.5 + flap + bob], [cx - 11.5, 22.5 + flap * 0.4 + bob], [cx - 4.2, 23 + bob]], '#385670', OUTLINE, 1);
    poly(ctx, [[cx + 3.2, 19 + bob], [cx + 13.5, 13.5 + flap + bob], [cx + 11.5, 22.5 + flap * 0.4 + bob], [cx + 4.2, 23 + bob]], '#385670', OUTLINE, 1);
    poly(ctx, [[cx - 5, 18.5 + bob], [cx - 11.5, 15.2 + flap + bob], [cx - 8.5, 20 + bob]], '#78d4ff');
    poly(ctx, [[cx + 5, 18.5 + bob], [cx + 11.5, 15.2 + flap + bob], [cx + 8.5, 20 + bob]], '#78d4ff');
  } else if (behavior === 'burrower') {
    // Earthy dirt-mound collar + wide digging claws
    ell(ctx, cx, 29.5, 8.6, 3.6, '#6e4e32', OUTLINE, 1);
    ell(ctx, cx, 28.5, 6.5, 2.4, '#a67a4e');
    poly(ctx, [[cx - 5.5, 25 + bob], [cx - 9.2, 26.8 + bob], [cx - 5.2, 28 + bob]], '#e2cfa8', OUTLINE, 0.9);
    poly(ctx, [[cx + 5.5, 25 + bob], [cx + 9.2, 26.8 + bob], [cx + 5.2, 28 + bob]], '#e2cfa8', OUTLINE, 0.9);
  }
  if (behavior === 'boss') {
    poly(ctx, [[cx - 4, 14 + bob], [cx - 4, 9.5 + bob], [cx - 1.6, 12 + bob], [cx, 8.8 + bob], [cx + 1.6, 12 + bob], [cx + 4, 9.5 + bob], [cx + 4, 14 + bob]], '#f2b81e');
  } else if (behavior === 'shield') {
    // Clear flat front buckler shield plate + helm
    ctx.beginPath(); ctx.arc(cx, 19 + bob, 4.3 * big, Math.PI * 1.05, Math.PI * 1.95);
    ctx.lineTo(cx + 4.3 * big, 18 + bob); ctx.lineTo(cx - 4.3 * big, 18 + bob); ctx.closePath();
    ctx.fillStyle = '#9fb6c9'; ctx.fill();
    rrect(ctx, cx + 2.5, 20.5 + bob, 4.4, 8.6, 1.5, '#c4d4e2', OUTLINE, 1);
  } else if (behavior === 'armored') {
    ctx.beginPath(); ctx.arc(cx, 19 + bob, 4.3 * big, Math.PI * 1.05, Math.PI * 1.95);
    ctx.lineTo(cx + 4.3 * big, 18 + bob); ctx.lineTo(cx - 4.3 * big, 18 + bob); ctx.closePath();
    ctx.fillStyle = '#c9d2da'; ctx.fill();
  } else if (behavior === 'healer') {
    // Priority-target emerald cross crest above head
    ctx.fillStyle = '#6ee08a';
    ctx.fillRect(cx - 1.3, 9.2 + bob, 2.6, 6.8);
    ctx.fillRect(cx - 3.4, 11.3 + bob, 6.8, 2.6);
  } else if (behavior === 'necro') {
    poly(ctx, [[cx - 3.6, 16.5 + bob], [cx + 3.6, 16.5 + bob], [cx + 1, 10.5 + bob]], '#d8c8f2');
  } else if (behavior === 'ghost') {
    // Pale spectral aura ring
    circ(ctx, cx, 21 + bob, 6.5, 'rgba(180,235,255,0.28)');
  } else if (behavior === 'splitter') {
    // Armored carrier shell bands
    rrect(ctx, cx - 5.2, 22 + bob, 10.4, 5.5, 2, '#e07a38', OUTLINE, 1);
  }
  ctx.restore();
}

function enemySheet(behavior, tint, id, opts) {
  // 2x supersampled frame (72x88) for HD clarity; engine scale compensates.
  const c = mkCanvas(72 * 4, 88);
  const ctx = c.getContext('2d');
  ctx.scale(2, 2);
  for (let f = 0; f < 4; f++) drawEnemyFrame(ctx, f * 36, behavior, f, tint, id, opts);
  return c;
}

function allySkeletonSheet() {
  const c = mkCanvas(72 * 4, 88);
  const ctx = c.getContext('2d');
  ctx.scale(2, 2);
  const allyOpts = {
    bone: ALLY_BONE,
    tunic: '#2a9d8f',
    style: { eye: '#e4fff9', accent: '#56c4b4' },
  };
  for (let f = 0; f < 4; f++) drawEnemyFrame(ctx, f * 36, 'normal', f, null, null, allyOpts);
  return c;
}

// ------------------------------------------------------------------ turrets
// 72x72 canvas centered at (36,36).
// Directed kinds point RIGHT (+x).
// Aura/spin kinds (`frost`, `zap`, `nova`, `holy`, `quake`, `coral`, `shredder`) sit upright (rot = 0).

const ALL_KINDS = [
  'stream', 'shell', 'zap', 'cone', 'frost', 'mortar', 'beam', 'nova', 'sniper', 'acid', 'shredder', 'holy',
  'gatling', 'harpoon', 'hydro', 'torpedo', 'coral', 'magma', 'flak', 'venom', 'cryo', 'scatter', 'quake',
];



function drawBaseOct(ctx, cx, cy, r, fill, stroke, lw) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
    const px = cx + Math.cos(a) * r, py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = lw || 2; ctx.lineJoin = 'round'; ctx.stroke(); }
}

function turretBase(ctx, cx, cy, kind, accent) {
  // Subtle themed plinth materials while staying cohesive dark-inked stone/brass/iron
  const theme = {
    harpoon: { rim: '#586c74', deck: WOOD_DARK, deckHi: '#6e5234', bolt: BRASS_LIGHT },
    hydro: { rim: '#4d6670', deck: '#3c525e', deckHi: '#567280', bolt: BRASS_LIGHT },
    torpedo: { rim: '#4a6068', deck: '#384852', deckHi: '#4e6470', bolt: BRASS },
    coral: { rim: '#52686c', deck: '#2e4a50', deckHi: '#42646c', bolt: '#c97b63' },
    magma: { rim: '#383032', deck: '#241e1f', deckHi: '#3c3232', bolt: LAVA_HOT },
    quake: { rim: '#5e564e', deck: '#3e3832', deckHi: '#584f46', bolt: BRASS },
    cryo: { rim: '#627c88', deck: '#405664', deckHi: '#5a7686', bolt: ICE_LIGHT },
    frost: { rim: '#647e88', deck: '#425866', deckHi: '#587482', bolt: ICE_WHITE },
    venom: { rim: '#585c4a', deck: '#4a3d28', deckHi: '#665438', bolt: EMERALD_LIGHT },
    acid: { rim: '#5a604a', deck: '#3d442e', deckHi: '#525c3e', bolt: EMERALD_LIGHT },
    scatter: { rim: '#8a765c', deck: '#5c4630', deckHi: '#7a5e40', bolt: BRASS_LIGHT },
    beam: { rim: '#927e5a', deck: '#5e4a32', deckHi: '#7c6242', bolt: BRASS_LIGHT },
  }[kind] || { rim: STONE, deck: WOOD, deckHi: WOOD_LIGHT, bolt: accent || IRON_LIGHT };

  // Grounded contact shadow (two-step flat shadow anchors turret firmly on mesa)
  shadow(ctx, cx, cy + 25.5, 29.5, 8.2, 0.34);
  shadow(ctx, cx, cy + 24.5, 22.0, 5.2, 0.28);

  if (kind === 'quake' || kind === 'nova' || kind === 'coral') {
    drawBaseOct(ctx, cx, cy + 3, 29, shade(theme.rim, -0.18), OUTLINE, 2.5);
    drawBaseOct(ctx, cx, cy, 29, theme.rim, OUTLINE, 2.5);
    arcStroke(ctx, cx, cy, 26.8, Math.PI * 1.12, Math.PI * 1.88, shade(theme.rim, 0.16), 2.0);
    drawBaseOct(ctx, cx, cy, 23, theme.deck, OUTLINE, 2);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      circ(ctx, cx + Math.cos(a) * 25.5, cy + Math.sin(a) * 25.5, 1.9, theme.bolt, OUTLINE, 1);
    }
    return;
  }

  circ(ctx, cx, cy + 2.5, 28, shade(theme.rim, -0.18), OUTLINE, 2.5);
  circ(ctx, cx, cy, 28, theme.rim, OUTLINE, 2.5);
  arcStroke(ctx, cx, cy, 26.4, Math.PI * 1.12, Math.PI * 1.88, shade(theme.rim, 0.18), 2.1);
  circ(ctx, cx, cy, 23.2, shade(theme.rim, 0.06), STONE_DARK, 1.4);
  // deck planks inside clipping circle
  ctx.save();
  ctx.beginPath(); ctx.arc(cx, cy, 22, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = theme.deck; ctx.fillRect(cx - 24, cy - 24, 48, 48);
  ctx.strokeStyle = shade(theme.deck, -0.12); ctx.lineWidth = 1.7;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath(); ctx.moveTo(cx - 24, cy + i * 9); ctx.lineTo(cx + 24, cy + i * 9); ctx.stroke();
  }
  ctx.fillStyle = alpha(theme.deckHi, 0.45);
  ctx.fillRect(cx - 24, cy - 17, 48, 4.5);
  ctx.fillRect(cx - 24, cy + 1, 48, 4.5);
  ctx.fillRect(cx - 24, cy + 19, 48, 4.5);
  ctx.restore();
  circ(ctx, cx, cy, 22, null, OUTLINE, 2);
  // rivets
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.39;
    circ(ctx, cx + Math.cos(a) * 25, cy + Math.sin(a) * 25, 1.9, theme.bolt, OUTLINE, 1);
  }
}

function drawTurretWeapon(ctx, kind, accentHex, cx, cy) {
  const accent = col(accentHex, BRASS);

  if (kind === 'stream') {
    // Ballista: heavy iron-bound stock, recurved bone-wood bow, winch drum, barbed bolt (+x)
    rrect(ctx, cx - 18, cy - 4.8, 34, 9.6, 3, WOOD_DARK, OUTLINE, 2.2);
    rrect(ctx, cx - 14, cy - 3.6, 26, 3.2, 1.2, WOOD_LIGHT);
    // brass mounting bracket
    rrect(ctx, cx - 4, cy - 6.6, 10, 13.2, 2, IRON, OUTLINE, 1.8);
    // recurved limbs
    ctx.lineCap = 'round';
    for (const sgn of [-1, 1]) {
      ctx.strokeStyle = OUTLINE; ctx.lineWidth = 8.4;
      ctx.beginPath(); ctx.moveTo(cx + 8, cy + sgn * 3); ctx.quadraticCurveTo(cx + 18, cy + sgn * 15, cx + 22, cy + sgn * 24); ctx.stroke();
      ctx.strokeStyle = WOOD; ctx.lineWidth = 4.6;
      ctx.beginPath(); ctx.moveTo(cx + 8, cy + sgn * 3); ctx.quadraticCurveTo(cx + 18, cy + sgn * 15, cx + 22, cy + sgn * 24); ctx.stroke();
      ctx.strokeStyle = BONE_SHADE; ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(cx + 10, cy + sgn * 5); ctx.quadraticCurveTo(cx + 18, cy + sgn * 15, cx + 22, cy + sgn * 23); ctx.stroke();
      // brass limb tip cap
      circ(ctx, cx + 22, cy + sgn * 24, 3, BRASS_LIGHT, OUTLINE, 1.3);
      line(ctx, cx + 22, cy + sgn * 24, cx - 7, cy, '#dfd3b6', 1.8);
    }
    // loaded iron bolt
    line(ctx, cx - 9, cy, cx + 26, cy, '#e8dcc0', 3.4);
    poly(ctx, [[cx + 23, cy - 5], [cx + 33, cy], [cx + 23, cy + 5]], IRON_LIGHT, OUTLINE, 1.6);
    poly(ctx, [[cx - 9, cy], [cx - 15, cy - 6], [cx - 11.5, cy]], '#a83c2a', OUTLINE, 1.2);
    poly(ctx, [[cx - 9, cy], [cx - 15, cy + 6], [cx - 11.5, cy]], '#a83c2a', OUTLINE, 1.2);
    // rear crank drum
    circ(ctx, cx - 12, cy, 6.8, IRON, OUTLINE, 2.2);
    circ(ctx, cx - 12, cy, 2.8, accent, OUTLINE, 1.1);
  } else if (kind === 'shell') {
    // Siege Cannon: spoked side wheels, cast-iron tapered barrel, brass trunnions & muzzle ring (+x)
    for (const sgn of [-1, 1]) {
      rrect(ctx, cx - 15, cy + sgn * 14 - 4.2, 22, 8.4, 3, WOOD_DARK, OUTLINE, 2);
      circ(ctx, cx - 6, cy + sgn * 17, 7.6, WOOD, OUTLINE, 2.2);
      circ(ctx, cx - 6, cy + sgn * 17, 2.8, IRON, OUTLINE, 1.4);
    }
    poly(ctx, [[cx - 17, cy - 10], [cx + 25, cy - 7], [cx + 25, cy + 7], [cx - 17, cy + 10]], IRON, OUTLINE, 2.5);
    poly(ctx, [[cx - 16, cy - 9.5], [cx + 24, cy - 6.6], [cx + 24, cy - 2.2], [cx - 16, cy - 4.2]], IRON_LIGHT);
    rrect(ctx, cx + 18, cy - 8.8, 8.5, 17.6, 2.5, IRON_DARK, OUTLINE, 2.2);
    ell(ctx, cx + 26.8, cy, 2.8, 6.4, '#14161a', OUTLINE, 1.5);
    rrect(ctx, cx - 2, cy - 9.6, 5.8, 19.2, 2, BRASS, OUTLINE, 1.7);
    rrect(ctx, cx - 15, cy - 11, 5.8, 22, 2, BRASS, OUTLINE, 1.7);
    circ(ctx, cx - 19.5, cy, 6.8, IRON_DARK, OUTLINE, 2.2);
    circ(ctx, cx - 19.5, cy, 2.4, accent);
  } else if (kind === 'gatling') {
    // Rotary Repeater: 5-barrel brass gatling bundle, side ammo drum & crank (+x)
    // rear ammo box drum
    rrect(ctx, cx - 19, cy - 17, 17, 12, 3, BRASS_DARK, OUTLINE, 2);
    rrect(ctx, cx - 17, cy - 15.5, 13, 4.5, 1.5, BRASS_LIGHT);
    line(ctx, cx - 15, cy - 5, cx - 15, cy + 1, BRASS, 4);
    line(ctx, cx - 10, cy - 5, cx - 10, cy + 1, BRASS_LIGHT, 2.2);
    // rear gear housing + crank
    rrect(ctx, cx - 18, cy - 9.5, 18, 19, 4, IRON, OUTLINE, 2.2);
    rrect(ctx, cx - 16, cy - 8, 14, 5, 2, IRON_LIGHT);
    line(ctx, cx - 10, cy + 9.5, cx - 10, cy + 18, IRON_DARK, 3.6);
    circ(ctx, cx - 10, cy + 18.5, 3.2, WOOD, OUTLINE, 1.4);
    // rotary barrels
    for (let i = 0; i < 5; i++) {
      const dy = (i - 2) * 3.7;
      rrect(ctx, cx - 2, cy + dy - 2.1, 31, 4.2, 1.5, i % 2 === 0 ? BRASS : IRON_LIGHT, OUTLINE, 1.5);
    }
    // front & mid barrel clamp discs
    rrect(ctx, cx + 8, cy - 10.6, 5.2, 21.2, 2, IRON_DARK, OUTLINE, 1.8);
    rrect(ctx, cx + 22, cy - 10.2, 5.2, 20.4, 2, BRASS_LIGHT, OUTLINE, 1.8);
    for (const dy of [-6, 0, 6]) circ(ctx, cx + 29, cy + dy, 1.8, '#140f0a');
    circ(ctx, cx - 9, cy, 4.8, BRASS, OUTLINE, 1.6);
  } else if (kind === 'harpoon') {
    // Abyssal Harpoon: brass diving mount, coiled rope reel, massive twin-barbed iron spear (+x)
    // coiled hemp rope drum on left
    circ(ctx, cx - 13, cy + 11, 8.6, '#b89f6e', OUTLINE, 2);
    circ(ctx, cx - 13, cy + 11, 5.6, '#967c4e', OUTLINE, 1.2);
    circ(ctx, cx - 13, cy + 11, 2.2, IRON, OUTLINE, 1);
    // mounting fork
    rrect(ctx, cx - 19, cy - 10, 20, 20, 4, TEAL_DARK, OUTLINE, 2.2);
    rrect(ctx, cx - 17, cy - 8.5, 16, 6, 2, '#3a6876');
    // guide rails
    rrect(ctx, cx - 6, cy - 7, 25, 4, 1.5, BRASS, OUTLINE, 1.6);
    rrect(ctx, cx - 6, cy + 3, 25, 4, 1.5, BRASS, OUTLINE, 1.6);
    // trailing rope line to spear
    ctx.strokeStyle = '#d4be8e'; ctx.lineWidth = 2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx - 10, cy + 6); ctx.quadraticCurveTo(cx - 2, cy - 14, cx + 8, cy); ctx.stroke();
    // massive iron harpoon shaft + twin barbed head
    line(ctx, cx - 12, cy, cx + 23, cy, IRON_LIGHT, 4.2);
    line(ctx, cx - 12, cy, cx + 23, cy, '#a4b4bc', 1.8);
    poly(ctx, [
      [cx + 18, cy - 9.5], [cx + 33, cy], [cx + 18, cy + 9.5],
      [cx + 21.5, cy + 3.5], [cx + 12, cy + 4.5], [cx + 15.5, cy], [cx + 12, cy - 4.5], [cx + 21.5, cy - 3.5],
    ], IRON_LIGHT, OUTLINE, 2);
    circ(ctx, cx - 10, cy, 4.8, BRASS_LIGHT, OUTLINE, 1.6);
  } else if (kind === 'hydro') {
    // Tidal Sweeper: pressurized bronze diving tank + wide hydro-nozzle (+x)
    rrect(ctx, cx - 22, cy - 12.5, 22, 25, 9, COPPER, OUTLINE, 2.4);
    rrect(ctx, cx - 20, cy - 10.5, 18, 7.5, 4, COPPER_LIGHT);
    line(ctx, cx - 13, cy - 12.2, cx - 13, cy + 12.2, BRASS_DARK, 3);
    // glass gauge porthole
    circ(ctx, cx - 8, cy, 5.4, '#d8eef0', OUTLINE, 1.8);
    circ(ctx, cx - 8, cy, 3.2, TEAL_MID);
    line(ctx, cx - 8, cy, cx - 5.8, cy - 2.6, '#140f0a', 1.5);
    // sweeping curved bronze hose & pressurized nozzle
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 8.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx - 2, cy + 10); ctx.quadraticCurveTo(cx + 8, cy + 15, cx + 11, cy + 3); ctx.stroke();
    ctx.strokeStyle = '#365662'; ctx.lineWidth = 4.6;
    ctx.beginPath(); ctx.moveTo(cx - 2, cy + 10); ctx.quadraticCurveTo(cx + 8, cy + 15, cx + 11, cy + 3); ctx.stroke();
    rrect(ctx, cx - 1, cy - 6.8, 13, 13.6, 2.5, BRASS, OUTLINE, 2);
    poly(ctx, [[cx + 11, cy - 5.5], [cx + 29, cy - 10], [cx + 29, cy + 10], [cx + 11, cy + 5.5]], TEAL_MID, OUTLINE, 2.2);
    poly(ctx, [[cx + 11, cy - 5.5], [cx + 29, cy - 10], [cx + 29, cy - 4.5], [cx + 11, cy - 1.5]], TEAL_LIGHT);
    ell(ctx, cx + 29, cy, 3, 10, TEAL_DARK, OUTLINE, 1.8);
    ell(ctx, cx + 30, cy, 1.8, 6.2, '#e2f4f6');
  } else if (kind === 'torpedo') {
    // Depth Torpedo: twin-tube brass swivel launch pod (+x)
    rrect(ctx, cx - 19, cy - 15.5, 36, 31, 6, TEAL_DARK, OUTLINE, 2.4);
    rrect(ctx, cx - 16, cy - 13, 30, 8, 3, '#3c6876');
    // twin brass launch tubes
    for (const dy of [-8, 8]) {
      rrect(ctx, cx - 14, cy + dy - 5.6, 38, 11.2, 3, BRASS_DARK, OUTLINE, 2.2);
      rrect(ctx, cx - 14, cy + dy - 5.2, 38, 4.2, 2, BRASS_LIGHT);
      rrect(ctx, cx + 20, cy + dy - 6.6, 6, 13.2, 1.8, IRON_DARK, OUTLINE, 1.8);
      // peeking torpedo nosecone
      poly(ctx, [[cx + 24, cy + dy - 4.2], [cx + 31.5, cy + dy], [cx + 24, cy + dy + 4.2]], '#a83e2a', OUTLINE, 1.5);
    }
    // center sonar dome
    circ(ctx, cx - 5, cy, 5.8, '#28363c', OUTLINE, 2);
    circ(ctx, cx - 5, cy, 3.2, '#78c8c4');
    circ(ctx, cx - 6.2, cy - 1.2, 1.1, '#e6faf8');
  } else if (kind === 'coral') {
    // Reef Shockspire: upright bio-electric coral spire + glowing turquoise nodes (rotation = 0)
    poly(ctx, [[cx - 14, cy + 17], [cx + 14, cy + 17], [cx + 10, cy + 7], [cx - 10, cy + 7]], '#3a5458', OUTLINE, 2.2);
    // barnacles around base
    circ(ctx, cx - 12, cy + 14, 3.4, '#dfd6be', OUTLINE, 1.2);
    circ(ctx, cx + 11, cy + 15, 3, '#dfd6be', OUTLINE, 1.2);
    // branching coral arms
    ctx.lineCap = 'round';
    const branch = (x1, y1, x2, y2, w, fill, tipCol) => {
      line(ctx, x1, y1, x2, y2, OUTLINE, w + 4);
      line(ctx, x1, y1, x2, y2, fill, w);
      circ(ctx, x2, y2, w * 0.62, tipCol || TEAL_LIGHT, OUTLINE, 1.5);
    };
    branch(cx - 2, cy + 10, cx - 15, cy - 6, 6.2, '#b85c54', '#a4e8e2');
    branch(cx - 10, cy, cx - 21, cy + 1, 4.4, '#cc7264', '#a4e8e2');
    branch(cx + 2, cy + 10, cx + 15, cy - 5, 6.2, '#b85c54', '#a4e8e2');
    branch(cx + 10, cy + 1, cx + 21, cy + 2, 4.4, '#cc7264', '#a4e8e2');
    branch(cx, cy + 10, cx, cy - 17, 7.6, '#c8685c', '#c8f8f2');
    // glowing central pearl orb
    circ(ctx, cx, cy - 3, 6.8, '#5eb8bc', OUTLINE, 2);
    circ(ctx, cx - 2, cy - 5, 2.5, '#eaf8f8');
    // faint bio-electric ring pips
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.5;
      circ(ctx, cx + Math.cos(a) * 20, cy + Math.sin(a) * 18 - 1, 1.8, '#a4e8e2', OUTLINE, 0.9);
    }
  } else if (kind === 'cone') {
    // Pyre Thrower: riveted copper-red fuel tank, pressure gauge, wide flared flame nozzle (+x)
    rrect(ctx, cx - 22, cy - 13.5, 28, 27, 9, '#8c4433', OUTLINE, 2.4);
    rrect(ctx, cx - 20, cy - 11.5, 24, 8, 4, '#b06046');
    line(ctx, cx - 14, cy - 13, cx - 14, cy + 13, '#5c281c', 2.8);
    line(ctx, cx - 3, cy - 13, cx - 3, cy + 13, '#5c281c', 2.8);
    circ(ctx, cx - 17.5, cy - 7, 1.9, BRASS_LIGHT);
    circ(ctx, cx - 17.5, cy + 7, 1.9, BRASS_LIGHT);
    // gauge
    circ(ctx, cx - 8.5, cy, 5.6, '#efe6c8', OUTLINE, 1.8);
    line(ctx, cx - 8.5, cy, cx - 5.6, cy - 3.2, '#a03d2a', 2);
    // hose + nozzle
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 7.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx + 3, cy + 9); ctx.quadraticCurveTo(cx + 13, cy + 15, cx + 17, cy + 3); ctx.stroke();
    ctx.strokeStyle = '#38332e'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(cx + 3, cy + 9); ctx.quadraticCurveTo(cx + 13, cy + 15, cx + 17, cy + 3); ctx.stroke();
    poly(ctx, [[cx + 7, cy - 5.5], [cx + 28, cy - 10.5], [cx + 28, cy + 10.5], [cx + 7, cy + 5.5]], IRON, OUTLINE, 2.3);
    poly(ctx, [[cx + 7, cy - 5.5], [cx + 28, cy - 10.5], [cx + 28, cy - 4.5], [cx + 7, cy - 1.5]], IRON_LIGHT);
    ell(ctx, cx + 28, cy, 3.2, 10.5, '#1d1a16', OUTLINE, 1.8);
    circ(ctx, cx + 29, cy, 3.1, LAVA_HOT);
    rrect(ctx, cx + 3.5, cy - 6.8, 6, 13.6, 2, BRASS, OUTLINE, 1.6);
  } else if (kind === 'magma') {
    // Magma Lobber: jagged obsidian crucible mortar with flat amber lava core (+x)
    ell(ctx, cx - 6, cy + 13, 18, 8, '#282222', OUTLINE, 2.2);
    ctx.save(); ctx.translate(cx - 4, cy + 2); ctx.rotate(0.28);
    // stout obsidian launcher barrel tilted slightly right
    poly(ctx, [[-18, -11], [22, -13], [22, 13], [-18, 11]], '#2b2426', OUTLINE, 2.6);
    poly(ctx, [[-16, -10], [20, -12], [20, -4], [-16, -4]], '#4a3d40');
    // lava seam bands
    rrect(ctx, -6, -12.5, 5, 25, 1.5, LAVA_MID, OUTLINE, 1.3);
    rrect(ctx, 8, -13, 5, 26, 1.5, LAVA_HOT, OUTLINE, 1.3);
    // crucible mouth full of magma
    ell(ctx, 22, 0, 5.5, 13, '#1e1818', OUTLINE, 2.2);
    ell(ctx, 22.8, 0, 3.8, 9.6, LAVA_MID);
    ell(ctx, 23.2, 0, 2.4, 6, LAVA_CORE);
    ctx.restore();
    // glowing side vents
    circ(ctx, cx - 14, cy - 6, 2.6, LAVA_HOT, OUTLINE, 1);
    circ(ctx, cx - 14, cy + 7, 2.6, LAVA_HOT, OUTLINE, 1);
  } else if (kind === 'mortar') {
    // Stone Mortar: heavy baseplate, angled fat cannon tube, spare iron shell (+x)
    ell(ctx, cx - 5, cy + 14, 19, 8.2, STONE_DARK, OUTLINE, 2.2);
    ctx.save(); ctx.translate(cx - 5, cy + 8); ctx.rotate(0.62);
    rrect(ctx, -8.5, -33, 17, 34, 4, IRON, OUTLINE, 2.4);
    rrect(ctx, -8.5, -33, 6.8, 34, 3, IRON_LIGHT);
    rrect(ctx, -10.5, -37, 21, 7.6, 3, IRON_DARK, OUTLINE, 2.2);
    ell(ctx, 0, -37, 8, 3.4, '#14161a');
    rrect(ctx, -9.8, -16, 19.6, 5.4, 2, BRASS, OUTLINE, 1.6);
    ctx.restore();
    circ(ctx, cx - 5, cy + 9, 7, IRON_DARK, OUTLINE, 2);
    circ(ctx, cx - 5, cy + 9, 2.6, accent);
    // spare bomb
    circ(ctx, cx + 17, cy + 12, 8.2, '#3c4145', OUTLINE, 2.2);
    circ(ctx, cx + 14.5, cy + 9.2, 2.4, IRON_LIGHT);
    poly(ctx, [[cx + 22, cy + 6], [cx + 28, cy + 1.5], [cx + 25, cy + 10.2]], BRASS, OUTLINE, 1.4);
  } else if (kind === 'zap') {
    // Tesla Spire: upright symmetric copper coil tower with brass sphere & twin arc prongs (rotation = 0)
    poly(ctx, [[cx - 14, cy + 19], [cx + 14, cy + 19], [cx + 9, cy + 4], [cx - 9, cy + 4]], STONE_DARK, OUTLINE, 2.2);
    for (let i = 0; i < 4; i++) {
      ell(ctx, cx, cy + 11 - i * 5.2, 13 - i * 1.4, 4, i % 2 ? COPPER : COPPER_LIGHT, OUTLINE, 1.8);
    }
    // central stem
    rrect(ctx, cx - 4, cy - 15, 8, 12, 2, IRON, OUTLINE, 1.8);
    // crown arc prongs
    line(ctx, cx - 10, cy - 11, cx - 19, cy - 18, IRON_LIGHT, 3.6);
    line(ctx, cx + 10, cy - 11, cx + 19, cy - 18, IRON_LIGHT, 3.6);
    circ(ctx, cx - 19, cy - 18, 2.8, BRASS_LIGHT, OUTLINE, 1.2);
    circ(ctx, cx + 19, cy - 18, 2.8, BRASS_LIGHT, OUTLINE, 1.2);
    // main brass orb
    circ(ctx, cx, cy - 13, 10.5, BRASS_LIGHT, OUTLINE, 2.2);
    circ(ctx, cx - 3.2, cy - 16, 3.4, '#f6e8b8');
    circ(ctx, cx, cy - 13, 3.8, accent, OUTLINE, 1.2);
  } else if (kind === 'flak') {
    // Iron Flak: twin-barrel armored swivel AA flak mount (+x)
    // rear armored turret housing
    poly(ctx, [[cx - 20, cy - 14], [cx + 4, cy - 11], [cx + 6, cy + 11], [cx - 20, cy + 14]], '#5e6456', OUTLINE, 2.4);
    poly(ctx, [[cx - 18, cy - 12], [cx + 2, cy - 9.5], [cx + 2, cy - 3], [cx - 18, cy - 3]], '#7c8272');
    // twin long AA barrels with perforated muzzle brakes
    for (const dy of [-7.2, 7.2]) {
      rrect(ctx, cx - 4, cy + dy - 3.4, 30, 6.8, 2, IRON, OUTLINE, 2);
      rrect(ctx, cx - 4, cy + dy - 3.1, 30, 2.5, 1, IRON_LIGHT);
      rrect(ctx, cx + 22, cy + dy - 4.8, 7, 9.6, 1.8, IRON_DARK, OUTLINE, 1.8);
      line(ctx, cx + 24.5, cy + dy - 4.5, cx + 24.5, cy + dy + 4.5, BRASS, 1.8);
    }
    // central gun-shield plate + sight cupola
    rrect(ctx, cx - 1, cy - 13, 7, 26, 2, '#4c5244', OUTLINE, 2);
    circ(ctx, cx - 11, cy, 5.2, IRON_DARK, OUTLINE, 1.8);
    circ(ctx, cx - 11, cy, 2.2, '#e6b84c');
  } else if (kind === 'venom') {
    // Venom Spitter: carved jungle totem dart-blower with twin emerald poison vials (+x)
    // twin glass poison vials strapped behind
    for (const dy of [-11, 11]) {
      rrect(ctx, cx - 17, cy + dy - 4.6, 14, 9.2, 3.8, '#4e783a', OUTLINE, 1.8);
      rrect(ctx, cx - 15, cy + dy - 3.2, 10, 3, 1.2, EMERALD_LIGHT);
      rrect(ctx, cx - 5, cy + dy - 3.2, 3.4, 6.4, 1, BRASS, OUTLINE, 1.1);
    }
    // carved wood mask housing
    poly(ctx, [[cx - 12, cy - 11], [cx + 8, cy - 9], [cx + 8, cy + 9], [cx - 12, cy + 11]], '#7c5230', OUTLINE, 2.2);
    line(ctx, cx - 7, cy - 9, cx - 7, cy + 9, '#d8c89e', 2);
    // bamboo blowpipe barrel bound with leather wraps
    rrect(ctx, cx - 2, cy - 4.2, 30, 8.4, 3, '#9a8448', OUTLINE, 2);
    rrect(ctx, cx - 2, cy - 3.8, 30, 3, 1.2, '#c6ae68');
    rrect(ctx, cx + 6, cy - 5, 4.4, 10, 1.2, '#5c381e', OUTLINE, 1.2);
    rrect(ctx, cx + 17, cy - 5, 4.4, 10, 1.2, '#5c381e', OUTLINE, 1.2);
    // emerald tip dripping venom
    poly(ctx, [[cx + 26, cy - 3], [cx + 33, cy], [cx + 26, cy + 3]], EMERALD_LIGHT, OUTLINE, 1.3);
    circ(ctx, cx - 1, cy - 6.5, 2.2, '#a83c28', OUTLINE, 1);
    circ(ctx, cx - 1, cy + 6.5, 2.2, '#a83c28', OUTLINE, 1);
  } else if (kind === 'cryo') {
    // Glacier Lance: carved frost-rune rail cannon with glowing pale-blue ice spear (+x)
    // carved slate chassis with snow bevel
    poly(ctx, [[cx - 21, cy - 9], [cx + 9, cy - 11], [cx + 9, cy + 11], [cx - 21, cy + 9]], '#465e6c', OUTLINE, 2.4);
    poly(ctx, [[cx - 19, cy - 7.5], [cx + 7, cy - 9], [cx + 7, cy - 3], [cx - 19, cy - 3]], '#6a8a9c');
    // twin rune side rails
    rrect(ctx, cx - 4, cy - 10, 26, 5, 2, ICE_DARK, OUTLINE, 1.8);
    rrect(ctx, cx - 4, cy + 5, 26, 5, 2, ICE_DARK, OUTLINE, 1.8);
    line(ctx, cx + 2, cy - 7.5, cx + 16, cy - 7.5, ICE_WHITE, 1.8);
    line(ctx, cx + 2, cy + 7.5, cx + 16, cy + 7.5, ICE_WHITE, 1.8);
    // glowing pale-blue ice spear loaded down center
    poly(ctx, [[cx - 12, cy], [cx + 12, cy - 4.8], [cx + 33, cy], [cx + 12, cy + 4.8]], ICE_LIGHT, OUTLINE, 1.8);
    poly(ctx, [[cx + 12, cy - 4.8], [cx + 33, cy], [cx + 12, cy]], ICE_WHITE);
    // back frost capacitor crystal
    circ(ctx, cx - 13, cy, 5.4, ICE_MID, OUTLINE, 1.8);
    circ(ctx, cx - 14.5, cy - 1.5, 1.8, ICE_WHITE);
  } else if (kind === 'scatter') {
    // Dune Scattergun: wide brass blunderbuss-cannon with huge flared bell muzzle (+x)
    // wooden carriage stock
    poly(ctx, [[cx - 22, cy + 6], [cx - 8, cy - 8], [cx + 6, cy - 8], [cx + 6, cy + 10], [cx - 18, cy + 12]], WOOD, OUTLINE, 2.2);
    // thick brass blunderbuss body flaring dramatically at muzzle
    poly(ctx, [
      [cx - 13, cy - 6.5], [cx + 10, cy - 7.5], [cx + 26, cy - 15],
      [cx + 26, cy + 15], [cx + 10, cy + 7.5], [cx - 13, cy + 6.5],
    ], BRASS, OUTLINE, 2.5);
    poly(ctx, [
      [cx - 12, cy - 5.5], [cx + 10, cy - 6.5], [cx + 25, cy - 13.5],
      [cx + 25, cy - 5], [cx + 10, cy - 1.5], [cx - 12, cy - 1.5],
    ], BRASS_LIGHT);
    // reinforcing iron straps
    rrect(ctx, cx - 4, cy - 8, 5, 16, 1.5, IRON, OUTLINE, 1.5);
    rrect(ctx, cx + 10, cy - 9.5, 4.5, 19, 1.5, IRON, OUTLINE, 1.5);
    // wide dark bell opening
    ell(ctx, cx + 26, cy, 4.2, 15, '#1d1814', OUTLINE, 2.2);
    ell(ctx, cx + 25.5, cy, 2.4, 9.5, '#683622');
    // rear hammer & flint cap
    circ(ctx, cx - 15, cy, 5.2, IRON_DARK, OUTLINE, 1.8);
    circ(ctx, cx - 15, cy, 2, '#e6a844');
  } else if (kind === 'quake') {
    // Seismic Slammer: upright heavy brass-iron hydraulic ground-pounder piston (rotation = 0)
    // 4 heavy diagonal hydraulic stabilizer struts
    for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      line(ctx, cx + sx * 9, cy + sy * 9, cx + sx * 21, cy + sy * 21, OUTLINE, 8.2);
      line(ctx, cx + sx * 9, cy + sy * 9, cx + sx * 21, cy + sy * 21, BRASS_DARK, 4.6);
      circ(ctx, cx + sx * 21, cy + sy * 21, 4.2, IRON, OUTLINE, 1.6);
    }
    // outer heavy steel hammer ring
    circ(ctx, cx, cy, 16.5, IRON, OUTLINE, 2.6);
    circ(ctx, cx, cy, 12.6, '#625a52', OUTLINE, 2);
    // hydraulic brass piston cap + bolts
    circ(ctx, cx, cy, 8.4, BRASS, OUTLINE, 2.2);
    circ(ctx, cx - 2.4, cy - 2.4, 2.8, BRASS_LIGHT);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      circ(ctx, cx + Math.cos(a) * 14.5, cy + Math.sin(a) * 14.5, 1.8, LAVA_HOT, OUTLINE, 0.9);
    }
  } else if (kind === 'frost') {
    // Frost Spire: upright symmetric cluster of glacial shards (rotation = 0)
    poly(ctx, [[cx - 17, cy + 16], [cx + 17, cy + 16], [cx + 12, cy + 6], [cx - 12, cy + 6]], STONE_DARK, OUTLINE, 2);
    const shard = (x, y, len, w, ang, fill) => {
      const dx = Math.cos(ang), dy = Math.sin(ang), px = -dy, py = dx;
      poly(ctx, [[x + px * w, y + py * w], [x + dx * len, y + dy * len], [x - px * w, y - py * w]], fill, OUTLINE, 2);
      line(ctx, x, y, x + dx * len * 0.9, y + dy * len * 0.9, ICE_WHITE, 1.8);
    };
    shard(cx - 8, cy + 7, 23, 6.2, -2.25, '#6d99aa');
    shard(cx + 8, cy + 7, 23, 6.2, -0.89, '#6d99aa');
    shard(cx - 5, cy + 7, 28, 7, -1.9, ICE_MID);
    shard(cx + 5, cy + 7, 28, 7, -1.24, ICE_MID);
    shard(cx, cy + 6, 33, 8.6, -Math.PI / 2, ICE_LIGHT);
    circ(ctx, cx, cy + 4, 6.8, ICE_LIGHT, OUTLINE, 2);
    circ(ctx, cx - 2, cy + 2, 2.3, '#ffffff');
    ell(ctx, cx, cy + 14.5, 11.5, 3.6, ICE_WHITE);
  } else if (kind === 'beam') {
    // Sunbeam Reliquary: brass lens housing, solar cooling fins, ruby-amber focusing lens (+x)
    rrect(ctx, cx - 20, cy - 10, 32, 20, 6, '#6e5638', OUTLINE, 2.4);
    rrect(ctx, cx - 18, cy - 8, 28, 6.4, 3, '#8a6f47');
    for (let i = 0; i < 3; i++) {
      rrect(ctx, cx - 16 + i * 8.4, cy - 17, 4.6, 34, 1.8, i % 2 ? BRASS : '#96702f', OUTLINE, 1.6);
    }
    poly(ctx, [[cx + 12, cy - 9], [cx + 26, cy - 13.5], [cx + 26, cy + 13.5], [cx + 12, cy + 9]], IRON, OUTLINE, 2.4);
    ell(ctx, cx + 26, cy, 4.2, 13.5, '#4a2c28', OUTLINE, 1.8);
    ell(ctx, cx + 26.8, cy, 2.8, 9, '#d89a4a');
    ell(ctx, cx + 27.6, cy - 2.4, 1.3, 3.8, '#fff0c4');
    circ(ctx, cx - 12, cy, 4.4, accent, OUTLINE, 1.5);
  } else if (kind === 'nova') {
    // Soul Nova: upright stone obelisk inside rune circle, floating amber core (rotation = 0)
    circ(ctx, cx, cy, 20, null, alpha(accent, 0.92), 2.8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      circ(ctx, cx + Math.cos(a) * 20, cy + Math.sin(a) * 20, 2.3, accent, OUTLINE, 1);
    }
    poly(ctx, [[cx - 10, cy + 15], [cx + 10, cy + 15], [cx + 5.6, cy - 11], [cx - 5.6, cy - 11]], STONE, OUTLINE, 2.3);
    poly(ctx, [[cx - 5.6, cy - 11], [cx + 5.6, cy - 11], [cx, cy - 21]], STONE_DARK, OUTLINE, 2);
    line(ctx, cx, cy - 10, cx, cy + 14, STONE_DARK, 2);
    circ(ctx, cx, cy - 2, 5.8, accent, OUTLINE, 1.8);
    circ(ctx, cx - 1.8, cy - 3.8, 2, '#f6e8c8');
    poly(ctx, [[cx - 18, cy + 14], [cx - 12, cy + 14], [cx - 15.5, cy - 4]], '#7d8478', OUTLINE, 1.8);
    poly(ctx, [[cx + 12, cy + 14], [cx + 18, cy + 14], [cx + 15.5, cy - 4]], '#7d8478', OUTLINE, 1.8);
  } else if (kind === 'sniper') {
    // Widow Rail: ultra-long rail barrel, magnetic coils, scope, wooden stock (+x)
    poly(ctx, [[cx - 24, cy + 4.5], [cx - 11, cy - 3.4], [cx + 2, cy - 3.4], [cx + 2, cy + 4.5], [cx - 16, cy + 9]], WOOD, OUTLINE, 2.2);
    rrect(ctx, cx - 6, cy - 4.2, 36, 5.8, 2, IRON, OUTLINE, 2);
    rrect(ctx, cx - 6, cy - 4, 36, 2.2, 1, IRON_LIGHT);
    rrect(ctx, cx + 26, cy - 6.2, 6.8, 9.8, 1.8, IRON_DARK, OUTLINE, 1.7);
    line(ctx, cx + 29.4, cy - 6, cx + 29.4, cy + 3.4, BRASS_LIGHT, 2);
    // magnetic coil collars
    for (const xx of [4, 12, 20]) rrect(ctx, cx + xx, cy - 6.2, 3.2, 9.8, 1, BRASS, OUTLINE, 1.1);
    // scope
    rrect(ctx, cx - 10, cy - 13.5, 19, 6.2, 3, IRON_DARK, OUTLINE, 1.8);
    ell(ctx, cx + 9.2, cy - 10.4, 2.2, 3, ICE_LIGHT, OUTLINE, 1.2);
    line(ctx, cx - 4, cy - 7.5, cx - 4, cy - 4, IRON, 2.8);
    line(ctx, cx + 4, cy - 7.5, cx + 4, cy - 4, IRON, 2.8);
    circ(ctx, cx - 1, cy - 16.5, 2.5, BRASS, OUTLINE, 1.2);
    // bipod legs
    line(ctx, cx + 16, cy + 2, cx + 12, cy + 16, IRON, 3.4);
    line(ctx, cx + 16, cy + 2, cx + 22, cy + 16, IRON, 3.4);
    circ(ctx, cx - 17, cy + 2, 3.4, accent, OUTLINE, 1.3);
  } else if (kind === 'acid') {
    // Bile Lobber: bubbling green vat, vent chimney, spray nozzle (+x)
    rrect(ctx, cx - 22, cy - 15, 30, 30, 8, '#5a6b38', OUTLINE, 2.4);
    rrect(ctx, cx - 20, cy - 4, 26, 17, 7, '#778c48');
    ell(ctx, cx - 7, cy - 4, 13, 3.8, '#9ab260');
    circ(ctx, cx - 13, cy + 5, 3.2, alpha('#d8eaac', 0.85));
    circ(ctx, cx - 4, cy + 10, 2.4, alpha('#d8eaac', 0.85));
    circ(ctx, cx - 9, cy - 1, 1.9, '#edf6d0');
    line(ctx, cx - 22, cy - 10.5, cx + 8, cy - 10.5, IRON, 3.4);
    line(ctx, cx - 22, cy + 11.5, cx + 8, cy + 11.5, IRON, 3.4);
    rrect(ctx, cx - 18, cy - 22, 8, 9.5, 2, IRON, OUTLINE, 1.8);
    ell(ctx, cx - 14, cy - 22, 4, 2.2, '#1f241c');
    poly(ctx, [[cx + 8, cy - 5], [cx + 29, cy - 8.8], [cx + 29, cy + 8.8], [cx + 8, cy + 5]], '#6e7a52', OUTLINE, 2.2);
    ell(ctx, cx + 29, cy, 3.2, 8.8, '#2e3620', OUTLINE, 1.8);
    circ(ctx, cx + 30, cy + 3, 2.2, '#a9bd6e');
    circ(ctx, cx + 31, cy - 3.6, 1.7, '#c4d68c');
  } else if (kind === 'shredder') {
    // Saw Shredder: upright RADIAL SYMMETRIC spinning saw ring (rotation = 0 / engine spins!)
    ctx.fillStyle = IRON_LIGHT; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2; ctx.lineJoin = 'round';
    ctx.beginPath();
    const teeth = 12;
    for (let i = 0; i < teeth; i++) {
      const a = (i / teeth) * Math.PI * 2;
      const aTip = a + 0.14;
      const aIn = a + Math.PI / teeth;
      const x1 = cx + Math.cos(a) * 19.5, y1 = cy + Math.sin(a) * 19.5;
      const x2 = cx + Math.cos(aTip) * 28, y2 = cy + Math.sin(aTip) * 28;
      const x3 = cx + Math.cos(aIn) * 18.5, y3 = cy + Math.sin(aIn) * 18.5;
      if (i === 0) ctx.moveTo(x1, y1); else ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2); ctx.lineTo(x3, y3);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    // flat tooth bevel ring
    circ(ctx, cx, cy, 17, '#949ca4', OUTLINE, 2.2);
    circ(ctx, cx, cy, 11.5, IRON, OUTLINE, 2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      circ(ctx, cx + Math.cos(a) * 8.2, cy + Math.sin(a) * 8.2, 1.9, BRASS_LIGHT, OUTLINE, 0.9);
    }
    circ(ctx, cx, cy, 4.6, '#b83c2c', OUTLINE, 1.5);
    circ(ctx, cx - 1, cy - 1, 1.6, '#f2d98c');
  } else if (kind === 'holy') {
    // Chapel Bell: upright timber belfry frame with brass sun disc & bell (rotation = 0)
    line(ctx, cx - 17, cy + 17, cx - 13, cy - 15, WOOD_DARK, 6);
    line(ctx, cx + 17, cy + 17, cx + 13, cy - 15, WOOD_DARK, 6);
    rrect(ctx, cx - 20, cy - 20, 40, 7.6, 3, WOOD, OUTLINE, 2.2);
    line(ctx, cx - 18, cy - 12.5, cx + 18, cy - 12.5, WOOD_DARK, 2.2);
    // sun disc finial
    circ(ctx, cx, cy - 24, 5.4, '#e0bc58', OUTLINE, 1.8);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      line(ctx, cx + Math.cos(a) * 6.4, cy - 24 + Math.sin(a) * 6.4,
        cx + Math.cos(a) * 9, cy - 24 + Math.sin(a) * 9, BRASS, 2);
    }
    // golden chapel bell
    ctx.beginPath();
    ctx.moveTo(cx, cy - 12.5);
    ctx.quadraticCurveTo(cx - 12, cy - 10, cx - 12.5, cy + 5);
    ctx.quadraticCurveTo(cx - 16, cy + 11, cx - 15.5, cy + 14);
    ctx.lineTo(cx + 15.5, cy + 14);
    ctx.quadraticCurveTo(cx + 16, cy + 11, cx + 12.5, cy + 5);
    ctx.quadraticCurveTo(cx + 12, cy - 10, cx, cy - 12.5);
    ctx.closePath();
    ctx.fillStyle = '#c9a13e'; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.4; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 7, cy - 9.5); ctx.quadraticCurveTo(cx - 10, cy, cx - 10.5, cy + 10.5);
    ctx.strokeStyle = '#efd282'; ctx.lineWidth = 3.4; ctx.stroke();
    line(ctx, cx - 15.5, cy + 14, cx + 15.5, cy + 14, '#8e6a26', 4);
    circ(ctx, cx, cy + 17.6, 3.6, '#8a6a2e', OUTLINE, 1.6);
  } else {
    rrect(ctx, cx - 16, cy - 8, 36, 16, 4, WOOD, OUTLINE, 2.2);
    poly(ctx, [[cx + 18, cy - 6.5], [cx + 31, cy], [cx + 18, cy + 6.5]], accent, OUTLINE, 2);
    circ(ctx, cx - 9, cy, 7, IRON, OUTLINE, 2);
    circ(ctx, cx - 9, cy, 2.8, accent);
  }
}

const KIND_ALIASES = {
  gatling: 'gatling', repeater: 'gatling', minigun: 'gatling',
  harpoon: 'harpoon',
  hydro: 'hydro', hydrojet: 'hydro', tidal: 'hydro',
  torpedo: 'torpedo', depth: 'torpedo',
  coral: 'coral', shockspire: 'coral', reef: 'coral',
  magma: 'magma', lava: 'magma',
  flak: 'flak',
  blowdart: 'venom', venom: 'venom', dart: 'venom',
  cryo: 'cryo', cryolance: 'cryo', glacier: 'cryo',
  scatter: 'scatter', blunderbuss: 'scatter', shotgun: 'scatter',
  quake: 'quake', seismic: 'quake', slammer: 'quake',
  ballista: 'stream', crossbow: 'stream', bolt: 'stream', arrows: 'stream', archer: 'stream',
  cannon: 'shell', bombard: 'shell', artillery: 'shell',
  tesla: 'zap', lightning: 'zap', coil: 'zap', arc: 'zap', chain: 'zap',
  flamethrower: 'cone', flamer: 'cone', flame: 'cone', fire: 'cone', dragon: 'cone',
  frost: 'frost', ice: 'frost', crystal: 'frost', freeze: 'frost',
  mortar: 'mortar', catapult: 'mortar', trebuchet: 'mortar',
  laser: 'beam', beam: 'beam', prism: 'beam', ray: 'beam',
  nova: 'nova', obelisk: 'nova', pulse: 'nova', shockwave: 'nova',
  sniper: 'sniper', rifle: 'sniper', marksman: 'sniper', railgun: 'sniper', rail: 'sniper',
  acid: 'acid', poison: 'acid', toxic: 'acid', sprayer: 'acid', bile: 'acid',
  shredder: 'shredder', saw: 'shredder',
  holy: 'holy', bell: 'holy', chapel: 'holy', sanctum: 'holy', dawn: 'holy',
};

function kindOf(weapon) {
  const k = String((weapon && weapon.kind) || '').toLowerCase();
  if (ALL_KINDS.includes(k)) return k;
  const id = String((weapon && weapon.id) || '').toLowerCase().replace(/[^a-z]/g, '');
  if (KIND_ALIASES[id]) return KIND_ALIASES[id];
  for (const key of Object.keys(KIND_ALIASES)) if (id.includes(key)) return KIND_ALIASES[key];
  return 'stream';
}

function drawMergeTierBase(ctx, cx, cy, tier, accent) {
  if (tier <= 0) return;
  const trim = tier >= 3 ? '#e8c252' : tier === 2 ? '#78bdd6' : '#c79648';
  const rimDark = tier >= 3 ? '#6b4c18' : tier === 2 ? '#2c4c5c' : '#4f3b1e';
  const r = 29 + tier * 2.4;

  // Outer armored bastion shadow & ring
  circ(ctx, cx, cy + 2.5, r + 2, 'rgba(18,14,10,0.45)');
  circ(ctx, cx, cy, r + 1.5, rimDark, OUTLINE, 2.4);
  circ(ctx, cx, cy, r - 1.5, trim, OUTLINE, 1.8);

  // Corner armor bastions / lugs
  const lugs = tier >= 3 ? 8 : 4;
  for (let i = 0; i < lugs; i++) {
    const a = (i / lugs) * Math.PI * 2 + Math.PI / 4;
    const lx = cx + Math.cos(a) * (r + 1.2);
    const ly = cy + Math.sin(a) * (r + 1.2);
    circ(ctx, lx, ly, tier >= 3 ? 3.8 : 3.2, i % 2 === 0 ? trim : IRON_LIGHT, OUTLINE, 1.4);
  }

  // Tier 2+: twin side armor plates
  if (tier >= 2) {
    for (const sgn of [-1, 1]) {
      rrect(ctx, cx - 10, cy + sgn * (r - 2) - 3.5, 20, 7, 2.5, IRON_DARK, OUTLINE, 1.8);
      rrect(ctx, cx - 6, cy + sgn * (r - 2) - 1.8, 12, 3.6, 1.2, trim);
    }
  }

  // Tier 3: twin trailing war-banners on rear flanks
  if (tier >= 3) {
    for (const sgn of [-1, 1]) {
      poly(ctx, [
        [cx - 22, cy + sgn * 16],
        [cx - 38, cy + sgn * 22],
        [cx - 34, cy + sgn * 14],
        [cx - 39, cy + sgn * 9],
        [cx - 22, cy + sgn * 9],
      ], '#a83c2c', OUTLINE, 1.8);
      line(ctx, cx - 24, cy + sgn * 13, cx - 34, cy + sgn * 15, '#f2cc4b', 1.8);
    }
    // Inner arcane/gilded halo ring
    circ(ctx, cx, cy, r - 4.5, null, alpha(accent || '#f2cc4b', 0.65), 1.8);
  }
}

function drawMergeTierWeaponExtras(ctx, kind, accentHex, cx, cy, tier) {
  if (tier <= 0) return;
  const accent = col(accentHex, BRASS);
  const trim = tier >= 3 ? '#f2cc4b' : tier === 2 ? '#8ed0e8' : '#d4a24c';

  if (kind === 'shell') {
    // Cannon: Tier 1 twin flanking barrels -> Tier 2 cluster rack -> Tier 3 mega heavy siege barrel
    for (const sgn of [-1, 1]) {
      const len = tier >= 3 ? 28 : 22;
      rrect(ctx, cx - 6, cy + sgn * 12.5 - 3.2, len, 6.4, 2, IRON_DARK, OUTLINE, 1.8);
      rrect(ctx, cx - 4, cy + sgn * 12.5 - 2.6, len - 4, 2.2, 1, IRON_LIGHT);
      rrect(ctx, cx + len - 9, cy + sgn * 12.5 - 4, 4.5, 8, 1.4, trim, OUTLINE, 1.3);
    }
    if (tier >= 2) {
      // Cluster ordnance rack on rear
      for (const dy of [-9, 0, 9]) {
        circ(ctx, cx - 17, cy + dy, 4.2, '#3a3e44', OUTLINE, 1.5);
        circ(ctx, cx - 18, cy + dy - 1, 1.4, trim);
      }
    }
    if (tier >= 3) {
      // Heavy mega-barrel shroud + gilded muzzle crown
      rrect(ctx, cx - 8, cy - 11.5, 38, 23, 4, IRON, OUTLINE, 2.4);
      rrect(ctx, cx - 6, cy - 9.8, 34, 6.5, 2, IRON_LIGHT);
      rrect(ctx, cx + 22, cy - 13, 9, 26, 2.5, trim, OUTLINE, 2);
      ell(ctx, cx + 31.5, cy, 3.6, 9.5, '#14161a', OUTLINE, 1.6);
      rrect(ctx, cx + 2, cy - 12.5, 6, 25, 2, trim, OUTLINE, 1.6);
    }
  } else if (kind === 'stream') {
    // Ballista: Tier 1 reinforced dual-bolt -> Tier 2 triple fan bolts -> Tier 3 gilded Rail-Lance
    for (const sgn of [-1, 1]) {
      const a = sgn * 0.14;
      const bx = cx + 28, by = cy + sgn * 8;
      line(ctx, cx - 4, cy + sgn * 4, bx, by, '#e8dcc0', 2.8);
      poly(ctx, [[bx - 4, by - 3.6], [bx + 6, by + a * 6], [bx - 4, by + 3.6]], trim, OUTLINE, 1.3);
    }
    if (tier >= 2) {
      // Heavy brass cross-rail & bow brace
      rrect(ctx, cx + 6, cy - 19, 5.5, 38, 2, trim, OUTLINE, 1.7);
      circ(ctx, cx + 9, cy - 18, 3.4, IRON_LIGHT, OUTLINE, 1.3);
      circ(ctx, cx + 9, cy + 18, 3.4, IRON_LIGHT, OUTLINE, 1.3);
    }
    if (tier >= 3) {
      // Rail-lance twin forward accelerator prongs
      for (const sgn of [-1, 1]) {
        rrect(ctx, cx - 4, cy + sgn * 8 - 2.6, 38, 5.2, 1.8, IRON_DARK, OUTLINE, 1.8);
        line(ctx, cx + 2, cy + sgn * 8, cx + 31, cy + sgn * 8, '#f2cc4b', 2);
      }
      poly(ctx, [[cx + 22, cy - 5.5], [cx + 38, cy], [cx + 22, cy + 5.5]], '#fff0b8', OUTLINE, 1.8);
    }
  } else if (kind === 'zap') {
    // Tesla: Tier 1 twin flank coils -> Tier 2 4-prong crown -> Tier 3 storm ring + 6 nodes
    const nodes = tier >= 3 ? 6 : tier === 2 ? 4 : 2;
    const rad = tier >= 3 ? 25 : 22;
    if (tier >= 2) circ(ctx, cx, cy - 2, rad, null, trim, 2.2);
    for (let i = 0; i < nodes; i++) {
      const a = (i / nodes) * Math.PI * 2 + (tier === 1 ? 0 : Math.PI / nodes);
      const nx = cx + Math.cos(a) * rad, ny = cy - 2 + Math.sin(a) * rad;
      line(ctx, cx, cy - 6, nx, ny, IRON_LIGHT, 2.4);
      circ(ctx, nx, ny, tier >= 3 ? 4.2 : 3.4, trim, OUTLINE, 1.4);
    }
    if (tier >= 3) {
      circ(ctx, cx, cy - 13, 12.5, trim, OUTLINE, 2.4);
      circ(ctx, cx - 3, cy - 16, 4, '#fff8d8');
    }
  } else if (kind === 'frost') {
    // Frost: extra crystal shards & outer glacial crown
    const extra = tier >= 3 ? 6 : tier === 2 ? 4 : 2;
    for (let i = 0; i < extra; i++) {
      const a = (i / extra) * Math.PI * 2 - Math.PI / 2;
      const sx = cx + Math.cos(a) * 18, sy = cy + Math.sin(a) * 18;
      const tx = cx + Math.cos(a) * (27 + tier * 2), ty = cy + Math.sin(a) * (27 + tier * 2);
      const px = -Math.sin(a) * 4, py = Math.cos(a) * 4;
      poly(ctx, [[sx + px, sy + py], [tx, ty], [sx - px, sy - py]], tier >= 3 ? ICE_WHITE : ICE_LIGHT, OUTLINE, 1.6);
    }
    if (tier >= 2) circ(ctx, cx, cy + 2, 23, null, ICE_WHITE, 2);
  } else if (kind === 'cone') {
    // Flamer: Tier 1 side tanks -> Tier 2 twin split nozzles -> Tier 3 triple inferno jets
    for (const sgn of [-1, 1]) {
      rrect(ctx, cx - 18, cy + sgn * 16 - 4, 18, 8, 3, '#a64d32', OUTLINE, 1.8);
      if (tier >= 2) {
        poly(ctx, [[cx + 10, cy + sgn * 9 - 3.5], [cx + 30, cy + sgn * 15 - 4], [cx + 30, cy + sgn * 15 + 4], [cx + 10, cy + sgn * 9 + 3.5]], IRON, OUTLINE, 1.8);
        circ(ctx, cx + 31, cy + sgn * 15, 2.8, LAVA_HOT);
      }
    }
    if (tier >= 3) {
      rrect(ctx, cx + 4, cy - 12, 7, 24, 2, trim, OUTLINE, 1.7);
      circ(ctx, cx + 33, cy, 4.2, LAVA_CORE, OUTLINE, 1.3);
    }
  } else if (kind === 'gatling') {
    // Gatling: Tier 1 dual drum -> Tier 2 heavy shield -> Tier 3 twin flank rotary pods
    rrect(ctx, cx - 20, cy + 6, 17, 11, 3, BRASS_DARK, OUTLINE, 1.8);
    if (tier >= 2) {
      rrect(ctx, cx + 4, cy - 14.5, 6.5, 29, 2, trim, OUTLINE, 1.8);
    }
    if (tier >= 3) {
      for (const sgn of [-1, 1]) {
        rrect(ctx, cx + 2, cy + sgn * 14 - 3.4, 30, 6.8, 2, BRASS, OUTLINE, 1.7);
        rrect(ctx, cx + 24, cy + sgn * 14 - 4.4, 5, 8.8, 1.4, trim, OUTLINE, 1.4);
      }
    }
  } else if (kind === 'mortar' || kind === 'magma') {
    // Mortar / Magma: side spare shells + reinforced crown rim
    for (const sgn of [-1, 1]) {
      circ(ctx, cx + 18, cy + sgn * 14, 5.2, kind === 'magma' ? LAVA_MID : '#3c4145', OUTLINE, 1.6);
      circ(ctx, cx + 17, cy + sgn * 14 - 1.2, 1.8, trim);
    }
    if (tier >= 2) {
      rrect(ctx, cx - 18, cy - 16, 10, 32, 3, IRON_DARK, OUTLINE, 1.8);
      rrect(ctx, cx - 16, cy - 12, 6, 24, 2, trim);
    }
    if (tier >= 3) {
      circ(ctx, cx, cy, 24, null, trim, 2.4);
    }
  } else if (kind === 'harpoon' || kind === 'cryo' || kind === 'sniper' || kind === 'venom') {
    // Piercing lances: flanking twin spears/rails
    for (const sgn of [-1, 1]) {
      const yOff = sgn * (tier >= 2 ? 11 : 9);
      line(ctx, cx - 6, cy + yOff, cx + 28 + tier * 2, cy + yOff, IRON_LIGHT, 2.8);
      poly(ctx, [[cx + 24 + tier * 2, cy + yOff - 3.6], [cx + 34 + tier * 2, cy + yOff], [cx + 24 + tier * 2, cy + yOff + 3.6]], trim, OUTLINE, 1.4);
    }
    if (tier >= 3) {
      rrect(ctx, cx + 2, cy - 15, 6, 30, 2, trim, OUTLINE, 1.7);
    }
  } else {
    // All other weapons: distinct armored side plates, extra nodes & gilded crown
    for (const sgn of [-1, 1]) {
      rrect(ctx, cx - 6, cy + sgn * 15 - 3, 22 + tier * 2, 6, 2, IRON_DARK, OUTLINE, 1.7);
      circ(ctx, cx + 15 + tier * 2, cy + sgn * 15, 3, trim, OUTLINE, 1.3);
    }
    if (tier >= 2) circ(ctx, cx, cy, 24, null, trim, 2);
    if (tier >= 3) {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        circ(ctx, cx + Math.cos(a) * 26, cy + Math.sin(a) * 26, 3, accent, OUTLINE, 1.3);
      }
    }
  }
}

function turretCanvas(kind, accent) {
  // Old weapon sprites restored (user: no crystals): stone/wood plinth +
  // distinct weapon silhouette per kind, directed kinds point RIGHT (+x).
  const c = mkCanvas(144, 144);
  const ctx = c.getContext('2d');
  ctx.scale(2, 2);
  turretBase(ctx, 36, 36, kind, accent);
  drawTurretWeapon(ctx, kind, accent, 36, 36);
  return c;
}

function turretTierCanvas(kind, accent, tier) {
  const t = Math.max(1, Math.min(3, Math.floor(Number(tier) || 1)));
  const c = mkCanvas(168, 168);
  const ctx = c.getContext('2d');
  ctx.scale(2, 2);
  drawMergeTierBase(ctx, 42, 42, t, accent);
  turretBase(ctx, 42, 42, kind, accent);
  drawTurretWeapon(ctx, kind, accent, 42, 42);
  drawMergeTierWeaponExtras(ctx, kind, accent, 42, 42, t);
  return c;
}

export function ensureTurretTierTexture(scene, weapon, mergeTier = 0) {
  if (!weapon || !weapon.id) return 'turret_ballista';
  const t = Math.max(0, Math.min(3, Math.floor(Number(mergeTier) || 0)));
  if (t <= 0) return 'turret_' + weapon.id;
  const key = `turret_${weapon.id}_m${t}`;
  if (scene && !scene.textures.exists(key)) {
    addCanvas(scene, key, turretTierCanvas(kindOf(weapon), weapon.color, t));
  }
  return key;
}

// ------------------------------------------------ road trap / hole sprites
// 112x84 canvas, 4 fill stages (0 = empty chasm -> 3 = brimming full!)

function drawTrapPit(ctx, w, h, stage) {
  const cx = w * 0.5, cy = h * 0.53;
  // ground shadow + outer excavated dirt berm
  ell(ctx, cx, cy + 5, 51, 34, 'rgba(16,10,6,0.42)');
  ell(ctx, cx, cy, 49, 32, '#5c462e', OUTLINE, 2.8);
  // sculpted flat-lit top ridge around north/west berm
  ell(ctx, cx - 2, cy - 3, 45.5, 29, '#7a5e3f');
  ell(ctx, cx, cy, 42, 26.5, '#664e34', OUTLINE, 2);
  // scattered dirt pebbles & grass tufts along outer berm
  const pebbles = [[-40, -10, 4], [-34, 18, 3.6], [36, 17, 4.4], [41, -7, 3.4], [-14, -26, 3], [22, -24, 3.4], [8, 25, 3.6], [-26, 22, 2.8]];
  for (const [px, py, pr] of pebbles) circ(ctx, cx + px, cy + py, pr, '#8a7254', OUTLINE, 1.3);
  for (const [gx, gy] of [[-43, 6], [42, 8], [-22, -25], [30, -20]]) {
    line(ctx, cx + gx, cy + gy, cx + gx - 3, cy + gy - 6, '#485c3a', 2.2);
    line(ctx, cx + gx, cy + gy, cx + gx + 3, cy + gy - 5, '#5a7246', 2);
  }
  // warning stake & propped shovel on upper rim
  line(ctx, cx + 38, cy - 12, cx + 44, cy - 31, WOOD_DARK, 4.2);
  line(ctx, cx + 38, cy - 12, cx + 44, cy - 31, WOOD_LIGHT, 2.2);
  poly(ctx, [[cx + 42, cy - 32], [cx + 48, cy - 29], [cx + 49, cy - 22], [cx + 40, cy - 25]], IRON_LIGHT, OUTLINE, 1.3);
  line(ctx, cx - 42, cy - 10, cx - 46, cy - 24, WOOD_DARK, 4);
  poly(ctx, [[cx - 48, cy - 24], [cx - 42, cy - 21], [cx - 44, cy - 17]], '#a83c2a', OUTLINE, 1.1);

  // stepped recessed strata descending into pitch-dark pit shaft
  ell(ctx, cx, cy, 36, 22, '#3d2d1d', OUTLINE, 2.4);
  ell(ctx, cx, cy + 2.5, 31, 18.2, '#2a1e13');
  ell(ctx, cx, cy + 4.8, 25, 14, '#18100a');
  ell(ctx, cx, cy + 6.5, 18, 9.5, '#0b0704');

  // inward-angled sharpened timber/iron stakes ringing the pit rim
  ctx.save();
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.14;
    const rx = cx + Math.cos(a) * 35.5, ry = cy + Math.sin(a) * 21.5;
    const ix = cx + Math.cos(a) * 22.5, iy = cy + Math.sin(a) * 13 + 3;
    const px = -Math.sin(a) * 3.1, py = Math.cos(a) * 2.1;
    poly(ctx, [[rx + px, ry + py], [ix, iy], [rx - px, ry - py]], i % 3 === 0 ? IRON_LIGHT : '#c8b48c', OUTLINE, 1.4);
  }
  ctx.restore();

  // progressive bone/skull/shield fill (0..3)
  if (stage >= 1) {
    drawMiniBone(ctx, cx - 8, cy + 7, 13, 0.35, BONE_SHADE);
    drawMiniBone(ctx, cx + 9, cy + 6, 12, -0.5, BONE_SHADE);
    drawMiniSkull(ctx, cx - 2, cy + 5, 5.2, 0.2, BONE_SHADE);
  }
  if (stage >= 2) {
    drawMiniSkull(ctx, cx + 12, cy + 2, 5.8, -0.35, BONE);
    drawMiniSkull(ctx, cx - 14, cy + 2, 5.5, 0.45, BONE);
    drawMiniBone(ctx, cx, cy - 2, 16, -0.15, BONE);
    // broken wooden shield inside
    poly(ctx, [[cx + 1, cy + 9], [cx + 9, cy + 1], [cx + 14, cy + 8], [cx + 6, cy + 12]], '#7a5636', OUTLINE, 1.4);
    line(ctx, cx + 3, cy + 8, cx + 11, cy + 4, IRON_LIGHT, 1.5);
  }
  if (stage >= 3) {
    // brimming mound spilling slightly over rim!
    ell(ctx, cx, cy - 1, 29, 17, '#a89a7a', OUTLINE, 1.8);
    drawMiniBone(ctx, cx - 16, cy - 3, 16, 0.55, BONE);
    drawMiniBone(ctx, cx + 16, cy - 5, 16, -0.4, BONE);
    drawMiniBone(ctx, cx - 4, cy + 6, 18, 0.1, BONE);
    drawMiniSkull(ctx, cx - 11, cy + 2, 6.4, 0.25, BONE);
    drawMiniSkull(ctx, cx + 10, cy + 1, 6.6, -0.25, BONE);
    drawMiniSkull(ctx, cx, cy - 6, 7.2, 0.08, '#fbf4e2');
    // protruding rusted sword blade
    line(ctx, cx + 14, cy - 1, cx + 24, cy - 16, IRON_LIGHT, 3.2);
    line(ctx, cx + 17, cy - 10, cx + 23, cy - 7, BRASS, 2.6);
  }
}

function drawTrapWhirlpool(ctx, w, h, stage) {
  const cx = w * 0.5, cy = h * 0.53;
  // wet dark seabed crater rim
  ell(ctx, cx, cy + 5, 51, 34, 'rgba(10,20,26,0.42)');
  ell(ctx, cx, cy, 49, 32, '#2d4650', OUTLINE, 2.8);
  ell(ctx, cx, cy, 42, 26.5, '#193a46', OUTLINE, 2);
  // jagged barnacle rim rocks
  for (const [rx, ry, rw, rh, fc] of [[-41, -6, 9, 7, '#4a5c64'], [-28, 22, 10, 6.5, '#52686e'], [36, 16, 11, 7, '#42565e'], [42, -9, 9, 7, '#586e76'], [0, -28, 12, 6, '#485c62'], [-18, -24, 7, 5, '#c96c62']]) {
    ell(ctx, cx + rx, cy + ry, rw, rh, fc, OUTLINE, 1.8);
    if (rx !== -18) circ(ctx, cx + rx + 2, cy + ry - 1, 2.2, '#dfd6be', OUTLINE, 0.9);
  }
  // flat layered swirling teal-navy water bands
  ell(ctx, cx, cy + 1, 37, 23, '#1a4c5e');
  ell(ctx, cx, cy + 2.5, 30, 18, '#143848');
  ell(ctx, cx, cy + 4, 21, 12.2, '#0b222e');
  ell(ctx, cx, cy + 5, 11.5, 6.4, '#051018');
  // thick crisp swirling foam arcs
  ellArc(ctx, cx, cy + 1, 34, 20.5, 0.2, 2.1, TEAL_LIGHT, 3.6);
  ellArc(ctx, cx, cy + 1, 34, 20.5, 3.3, 5.2, '#a8dee2', 3.2);
  ellArc(ctx, cx, cy + 2, 24, 14.5, 1.3, 3.4, TEAL_LIGHT, 3);
  ellArc(ctx, cx, cy + 2, 24, 14.5, 4.4, 6.2, '#d8f2f2', 2.8);
  ellArc(ctx, cx, cy + 3.5, 15, 8.8, 0.4, 2.6, '#d8f2f2', 2.2);

  if (stage >= 1) {
    // driftwood plank & skull swirling in
    line(ctx, cx - 18, cy + 4, cx - 6, cy + 9, WOOD, 4);
    drawMiniSkull(ctx, cx + 10, cy + 5, 4.8, 0.3, '#cad8ca');
  }
  if (stage >= 2) {
    line(ctx, cx + 6, cy - 8, cx + 22, cy - 2, WOOD_LIGHT, 4.2);
    drawMiniSkull(ctx, cx - 13, cy - 5, 5.2, -0.4, '#cad8ca');
    drawMiniBone(ctx, cx + 2, cy + 9, 13, 0.2, '#d6e2d6');
    // broken anchor prong
    line(ctx, cx - 4, cy + 4, cx + 4, cy - 5, IRON_LIGHT, 2.8);
  }
  if (stage >= 3) {
    // brimming vortex choked with planks, skulls & kelp
    line(ctx, cx - 22, cy - 8, cx + 16, cy + 10, WOOD, 5.6);
    line(ctx, cx + 20, cy - 10, cx - 14, cy + 11, WOOD_LIGHT, 5);
    drawMiniSkull(ctx, cx - 10, cy - 1, 6, 0.2, '#dce6dc');
    drawMiniSkull(ctx, cx + 11, cy + 2, 6, -0.3, '#dce6dc');
    drawMiniSkull(ctx, cx, cy - 5, 6.8, 0.05, '#f0f6ee');
    line(ctx, cx - 20, cy + 6, cx + 18, cy - 7, '#3f6e4e', 3);
  }
}

function drawTrapBriar(ctx, w, h, stage) {
  const cx = w * 0.5, cy = h * 0.53;
  // mossy carved earth pit
  ell(ctx, cx, cy + 5, 51, 34, 'rgba(12,18,10,0.42)');
  ell(ctx, cx, cy, 49, 32, '#3a4e32', OUTLINE, 2.8);
  ell(ctx, cx, cy - 2, 45, 28, '#4e663c');
  // temple rim stones around border
  for (const [rx, ry, ang] of [[-38, -8, -0.3], [-24, 21, 0.2], [28, 20, -0.2], [40, -6, 0.3], [0, -25, 0], [22, -23, 0.2]]) {
    ctx.save(); ctx.translate(cx + rx, cy + ry); ctx.rotate(ang);
    rrect(ctx, -8, -5, 16, 10, 2, '#7d8272', OUTLINE, 1.8);
    ctx.fillStyle = '#4e6a3c'; ctx.fillRect(-6, -4, 6, 3);
    ctx.restore();
  }
  // dark pit interior
  ell(ctx, cx, cy, 35, 21.5, '#2b2218', OUTLINE, 2.4);
  ell(ctx, cx, cy + 3, 27, 16, '#1a140e');
  ell(ctx, cx, cy + 5, 18, 10, '#0c0906');
  // curved dark vine thorns with crimson tips ringing inward
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.2;
    const rx = cx + Math.cos(a) * 35, ry = cy + Math.sin(a) * 21;
    const tx = cx + Math.cos(a + 0.26) * 20, ty = cy + Math.sin(a + 0.26) * 12 + 2;
    const mx = cx + Math.cos(a + 0.08) * 29, my = cy + Math.sin(a + 0.08) * 18;
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 6.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(rx, ry); ctx.quadraticCurveTo(mx, my, tx, ty); ctx.stroke();
    ctx.strokeStyle = '#384c28'; ctx.lineWidth = 3.2;
    ctx.beginPath(); ctx.moveTo(rx, ry); ctx.quadraticCurveTo(mx, my, tx, ty); ctx.stroke();
    circ(ctx, tx, ty, 2.5, '#b8382c', OUTLINE, 0.9);
  }

  if (stage >= 1) {
    drawMiniSkull(ctx, cx - 4, cy + 5, 5, 0.25, BONE_SHADE);
    drawMiniBone(ctx, cx + 10, cy + 4, 12, -0.4, BONE_SHADE);
  }
  if (stage >= 2) {
    drawMiniSkull(ctx, cx + 11, cy - 1, 5.4, -0.3, BONE);
    drawMiniSkull(ctx, cx - 13, cy + 1, 5.2, 0.4, BONE);
    // tangled spear shaft
    line(ctx, cx - 16, cy + 7, cx + 15, cy - 6, WOOD_LIGHT, 2.6);
  }
  if (stage >= 3) {
    // brimming tangled brambles & skulls
    drawMiniSkull(ctx, cx - 10, cy + 2, 6, 0.15, BONE);
    drawMiniSkull(ctx, cx + 10, cy + 1, 6, -0.2, BONE);
    drawMiniSkull(ctx, cx, cy - 5, 6.8, 0.08, '#fbf4e2');
    for (let i = 0; i < 4; i++) {
      const a = i * 1.5;
      line(ctx, cx - Math.cos(a) * 26, cy - Math.sin(a) * 14, cx + Math.cos(a) * 26, cy + Math.sin(a) * 14, '#2e4422', 3.4);
      circ(ctx, cx + Math.cos(a) * 12, cy + Math.sin(a) * 6, 2.6, '#b8382c', OUTLINE, 0.8);
    }
  }
}

// -------------------------------------------------- 64x64 weapon icon URLs

const ICON_CACHE = new Map();

function drawTrapIcon(ctx, kind, accent) {
  const cx = 32, cy = 34;
  if (kind === 'whirlpool') {
    ell(ctx, cx, cy, 24, 17.5, '#2b4a56', OUTLINE, 2.8);
    ell(ctx, cx, cy, 19, 13.5, '#163c4c', OUTLINE, 2);
    ell(ctx, cx, cy + 1.5, 11, 7.2, '#081a24');
    ellArc(ctx, cx, cy, 17, 11.5, 0.1, 2.3, '#8ad2d8', 3.4);
    ellArc(ctx, cx, cy, 17, 11.5, 3.2, 5.4, '#d8f4f6', 3);
    ellArc(ctx, cx, cy + 1, 10, 6.5, 1.0, 3.8, '#e8f8f8', 2.4);
    drawMiniSkull(ctx, cx + 8, cy - 8, 5, 0.25, '#dce6dc');
    circ(ctx, cx - 17, cy - 8, 4.2, '#5a6e74', OUTLINE, 1.4);
    return;
  }
  if (kind === 'briar') {
    ell(ctx, cx, cy, 24, 17.5, '#3d5830', OUTLINE, 2.8);
    ell(ctx, cx, cy + 1, 18, 12.2, '#1d1610', OUTLINE, 2);
    ell(ctx, cx, cy + 2.5, 10.5, 6.5, '#0b0806');
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.15;
      const rx = cx + Math.cos(a) * 19, ry = cy + Math.sin(a) * 13;
      const tx = cx + Math.cos(a + 0.25) * 9, ty = cy + Math.sin(a + 0.25) * 6;
      line(ctx, rx, ry, tx, ty, OUTLINE, 5);
      line(ctx, rx, ry, tx, ty, '#466232', 2.6);
      circ(ctx, tx, ty, 2.2, '#c83a2c', OUTLINE, 0.8);
    }
    drawMiniSkull(ctx, cx, cy + 2, 5.2, 0.1, BONE);
    return;
  }
  // Dramatic spiked burrow-pit / hole icon!
  ell(ctx, cx, cy + 1.5, 25, 18.5, '#5a432a', OUTLINE, 2.8);
  ell(ctx, cx, cy - 1, 22.5, 16, '#846542');
  ell(ctx, cx, cy + 1, 18.5, 13, '#2e2014', OUTLINE, 2.2);
  ell(ctx, cx, cy + 2.8, 14, 9.5, '#110b06');
  ell(ctx, cx, cy + 4, 9, 5.6, '#050302');
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.12;
    const rx = cx + Math.cos(a) * 19.5, ry = cy + Math.sin(a) * 13.5;
    const tx = cx + Math.cos(a) * 10.5, ty = cy + Math.sin(a) * 7 + 1.5;
    const px = -Math.sin(a) * 2.4, py = Math.cos(a) * 1.8;
    poly(ctx, [[rx + px, ry + py], [tx, ty], [rx - px, ry - py]], i % 2 ? '#e2d2b0' : IRON_LIGHT, OUTLINE, 1.2);
  }
  drawMiniSkull(ctx, cx, cy + 4.5, 4.8, 0.15, BONE_SHADE);
  // shovel leaning upper-right
  line(ctx, cx + 17, cy - 10, cx + 21, cy - 23, WOOD_LIGHT, 3);
  poly(ctx, [[cx + 19, cy - 24], [cx + 24, cy - 22], [cx + 25, cy - 16], [cx + 18, cy - 18]], accent || IRON_LIGHT, OUTLINE, 1.2);
}

/**
 * Generates and caches a crisp 64x64 flat-shaded high-contrast PNG data URL
 * matching the weapon or road trap's actual sprite.
 * Accepts `(weaponObj)` or `(id, kind, color)`.
 */
export function getWeaponIconDataUrl(idOrWeapon, kindArg, colorArg) {
  if (typeof document === 'undefined') return null;

  let id = '', kind = '', color = '';
  if (idOrWeapon && typeof idOrWeapon === 'object') {
    id = String(idOrWeapon.id || '');
    kind = String(idOrWeapon.kind || kindArg || '');
    color = col(idOrWeapon.color || colorArg, BRASS);
  } else {
    id = String(idOrWeapon || '');
    kind = String(kindArg || '');
    color = col(colorArg, BRASS);
  }

  const lowerId = id.toLowerCase();
  const lowerKind = kind.toLowerCase();
  const isTrap = lowerKind === 'pit' || lowerKind === 'whirlpool' || lowerKind === 'briar' ||
    /burrow|pit|whirlpool|briar/.test(lowerId);

  let resolvedKind = kind;
  if (isTrap) {
    resolvedKind = /whirlpool/.test(lowerKind + lowerId) ? 'whirlpool'
      : /briar/.test(lowerKind + lowerId) ? 'briar' : 'pit';
  } else {
    resolvedKind = kindOf({ id, kind });
  }

  const cacheKey = `${id}|${resolvedKind}|${color}`;
  if (ICON_CACHE.has(cacheKey)) return ICON_CACHE.get(cacheKey);

  const c = mkCanvas(64, 64);
  const ctx = c.getContext('2d');

  // Dark slate medallion backing disc with flat highlight & colored accent rim
  circ(ctx, 32, 32, 30, OUTLINE);
  circ(ctx, 32, 32, 27.6, '#1f252b', color, 2.6);
  ctx.save();
  ctx.beginPath(); ctx.arc(32, 32, 26, 0, Math.PI * 2); ctx.clip();
  circ(ctx, 26, 22, 24, '#2b333a');
  ctx.restore();
  circ(ctx, 32, 32, 26.2, null, alpha(OUTLINE, 0.7), 1.4);

  if (isTrap) {
    drawTrapIcon(ctx, resolvedKind, color);
  } else {
    // Slightly zoomed turret weapon silhouette so it reads effortlessly at dock size
    const zoom = (resolvedKind === 'sniper' || resolvedKind === 'harpoon' || resolvedKind === 'cryo') ? 0.84
      : (resolvedKind === 'gatling' || resolvedKind === 'hydro' || resolvedKind === 'scatter' || resolvedKind === 'torpedo') ? 0.88
      : (resolvedKind === 'holy' || resolvedKind === 'frost' || resolvedKind === 'shredder') ? 0.86 : 0.9;
    ctx.save();
    ctx.translate(32, 32);
    ctx.scale(zoom, zoom);
    drawTurretWeapon(ctx, resolvedKind, color, 0, 0);
    ctx.restore();
  }

  let url = null;
  try { url = c.toDataURL('image/png'); } catch { url = null; }
  if (url) ICON_CACHE.set(cacheKey, url);
  return url;
}

// ------------------------------------------------------- projectiles & FX

function fxCanvas(w, h, draw) {
  const c = mkCanvas(w, h);
  draw(c.getContext('2d'), w, h);
  return c;
}

const FX_BUILDERS = {
  // --- Road trap / hole sprites (112x84, stages 0..3) ---
  trap_pit_0: () => fxCanvas(112, 84, (ctx, w, h) => drawTrapPit(ctx, w, h, 0)),
  trap_pit_1: () => fxCanvas(112, 84, (ctx, w, h) => drawTrapPit(ctx, w, h, 1)),
  trap_pit_2: () => fxCanvas(112, 84, (ctx, w, h) => drawTrapPit(ctx, w, h, 2)),
  trap_pit_3: () => fxCanvas(112, 84, (ctx, w, h) => drawTrapPit(ctx, w, h, 3)),
  trap_whirlpool_0: () => fxCanvas(112, 84, (ctx, w, h) => drawTrapWhirlpool(ctx, w, h, 0)),
  trap_whirlpool_1: () => fxCanvas(112, 84, (ctx, w, h) => drawTrapWhirlpool(ctx, w, h, 1)),
  trap_whirlpool_2: () => fxCanvas(112, 84, (ctx, w, h) => drawTrapWhirlpool(ctx, w, h, 2)),
  trap_whirlpool_3: () => fxCanvas(112, 84, (ctx, w, h) => drawTrapWhirlpool(ctx, w, h, 3)),
  trap_briar_0: () => fxCanvas(112, 84, (ctx, w, h) => drawTrapBriar(ctx, w, h, 0)),
  trap_briar_1: () => fxCanvas(112, 84, (ctx, w, h) => drawTrapBriar(ctx, w, h, 1)),
  trap_briar_2: () => fxCanvas(112, 84, (ctx, w, h) => drawTrapBriar(ctx, w, h, 2)),
  trap_briar_3: () => fxCanvas(112, 84, (ctx, w, h) => drawTrapBriar(ctx, w, h, 3)),

  // --- Existing projectiles ---
  proj_stream: () => fxCanvas(30, 12, (ctx) => {
    line(ctx, 3, 6, 22, 6, '#e3d7ba', 2.8);
    poly(ctx, [[21, 2.4], [29, 6], [21, 9.6]], IRON_LIGHT, OUTLINE, 1.3);
    poly(ctx, [[4, 6], [0.5, 1.6], [2.6, 6]], '#a03d2a', OUTLINE, 1);
    poly(ctx, [[4, 6], [0.5, 10.4], [2.6, 6]], '#a03d2a', OUTLINE, 1);
  }),
  proj_shell: () => fxCanvas(24, 16, (ctx) => {
    ell(ctx, 11, 8, 10, 6.4, IRON, OUTLINE, 1.8);
    ell(ctx, 8, 5.6, 4.6, 2.4, IRON_LIGHT);
    poly(ctx, [[19.5, 3.4], [23.4, 8], [19.5, 12.6]], '#33383c', OUTLINE, 1.3);
    line(ctx, 5, 2.6, 5, 13.4, BRASS, 2.4);
  }),
  proj_frost: () => fxCanvas(26, 14, (ctx) => {
    poly(ctx, [[1, 7], [10, 1.6], [25, 7], [10, 12.4]], '#a9c6cc', OUTLINE, 1.6);
    poly(ctx, [[10, 1.6], [25, 7], [10, 7]], '#cfe0e2');
    line(ctx, 4, 7, 22, 7, '#eef4ee', 1.8);
    circ(ctx, 5, 7, 2.2, '#7fa5b0', OUTLINE, 1);
  }),
  proj_mortar: () => fxCanvas(22, 22, (ctx) => {
    circ(ctx, 10, 12, 8.4, '#3c4145', OUTLINE, 1.9);
    circ(ctx, 7, 8.6, 2.6, IRON_LIGHT);
    poly(ctx, [[15, 5.4], [21, 1], [19.4, 8.6]], BRASS, OUTLINE, 1.3);
    poly(ctx, [[15.4, 17], [21, 20.6], [18.6, 13.6]], BRASS, OUTLINE, 1.3);
    line(ctx, 3.4, 16.6, 16, 18.4, '#a03d2a', 2.2);
  }),
  proj_acid: () => fxCanvas(20, 16, (ctx) => {
    ell(ctx, 10, 8, 8.4, 6.2, '#77894a', OUTLINE, 1.7);
    ell(ctx, 7.4, 5.6, 3.6, 2.2, '#a9bd6e');
    circ(ctx, 13, 9.6, 2, '#93a95e');
    circ(ctx, 2.6, 11, 2.2, '#93a95e', OUTLINE, 1);
    circ(ctx, 17.6, 4.6, 1.7, '#a9bd6e', OUTLINE, 1);
  }),
  proj_sniper: () => fxCanvas(34, 8, (ctx) => {
    line(ctx, 1, 4, 24, 4, alpha('#e8d9ae', 0.55), 3.4);
    line(ctx, 8, 4, 29, 4, '#f2e6c4', 2);
    poly(ctx, [[27, 1.6], [33.4, 4], [27, 6.4]], '#d8c9a0', OUTLINE, 1.1);
  }),
  proj_holy: () => fxCanvas(20, 20, (ctx) => {
    circ(ctx, 10, 10, 7.6, alpha('#d8b25e', 0.4));
    circ(ctx, 10, 10, 5.2, '#d8b25e', OUTLINE, 1.5);
    circ(ctx, 8.2, 8.2, 2, '#f6e9bc');
  }),
  proj_bolt: () => fxCanvas(18, 18, (ctx) => {
    circ(ctx, 9, 9, 7, alpha('#d8a83e', 0.4));
    circ(ctx, 9, 9, 4.4, '#e8c46a', OUTLINE, 1.4);
    circ(ctx, 7.6, 7.6, 1.6, '#fdf3d0');
  }),

  // --- New biome weapon projectiles ---
  proj_harpoon: () => fxCanvas(38, 14, (ctx) => {
    // rope trail
    ctx.strokeStyle = '#d4be8e'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(1, 8.5); ctx.quadraticCurveTo(5, 4.5, 9, 7); ctx.stroke();
    line(ctx, 8, 7, 29, 7, IRON_LIGHT, 3.2);
    poly(ctx, [[24, 1.8], [36.8, 7], [24, 12.2], [27, 7]], '#9cb2ba', OUTLINE, 1.4);
    circ(ctx, 11, 7, 1.8, BRASS_LIGHT, OUTLINE, 0.9);
  }),
  proj_torpedo: () => fxCanvas(34, 16, (ctx) => {
    // aqua wake bubbles
    circ(ctx, 3, 8, 2.2, '#c8f0f4');
    circ(ctx, 7, 5, 1.6, '#84bac4');
    circ(ctx, 7, 11, 1.6, '#84bac4');
    // tail fins
    poly(ctx, [[9, 4.5], [14, 1.5], [15, 5.5]], IRON_DARK, OUTLINE, 1.2);
    poly(ctx, [[9, 11.5], [14, 14.5], [15, 10.5]], IRON_DARK, OUTLINE, 1.2);
    // brass torpedo body + red warhead
    rrect(ctx, 10, 4, 18, 8, 3.5, BRASS, OUTLINE, 1.7);
    rrect(ctx, 12, 4.8, 14, 2.6, 1, BRASS_LIGHT);
    poly(ctx, [[25, 4.2], [32.8, 8], [25, 11.8]], '#a83e2a', OUTLINE, 1.5);
  }),
  proj_magma: () => fxCanvas(24, 24, (ctx) => {
    poly(ctx, [[4, 10], [8, 3], [16, 4], [21, 11], [17, 20], [8, 20], [3, 15]], '#2e2422', OUTLINE, 2);
    poly(ctx, [[7, 10], [10, 6], [16, 8], [18, 13], [13, 17], [7, 15]], LAVA_MID);
    circ(ctx, 11.5, 11.5, 4, LAVA_HOT);
    circ(ctx, 10.8, 10.8, 2, LAVA_CORE);
  }),
  proj_venom: () => fxCanvas(28, 10, (ctx) => {
    poly(ctx, [[1, 5], [7, 1.2], [5.5, 5], [7, 8.8]], '#a83c28', OUTLINE, 1);
    line(ctx, 5, 5, 20, 5, '#8a7242', 2.4);
    poly(ctx, [[19, 2.2], [27.2, 5], [19, 7.8]], EMERALD_LIGHT, OUTLINE, 1.3);
  }),
  proj_cryo: () => fxCanvas(36, 14, (ctx) => {
    poly(ctx, [[2, 7], [14, 1.8], [34.5, 7], [14, 12.2]], ICE_MID, OUTLINE, 1.6);
    poly(ctx, [[14, 1.8], [34.5, 7], [14, 7]], ICE_WHITE);
    line(ctx, 6, 7, 30, 7, '#ffffff', 1.6);
  }),
  proj_scatter: () => fxCanvas(18, 12, (ctx) => {
    ell(ctx, 6, 6, 5.5, 2.8, alpha(LAVA_HOT, 0.55));
    circ(ctx, 11.5, 6, 4, COPPER_LIGHT, OUTLINE, 1.5);
    circ(ctx, 10.4, 4.8, 1.4, '#f6e2b0');
  }),
  proj_flak: () => fxCanvas(22, 22, (ctx) => {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      poly(ctx, [
        [11 + Math.cos(a - 0.25) * 5.2, 11 + Math.sin(a - 0.25) * 5.2],
        [11 + Math.cos(a) * 10, 11 + Math.sin(a) * 10],
        [11 + Math.cos(a + 0.25) * 5.2, 11 + Math.sin(a + 0.25) * 5.2],
      ], IRON_DARK, OUTLINE, 1.1);
    }
    circ(ctx, 11, 11, 6, IRON, OUTLINE, 1.6);
    circ(ctx, 11, 11, 2.8, LAVA_HOT);
  }),

  // --- New directional & radial FX ---
  hydro_stream: () => fxCanvas(140, 72, (ctx) => {
    const cy = 36;
    const cone = (len, half, fill, wob) => {
      ctx.beginPath();
      ctx.moveTo(4, cy);
      ctx.quadraticCurveTo(len * 0.35, cy - half, len * 0.8, cy - half * 0.72 + wob);
      ctx.quadraticCurveTo(len, cy, len * 0.8, cy + half * 0.72 - wob);
      ctx.quadraticCurveTo(len * 0.35, cy + half, 4, cy);
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    };
    cone(134, 32, alpha(TEAL_MID, 0.86), 2);
    cone(114, 24, '#5faec0', -2);
    cone(88, 16, '#a4dce4', 1.5);
    cone(56, 9, '#e8f8fa', 0);
    // flat spray droplets
    for (const [x, y, r] of [[96, 12, 3.8], [118, 22, 4.2], [122, 50, 3.6], [92, 58, 3.2], [131, 36, 4]]) {
      circ(ctx, x, y, r, '#d8f4f8', TEAL_DARK, 1.2);
    }
    circ(ctx, 6, cy, 4.6, '#ffffff');
  }),
  quake_ring: () => fxCanvas(184, 184, (ctx) => {
    const cx = 92, cy = 92;
    circ(ctx, cx, cy, 86, alpha('#5e462e', 0.22));
    circ(ctx, cx, cy, 84, null, '#8a643e', 6);
    circ(ctx, cx, cy, 68, null, '#c99858', 4.5);
    circ(ctx, cx, cy, 50, null, alpha(LAVA_HOT, 0.65), 3.6);
    // radial earth crack fissures
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + 0.15;
      const midA = a + (i % 2 ? 0.12 : -0.12);
      const x1 = cx + Math.cos(a) * 26, y1 = cy + Math.sin(a) * 26;
      const x2 = cx + Math.cos(midA) * 58, y2 = cy + Math.sin(midA) * 58;
      const x3 = cx + Math.cos(a) * 84, y3 = cy + Math.sin(a) * 84;
      ctx.strokeStyle = OUTLINE; ctx.lineWidth = 4; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.stroke();
      ctx.strokeStyle = LAVA_HOT; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      // flying brown stone shards
      poly(ctx, [[x3 - 5, y3 + 4], [x3, y3 - 7], [x3 + 6, y3 + 3]], '#6e523a', OUTLINE, 1.5);
    }
  }),
  heal_ring: () => fxCanvas(144, 144, (ctx) => {
    const cx = 72, cy = 72;
    circ(ctx, cx, cy, 66, alpha(EMERALD_LIGHT, 0.2));
    circ(ctx, cx, cy, 66, null, EMERALD_LIGHT, 5);
    circ(ctx, cx, cy, 48, null, alpha('#d8f2be', 0.8), 3);
    // shaman cross motes
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      const mx = cx + Math.cos(a) * 57, my = cy + Math.sin(a) * 57;
      rrect(ctx, mx - 6, my - 2, 12, 4, 1, '#e8f8cc', OUTLINE, 1);
      rrect(ctx, mx - 2, my - 6, 4, 12, 1, '#e8f8cc', OUTLINE, 1);
    }
  }),

  // --- Existing FX ---
  corpse: () => fxCanvas(46, 30, (ctx) => {
    shadow(ctx, 23, 21, 18, 8, 0.32);
    ell(ctx, 24, 19, 12, 6, '#c93a58', OUTLINE, 1.8);
    poly(ctx, [[14, 12], [4, 5], [15, 17]], '#e5486c', OUTLINE, 1.6);
    poly(ctx, [[30, 10], [40, 4], [32, 16]], '#e5486c', OUTLINE, 1.6);
    circ(ctx, 22, 13, 8.5, '#e5486c', OUTLINE, 1.9);
    line(ctx, 17, 10, 20, 13, '#1c1420', 1.8); line(ctx, 20, 10, 17, 13, '#1c1420', 1.8);
    line(ctx, 24, 10, 27, 13, '#1c1420', 1.8); line(ctx, 27, 10, 24, 13, '#1c1420', 1.8);
  }),
  explosion: () => fxCanvas(104, 104, (ctx) => {
    const cx = 52, cy = 54;
    for (const [x, y, r] of [[30, 34, 15], [72, 30, 17], [82, 58, 14], [24, 62, 13], [52, 24, 15]]) {
      circ(ctx, x, y, r, alpha('#6b625a', 0.85));
    }
    const star = (rOut, rIn, fill, rot, n) => {
      ctx.beginPath();
      for (let i = 0; i < n * 2; i++) {
        const a = rot + (i / (n * 2)) * Math.PI * 2;
        const r = i % 2 ? rIn : rOut * (0.82 + ((i * 37) % 10) / 28);
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.92;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
      ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
    };
    star(48, 30, '#b04a26', 0.2, 9);
    star(37, 23, '#d8722e', 0.55, 8);
    star(26, 16, '#e8a83e', 0.1, 8);
    circ(ctx, cx, cy, 13.5, '#f2d98c', OUTLINE, 1.8);
    circ(ctx, cx - 3, cy - 3, 6, '#fdf3d0');
    for (const [x, y, s] of [[14, 26, 4], [90, 22, 5], [94, 78, 4], [12, 82, 5], [52, 8, 4]]) {
      poly(ctx, [[x - s, y + s * 0.6], [x, y - s], [x + s, y + s * 0.4]], '#5a4a3a', OUTLINE, 1.2);
    }
  }),
  zap: () => fxCanvas(300, 26, (ctx) => {
    const pts = [[2, 13], [42, 6], [74, 17], [112, 8], [148, 18], [186, 7], [222, 16], [258, 9], [297, 13]];
    const bolt = (color, w) => {
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
    };
    bolt(alpha('#c98a2e', 0.45), 9);
    bolt('#e8b84a', 4.6);
    bolt('#fdf3d0', 2);
    line(ctx, 112, 8, 132, 1.5, '#e8b84a', 2.2);
    line(ctx, 186, 7, 204, 1, '#e8b84a', 2.2);
    line(ctx, 74, 17, 92, 24, '#e8b84a', 2.2);
    line(ctx, 222, 16, 240, 24, '#e8b84a', 2.2);
    circ(ctx, 4, 13, 5, '#f2d98c');
    circ(ctx, 296, 13, 4, '#fdf3d0');
  }),
  flame: () => fxCanvas(128, 68, (ctx) => {
    const tear = (len, half, fill, wob) => {
      ctx.beginPath();
      ctx.moveTo(3, 34);
      ctx.quadraticCurveTo(len * 0.34, 34 - half, len * 0.72, 34 - half * 0.52 + wob);
      ctx.quadraticCurveTo(len * 0.94, 34 - half * 0.2, len, 34 + wob);
      ctx.quadraticCurveTo(len * 0.94, 34 + half * 0.24, len * 0.72, 34 + half * 0.56 - wob);
      ctx.quadraticCurveTo(len * 0.34, 34 + half, 3, 34);
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    };
    tear(124, 31, alpha('#a83e22', 0.92), 2);
    tear(104, 23, '#c85a28', -2);
    tear(80, 15.5, '#e08a34', 1.5);
    tear(52, 9.5, '#eeb84e', -1);
    tear(28, 5.5, '#f6e3ae', 0);
    circ(ctx, 5, 34, 4.6, '#fdf3d0');
  }),
  frostNova: () => fxCanvas(168, 168, (ctx) => {
    const cx = 84, cy = 84;
    circ(ctx, cx, cy, 76, alpha('#a9c6cc', 0.28));
    circ(ctx, cx, cy, 76, null, '#8db0b8', 5);
    circ(ctx, cx, cy, 62, null, alpha('#e6f0ee', 0.85), 3);
    circ(ctx, cx, cy, 44, null, alpha('#8db0b8', 0.6), 3.4);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + 0.22;
      const bx = cx + Math.cos(a) * 66, by = cy + Math.sin(a) * 66;
      const tx = cx + Math.cos(a) * 84, ty = cy + Math.sin(a) * 84;
      const px = -Math.sin(a) * 5.4, py = Math.cos(a) * 5.4;
      poly(ctx, [[bx + px, by + py], [tx, ty], [bx - px, by - py]], i % 2 ? '#a9c6cc' : '#c2dadd', OUTLINE, 1.4);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      circ(ctx, cx + Math.cos(a) * 52, cy + Math.sin(a) * 52, 3, '#eef4ee', OUTLINE, 1);
    }
    circ(ctx, cx, cy, 11, alpha('#e6f0ee', 0.9), '#8db0b8', 2.4);
  }),
  beam: () => fxCanvas(300, 18, (ctx) => {
    rrect(ctx, 2, 4.5, 294, 9, 4.5, alpha('#c85a3a', 0.5));
    rrect(ctx, 2, 6.4, 294, 5.2, 2.6, '#d8724a');
    rrect(ctx, 2, 7.8, 294, 2.4, 1.2, '#f6e3c8');
    circ(ctx, 6, 9, 7.6, alpha('#e8a86a', 0.65));
    circ(ctx, 6, 9, 4, '#fdf3d0');
    circ(ctx, 294, 9, 5.4, alpha('#e8a86a', 0.7));
    circ(ctx, 294, 9, 2.8, '#fdf3d0');
  }),
  spawnRing: () => fxCanvas(100, 56, (ctx) => {
    ell(ctx, 50, 28, 46, 24, alpha('#3a2e22', 0.35));
    ell(ctx, 50, 28, 46, 24, null, '#d8c9a0', 3.4);
    ell(ctx, 50, 28, 34, 16.5, null, alpha('#d8c9a0', 0.65), 2.4);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      circ(ctx, 50 + Math.cos(a) * 46, 28 + Math.sin(a) * 24, 2.6, '#e8d9ae', OUTLINE, 1);
    }
    ell(ctx, 50, 28, 15, 7, alpha('#17110b', 0.55));
  }),
  ghostRing: () => fxCanvas(100, 56, (ctx) => {
    ell(ctx, 50, 28, 46, 24, alpha('#b9c6c0', 0.22));
    ell(ctx, 50, 28, 46, 24, null, alpha('#cfdcd4', 0.9), 3.2);
    ell(ctx, 50, 28, 33, 16, null, alpha('#cfdcd4', 0.55), 2.2);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.4;
      circ(ctx, 50 + Math.cos(a) * 46, 28 + Math.sin(a) * 24, 2.4, alpha('#e2eae4', 0.9));
    }
  }),
  coin: () => fxCanvas(22, 22, (ctx) => {
    circ(ctx, 11, 11, 9.4, '#c9a13e', OUTLINE, 1.9);
    circ(ctx, 11, 11, 6.6, '#e0bc58', '#96702f', 1.5);
    poly(ctx, [[11, 6.4], [12.5, 9.8], [16, 10.2], [13.4, 12.6], [14.2, 16], [11, 14], [7.8, 16], [8.6, 12.6], [6, 10.2], [9.5, 9.8]], '#96702f');
    circ(ctx, 7.6, 7.2, 1.7, '#f6e9bc');
  }),
  muzzle: () => fxCanvas(36, 28, (ctx) => {
    const star = (cx, cy, rO, rI, fill, rot) => {
      ctx.beginPath();
      for (let i = 0; i < 12; i++) {
        const a = rot + (i / 12) * Math.PI * 2, r = i % 2 ? rI : rO;
        const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.78;
        if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
      }
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    };
    star(17, 14, 16.5, 7, '#e08a34', 0.3);
    star(17, 14, 10.5, 4.6, '#f2d98c', 0.7);
    circ(ctx, 17, 14, 3.6, '#fdf3d0');
  }),
  airstrike_glider: () => fxCanvas(96, 72, (ctx) => {
    const cy = 36;
    poly(ctx, [[28, cy - 3], [11, cy - 19], [6, cy - 15], [16, cy], [6, cy + 15], [11, cy + 19], [28, cy + 3]], '#d9ccb0', OUTLINE, 2.4);
    line(ctx, 11, cy - 14, 24, cy - 4, '#a83a2a', 2.8);
    line(ctx, 11, cy + 14, 24, cy + 4, '#a83a2a', 2.8);
    poly(ctx, [[65, cy - 4], [28, 4], [18, 9], [37, cy - 6], [37, cy + 6], [18, 63], [28, 68], [65, cy + 4]], BONE, OUTLINE, 2.8);
    poly(ctx, [[56, cy - 6], [30, 8], [24, 11], [43, cy - 5]], '#dfd3b6');
    poly(ctx, [[56, cy + 6], [30, 64], [24, 61], [43, cy + 5]], '#dfd3b6');
    poly(ctx, [[45, 22], [35, 11], [29, 13], [39, 24]], '#a83a2a', OUTLINE, 1.3);
    poly(ctx, [[45, 50], [35, 61], [29, 59], [39, 48]], '#a83a2a', OUTLINE, 1.3);
    poly(ctx, [[32, 10], [26, 6], [21, 9], [27, 13]], '#2e2720');
    poly(ctx, [[32, 62], [26, 66], [21, 63], [27, 59]], '#2e2720');
    line(ctx, 52, cy - 4, 26, 12, WOOD_DARK, 2);
    line(ctx, 52, cy + 4, 26, 60, WOOD_DARK, 2);
    poly(ctx, [[12, cy], [26, cy - 6], [66, cy - 6.5], [91, cy], [66, cy + 6.5], [26, cy + 6]], BONE, OUTLINE, 2.6);
    poly(ctx, [[66, cy - 6.5], [91, cy], [66, cy + 6.5]], '#8c7e65', OUTLINE, 2.2);
    line(ctx, 68, cy, 88, cy, '#f7f2e4', 1.6);
    ell(ctx, 53, cy, 7.5, 3.6, '#2b3136', OUTLINE, 1.5);
    ell(ctx, 55, cy - 1, 3, 1.3, '#8ab4b8');
    rrect(ctx, 34, cy - 4.6, 4.5, 9.2, 1.4, BRASS, OUTLINE, 1.2);
    circ(ctx, 22, cy, 2.2, '#a83a2a', OUTLINE, 1);
  }),
  puff_white: () => fxCanvas(72, 72, (ctx) => {
    const lobes = [[36, 36, 18], [22, 33, 12.5], [50, 31, 13], [29, 21, 11.5], [45, 21, 11.5], [25, 46, 11.5], [47, 46, 12], [36, 49, 10.5]];
    for (const [x, y, r] of lobes) circ(ctx, x, y, r + 2.8, OUTLINE);
    for (const [x, y, r] of lobes) circ(ctx, x, y, r, '#dfd5be');
    for (const [x, y, r] of lobes) circ(ctx, x - 1.6, y - 2.2, r * 0.82, '#f7f2e4');
    circ(ctx, 35, 32, 13, '#f7f2e4');
    ctx.strokeStyle = '#c8bca2'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(28, 37, 8, 0.35, 2.35); ctx.stroke();
    ctx.beginPath(); ctx.arc(44, 38, 7.5, 0.65, 2.6); ctx.stroke();
    ctx.beginPath(); ctx.arc(36, 26, 7, 3.6, 5.5); ctx.stroke();
    for (const [x, y, r] of [[10, 21, 4.4], [62, 22, 4.1], [60, 53, 4.6]]) {
      circ(ctx, x, y, r, '#f7f2e4', OUTLINE, 2.2);
      circ(ctx, x + 0.8, y + 0.9, r * 0.45, '#dfd5be');
    }
  }),
  vortex_ring: () => fxCanvas(148, 148, (ctx) => {
    const cx = 74, cy = 74;
    arcStroke(ctx, cx, cy, 64, 0.15, 1.85, '#5c8c96', 9);
    arcStroke(ctx, cx, cy, 64, 2.25, 3.85, '#5c8c96', 8);
    arcStroke(ctx, cx, cy, 64, 4.35, 5.95, '#5c8c96', 9);
    circ(ctx, cx, cy, 52, alpha('#5c8c96', 0.14));
    circ(ctx, cx, cy, 34, alpha('#8ecad4', 0.14));
    arcStroke(ctx, cx, cy, 54, 0.65, 2.25, '#8ecad4', 7.5);
    arcStroke(ctx, cx, cy, 54, 2.75, 4.45, '#8ecad4', 7);
    arcStroke(ctx, cx, cy, 54, 4.9, 6.45, '#8ecad4', 7.5);
    arcStroke(ctx, cx, cy, 42, 1.1, 2.85, '#5c8c96', 6);
    arcStroke(ctx, cx, cy, 42, 3.3, 4.95, '#8ecad4', 6.5);
    arcStroke(ctx, cx, cy, 42, 5.3, 6.85, '#5c8c96', 5.5);
    arcStroke(ctx, cx, cy, 32, 0.2, 1.7, '#d8eef0', 4.6);
    arcStroke(ctx, cx, cy, 32, 2.3, 3.7, '#d8eef0', 4.4);
    arcStroke(ctx, cx, cy, 32, 4.2, 5.8, '#d8eef0', 4.6);
    arcStroke(ctx, cx, cy, 21, 1.0, 2.9, '#8ecad4', 3.8);
    arcStroke(ctx, cx, cy, 21, 3.9, 5.9, '#d8eef0', 3.4);
    arcStroke(ctx, cx, cy, 12, 0.4, 2.4, '#d8eef0', 2.8);
    const motes = [[0.3, 68, 3.2, '#d8eef0'], [1.9, 62, 2.8, '#8ecad4'], [3.1, 69, 3.4, '#d8eef0'], [4.7, 61, 2.8, '#8ecad4'], [5.5, 48, 2.6, '#d8eef0'], [2.5, 48, 2.4, '#d8eef0'], [0.9, 37, 2.2, '#d8eef0'], [3.8, 36, 2.2, '#d8eef0']];
    for (const [a, r, s, c] of motes) circ(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r, s, c);
  }),
  muzzle_cone: () => fxCanvas(110, 60, (ctx) => {
    const cy = 30;
    poly(ctx, [[4, cy], [90, 4], [108, cy], [90, 56]], 'rgba(248,220,140,0.32)');
    ell(ctx, 50, cy, 46, 23, 'rgba(248,220,140,0.32)');
    poly(ctx, [[4, cy], [72, 12], [95, cy], [72, 48]], 'rgba(255,236,178,0.52)');
    ell(ctx, 36, cy, 32, 13.5, 'rgba(255,236,178,0.52)');
    poly(ctx, [[5, cy], [42, 21], [68, cy], [42, 39]], '#fff8df');
    ell(ctx, 18, cy, 13, 6.8, '#fff8df');
    circ(ctx, 84, 21, 2.2, '#fff8df');
    circ(ctx, 80, 40, 1.8, '#fff8df');
    circ(ctx, 97, 30, 1.6, 'rgba(255,236,178,0.85)');
  }),
  torch_pool: () => fxCanvas(260, 260, (ctx) => {
    const cx = 130, cy = 130;
    circ(ctx, cx, cy, 124, 'rgba(235,176,88,0.10)');
    circ(ctx, cx, cy, 96, 'rgba(235,176,88,0.12)');
    circ(ctx, cx, cy, 68, 'rgba(235,176,88,0.14)');
    circ(ctx, cx, cy, 40, 'rgba(235,176,88,0.16)');
  }),
  amb_dot: () => fxCanvas(14, 14, (ctx) => {
    circ(ctx, 7, 7, 5.5, '#ffffff');
  }),
  amb_petal: () => fxCanvas(18, 12, (ctx) => {
    ell(ctx, 9, 6, 7.2, 3.8, '#ffffff');
    ell(ctx, 7.5, 5.2, 3.5, 1.6, 'rgba(255,255,255,0.55)');
  }),
  amb_mist: () => fxCanvas(128, 56, (ctx) => {
    ell(ctx, 64, 30, 56, 20, 'rgba(255,255,255,0.28)');
    ell(ctx, 44, 26, 32, 16, 'rgba(255,255,255,0.34)');
    ell(ctx, 84, 28, 30, 15, 'rgba(255,255,255,0.32)');
    ell(ctx, 62, 24, 28, 13, 'rgba(255,255,255,0.38)');
  }),
  amb_glow: () => fxCanvas(120, 120, (ctx) => {
    const cx = 60, cy = 60;
    circ(ctx, cx, cy, 56, 'rgba(255,255,255,0.08)');
    circ(ctx, cx, cy, 40, 'rgba(255,255,255,0.11)');
    circ(ctx, cx, cy, 24, 'rgba(255,255,255,0.16)');
    circ(ctx, cx, cy, 11, 'rgba(255,255,255,0.22)');
  }),
};

// ------------------------------------------------------------- createTextures

const FALLBACK_ENEMIES = [
  { id: 'grunt', behavior: 'normal' }, { id: 'skeleton', behavior: 'normal' },
  { id: 'runner', behavior: 'runner' }, { id: 'armored', behavior: 'armored' },
  { id: 'brute', behavior: 'brute' }, { id: 'shield', behavior: 'shield' },
  { id: 'shieldbearer', behavior: 'shield' }, { id: 'bomber', behavior: 'bomber' },
  { id: 'necromancer', behavior: 'necro' }, { id: 'necro', behavior: 'necro' },
  { id: 'ghost', behavior: 'ghost' }, { id: 'boss', behavior: 'boss' },
  { id: 'normal', behavior: 'normal' },
  { id: 'direwolf', behavior: 'runner' }, { id: 'golden_skeleton', behavior: 'runner' },
  { id: 'grave_king', behavior: 'boss' },
  // Undersea
  { id: 'drowned', behavior: 'normal' }, { id: 'reef_skitter', behavior: 'runner' },
  { id: 'coral_crab', behavior: 'armored' }, { id: 'jelly_wisp', behavior: 'ghost' },
  { id: 'leviathan', behavior: 'boss' },
  // Volcano
  { id: 'ash_imp', behavior: 'runner' }, { id: 'magma_golem', behavior: 'splitter' },
  { id: 'obsidian_guard', behavior: 'shield' }, { id: 'molten_titan', behavior: 'boss' },
  // Tundra
  { id: 'frost_walker', behavior: 'armored' }, { id: 'yeti_brute', behavior: 'brute' },
  { id: 'frost_lord', behavior: 'boss' },
  // Jungle
  { id: 'goblin_raider', behavior: 'runner' }, { id: 'swamp_shaman', behavior: 'healer' },
  // Desert
  { id: 'scarab_swarm', behavior: 'runner' }, { id: 'dune_pharaoh', behavior: 'boss' },
  // Special late-stage enemies
  { id: 'sky_imp', behavior: 'flying' }, { id: 'burrower', behavior: 'burrower' },
  { id: 'armored_carrier', behavior: 'splitter' },
];

const FALLBACK_WEAPONS = [
  { id: 'ballista', kind: 'stream', color: '#b08954' },
  { id: 'cannon', kind: 'shell', color: '#6e5a44' },
  { id: 'frost', kind: 'frost', color: '#8fb3b8' },
  { id: 'gatling', kind: 'gatling', color: '#c4a259' },
  { id: 'harpoon', kind: 'harpoon', color: '#5a8a9c' },
  { id: 'hydro_jet', kind: 'hydro', color: '#529cb2' },
  { id: 'torpedo', kind: 'torpedo', color: '#4e7a8a' },
  { id: 'coral_spire', kind: 'coral', color: '#c97b63' },
  { id: 'flamer', kind: 'cone', color: '#c06a35' },
  { id: 'magma', kind: 'magma', color: '#c85228' },
  { id: 'mortar', kind: 'mortar', color: '#7a6a4f' },
  { id: 'tesla', kind: 'zap', color: '#7d9bb3' },
  { id: 'rail', kind: 'sniper', color: '#9a8f7a' },
  { id: 'flak', kind: 'flak', color: '#8a8e7a' },
  { id: 'blowdart', kind: 'venom', color: '#6fa054' },
  { id: 'acid', kind: 'acid', color: '#7d9b4f' },
  { id: 'cryo_lance', kind: 'cryo', color: '#9cc8d8' },
  { id: 'scatter', kind: 'scatter', color: '#b8884c' },
  { id: 'beam', kind: 'beam', color: '#d8c690' },
  { id: 'shredder', kind: 'shredder', color: '#a8a29a' },
  { id: 'quake', kind: 'quake', color: '#8e6a4a' },
  { id: 'nova', kind: 'nova', color: '#b39a7d' },
  { id: 'holy', kind: 'holy', color: '#c8b280' },
  // Legacy aliases
  { id: 'flamethrower', kind: 'cone' }, { id: 'laser', kind: 'beam' },
  { id: 'sniper', kind: 'sniper' }, { id: 'holy_bell', kind: 'holy' },
  { id: 'holyBell', kind: 'holy' }, { id: 'bell', kind: 'holy' },
  { id: 'stream', kind: 'stream' }, { id: 'shell', kind: 'shell' },
  { id: 'zap', kind: 'zap' }, { id: 'cone', kind: 'cone' },
  { id: 'beam', kind: 'beam' },
];

export function createTextures(scene, data) {
  if (!scene || !scene.textures) return;
  const enemies = [...FALLBACK_ENEMIES, ...((data && data.ENEMIES) || [])];
  const weapons = [...FALLBACK_WEAPONS, ...((data && data.WEAPONS) || [])];

  const seenEnemy = new Set();
  for (const e of enemies) {
    if (!e || !e.id || seenEnemy.has(e.id)) continue;
    seenEnemy.add(e.id);
    const key = 'enemy_' + e.id;
    if (scene.textures.exists(key)) continue;
    const isData = data && data.ENEMIES && data.ENEMIES.includes(e);
    const tint = (isData && (e.color || e.tint)) || (/golden/.test(e.id) ? '#b8912e' : null);
    addSheet(scene, key, enemySheet(behaviorOf(e), tint, e.id), 36, 44);
  }

  if (!scene.textures.exists('enemy_patch')) {
    addSheet(scene, 'enemy_patch', enemySheet('normal', null, 'patch'), 72, 88);
  }
  // Per-map goblin patches: baked body color + marking (engine shade-tints).
  for (const [mapId, style] of Object.entries(MAP_GOBLINS || {})) {
    const key = 'enemy_patch_' + mapId;
    if (!scene.textures.exists(key)) {
      addSheet(scene, key, enemySheet('normal', null, key, style), 72, 88);
    }
  }
  if (!scene.textures.exists('ally_skeleton')) {
    addSheet(scene, 'ally_skeleton', allySkeletonSheet(), 72, 88);
  }

  const seenWeapon = new Set();
  for (const w of weapons) {
    if (!w || !w.id || seenWeapon.has(w.id)) continue;
    seenWeapon.add(w.id);
    const key = 'turret_' + w.id;
    if (scene.textures.exists(key)) continue;
    addCanvas(scene, key, turretCanvas(kindOf(w), w.color));
  }

  for (const key of Object.keys(FX_BUILDERS)) {
    if (scene.textures.exists(key)) continue;
    addCanvas(scene, key, FX_BUILDERS[key]());
  }
}

// --------------------------------------------------------------------- maps

const PATH_W = 136;

const DEFAULT_PALETTE = {
  wall: '#93a89b', wallDark: '#7d9484', path: '#c2a06b', pathEdge: '#6b4a2f',
  pathLight: '#d3b47e', accent: '#a03d2a', decor: '#5d6b60',
};

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function distToRoutes(routes, x, y) {
  let d = Infinity;
  for (const route of routes) {
    for (let i = 0; i < route.length - 1; i++) {
      const dd = distToSeg(x, y, route[i][0], route[i][1], route[i + 1][0], route[i + 1][1]);
      if (dd < d) d = dd;
    }
    if (route.length === 1) d = Math.min(d, Math.hypot(x - route[0][0], y - route[0][1]));
  }
  return d;
}

function routeAngleAt(routes, x, y) {
  let best = Infinity, ang = 0;
  for (const route of routes) {
    for (let i = 0; i < route.length - 1; i++) {
      const d = distToSeg(x, y, route[i][0], route[i][1], route[i + 1][0], route[i + 1][1]);
      if (d < best) { best = d; ang = Math.atan2(route[i + 1][1] - route[i][1], route[i + 1][0] - route[i][0]); }
    }
  }
  return ang;
}

function sampleRoute(route, step, fn) {
  let carry = 0;
  for (let i = 0; i < route.length - 1; i++) {
    const [ax, ay] = route[i], [bx, by] = route[i + 1];
    const len = Math.hypot(bx - ax, by - ay);
    if (!len) continue;
    const ang = Math.atan2(by - ay, bx - ax);
    let d = step - carry;
    while (d <= len) {
      fn(ax + Math.cos(ang) * d, ay + Math.sin(ang) * d, ang);
      d += step;
    }
    carry = (carry + len) % step;
  }
}

function strokeRoute(ctx, route, color, width) {
  if (route.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(route[0][0], route[0][1]);
  for (let i = 1; i < route.length; i++) ctx.lineTo(route[i][0], route[i][1]);
  ctx.strokeStyle = color; ctx.lineWidth = width;
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.stroke();
}

function hexPath(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const px = x + Math.cos(a) * r, py = y + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

// ---- graveyard props ----

function drawTombstone(ctx, x, y, s, rand, pal) {
  shadow(ctx, x, y + 14 * s, 13 * s, 3.4 * s, 0.22);
  ctx.save(); ctx.translate(x, y); ctx.rotate((rand() - 0.5) * 0.14); ctx.scale(s, s);
  ctx.beginPath(); ctx.moveTo(-10, 14); ctx.lineTo(-10, -6); ctx.quadraticCurveTo(-10, -16, 0, -16); ctx.quadraticCurveTo(10, -16, 10, -6); ctx.lineTo(10, 14); ctx.closePath();
  ctx.fillStyle = '#a8a89c'; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = alpha(pal.decor, 0.35); ctx.fillRect(-10, 8, 20, 6);
  line(ctx, 0, -10, 0, 2, '#6e6e62', 2.2);
  line(ctx, -4.4, -6, 4.4, -6, '#6e6e62', 2.2);
  if (rand() < 0.5) line(ctx, 5, -13, 7.4, -5, 'rgba(36,27,18,0.5)', 1.2);
  ctx.restore();
}

function drawDeadTree(ctx, x, y, s, rand) {
  shadow(ctx, x, y + 4 * s, 16 * s, 4 * s, 0.22);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.strokeStyle = '#4a3626'; ctx.lineCap = 'round';
  const branch = (bx, by, ang, len, w, depth) => {
    const ex = bx + Math.cos(ang) * len, ey = by + Math.sin(ang) * len;
    ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ex, ey); ctx.stroke();
    if (depth <= 0) return;
    branch(ex, ey, ang - 0.42 - rand() * 0.3, len * 0.72, w * 0.66, depth - 1);
    branch(ex, ey, ang + 0.38 + rand() * 0.3, len * 0.68, w * 0.66, depth - 1);
  };
  line(ctx, 0, 2, -11, 6, '#4a3626', 3.4);
  line(ctx, 0, 2, 11, 6, '#4a3626', 3.4);
  branch(0, 3, -Math.PI / 2 + (rand() - 0.5) * 0.16, 30, 7.5, 3);
  ctx.restore();
}

function drawCrypt(ctx, x, y, s, rand, pal) {
  shadow(ctx, x, y + 26 * s, 34 * s, 7 * s, 0.25);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -27, -16, 54, 42, 3, '#8f9184', OUTLINE, 2.4);
  ctx.strokeStyle = alpha(pal.decor, 0.55); ctx.lineWidth = 1.6;
  for (const yy of [-4, 8, 19]) { ctx.beginPath(); ctx.moveTo(-27, yy); ctx.lineTo(27, yy); ctx.stroke(); }
  for (const xx of [-14, 2, 16]) { ctx.beginPath(); ctx.moveTo(xx, -16); ctx.lineTo(xx, 26); ctx.stroke(); }
  poly(ctx, [[-32, -15], [0, -36], [32, -15]], '#5d6259', OUTLINE, 2.4);
  poly(ctx, [[-32, -15], [0, -36], [0, -15]], '#6e7368');
  circ(ctx, 0, -38, 3.6, '#8f9184', OUTLINE, 1.6);
  line(ctx, 0, -44, 0, -38, OUTLINE, 2.2);
  line(ctx, -3.4, -42, 3.4, -42, OUTLINE, 2.2);
  ctx.beginPath(); ctx.moveTo(-9, 26); ctx.lineTo(-9, 2); ctx.quadraticCurveTo(-9, -8, 0, -8); ctx.quadraticCurveTo(9, -8, 9, 2); ctx.lineTo(9, 26); ctx.closePath();
  ctx.fillStyle = '#33383c'; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.2; ctx.stroke();
  line(ctx, 0, -7, 0, 26, '#1d2126', 2);
  circ(ctx, -3.4, 10, 1.8, BRASS_LIGHT);
  circ(ctx, 3.4, 10, 1.8, BRASS_LIGHT);
  if (rand() < 0.7) ell(ctx, 19, 24, 8, 3.4, alpha(pal.decor, 0.6));
  ctx.restore();
}

function drawFence(ctx, x, y, s, rand) {
  shadow(ctx, x, y + 8 * s, 30 * s, 4 * s, 0.2);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate((rand() - 0.5) * 0.1);
  line(ctx, -30, -2, 30, -2, '#3c3833', 3);
  line(ctx, -30, 5, 30, 5, '#3c3833', 3);
  for (let i = -3; i <= 3; i++) {
    const px = i * 10, h = 17 + (i % 2 ? 2.4 : 0);
    line(ctx, px, 9, px, 9 - h, '#2e2b27', 3.2);
    poly(ctx, [[px - 2.6, 9 - h], [px, 4.6 - h], [px + 2.6, 9 - h]], '#2e2b27');
  }
  ctx.restore();
}

function drawBones(ctx, x, y, s, rand, fillCol) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(rand() * Math.PI);
  shadow(ctx, 0, 5, 13, 3, 0.2);
  drawMiniBone(ctx, -1, 0, 17, -0.4, fillCol || BONE);
  drawMiniSkull(ctx, 4, 5, 5.2, 0.15, fillCol ? shade(fillCol, -0.08) : BONE_SHADE);
  ctx.restore();
}

function drawGrassTuft(ctx, x, y, s, rand, pal) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.strokeStyle = shade(pal.decor, -0.04); ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    const dx = (i - 2.5) * 2.6, h = 8 + rand() * 6;
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(dx, 3);
    ctx.quadraticCurveTo(dx * 1.4, -h * 0.6, dx * 2, -h);
    ctx.stroke();
  }
  ctx.restore();
}

// ---- undersea props ----

function drawCoralFan(ctx, x, y, s, rand) {
  shadow(ctx, x, y + 10 * s, 18 * s, 4.5 * s, 0.26);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const cMain = rand() < 0.68 ? '#e87872' : (rand() < 0.6 ? '#d9645e' : '#d49a6a');
  const cTip = shade(cMain, 0.14);
  ctx.lineCap = 'round';
  const branch = (bx, by, ang, len, w, depth) => {
    const ex = bx + Math.cos(ang) * len, ey = by + Math.sin(ang) * len;
    line(ctx, bx, by, ex, ey, OUTLINE, w + 3);
    line(ctx, bx, by, ex, ey, depth === 0 ? cTip : cMain, w);
    if (depth <= 0) { circ(ctx, ex, ey, w * 0.65, cTip, OUTLINE, 1); return; }
    branch(ex, ey, ang - 0.36 - rand() * 0.2, len * 0.72, w * 0.7, depth - 1);
    branch(ex, ey, ang + 0.34 + rand() * 0.2, len * 0.72, w * 0.7, depth - 1);
  };
  branch(0, 10, -Math.PI / 2, 16, 5.2, 2);
  circ(ctx, 0, 10, 5.4, '#4c5c64', OUTLINE, 1.8);
  ctx.restore();
}

function drawHullRibs(ctx, x, y, s, rand) {
  shadow(ctx, x, y + 12 * s, 32 * s, 8 * s, 0.3);
  ctx.save(); ctx.translate(x, y); ctx.rotate((rand() - 0.5) * 0.4); ctx.scale(s, s);
  line(ctx, -28, 4, 28, 4, OUTLINE, 9);
  line(ctx, -28, 4, 28, 4, '#56402c', 5.4);
  for (let i = -2; i <= 2; i++) {
    const rx = i * 11;
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 7.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(rx, 4); ctx.quadraticCurveTo(rx - 4, -14, rx + 5, -24); ctx.stroke();
    ctx.strokeStyle = '#6e5238'; ctx.lineWidth = 3.8;
    ctx.beginPath(); ctx.moveTo(rx, 4); ctx.quadraticCurveTo(rx - 4, -14, rx + 5, -24); ctx.stroke();
  }
  ctx.restore();
}

function drawGiantClam(ctx, x, y, s) {
  shadow(ctx, x, y + 8 * s, 18 * s, 5 * s, 0.28);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ell(ctx, 0, 2, 17, 11, '#586c72', OUTLINE, 2.2);
  ell(ctx, 0, -2, 14, 8, '#384a50', OUTLINE, 1.6);
  for (let i = -3; i <= 3; i++) line(ctx, 0, 8, i * 4.6, -7, '#7e949a', 1.5);
  circ(ctx, 0, -1, 4.2, '#e8ece2', OUTLINE, 1.3);
  circ(ctx, -1.2, -2.2, 1.4, '#ffffff');
  ctx.restore();
}

function drawKelpFrond(ctx, x, y, s, rand) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  for (let i = -1; i <= 1; i++) {
    const ox = i * 6, h = 18 + rand() * 14;
    ctx.strokeStyle = i === 0 ? '#2f5e48' : '#244a3a'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(ox, 6); ctx.quadraticCurveTo(ox + (i ? i * 5 : 4), -h * 0.4, ox - i * 3, -h); ctx.stroke();
  }
  ctx.restore();
}

// ---- volcano props ----

function drawObsidianSpire(ctx, x, y, s, rand) {
  shadow(ctx, x, y + 12 * s, 18 * s, 5 * s, 0.34);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const shard = (ox, h, w, fill) => {
    poly(ctx, [[ox - w, 10], [ox - w * 0.4, -h], [ox + w * 0.6, -h * 0.85], [ox + w, 10]], fill, OUTLINE, 2.2);
    poly(ctx, [[ox - w * 0.4, -h], [ox, -h * 0.55], [ox - w * 0.7, 6]], '#4a3e4c');
  };
  shard(-10, 18 + rand() * 8, 7, '#221c24');
  shard(10, 16 + rand() * 8, 6.5, '#261f28');
  shard(0, 30 + rand() * 10, 9.5, '#1d1820');
  line(ctx, -2, -10, 3, 6, '#f2cc4b', 1.8);
  ctx.restore();
}

function drawMagmaPool(ctx, x, y, s, rand) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(rand() * Math.PI); ctx.scale(s, s);
  ell(ctx, 0, 0, 28, 19, '#1f1816', OUTLINE, 2.4);
  ell(ctx, 0, 0, 21, 13.5, LAVA_DARK);
  ell(ctx, -2, -1, 15, 9, LAVA_MID);
  ell(ctx, -3, -2, 8, 4.8, LAVA_HOT);
  circ(ctx, 7, 3, 3.2, LAVA_CORE);
  // cooled basalt rock chip floating
  poly(ctx, [[-11, 2], [-5, -3], [1, 3], [-6, 6]], '#2e2624', OUTLINE, 1.2);
  ctx.restore();
}

function drawCharredRibs(ctx, x, y, s, rand) {
  shadow(ctx, x, y + 8 * s, 26 * s, 6 * s, 0.3);
  ctx.save(); ctx.translate(x, y); ctx.rotate((rand() - 0.5) * 0.6); ctx.scale(s, s);
  line(ctx, -24, 2, 24, 2, '#3d3430', 5);
  for (let i = -2; i <= 2; i++) {
    const rx = i * 9;
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 6.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(rx, 2); ctx.quadraticCurveTo(rx - 2, -14, rx + 4, -20); ctx.stroke();
    ctx.strokeStyle = '#685e54'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(rx, 2); ctx.quadraticCurveTo(rx - 2, -14, rx + 4, -20); ctx.stroke();
  }
  ctx.restore();
}

// ---- tundra props ----

function drawSnowPine(ctx, x, y, s, rand) {
  shadow(ctx, x, y + 14 * s, 20 * s, 5.5 * s, 0.24);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -4, 4, 8, 12, 1.5, '#4c3828', OUTLINE, 1.8);
  const tier = (yy, w, h) => {
    poly(ctx, [[-w, yy], [0, yy - h], [w, yy]], '#3e7a56', OUTLINE, 2.2);
    poly(ctx, [[-w * 0.72, yy - h * 0.32], [0, yy - h], [w * 0.72, yy - h * 0.32], [0, yy - h * 0.55]], ICE_WHITE, OUTLINE, 1.3);
  };
  tier(6, 20, 20);
  tier(-6, 16, 18);
  tier(-18, 11 + rand() * 2, 15);
  ctx.restore();
}

function drawIceCluster(ctx, x, y, s, rand) {
  shadow(ctx, x, y + 10 * s, 18 * s, 5 * s, 0.2);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const shard = (ox, len, w, ang, fill) => {
    const dx = Math.cos(ang), dy = Math.sin(ang), px = -dy, py = dx;
    poly(ctx, [[ox + px * w, 8 + py * w], [ox + dx * len, 8 + dy * len], [ox - px * w, 8 - py * w]], fill, OUTLINE, 2);
    line(ctx, ox, 8, ox + dx * len * 0.9, 8 + dy * len * 0.9, ICE_WHITE, 1.5);
  };
  shard(-6, 20, 5.5, -2.0 + rand() * 0.2, ICE_DARK);
  shard(6, 18, 5.2, -1.1 - rand() * 0.2, ICE_MID);
  shard(0, 29, 7, -Math.PI / 2, ICE_LIGHT);
  ctx.restore();
}

function drawRuneStone(ctx, x, y, s) {
  shadow(ctx, x, y + 14 * s, 14 * s, 4 * s, 0.22);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  poly(ctx, [[-11, 14], [-9, -12], [0, -18], [9, -12], [11, 14]], '#5e6e7a', OUTLINE, 2.2);
  line(ctx, 0, -10, 0, 8, '#a6e8f2', 2.4);
  line(ctx, -5, -4, 5, -4, '#a6e8f2', 2);
  ell(ctx, 0, -15, 7, 3, ICE_WHITE);
  ctx.restore();
}

// ---- jungle props ----

function drawPalmTree(ctx, x, y, s, rand) {
  shadow(ctx, x + 4 * s, y + 12 * s, 22 * s, 6 * s, 0.26);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  // curved trunk
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 11; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 12); ctx.quadraticCurveTo(4, -4, 0, -18); ctx.stroke();
  ctx.strokeStyle = '#6e4e2e'; ctx.lineWidth = 6.5;
  ctx.beginPath(); ctx.moveTo(0, 12); ctx.quadraticCurveTo(4, -4, 0, -18); ctx.stroke();
  // layered radiating palm fronds
  const rot0 = rand() * Math.PI;
  for (let i = 0; i < 6; i++) {
    const a = rot0 + (i / 6) * Math.PI * 2;
    const ex = Math.cos(a) * 24, ey = -18 + Math.sin(a) * 20;
    const px = -Math.sin(a) * 5.2, py = Math.cos(a) * 5.2;
    poly(ctx, [[0, -18], [ex * 0.5 + px, -18 + (ey + 18) * 0.5 + py], [ex, ey], [ex * 0.5 - px, -18 + (ey + 18) * 0.5 - py]], i % 2 ? '#2e5a26' : '#3f6e34', OUTLINE, 1.8);
  }
  circ(ctx, 0, -18, 4.2, '#4e3820', OUTLINE, 1.3);
  ctx.restore();
}

function drawZigguratBlock(ctx, x, y, s) {
  shadow(ctx, x, y + 18 * s, 28 * s, 7 * s, 0.28);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -26, -10, 52, 26, 2, '#6c705e', OUTLINE, 2.4);
  rrect(ctx, -18, -22, 36, 16, 2, '#7d826c', OUTLINE, 2.2);
  rrect(ctx, -10, -30, 20, 10, 2, '#8d927c', OUTLINE, 2);
  // moss drape
  ell(ctx, -12, -8, 12, 4.5, '#466838');
  ell(ctx, 14, 10, 10, 4, '#3e5e32');
  line(ctx, -4, -18, 4, -18, '#b89a50', 2.4);
  ctx.restore();
}

function drawJungleTotem(ctx, x, y, s) {
  shadow(ctx, x, y + 16 * s, 14 * s, 4 * s, 0.26);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -10, -20, 20, 36, 3, '#6e5234', OUTLINE, 2.2);
  line(ctx, -9, -8, 9, -8, '#4c3820', 2.2);
  line(ctx, -9, 6, 9, 6, '#4c3820', 2.2);
  circ(ctx, -4, -13, 2.1, EMERALD_LIGHT, OUTLINE, 0.9);
  circ(ctx, 4, -13, 2.1, EMERALD_LIGHT, OUTLINE, 0.9);
  line(ctx, -5, -1, 5, -1, '#e8d8b0', 2);
  line(ctx, -4, 11, 4, 11, '#a83c28', 2);
  ctx.restore();
}

// ---- desert props ----

function drawObelisk(ctx, x, y, s) {
  shadow(ctx, x + 6 * s, y + 18 * s, 18 * s, 5 * s, 0.26);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -12, 10, 24, 9, 2, '#9e8458', OUTLINE, 2);
  poly(ctx, [[-8, 12], [-5, -24], [0, -34], [5, -24], [8, 12]], '#c4a46c', OUTLINE, 2.2);
  poly(ctx, [[-5, -24], [0, -34], [5, -24]], BRASS_LIGHT, OUTLINE, 1.4);
  line(ctx, 0, -20, 0, 8, '#6e5838', 2);
  line(ctx, -3, -12, 3, -12, '#2e587a', 2);
  line(ctx, -3, -2, 3, -2, '#2e587a', 2);
  ctx.restore();
}

function drawRuinedArch(ctx, x, y, s) {
  shadow(ctx, x, y + 14 * s, 28 * s, 6 * s, 0.24);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -24, -14, 10, 28, 2, '#b09260', OUTLINE, 2.2);
  rrect(ctx, 14, -6, 10, 20, 2, '#b09260', OUTLINE, 2.2);
  rrect(ctx, -26, -20, 26, 8, 2, '#c8a872', OUTLINE, 2.2);
  rrect(ctx, 8, 8, 8, 6, 1.5, '#9c7e4c', OUTLINE, 1.6);
  ctx.restore();
}

function drawDesertPalm(ctx, x, y, s, rand) {
  shadow(ctx, x + 5 * s, y + 12 * s, 18 * s, 4.5 * s, 0.22);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 9.5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 10); ctx.quadraticCurveTo(-4, -5, 1, -18); ctx.stroke();
  ctx.strokeStyle = '#7e6238'; ctx.lineWidth = 5.4;
  ctx.beginPath(); ctx.moveTo(0, 10); ctx.quadraticCurveTo(-4, -5, 1, -18); ctx.stroke();
  for (let i = 0; i < 5; i++) {
    const a = rand() * 0.4 + (i / 5) * Math.PI * 2;
    const ex = 1 + Math.cos(a) * 20, ey = -18 + Math.sin(a) * 14;
    const px = -Math.sin(a) * 4, py = Math.cos(a) * 4;
    poly(ctx, [[1, -18], [ex * 0.5 + px, -18 + (ey + 18) * 0.5 + py], [ex, ey], [ex * 0.5 - px, -18 + (ey + 18) * 0.5 - py]], i % 2 ? '#6d8242' : '#586e34', OUTLINE, 1.6);
  }
  ctx.restore();
}

// ---- rich biome landmark & detail drawers ----

function drawLanternPost(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  // flat amber light pool on ground
  ell(ctx, 0, 8, 42, 24, 'rgba(240,186,96,0.09)');
  ell(ctx, 0, 8, 24, 14, 'rgba(248,206,122,0.13)');
  shadow(ctx, 0, 12, 10, 3.2, 0.28);
  // stone base & iron post
  rrect(ctx, -6, 6, 12, 7, 2, '#6d7066', OUTLINE, 1.8);
  line(ctx, 0, 8, 0, -24, OUTLINE, 5.8);
  line(ctx, 0, 8, 0, -24, '#36322e', 3);
  line(ctx, -1, -22, 10, -22, OUTLINE, 4.4);
  line(ctx, -1, -22, 10, -22, '#36322e', 2.2);
  // hanging lantern cage
  rrect(ctx, 6, -18, 9, 11, 2, '#f0ba54', OUTLINE, 1.8);
  rrect(ctx, 8, -15, 5, 5, 1, '#fff3cf');
  poly(ctx, [[4, -18], [10.5, -22], [17, -18]], '#2d2824', OUTLINE, 1.4);
  ctx.restore();
}

function drawMausoleum(ctx, x, y, s, pal) {
  shadow(ctx, x, y + 32 * s, 44 * s, 10 * s, 0.32);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  // stepped stone plinth
  rrect(ctx, -40, 20, 80, 14, 2, '#6e7066', OUTLINE, 2.4);
  rrect(ctx, -35, 12, 70, 10, 2, '#82857a', OUTLINE, 2.2);
  // main stone chamber
  rrect(ctx, -32, -20, 64, 36, 2, '#7b7e74', OUTLINE, 2.6);
  // dark columned recess
  rrect(ctx, -14, -10, 28, 26, 4, '#24201c', OUTLINE, 2.2);
  // iron gate bars
  for (let gx = -8; gx <= 8; gx += 5.3) line(ctx, gx, -9, gx, 16, '#484a48', 1.6);
  // flanking fluted pillars
  for (const px of [-24, 16]) {
    rrect(ctx, px, -18, 8, 34, 1.5, '#a2a498', OUTLINE, 1.8);
    line(ctx, px + 4, -16, px + 4, 14, '#707268', 1.3);
  }
  // triangular pediment roof
  poly(ctx, [[-40, -18], [0, -44], [40, -18]], '#5d6058', OUTLINE, 2.6);
  poly(ctx, [[-34, -20], [0, -39], [34, -20]], '#74786e', OUTLINE, 1.6);
  // finial cross
  line(ctx, 0, -54, 0, -42, OUTLINE, 5);
  line(ctx, -5, -49, 5, -49, OUTLINE, 4.6);
  line(ctx, 0, -53, 0, -43, '#b8b8aa', 2.2);
  line(ctx, -4.5, -49, 4.5, -49, '#b8b8aa', 2.2);
  // mossy drapes
  ell(ctx, -20, 14, 12, 4, alpha(pal.decor, 0.72));
  ell(ctx, 22, -16, 10, 3.5, alpha(pal.decor, 0.65));
  ctx.restore();
}

function drawGraveCluster(ctx, x, y, s, rand, pal) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  // fresh soil mound
  ell(ctx, -2, 12, 18, 8, '#3b2e22', OUTLINE, 1.8);
  ell(ctx, -3, 10, 12, 4.5, '#4c3c2c');
  // 2–3 tilted headstones
  const stones = [[-16, -2, -0.14, 0.8], [2, -6, 0.06, 1.0], [18, 0, 0.16, 0.74]];
  for (const [ox, oy, rot, sc] of stones) {
    ctx.save(); ctx.translate(ox, oy); ctx.rotate(rot); ctx.scale(sc, sc);
    ctx.beginPath(); ctx.moveTo(-8, 12); ctx.lineTo(-8, -5); ctx.quadraticCurveTo(-8, -14, 0, -14); ctx.quadraticCurveTo(8, -14, 8, -5); ctx.lineTo(8, 12); ctx.closePath();
    ctx.fillStyle = rand() < 0.5 ? '#9d9d91' : '#8a8c80'; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.9; ctx.stroke();
    line(ctx, -3.5, -6, 3.5, -6, '#5f6158', 1.6);
    line(ctx, 0, -9, 0, 0, '#5f6158', 1.6);
    ctx.fillStyle = alpha(pal.decor, 0.45); ctx.fillRect(-8, 7, 16, 5);
    ctx.restore();
  }
  ctx.restore();
}

function drawSunkenShipwreck(ctx, x, y, s, rand) {
  shadow(ctx, x, y + 20 * s, 54 * s, 14 * s, 0.34);
  ctx.save(); ctx.translate(x, y); ctx.rotate((rand() - 0.5) * 0.32); ctx.scale(s, s);
  // broken hull body
  poly(ctx, [[-48, 8], [-32, -16], [12, -18], [46, -2], [38, 16], [-38, 18]], '#523b28', OUTLINE, 2.8);
  // plank seams & curved bow ribs
  line(ctx, -40, 2, 42, 4, '#362418', 2.4);
  line(ctx, -34, 10, 38, 11, '#362418', 2.2);
  line(ctx, -28, -8, 28, -9, '#6c4e36', 2);
  for (let rx = -28; rx <= 26; rx += 13) line(ctx, rx, -16, rx - 4, 16, '#2b1d12', 2.2);
  // iron hull bands & portholes
  for (const px of [-14, 4, 20]) {
    circ(ctx, px, -3, 5.2, '#b08a3e', OUTLINE, 1.6);
    circ(ctx, px, -3, 2.8, '#0c202a');
  }
  // snapped mast & torn sail scrap
  line(ctx, -4, -14, -12, -48, OUTLINE, 8.5);
  line(ctx, -4, -14, -12, -48, '#664a32', 4.6);
  line(ctx, -28, -34, 10, -39, OUTLINE, 5.2);
  line(ctx, -28, -34, 10, -39, '#5e442e', 2.8);
  poly(ctx, [[-24, -33], [6, -37], [0, -21], [-18, -24]], '#9e9c8c', OUTLINE, 1.6);
  // draped kelp & barnacles
  ell(ctx, -30, 12, 10, 4, '#2f5e48', OUTLINE, 1.2);
  circ(ctx, 28, 10, 3.2, '#b0bebc', OUTLINE, 1);
  circ(ctx, 35, 6, 2.6, '#b0bebc', OUTLINE, 1);
  ctx.restore();
}

function drawCoralShelf(ctx, x, y, s, rand) {
  shadow(ctx, x, y + 14 * s, 32 * s, 9 * s, 0.3);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ell(ctx, 0, 8, 30, 13, '#334852', OUTLINE, 2.4);
  ell(ctx, -2, 3, 24, 9.5, '#425c66', OUTLINE, 1.8);
  // brain coral domes
  circ(ctx, -10, -2, 10, '#c46c60', OUTLINE, 2);
  arcStroke(ctx, -10, -2, 6, 0.4, 2.5, '#8f463c', 1.8);
  arcStroke(ctx, -10, -2, 4, 3.1, 5.2, '#df8a7e', 1.6);
  circ(ctx, 11, 0, 8, '#c48f5a', OUTLINE, 1.8);
  arcStroke(ctx, 11, 0, 4.5, 1.1, 3.4, '#8f6238', 1.5);
  // teal staghorn tips
  line(ctx, 0, 2, -2, -16, OUTLINE, 5.6);
  line(ctx, 0, 2, -2, -16, '#4e968e', 3);
  line(ctx, -1, -8, 7, -18, OUTLINE, 4.6);
  line(ctx, -1, -8, 7, -18, '#68b4aa', 2.4);
  if (rand() < 0.7) circ(ctx, -18, 6, 3.2, '#d8e4e0', OUTLINE, 1);
  ctx.restore();
}

function drawSeaAnemone(ctx, x, y, s, rand) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ell(ctx, 0, 4, 15, 8, '#283840', OUTLINE, 1.8);
  const tint = rand() < 0.5 ? '#58a8a2' : '#c06a6e';
  const tip = shade(tint, 0.16);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const tx = Math.cos(a) * 11, ty = -2 + Math.sin(a) * 7;
    line(ctx, 0, 1, tx, ty, OUTLINE, 4.8);
    line(ctx, 0, 1, tx, ty, tint, 2.6);
    circ(ctx, tx, ty, 2.1, tip);
  }
  circ(ctx, 0, 1, 4.5, '#1d2d34', OUTLINE, 1.4);
  circ(ctx, 0, 1, 2, '#f0e8d0');
  ctx.restore();
}

function drawForgeChimney(ctx, x, y, s, rand) {
  shadow(ctx, x, y + 22 * s, 28 * s, 8 * s, 0.36);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  // flat drifting ash puffs above vent
  circ(ctx, -6 + rand() * 4, -46, 9, 'rgba(92,84,82,0.55)');
  circ(ctx, 4, -56, 11, 'rgba(72,66,66,0.48)');
  // tapered basalt smelter stack
  poly(ctx, [[-20, 22], [-14, -26], [14, -26], [20, 22]], '#2c2526', OUTLINE, 2.8);
  rrect(ctx, -18, -2, 36, 7, 1.5, '#484042', OUTLINE, 1.8);
  rrect(ctx, -20, -28, 40, 8, 2, '#3a3234', OUTLINE, 2.2);
  // glowing slag grate mouth at bottom
  rrect(ctx, -9, 6, 18, 16, 4, LAVA_DARK, OUTLINE, 2);
  rrect(ctx, -6, 10, 12, 11, 2, LAVA_MID);
  rrect(ctx, -3, 14, 6, 6, 1, LAVA_HOT);
  // glowing crater top rim
  ell(ctx, 0, -28, 14, 5, LAVA_MID, OUTLINE, 1.8);
  ell(ctx, 0, -28, 8, 2.8, LAVA_CORE);
  ctx.restore();
}

function drawVolcanicCrater(ctx, x, y, s, rand) {
  shadow(ctx, x, y + 18 * s, 46 * s, 14 * s, 0.38);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  poly(ctx, [[-44, 16], [-24, -18], [24, -18], [44, 16]], '#261f21', OUTLINE, 3);
  poly(ctx, [[-44, 16], [-24, -18], [-8, -10], [-18, 18]], '#382e30');
  // molten lava drip running down front flank
  poly(ctx, [[-4, -12], [6, -12], [10, 6], [2, 14], [-2, 4]], LAVA_DARK);
  line(ctx, 1, -11, 4, 8, LAVA_HOT, 3.2);
  // stepped dark crater lip & glowing lava lake inside
  ell(ctx, 0, -18, 26, 11, '#362c2e', OUTLINE, 2.6);
  ell(ctx, 0, -18, 18, 7.2, LAVA_DARK, OUTLINE, 1.8);
  ell(ctx, 0, -18, 12, 4.6, LAVA_MID);
  ell(ctx, -2, -19, 6.5, 2.5, LAVA_HOT);
  circ(ctx, 5, -17, 2.2, LAVA_CORE);
  if (rand() < 0.7) circ(ctx, -8, -17, 1.8, LAVA_CORE);
  ctx.restore();
}

function drawFrozenPond(ctx, x, y, s, rand) {
  ctx.save(); ctx.translate(x, y); ctx.rotate((rand() - 0.5) * 0.4); ctx.scale(s, s);
  // snowbank collar
  ell(ctx, 0, 2, 46, 26, ICE_WHITE, OUTLINE, 2.6);
  // deep slate ice sheet
  ell(ctx, 0, 0, 38, 20, '#6a96ac', OUTLINE, 2);
  // flat bright diagonal ice sheen stripes (zero gradients)
  poly(ctx, [[-24, -10], [-6, -15], [-16, 12], [-30, 8]], alpha(ICE_WHITE, 0.45));
  poly(ctx, [[4, -14], [18, -10], [6, 15], [-6, 12]], alpha('#c8e8f2', 0.4));
  // crisp fracture cracks
  ctx.strokeStyle = '#dff2f8'; ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.moveTo(-6, -4); ctx.lineTo(12, 2); ctx.lineTo(22, -6);
  ctx.moveTo(12, 2); ctx.lineTo(18, 12); ctx.moveTo(-6, -4); ctx.lineTo(-18, 4); ctx.stroke();
  ctx.restore();
}

function drawGlacierArch(ctx, x, y, s) {
  shadow(ctx, x, y + 20 * s, 42 * s, 10 * s, 0.28);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  poly(ctx, [[-38, 18], [-32, -16], [-10, -34], [14, -32], [36, -12], [40, 18], [20, 18], [16, -8], [0, -16], [-16, -6], [-18, 18]], ICE_DARK, OUTLINE, 2.8);
  poly(ctx, [[-32, -16], [-10, -34], [14, -32], [12, -22], [-10, -24], [-26, -10]], ICE_WHITE, OUTLINE, 1.4);
  poly(ctx, [[-38, 18], [-32, -16], [-16, -6], [-18, 18]], ICE_MID);
  // hanging icicles inside arch
  for (const [ix, iy, h] of [[-8, -12, 12], [0, -16, 15], [8, -12, 11]]) {
    poly(ctx, [[ix - 3.5, iy], [ix, iy + h], [ix + 3.5, iy]], ICE_LIGHT, OUTLINE, 1.2);
  }
  ctx.restore();
}

function drawSnowDrift(ctx, x, y, s, rand) {
  ctx.save(); ctx.translate(x, y); ctx.rotate((rand() - 0.5) * 0.25); ctx.scale(s, s);
  ell(ctx, 0, 5, 32, 11, '#8ea8ba', OUTLINE, 1.8);
  ell(ctx, -2, 0, 29, 9.5, ICE_WHITE);
  ctx.restore();
}

function drawSteppedZiggurat(ctx, x, y, s) {
  shadow(ctx, x, y + 34 * s, 56 * s, 14 * s, 0.34);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  // 3 stepped stone pyramid tiers
  rrect(ctx, -50, 4, 100, 30, 3, '#5c604c', OUTLINE, 2.8);
  rrect(ctx, -38, -16, 76, 24, 3, '#6c725a', OUTLINE, 2.6);
  rrect(ctx, -24, -32, 48, 20, 3, '#7e846a', OUTLINE, 2.4);
  // top sanctuary shrine & jade brazier
  rrect(ctx, -12, -46, 24, 16, 2, '#5a5f4c', OUTLINE, 2);
  rrect(ctx, -5, -39, 10, 9, 1.5, '#1d2218');
  circ(ctx, 0, -49, 6.5, 'rgba(148,204,96,0.22)');
  circ(ctx, 0, -49, 3.6, EMERALD_LIGHT, OUTLINE, 1.2);
  // central stone staircase
  rrect(ctx, -9, -16, 18, 50, 1.5, '#8c8e78', OUTLINE, 2);
  for (let sy = -10; sy <= 28; sy += 6.5) line(ctx, -8, sy, 8, sy, '#4a4e3e', 1.8);
  // mossy drapes across terraces
  ell(ctx, -30, 6, 14, 5, '#426634');
  ell(ctx, 28, -14, 12, 4.5, '#4e783c');
  ell(ctx, -26, 24, 16, 5, '#3b5c2e');
  ctx.restore();
}

function drawRuinedIdol(ctx, x, y, s) {
  shadow(ctx, x, y + 18 * s, 22 * s, 6 * s, 0.3);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -18, -22, 36, 40, 6, '#6e7260', OUTLINE, 2.6);
  rrect(ctx, -14, -26, 28, 8, 2, '#828672', OUTLINE, 2);
  // carved face & jade eyes
  rrect(ctx, -12, -12, 24, 22, 3, '#585c4c', OUTLINE, 1.8);
  circ(ctx, -6, -5, 3.2, EMERALD_LIGHT, OUTLINE, 1.2);
  circ(ctx, 6, -5, 3.2, EMERALD_LIGHT, OUTLINE, 1.2);
  // stone fangs
  poly(ctx, [[-8, 3], [-5, 10], [-2, 3]], '#d8d0b8', OUTLINE, 1.1);
  poly(ctx, [[2, 3], [5, 10], [8, 3]], '#d8d0b8', OUTLINE, 1.1);
  ell(ctx, 10, -20, 9, 4, '#446834');
  ctx.restore();
}

function drawMonsteraPatch(ctx, x, y, s, rand) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  for (let i = 0; i < 4; i++) {
    const a = rand() * 0.5 + (i / 4) * Math.PI * 2;
    ctx.save(); ctx.rotate(a);
    ell(ctx, 10, 0, 12, 7.5, i % 2 ? '#345e2e' : '#427238', OUTLINE, 1.7);
    line(ctx, 0, 0, 18, 0, '#5a8e48', 1.4);
    line(ctx, 7, -6, 9, -2, '#1f361a', 1.6);
    line(ctx, 11, 6, 12, 2, '#1f361a', 1.6);
    ctx.restore();
  }
  ctx.restore();
}

function drawOasisPool(ctx, x, y, s, rand) {
  ctx.save(); ctx.translate(x, y); ctx.rotate((rand() - 0.5) * 0.25); ctx.scale(s, s);
  // damp ochre shore bank
  ell(ctx, 0, 2, 54, 32, '#8c6a3c', OUTLINE, 2.2);
  ell(ctx, 0, 0, 46, 26, '#366872', OUTLINE, 2.2);
  ell(ctx, -3, -2, 36, 18, '#4a8894');
  ell(ctx, -6, -4, 20, 9, '#6caab4');
  // crisp flat water ripples
  arcStroke(ctx, 4, 2, 16, 0.3, 1.9, '#a6dce2', 2);
  arcStroke(ctx, -10, -4, 10, 3.2, 4.9, '#c2ecf0', 1.8);
  // shore boulders & reeds
  for (const [rx, ry] of [[-44, 6], [42, -8], [-22, 24], [30, 18]]) {
    ell(ctx, rx, ry, 7, 4.5, '#7e6a4c', OUTLINE, 1.4);
    line(ctx, rx, ry, rx - 3, ry - 11, '#587034', 2.2);
    line(ctx, rx + 2, ry, rx + 5, ry - 9, '#6a863e', 2);
  }
  ctx.restore();
}

function drawSandstoneTemple(ctx, x, y, s) {
  shadow(ctx, x, y + 24 * s, 48 * s, 10 * s, 0.28);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -42, 14, 84, 12, 2, '#9c7d4e', OUTLINE, 2.2);
  for (const cx of [-30, 0, 30]) {
    rrect(ctx, cx - 6, -18, 12, 34, 1.5, '#c4a46c', OUTLINE, 2);
    line(ctx, cx, -15, cx, 14, '#8c6e42', 1.6);
  }
  rrect(ctx, -44, -26, 88, 10, 2, '#b09058', OUTLINE, 2.4);
  // carved winged sun-disc emblem
  circ(ctx, 0, -21, 5.2, BRASS_LIGHT, OUTLINE, 1.3);
  poly(ctx, [[-16, -21], [-5, -24], [-5, -18]], '#2e587a', OUTLINE, 1.1);
  poly(ctx, [[16, -21], [5, -24], [5, -18]], '#2e587a', OUTLINE, 1.1);
  // fallen column drum
  ell(ctx, 18, 22, 8, 5, '#b89862', OUTLINE, 1.6);
  ctx.restore();
}

function drawBuriedPots(ctx, x, y, s, rand) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ell(ctx, 0, 6, 18, 7, '#a88a58', OUTLINE, 1.4);
  for (const [ox, oy, rot] of [[-7, 1, -0.35], [7, 2, 0.3], [0, -2, (rand() - 0.5) * 0.2]]) {
    ctx.save(); ctx.translate(ox, oy); ctx.rotate(rot);
    ell(ctx, 0, 2, 6.2, 7.6, '#a85a38', OUTLINE, 1.7);
    rrect(ctx, -3.2, -8, 6.4, 4, 1, '#c06e48', OUTLINE, 1.3);
    line(ctx, -5, 1, 5, 1, '#d8b478', 1.5);
    ctx.restore();
  }
  ctx.restore();
}

// ---- static map-mechanic visuals ----

function mechanicZones(map) {
  const raw = map.mechanic || map.mechanics || null;
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : [raw];
  const out = [];
  for (const m of list) {
    if (!m) continue;
    const type = String(m.type || m.kind || m.id || '').toLowerCase();
    const zones = m.zones || m.points || m.areas || (m.zone ? [m.zone] : null) ||
      (m.x != null ? [{ x: m.x, y: m.y, r: m.r || m.radius }] : []);
    for (const z of zones || []) {
      if (Array.isArray(z)) out.push({ type, x: z[0], y: z[1], r: z[2] || 90, angle: z[3] });
      else if (z && z.x != null) out.push({ type, x: z.x, y: z.y, r: z.r || z.radius || 90, angle: z.angle });
    }
    if (m.bridgeZone) {
      const bz = m.bridgeZone;
      if (Array.isArray(bz)) out.push({ type: 'bridge', x: bz[0], y: bz[1], r: bz[2] || 150 });
      else if (bz.x != null) out.push({ type: 'bridge', x: bz.x, y: bz.y, r: bz.r || 150 });
    }
    for (const end of [m.a, m.b, m.from, m.to]) {
      if (Array.isArray(end)) out.push({ type, x: end[0], y: end[1], r: m.r || 80 });
      else if (end && end.x != null) out.push({ type, x: end.x, y: end.y, r: end.r || m.r || 80 });
    }
  }
  return out;
}

function drawBellTower(ctx, x, y, pal) {
  shadow(ctx, x, y + 52, 52, 11, 0.28);
  rrect(ctx, x - 34, y - 46, 68, 100, 4, '#8f9184', OUTLINE, 3);
  ctx.strokeStyle = alpha(pal.decor, 0.55); ctx.lineWidth = 2;
  for (const yy of [-20, 4, 28]) { ctx.beginPath(); ctx.moveTo(x - 34, y + yy); ctx.lineTo(x + 34, y + yy); ctx.stroke(); }
  poly(ctx, [[x - 44, y - 44], [x, y - 92], [x + 44, y - 44]], '#5d6259', OUTLINE, 3);
  poly(ctx, [[x - 44, y - 44], [x, y - 92], [x, y - 44]], '#6e7368');
  circ(ctx, x, y - 96, 5, BRASS, OUTLINE, 2);
  ctx.beginPath(); ctx.moveTo(x - 19, y - 6); ctx.lineTo(x - 19, y - 30); ctx.quadraticCurveTo(x - 19, y - 44, x, y - 44); ctx.quadraticCurveTo(x + 19, y - 44, x + 19, y - 30); ctx.lineTo(x + 19, y - 6); ctx.closePath();
  ctx.fillStyle = '#2c2620'; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.6; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x, y - 40); ctx.quadraticCurveTo(x - 13, y - 36, x - 13.5, y - 20); ctx.quadraticCurveTo(x - 16.5, y - 13, x - 16, y - 10); ctx.lineTo(x + 16, y - 10); ctx.quadraticCurveTo(x + 16.5, y - 13, x + 13.5, y - 20); ctx.quadraticCurveTo(x + 13, y - 36, x, y - 40); ctx.closePath();
  ctx.fillStyle = '#c9a13e'; ctx.fill(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.2; ctx.stroke();
  circ(ctx, x, y - 6.4, 3.6, '#8a6a2e', OUTLINE, 1.5);
  rrect(ctx, x - 11, y + 22, 22, 32, 8, '#3c2e20', OUTLINE, 2.2);
  rrect(ctx, x - 3.4, y + 8, 6.8, 12, 3, '#2c2620', OUTLINE, 1.6);
}

function drawFloodgate(ctx, x, y, ang) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  shadow(ctx, 0, 10, PATH_W * 0.56, 12, 0.25);
  const half = PATH_W / 2 + 14;
  rrect(ctx, -17, -half, 34, half * 2, 4, '#6e5638', OUTLINE, 3);
  ctx.strokeStyle = WOOD_DARK; ctx.lineWidth = 2.4;
  for (let yy = -half + 22; yy < half; yy += 22) { ctx.beginPath(); ctx.moveTo(-17, yy); ctx.lineTo(17, yy); ctx.stroke(); }
  rrect(ctx, -17, -half, 34, 12, 3, IRON, OUTLINE, 2);
  rrect(ctx, -17, half - 12, 34, 12, 3, IRON, OUTLINE, 2);
  line(ctx, -13, -half + 16, 13, half - 16, alpha(WOOD_DARK, 0.8), 5);
  line(ctx, 13, -half + 16, -13, half - 16, alpha(WOOD_DARK, 0.8), 5);
  rrect(ctx, -26, -half - 22, 52, 26, 4, '#8f9184', OUTLINE, 2.6);
  rrect(ctx, -26, half - 4, 52, 26, 4, '#8f9184', OUTLINE, 2.6);
  circ(ctx, 0, -half - 9, 13, WOOD, OUTLINE, 2.6);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    line(ctx, 0, -half - 9, Math.cos(a) * 15, -half - 9 + Math.sin(a) * 15, WOOD_DARK, 3.4);
  }
  circ(ctx, 0, -half - 9, 3.6, IRON, OUTLINE, 1.6);
  ell(ctx, 26, 0, 16, half * 0.8, alpha('#4c5a52', 0.3));
  ctx.restore();
}

function drawMoonlight(ctx, x, y, r) {
  circ(ctx, x, y, r, alpha('#e6e2c8', 0.16));
  circ(ctx, x, y, r, null, alpha('#e6e2c8', 0.5), 3);
  circ(ctx, x, y, r * 0.72, null, alpha('#e6e2c8', 0.3), 2.2);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.31;
    circ(ctx, x + Math.cos(a) * r, y + Math.sin(a) * r, 3.4, alpha('#efe9ce', 0.85), OUTLINE, 1);
  }
  ctx.beginPath();
  ctx.arc(x, y, 15, 0, Math.PI * 2);
  ctx.arc(x + 8.5, y - 4.5, 12.5, 0, Math.PI * 2);
  ctx.fillStyle = alpha('#efe9ce', 0.92); ctx.fill('evenodd');
  ctx.strokeStyle = alpha(OUTLINE, 0.55); ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(x, y, 15, Math.PI * 0.62, Math.PI * 1.72); ctx.stroke();
}

function drawPortal(ctx, x, y, pal, rand) {
  shadow(ctx, x, y + 44, 44, 9, 0.28);
  ell(ctx, x, y + 6, 40, 46, '#3d302a', OUTLINE, 3);
  ell(ctx, x, y + 6, 30, 36, '#6e3422');
  ell(ctx, x, y + 6, 20, 25, '#a85226');
  ell(ctx, x, y + 6, 10, 13, pal.accent);
  ctx.strokeStyle = alpha('#f4dcc0', 0.75); ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath(); ctx.arc(x, y + 6, 20 - i * 5.5, i * 2.1, i * 2.1 + 2.4); ctx.stroke();
  }
  for (const [dx, dy, h] of [[-40, 26, 52], [40, 26, 46], [-30, -34, 34], [32, -32, 38]]) {
    poly(ctx, [[x + dx - 9, y + dy + 14], [x + dx - 6, y + dy + 14 - h],
      [x + dx + 5, y + dy + 10 - h], [x + dx + 9, y + dy + 14]], '#4e4844', OUTLINE, 2.2);
    line(ctx, x + dx - 2, y + dy + 6 - h * 0.5, x + dx + 2, y + dy + 2 - h * 0.5, alpha(pal.accent, 0.85), 2.6);
  }
  for (let i = 0; i < 7; i++) circ(ctx, x + (rand() - 0.5) * 84, y - 34 + rand() * 70, 2.2, alpha('#f6e4bc', 0.8));
}

function drawBridge(ctx, x, y, ang) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang + Math.PI / 2);
  const half = PATH_W / 2 + 26;
  shadow(ctx, 0, 14, half, 14, 0.25);
  rrect(ctx, -half, -34, half * 2, 68, 4, '#8a6a42', OUTLINE, 3);
  ctx.strokeStyle = WOOD_DARK; ctx.lineWidth = 2.4;
  for (let xx = -half + 20; xx < half; xx += 20) { ctx.beginPath(); ctx.moveTo(xx, -34); ctx.lineTo(xx, 34); ctx.stroke(); }
  ctx.fillStyle = alpha(WOOD_LIGHT, 0.45);
  ctx.fillRect(-half + 3, -30, half * 2 - 6, 9);
  for (const side of [-1, 1]) {
    line(ctx, -half, side * 40, half, side * 40, WOOD_DARK, 6);
    for (let xx = -half + 8; xx <= half - 4; xx += 34) circ(ctx, xx, side * 40, 5, WOOD, OUTLINE, 2);
  }
  ctx.restore();
}

function drawUndertowZone(ctx, x, y, r) {
  circ(ctx, x, y, r * 0.9, alpha(TEAL_DARK, 0.28));
  circ(ctx, x, y, r * 0.72, alpha(TEAL_MID, 0.22));
  circ(ctx, x, y, r * 0.86, null, alpha(TEAL_LIGHT, 0.65), 4);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    arcStroke(ctx, x, y, r * 0.62, a, a + 1.15, alpha('#bceaf0', 0.65), 5);
    arcStroke(ctx, x, y, r * 0.36, a + 0.5, a + 1.5, alpha(TEAL_LIGHT, 0.75), 4);
  }
  // dark sunken eddy center
  circ(ctx, x, y, r * 0.14, alpha('#0d2632', 0.65), alpha(TEAL_LIGHT, 0.5), 2);
}

function drawGeyserZone(ctx, x, y, r) {
  // cracked dark basalt magma fissure vent
  circ(ctx, x, y, r * 0.82, alpha('#1c1412', 0.36));
  circ(ctx, x, y, r * 0.78, null, alpha(LAVA_MID, 0.6), 4);
  circ(ctx, x, y, r * 0.42, '#2a1d1a', OUTLINE, 3);
  circ(ctx, x, y, r * 0.26, LAVA_DARK, OUTLINE, 2);
  circ(ctx, x, y, r * 0.16, LAVA_MID);
  circ(ctx, x, y, r * 0.08, LAVA_HOT);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    line(ctx, x + Math.cos(a) * r * 0.24, y + Math.sin(a) * r * 0.24,
      x + Math.cos(a) * r * 0.68, y + Math.sin(a) * r * 0.68, i % 2 ? LAVA_MID : '#1e1614', 4.4);
  }
}

function drawQuicksandZone(ctx, x, y, r) {
  circ(ctx, x, y, r * 0.9, alpha('#8c6a3c', 0.45));
  circ(ctx, x, y, r * 0.7, alpha('#6e4e28', 0.55));
  circ(ctx, x, y, r * 0.46, alpha('#4f361a', 0.65));
  circ(ctx, x, y, r * 0.22, '#2e1e0e', OUTLINE, 2.2);
  circ(ctx, x, y, r * 0.9, null, alpha('#d8b478', 0.65), 3.6);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    arcStroke(ctx, x, y, r * 0.62, a, a + 1.1, alpha('#e2c690', 0.6), 3.6);
    arcStroke(ctx, x, y, r * 0.35, a + 0.6, a + 1.6, alpha('#c8a264', 0.7), 3);
  }
  drawMiniSkull(ctx, x + r * 0.42, y - r * 0.24, 9, 0.35, '#dfd0aa');
}

function drawBlizzardZone(ctx, x, y, r) {
  circ(ctx, x, y, r * 0.85, alpha(ICE_LIGHT, 0.16));
  circ(ctx, x, y, r * 0.85, null, alpha(ICE_WHITE, 0.55), 3.4);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    arcStroke(ctx, x, y, r * 0.55, a, a + 0.9, alpha(ICE_WHITE, 0.75), 3.5);
  }
}

function drawMechanic(ctx, zone, routes, pal, rand) {
  const { type, x, y, r } = zone;
  const ang = zone.angle != null ? zone.angle : routeAngleAt(routes, x, y);
  if (/bell|tower|chapel/.test(type)) drawBellTower(ctx, x, y, pal);
  else if (/flood|gate|dam|sluice/.test(type)) drawFloodgate(ctx, x, y, ang);
  else if (/moon|light|circle|blessing|shrine/.test(type)) drawMoonlight(ctx, x, y, r || 120);
  else if (/portal|rift|warp|teleport/.test(type)) drawPortal(ctx, x, y, pal, rand);
  else if (/bridge|crossing/.test(type)) drawBridge(ctx, x, y, ang);
  else if (/undertow|current|tide/.test(type)) drawUndertowZone(ctx, x, y, r || 160);
  else if (/geyser|vent|magma|lava/.test(type)) drawGeyserZone(ctx, x, y, r || 140);
  else if (/quicksand|sand/.test(type)) drawQuicksandZone(ctx, x, y, r || 150);
  else if (/blizzard|snow|gust/.test(type)) drawBlizzardZone(ctx, x, y, r || 150);
  else {
    circ(ctx, x, y, r || 90, alpha(pal.accent, 0.12));
    circ(ctx, x, y, r || 90, null, alpha(pal.accent, 0.65), 3.4);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      circ(ctx, x + Math.cos(a) * (r || 90), y + Math.sin(a) * (r || 90), 4, pal.accent, OUTLINE, 1.2);
    }
  }
}

// ---- biome-aware spawn caves & exit gatehouses ----

function biomeTheme(biome) {
  switch (biome) {
    case 'undersea':
      return {
        rock: '#3a545e', rockHi: '#52727e', tooth: '#c97b63', mouth: '#0c202a',
        gate: '#38545c', gateHi: '#587882', gateDark: '#203238',
        brazier: '#6ed8d0', brazierGlow: 'rgba(110,216,208,0.16)', checkerA: '#3b7888', checkerB: '#d8e8e6',
      };
    case 'volcano':
      return {
        rock: '#2b2426', rockHi: '#423638', tooth: '#cc5826', mouth: '#120806',
        gate: '#2c2628', gateHi: '#483d40', gateDark: '#1a1416',
        brazier: '#f0a63a', brazierGlow: 'rgba(240,140,48,0.18)', checkerA: '#b83c24', checkerB: '#f2d8a0',
      };
    case 'tundra':
      return {
        rock: '#526878', rockHi: '#7894a8', tooth: '#c2dce4', mouth: '#12202c',
        gate: '#5a7080', gateHi: '#8ca8bc', gateDark: '#364654',
        brazier: '#a2eaf4', brazierGlow: 'rgba(162,234,244,0.16)', checkerA: '#4a7a96', checkerB: '#eaf2f4',
      };
    case 'jungle':
      return {
        rock: '#4a543c', rockHi: '#687454', tooth: '#5e8842', mouth: '#141a10',
        gate: '#5a5e48', gateHi: '#7e8466', gateDark: '#383c2c',
        brazier: '#a8e06c', brazierGlow: 'rgba(148,204,96,0.16)', checkerA: '#8e482c', checkerB: '#e6deb8',
      };
    case 'desert':
      return {
        rock: '#8a6c44', rockHi: '#b08c5c', tooth: '#c8a872', mouth: '#24180c',
        gate: '#9c7c4e', gateHi: '#c4a26c', gateDark: '#685030',
        brazier: '#f0c056', brazierGlow: 'rgba(240,192,86,0.17)', checkerA: '#2e587a', checkerB: '#ebd8a4',
      };
    default:
      return {
        rock: '#6e6a5e', rockHi: '#7d7868', tooth: '#57534a', mouth: '#120d08',
        gate: '#6d7066', gateHi: '#8b8d82', gateDark: '#484b44',
        brazier: '#f0b64a', brazierGlow: 'rgba(235,176,88,0.18)', checkerA: '#9c3626', checkerB: '#e9ddbd',
      };
  }
}

function drawCave(ctx, x, y, ang, biome) {
  const th = biomeTheme(biome);
  if (Math.abs(Math.sin(ang)) > 0.7 && Math.sin(ang) > 0) {
    ctx.save(); ctx.translate(x, Math.max(0, y));
    ell(ctx, 0, 10, PATH_W * 0.56, 36, th.rock, OUTLINE, 3.4);
    ell(ctx, -PATH_W * 0.36, 22, 32, 24, th.rockHi, OUTLINE, 2.6);
    ell(ctx, PATH_W * 0.36, 22, 32, 24, th.rockHi, OUTLINE, 2.6);
    ell(ctx, 0, 12, PATH_W * 0.41, 32, shade(th.mouth, 0.08), OUTLINE, 3);
    ell(ctx, 0, 8, PATH_W * 0.33, 25, th.mouth);
    for (let i = -3; i <= 3; i++) {
      const tx = i * PATH_W * 0.11, ty = 6 + Math.abs(i) * 2.2;
      poly(ctx, [[tx - 8, ty - 6], [tx, ty + 14], [tx + 8, ty - 6]], th.tooth, OUTLINE, 1.4);
    }
    if (biome === 'volcano') ell(ctx, 0, 14, 24, 9, alpha(LAVA_MID, 0.5));
    else if (biome === 'graveyard' || biome === 'desert') {
      circ(ctx, -PATH_W * 0.3, 46, 6, BONE_SHADE, OUTLINE, 1.6);
      circ(ctx, PATH_W * 0.28, 50, 5.2, BONE, OUTLINE, 1.6);
      line(ctx, -PATH_W * 0.18, 52, -PATH_W * 0.06, 56, BONE, 3.2);
    }
    ctx.restore();
    return;
  }

  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ell(ctx, -6, 0, PATH_W * 0.46, PATH_W * 0.5, th.rock, OUTLINE, 3.4);
  ell(ctx, -10, -PATH_W * 0.34, 34, 26, th.rockHi, OUTLINE, 2.6);
  ell(ctx, -10, PATH_W * 0.34, 34, 26, th.rockHi, OUTLINE, 2.6);
  ell(ctx, -4, 0, PATH_W * 0.37, PATH_W * 0.41, shade(th.mouth, 0.08), OUTLINE, 3);
  ell(ctx, 2, 0, PATH_W * 0.28, PATH_W * 0.33, th.mouth);
  for (let i = -3; i <= 3; i++) {
    const tx = -4 + Math.abs(i) * 3.4, ty = i * PATH_W * 0.115;
    poly(ctx, [[tx - 7, ty - 8], [tx + 12, ty], [tx - 7, ty + 8]], th.tooth, OUTLINE, 1.4);
  }
  if (biome === 'volcano') ell(ctx, 6, 0, 11, 24, alpha(LAVA_MID, 0.5));
  else if (biome === 'graveyard' || biome === 'desert') {
    circ(ctx, PATH_W * 0.34, -PATH_W * 0.3, 6, BONE_SHADE, OUTLINE, 1.6);
    circ(ctx, PATH_W * 0.4, PATH_W * 0.26, 5, BONE, OUTLINE, 1.6);
  }
  ctx.restore();
}

function clampExit(x, y, ang, worldW, worldH) {
  let px = x, py = y;
  for (let i = 0; i < 60 && (px > worldW - 44 || px < 44 || py > worldH - 44 || py < 44); i++) {
    px -= Math.cos(ang) * 6; py -= Math.sin(ang) * 6;
  }
  return [px, py];
}

function drawExitGlow(ctx, x, y, ang, worldW, worldH, biome) {
  const th = biomeTheme(biome);
  const [px, py] = clampExit(x, y, ang, worldW, worldH);
  if (Math.abs(Math.sin(ang)) > 0.7) {
    const dir = Math.sin(ang) > 0 ? -1 : 1;
    const gy = py + dir * 82;
    ell(ctx, px, gy, 136, 78, alpha(th.brazier, 0.08));
    ell(ctx, px, gy, 96, 56, alpha(th.brazier, 0.11));
    ell(ctx, px, gy, 58, 34, alpha(th.brazier, 0.14));
    return;
  }
  ctx.save(); ctx.translate(px, py); ctx.rotate(ang);
  ell(ctx, -82, 0, 78, 136, alpha(th.brazier, 0.08));
  ell(ctx, -82, 0, 56, 96, alpha(th.brazier, 0.11));
  ell(ctx, -82, 0, 34, 58, alpha(th.brazier, 0.14));
  ctx.restore();
}

function drawExit(ctx, x, y, ang, _pal, worldW, worldH, biome) {
  const th = biomeTheme(biome);
  const [px, py] = clampExit(x, y, ang, worldW, worldH);
  const half = PATH_W / 2 + 12;

  if (Math.abs(Math.sin(ang)) > 0.7) {
    const dir = Math.sin(ang) > 0 ? -1 : 1;
    const w = 28, cell = 14;
    const stripY = dir < 0 ? py - 22 - w : py + 22;
    ctx.save();
    ctx.beginPath(); ctx.rect(px - half + 10, stripY, (half - 10) * 2, w); ctx.clip();
    for (let cIdx = 0; cIdx < Math.ceil((half * 2) / cell); cIdx++) {
      for (let row = 0; row < 2; row++) {
        ctx.fillStyle = (row + cIdx) % 2 ? th.checkerB : th.checkerA;
        ctx.fillRect(px - half + 10 + cIdx * cell, stripY + row * cell, cell, cell);
      }
    }
    ctx.restore();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.4;
    ctx.strokeRect(px - half + 10, stripY, (half - 10) * 2, w);
    shadow(ctx, px, py + 14, half + 28, 30, 0.36);
    rrect(ctx, px - half - 4, py - 8, (half + 4) * 2, 24, 4, th.gateDark, OUTLINE, 3);
    rrect(ctx, px - half - 4, py - 22, (half + 4) * 2, 22, 4, th.gate, OUTLINE, 3);
    rrect(ctx, px - half + 6, py - 18, (half - 6) * 2, 8, 2, th.gateHi);
    for (let bx = px - half + 12; bx < px + half - 18; bx += 26) {
      rrect(ctx, bx, py - 26, 13, 8, 1.5, th.gateHi, OUTLINE, 1.6);
    }
    ctx.fillStyle = '#1d1612';
    for (let xx = px - half + 16; xx < px + half - 14; xx += 18) ctx.fillRect(xx, py - 1, 6, 11);
    for (const sgn of [-1, 1]) {
      const tx = px + sgn * (half + 10);
      rrect(ctx, tx - 22, py - 16, 44, 42, 6, th.gateDark, OUTLINE, 3);
      rrect(ctx, tx - 22, py - 30, 44, 38, 6, th.gate, OUTLINE, 3);
      for (const bx of [-17, 7]) for (const by of [-25, -5]) rrect(ctx, tx + bx, py + by, 10, 9, 1.5, th.gateHi, OUTLINE, 1.6);
      circ(ctx, tx, py - 11, 17, th.brazierGlow);
      circ(ctx, tx, py - 11, 6.8, BRASS, OUTLINE, 2);
      circ(ctx, tx, py - 11, 3.6, th.brazier);
      circ(ctx, tx, py - 11, 1.8, '#fdf6e0');
    }
    return;
  }

  ctx.save(); ctx.translate(px, py); ctx.rotate(ang);
  const w = 28, cell = 14;
  ctx.save();
  ctx.beginPath(); ctx.rect(-w - 22, -half + 10, w, (half - 10) * 2); ctx.clip();
  for (let row = 0; row < Math.ceil((half * 2) / cell); row++) {
    for (let cIdx = 0; cIdx < 2; cIdx++) {
      ctx.fillStyle = (row + cIdx) % 2 ? th.checkerB : th.checkerA;
      ctx.fillRect(-w - 22 + cIdx * cell, -half + 10 + row * cell, cell, cell);
    }
  }
  ctx.restore();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.4;
  ctx.strokeRect(-w - 22, -half + 10, w, (half - 10) * 2);
  shadow(ctx, -6, 12, 34, half + 20, 0.34);
  rrect(ctx, -20, -half - 4, 28, (half + 4) * 2, 4, th.gate, OUTLINE, 3);
  rrect(ctx, -16, -half + 6, 8, (half - 6) * 2, 2, th.gateHi);
  ctx.fillStyle = '#1d1612';
  for (let yy = -half + 18; yy < half - 14; yy += 18) ctx.fillRect(-1, yy, 6, 10);
  for (const sgn of [-1, 1]) {
    const ty = sgn * (half + 10);
    rrect(ctx, -28, ty - 18, 42, 40, 6, th.gateDark, OUTLINE, 3);
    rrect(ctx, -28, ty - 24, 42, 36, 6, th.gate, OUTLINE, 3);
    for (const bx of [-22, -4]) for (const by of [-20, 2]) rrect(ctx, bx, ty + by, 10, 9, 1.5, th.gateHi, OUTLINE, 1.6);
    circ(ctx, -7, ty - 6, 17, th.brazierGlow);
    circ(ctx, -7, ty - 6, 6.6, BRASS, OUTLINE, 2);
    circ(ctx, -7, ty - 6, 3.4, th.brazier);
    circ(ctx, -7, ty - 6, 1.6, '#fdf6e0');
  }
  ctx.restore();
}

// ---- inverted 2.5D flat-shaded mesa renderer (ZERO gradients, ZERO glow, ZERO hex pads) ----

const MESA_DEFAULT_PALETTE = {
  wall: '#8fbf6a',
  wallAlt: '#e8ddba',
  topInner: '#a5d47c',
  cliff: '#8a6b45',
  wallDark: '#6c5335',
  path: '#10222e',
  pathEdge: '#08131b',
  pathLight: '#183040',
  accent: '#f2ebd6',
  decor: '#5d7d44',
};

function mesaTintMask(maskCanvas, color, w, h) {
  const tc = mkCanvas(w, h);
  const tctx = tc.getContext('2d');
  tctx.drawImage(maskCanvas, 0, 0);
  tctx.globalCompositeOperation = 'source-in';
  tctx.fillStyle = color;
  tctx.fillRect(0, 0, w, h);
  return tc;
}

function mesaShiftBand(maskCanvas, dyBottom, dyTop, color, w, h) {
  const bc = mkCanvas(w, h);
  const bctx = bc.getContext('2d');
  bctx.drawImage(maskCanvas, 0, dyBottom);
  bctx.globalCompositeOperation = 'destination-out';
  bctx.drawImage(maskCanvas, 0, dyTop);
  bctx.globalCompositeOperation = 'source-in';
  bctx.fillStyle = color;
  bctx.fillRect(0, 0, w, h);
  return bc;
}

// Dilate a mask by r px (16-direction stamp) — used for the lower terrace tier
// that rings every mesa in the reference look.
function mesaDilateMask(maskCanvas, r, w, h) {
  const dc = mkCanvas(w, h);
  const dctx = dc.getContext('2d');
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    dctx.drawImage(maskCanvas, Math.cos(a) * r, Math.sin(a) * r);
  }
  dctx.drawImage(maskCanvas, 0, 0);
  return dc;
}


function drawMesaLavaPool(ctx, x, y, r, rand) {
  const rx = Math.max(16, Math.min(24, r || 20));
  const ry = rx * 0.66;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rand() - 0.5) * 0.8);
  ell(ctx, 0, 0, rx, ry, '#c95424', OUTLINE, 2.2);
  ell(ctx, -rx * 0.08, -ry * 0.06, rx * 0.62, ry * 0.56, '#f2cc4b');
  // tiny flat basalt rock chip for crisp surface detail (no glow/gradient)
  poly(ctx, [[-rx * 0.42, ry * 0.12], [-rx * 0.14, -ry * 0.16], [rx * 0.04, ry * 0.22], [-rx * 0.28, ry * 0.34]], '#362624', OUTLINE, 1.2);
  ctx.restore();
}

function drawHibiscusTuft(ctx, x, y, s, rand) {
  ell(ctx, x, y + 6 * s, 14 * s, 4 * s, 'rgba(18,22,14,0.2)');
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  const rot0 = rand() * Math.PI * 2;
  for (let i = 0; i < 5; i++) {
    const a = rot0 + (i / 5) * Math.PI * 2;
    const ex = Math.cos(a) * 14, ey = Math.sin(a) * 10;
    const px = -Math.sin(a) * 4.2, py = Math.cos(a) * 3.6;
    poly(ctx, [[0, 2], [ex * 0.5 + px, 2 + ey * 0.5 + py], [ex, ey], [ex * 0.5 - px, 2 + ey * 0.5 - py]], '#3b6428', OUTLINE, 1.5);
  }
  const drawFlower = (fx, fy, fr) => {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + rot0 * 0.3;
      circ(ctx, fx + Math.cos(a) * fr * 0.85, fy + Math.sin(a) * fr * 0.85, fr * 0.72, '#e8668b', OUTLINE, 1);
    }
    circ(ctx, fx, fy, fr * 0.42, '#f2cc4b', OUTLINE, 0.8);
  };
  drawFlower(-4, -3, 3.3);
  drawFlower(5, 2, 2.8);
  ctx.restore();
}

function drawMesaCairn(ctx, x, y, s, rand) {
  ell(ctx, x, y + 10 * s, 14 * s, 3.8 * s, 'rgba(18,22,14,0.2)');
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rand() - 0.5) * 0.14);
  ctx.scale(s, s);
  // stacked flat sandstone stones with turquoise painted band accent
  ell(ctx, 0, 6, 12.5, 6.2, '#b58038', OUTLINE, 2);
  ell(ctx, 0, -2.5, 9.2, 5.2, '#c89c52', OUTLINE, 1.8);
  line(ctx, -7.8, -2.5, 7.8, -2.5, '#45b8ac', 2.8);
  ell(ctx, 0, -9.5, 5.4, 3.8, '#e0ba72', OUTLINE, 1.6);
  ctx.restore();
}

function drawMesaDeadTree(ctx, x, y, s, rand) {
  ell(ctx, x, y + 4 * s, 13 * s, 3.4 * s, 'rgba(18,22,14,0.2)');
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.strokeStyle = '#2b1e16';
  ctx.lineCap = 'round';
  const branch = (bx, by, ang, len, w, depth) => {
    const mx = bx + Math.cos(ang + (rand() - 0.5) * 0.25) * (len * 0.52);
    const my = by + Math.sin(ang + (rand() - 0.5) * 0.25) * (len * 0.52);
    const ex = bx + Math.cos(ang) * len;
    const ey = by + Math.sin(ang) * len;
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(bx, by);
    ctx.quadraticCurveTo(mx, my, ex, ey);
    ctx.stroke();
    if (depth <= 0) return;
    branch(ex, ey, ang - 0.44 - rand() * 0.28, len * 0.72, Math.max(1.4, w * 0.65), depth - 1);
    branch(ex, ey, ang + 0.4 + rand() * 0.28, len * 0.68, Math.max(1.4, w * 0.65), depth - 1);
  };
  line(ctx, 0, 2, -10, 5.5, '#2b1e16', 3.4);
  line(ctx, 0, 2, 10, 5.5, '#2b1e16', 3.4);
  branch(0, 3, -Math.PI / 2 + (rand() - 0.5) * 0.16, 26, 7, 3);
  ctx.restore();
}

function drawMesaTombstone(ctx, x, y, s, rand) {
  ell(ctx, x, y + 12 * s, 10.5 * s, 2.8 * s, 'rgba(18,22,14,0.2)');
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((rand() - 0.5) * 0.16);
  ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(-9.5, 13);
  ctx.lineTo(-9.5, -5);
  ctx.quadraticCurveTo(-9.5, -15, 0, -15);
  ctx.quadraticCurveTo(9.5, -15, 9.5, -5);
  ctx.lineTo(9.5, 13);
  ctx.closePath();
  ctx.fillStyle = '#b5b5a8';
  ctx.fill();
  ctx.fillStyle = '#969688';
  ctx.fillRect(-8.5, 6, 17, 6);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2.2;
  ctx.stroke();
  line(ctx, 0, -9, 0, 2, '#626258', 2.2);
  line(ctx, -4, -5, 4, -5, '#626258', 2.2);
  ctx.restore();
}

const KEEP_BIOME_THEME = {
  graveyard: { roof: '#395368', roofHi: '#4b6b84', pennant: '#b64432' },
  desert: { roof: '#2c807c', roofHi: '#45b8ac', pennant: '#c96a2e' },
  undersea: { roof: '#2a686e', roofHi: '#3d8c92', pennant: '#e87872' },
  volcano: { roof: '#4a2d2b', roofHi: '#6b3c35', pennant: '#f2cc4b' },
  tundra: { roof: '#3e6b52', roofHi: '#548c6c', pennant: '#9db8c4' },
  jungle: { roof: '#3c6838', roofHi: '#528a4c', pennant: '#e8668b' },
};


function mesaErodeMask(maskCanvas, r, w, h) {
  const c = mkCanvas(w, h);
  const ctx = c.getContext('2d');
  ctx.drawImage(maskCanvas, 0, 0);
  ctx.globalCompositeOperation = 'destination-in';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.drawImage(maskCanvas, Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

function drawMesaKeep(ctx, x, y, biome, pal, opts = {}) {
  const tier = opts.tier || 0;
  const damage = opts.damage || 0; // 0 pristine, 1 cracked, 2 burning ruins
  const p = pal || MESA_DEFAULT_PALETTE;
  const kt = KEEP_BIOME_THEME[String(biome || 'graveyard').toLowerCase()] || KEEP_BIOME_THEME.graveyard;
  const roofBrim = shade(kt.roof, -0.08);
  const courtFill = shade(p.wallAlt || '#d8cca6', -0.05);
  const courtStroke = shade(p.cliff || '#5d503a', -0.22);
  const courtRing = shade(p.wallAlt || '#d8cca6', -0.14);

  // Flat biome-adaptive courtyard disc tucked on Keep mesa

  // Flanking stone wall & turret caps ground shadow
  ell(ctx, x, y + 18, 62, 16, 'rgba(20,16,8,0.22)');

  // Flanking battlement walls
  for (const sgn of [-1, 1]) {
    const wx = sgn < 0 ? x - 54 : x + 22;
    rrect(ctx, wx, y - 6, 32, 24, 2, '#a9a494', OUTLINE, 2);
    ctx.fillStyle = '#847f70';
    ctx.fillRect(wx + 1, y + 9, 30, 8);
    for (let i = 0; i < 3; i++) {
      rrect(ctx, wx + 2 + i * 10, y - 12, 8, 7, 1, '#bdb8a6', OUTLINE, 1.5);
    }
    // Corner bartizan turret
    const tx = sgn < 0 ? x - 52 : x + 52;
    rrect(ctx, tx - 12, y - 24, 24, 44, 3, '#bdb8a6', OUTLINE, 2);
    ctx.fillStyle = '#96917f';
    ctx.fillRect(tx + 1, y - 23, 10, 42);
    line(ctx, tx - 12, y + 10, tx + 12, y + 10, '#787362', 1.6);
    rrect(ctx, tx - 2.2, y - 12, 4.4, 8, 1, '#f2cb68', OUTLINE, 1.3);
    // Biome-adaptive conical turret cap with flat facet highlight
    poly(ctx, [[tx - 15, y - 22], [tx, y - 48], [tx + 15, y - 22]], kt.roof, OUTLINE, 2);
    poly(ctx, [[tx - 13, y - 23], [tx, y - 45], [tx - 1, y - 23]], kt.roofHi);
    line(ctx, tx - 14, y - 22, tx + 14, y - 22, roofBrim, 2);
  }

  // Central Keep ground shadow
  ell(ctx, x, y + 29, 34, 10, 'rgba(20,16,8,0.28)');

  // Main Keep stone base
  rrect(ctx, x - 28, y - 22, 56, 50, 3, '#c6c1aa', OUTLINE, 2.2);
  ctx.fillStyle = '#9e9984';
  ctx.fillRect(x + 8, y - 21, 19, 48);
  line(ctx, x - 27, y + 2, x + 27, y + 2, '#8b8672', 1.4);
  line(ctx, x - 27, y + 15, x + 27, y + 15, '#8b8672', 1.4);

  // Lower stone doorstep
  rrect(ctx, x - 14, y + 26, 28, 7, 2, courtRing, OUTLINE, 1.6);

  // Arched timber doorway
  ctx.beginPath();
  ctx.moveTo(x - 10, y + 28);
  ctx.lineTo(x - 10, y + 12);
  ctx.arc(x, y + 12, 10, Math.PI, 0, false);
  ctx.lineTo(x + 10, y + 28);
  ctx.closePath();
  ctx.fillStyle = '#4a3220';
  ctx.fill();
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = 2;
  ctx.stroke();
  line(ctx, x - 4, y + 4, x - 4, y + 27, '#322014', 1.4);
  line(ctx, x + 4, y + 4, x + 4, y + 27, '#322014', 1.4);
  line(ctx, x - 9, y + 16, x + 9, y + 16, '#3b3f42', 2);
  circ(ctx, x + 4.5, y + 20, 1.8, BRASS_LIGHT, OUTLINE, 0.9);

  // Flanking flat warm window slits with stone sills & mullions (NO glow halo)
  const winCol = damage >= 2 ? '#261e18' : '#f2cb68';
  const winHi = damage >= 2 ? '#3a2c22' : '#fff0b8';
  for (const wx of [x - 20, x + 14]) {
    rrect(ctx, wx - 1, y + 0, 8, 2.5, 1, '#847f70', OUTLINE, 1);
    rrect(ctx, wx, y - 10, 6, 10, 1.5, winCol, OUTLINE, 1.4);
    ctx.fillStyle = winHi;
    ctx.fillRect(wx + 1, y - 9, 2, 4);
    line(ctx, wx + 3, y - 9.5, wx + 3, y - 0.5, OUTLINE, 1.0);
    line(ctx, wx + 0.5, y - 5, wx + 5.5, y - 5, OUTLINE, 1.0);
  }

  // Stone parapet overhang + merlons
  rrect(ctx, x - 32, y - 28, 64, 10, 2, '#d0cbb5', OUTLINE, 2);
  ctx.fillStyle = '#8b8672';
  ctx.fillRect(x - 31, y - 22, 62, 3);
  for (let i = -2; i <= 2; i++) {
    rrect(ctx, x + i * 12 - 4, y - 34, 8, 7, 1, '#c6c1aa', OUTLINE, 1.5);
  }

  // Upper Keep tower
  rrect(ctx, x - 20, y - 50, 40, 24, 2, '#c6c1aa', OUTLINE, 2);
  ctx.fillStyle = '#9e9984';
  ctx.fillRect(x + 6, y - 49, 13, 22);
  for (const wx of [x - 11, x + 5.5]) {
    rrect(ctx, wx, y - 43, 5.5, 9, 1.2, winCol, OUTLINE, 1.3);
    line(ctx, wx + 2.75, y - 42.5, wx + 2.75, y - 34.5, OUTLINE, 0.9);
  }

  // Biome-adaptive conical roof with crisp flat facet highlight
  poly(ctx, [[x - 26, y - 48], [x, y - 82], [x + 26, y - 48]], kt.roof, OUTLINE, 2.2);
  poly(ctx, [[x - 23, y - 49], [x, y - 78], [x - 2, y - 49]], kt.roofHi);
  line(ctx, x - 25, y - 48, x + 25, y - 48, roofBrim, 2.2);

  // --- Satisfaction pass: stone courses, buttresses, banners, tiers, damage
  ctx.strokeStyle = 'rgba(70,64,50,0.55)'; ctx.lineWidth = 1.2;
  for (const yy of [-16, -8, 8, 20]) line(ctx, x - 27, y + yy, x + 27, y + yy, 'rgba(70,64,50,0.45)', 1.2);
  for (const bx of [-24, -12, 12, 24]) line(ctx, x + bx, y - 21, x + bx, y + 27, 'rgba(70,64,50,0.35)', 1.1);
  for (const sgn of [-1, 1]) {
    poly(ctx, [[x + sgn * 28, y + 28], [x + sgn * 36, y + 28], [x + sgn * 28, y - 6]], '#a39d88', OUTLINE, 1.6);
    // hanging heraldic banner on each flank with crossbar rod & gold trim
    const bx = x + sgn * 44;
    line(ctx, bx - 7, y - 3, bx + 7, y - 3, '#3b2b1a', 2.4);
    rrect(ctx, bx - 5.5, y - 2, 11, 22, 1.5, kt.pennant, OUTLINE, 1.4);
    poly(ctx, [[bx - 5.5, y + 20], [bx + 5.5, y + 20], [bx, y + 28]], kt.pennant, OUTLINE, 1.4);
    poly(ctx, [[bx - 3.2, y + 4], [bx, y + 10], [bx + 3.2, y + 4], [bx, y + 7]], '#f2cb68');
    line(ctx, bx - 4, y + 16, bx + 4, y + 16, '#f2cb68', 1.4);
  }
  if (tier >= 1) { // gold trim + roof finials
    line(ctx, x - 32, y - 28, x + 32, y - 28, '#e2bc5a', 3);
    for (const sgn of [-1, 1]) circ(ctx, x + sgn * 52, y - 52, 3.4, '#e2bc5a', OUTLINE, 1.2);
  }
  if (tier >= 2) { // extra side turret caps + centre crystal
    for (const sgn of [-1, 1]) poly(ctx, [[x + sgn * 52 - 9, y - 50], [x + sgn * 52, y - 66], [x + sgn * 52 + 9, y - 50]], kt.roofHi, OUTLINE, 1.6);
    poly(ctx, [[x, y - 62], [x + 6, y - 50], [x, y - 40], [x - 6, y - 50]], '#8fe0e8', OUTLINE, 1.4);
  }
  if (tier >= 3) { // crown spire ring
    for (let i = -2; i <= 2; i++) poly(ctx, [[x + i * 11 - 4, y - 34], [x + i * 11, y - 46], [x + i * 11 + 4, y - 34]], '#e2bc5a', OUTLINE, 1.3);
  }
  if (damage >= 1) { // cracks + scorch
    ctx.strokeStyle = '#2c241c'; ctx.lineWidth = 1.8; ctx.beginPath();
    ctx.moveTo(x - 18, y - 20); ctx.lineTo(x - 12, y - 8); ctx.lineTo(x - 17, y + 4); ctx.lineTo(x - 11, y + 16); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(x + 20, y - 44); ctx.lineTo(x + 14, y - 34); ctx.lineTo(x + 19, y - 24); ctx.stroke();
    ell(ctx, x + 16, y + 18, 13, 8, 'rgba(30,20,14,0.5)');
    ell(ctx, x - 20, y - 2, 9, 13, 'rgba(30,20,14,0.4)');
  }
  if (damage >= 2) { // broken merlon, dark windows, ember cracks, fallen rubble
    rrect(ctx, x - 16, y - 31, 9, 5, 1, '#6e695a', OUTLINE, 1.4);
    line(ctx, x - 6, y + 24, x + 2, y + 10, '#e07830', 2.2);
    line(ctx, x + 2, y + 10, x - 2, y - 2, '#f0a040', 1.8);
    ell(ctx, x, y - 52, 16, 7, 'rgba(24,16,10,0.55)');
    // fallen masonry rubble at keep base
    poly(ctx, [[x - 34, y + 29], [x - 28, y + 24], [x - 22, y + 30]], '#8b8672', OUTLINE, 1.3);
    poly(ctx, [[x + 22, y + 30], [x + 29, y + 25], [x + 35, y + 30]], '#787362', OUTLINE, 1.3);
  }

  // Tiny flagpole + biome-adaptive pennant
  line(ctx, x, y - 82, x, y - 98, '#2c241c', 2.2);
  poly(ctx, [[x + 1, y - 98], [x + 18, y - 93], [x + 1, y - 87]], kt.pennant, OUTLINE, 1.4);
  line(ctx, x + 2, y - 92.6, x + 13, y - 92.6, '#f2cb68', 2);
  circ(ctx, x, y - 98.5, 2.2, '#e2bc5a', OUTLINE, 1);
}

// Dynamic keep sprite texture (tier = upgrade visual tier, damage 0..2).
// Supersampled 2x so the tower stays crisp at phone DPR.
export function makeKeepTexture(scene, map, tier = 0, damage = 0) {
  const biome = String(map?.biome || 'graveyard').toLowerCase();
  const key = `keep_${biome}_t${tier}_d${damage}`;
  if (!scene?.textures) return key;
  if (scene.textures.exists(key)) return key;
  const pal = { ...MESA_DEFAULT_PALETTE };
  if (map?.palette) for (const k of Object.keys(MESA_DEFAULT_PALETTE)) pal[k] = col(map.palette[k], pal[k]);
  const S = 384;
  const c = mkCanvas(S, S);
  const ctx = c.getContext('2d');
  ctx.translate(S / 2, S * 0.66);
  ctx.scale(2.05, 2.05);
  drawMesaKeep(ctx, 0, 0, biome, pal, { tier, damage });
  addCanvas(scene, key, c, true);
  return key;
}

// Cached animated environment anchor points per rendered mesa map texture.
const MESA_ENV_ANCHORS = new Map();

export function getMapEnvAnchors(mapId, portrait) {
  const key = portrait ? 'map_' + mapId + '_p' : 'map_' + mapId;
  return MESA_ENV_ANCHORS.get(key) || {
    torches: [], banners: [], gates: [], keepBraziers: [], keepBanners: [], shimmers: [],
  };
}

// Crisp flat horizontal strata band between vertical offsets dyTop..dyBot below mesa lip.
function mesaStrataBand(maskCanvas, dyTop, dyBot, color, w, h) {
  const bc = mkCanvas(w, h);
  const bctx = bc.getContext('2d');
  const step = Math.max(2, Math.min(4, Math.floor((dyBot - dyTop) / 2) || 2));
  for (let dy = dyBot; dy > dyTop; dy -= step) {
    bctx.drawImage(maskCanvas, 0, dy);
  }
  bctx.drawImage(maskCanvas, 0, dyTop + 1);
  bctx.globalCompositeOperation = 'destination-out';
  bctx.drawImage(maskCanvas, 0, dyTop);
  bctx.globalCompositeOperation = 'source-in';
  bctx.fillStyle = color;
  bctx.fillRect(0, 0, w, h);
  return bc;
}

// Subtle flat-color biome surface textures drawn inside mesa tops (strictly masked off rim & channel).
function drawMesaSurfacePattern(ctx, worldW, worldH, surface, pal, rand) {
  const pat = surface?.pattern || 'grass_slabs';
  const dens = surface?.density || 1;
  const toneA = col(surface?.toneA, shade(pal.topInner || pal.wall, -0.10));
  const toneB = col(surface?.toneB, shade(pal.topInner || pal.wall, 0.10));
  const slab = col(surface?.slab, shade(pal.wallAlt || pal.wall, -0.12));
  const aBase = surface?.alpha ?? 0.26;

  if (pat === 'grass_slabs') {
    for (let i = 0; i < Math.round(36 * dens); i++) {
      const x = rand() * worldW, y = rand() * worldH;
      ell(ctx, x, y, 22 + rand() * 44, 12 + rand() * 24, alpha(rand() < 0.55 ? toneA : toneB, aBase * 0.72), null, 0, (rand() - 0.5) * 0.7);
    }
    for (let i = 0; i < Math.round(28 * dens); i++) {
      const x = rand() * worldW, y = rand() * worldH;
      const w = 14 + rand() * 14, h = 9 + rand() * 8;
      ctx.save(); ctx.translate(x, y); ctx.rotate((rand() - 0.5) * 0.28);
      rrect(ctx, -w * 0.5, -h * 0.5, w, h, 2, alpha(slab, aBase * 1.05), alpha(OUTLINE, aBase * 0.55), 1);
      ctx.restore();
    }
    ctx.lineCap = 'round';
    for (let i = 0; i < Math.round(95 * dens); i++) {
      const x = rand() * worldW, y = rand() * worldH;
      ctx.strokeStyle = alpha(toneA, aBase * 1.45);
      ctx.lineWidth = 1.6;
      for (let b = -1; b <= 1; b++) {
        ctx.beginPath();
        ctx.moveTo(x + b * 2.4, y + 2);
        ctx.lineTo(x + b * 4.4, y - 4 - rand() * 3.5);
        ctx.stroke();
      }
    }
  } else if (pat === 'sand_ripples') {
    ctx.lineCap = 'round';
    for (let i = 0; i < Math.round(58 * dens); i++) {
      const x = rand() * worldW, y = rand() * worldH, len = 34 + rand() * 64;
      const ang = -0.22 + (rand() - 0.5) * 0.26;
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.strokeStyle = alpha(toneA, aBase * 0.95); ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-len * 0.5, 2.2); ctx.quadraticCurveTo(0, -5.5, len * 0.5, 2.2); ctx.stroke();
      ctx.strokeStyle = alpha(toneB, aBase * 1.05); ctx.lineWidth = 2.0;
      ctx.beginPath(); ctx.moveTo(-len * 0.5, 0); ctx.quadraticCurveTo(0, -7.2, len * 0.5, 0); ctx.stroke();
      ctx.restore();
    }
    for (let i = 0; i < Math.round(48 * dens); i++) {
      const x = rand() * worldW, y = rand() * worldH;
      circ(ctx, x, y, 1.8 + rand() * 2.2, alpha(slab, aBase * 1.25));
      if (rand() < 0.55) circ(ctx, x + 5.5, y + 2.2, 1.2 + rand() * 1.4, alpha(toneA, aBase * 1.1));
    }
  } else if (pat === 'coral_sand') {
    for (let i = 0; i < Math.round(32 * dens); i++) {
      const x = rand() * worldW, y = rand() * worldH;
      ell(ctx, x, y, 26 + rand() * 44, 10 + rand() * 18, alpha(rand() < 0.5 ? toneA : toneB, aBase * 0.72), null, 0, (rand() - 0.5) * 0.6);
    }
    ctx.lineCap = 'round';
    for (let i = 0; i < Math.round(52 * dens); i++) {
      const x = rand() * worldW, y = rand() * worldH, len = 28 + rand() * 46;
      ctx.strokeStyle = alpha(toneB, aBase * 0.95); ctx.lineWidth = 2.2;
      ctx.beginPath(); ctx.moveTo(x - len * 0.5, y); ctx.quadraticCurveTo(x, y - 6, x + len * 0.5, y); ctx.stroke();
    }
    for (let i = 0; i < Math.round(46 * dens); i++) {
      const x = rand() * worldW, y = rand() * worldH;
      circ(ctx, x, y, 1.8 + rand() * 2.0, alpha(slab, aBase * 1.3));
    }
  } else if (pat === 'ash_cracks') {
    for (let i = 0; i < Math.round(34 * dens); i++) {
      const x = rand() * worldW, y = rand() * worldH;
      ell(ctx, x, y, 18 + rand() * 34, 10 + rand() * 20, alpha(toneA, aBase * 0.75), null, 0, rand() * Math.PI);
    }
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    for (let i = 0; i < Math.round(46 * dens); i++) {
      let cx = rand() * worldW, cy = rand() * worldH;
      ctx.strokeStyle = alpha(toneB, aBase * 1.3); ctx.lineWidth = 1.9;
      ctx.beginPath(); ctx.moveTo(cx, cy);
      for (let s = 0; s < 3; s++) {
        cx += (rand() - 0.5) * 32; cy += (rand() - 0.5) * 26;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
    for (let i = 0; i < Math.round(24 * dens); i++) {
      const x = rand() * worldW, y = rand() * worldH;
      rrect(ctx, x, y, 12 + rand() * 14, 8 + rand() * 9, 2, alpha(slab, aBase * 0.9));
    }
  } else if (pat === 'snow_drifts') {
    for (let i = 0; i < Math.round(44 * dens); i++) {
      const x = rand() * worldW, y = rand() * worldH;
      const rx = 20 + rand() * 36, ry = 8 + rand() * 13;
      const rot = (rand() - 0.5) * 0.35;
      ell(ctx, x, y + 3.2, rx, ry, alpha(toneA, aBase * 0.9), null, 0, rot);
      ell(ctx, x - 1.5, y, rx * 0.92, ry * 0.84, alpha(toneB, aBase * 1.35), null, 0, rot);
    }
    ctx.lineCap = 'round';
    for (let i = 0; i < Math.round(32 * dens); i++) {
      const x = rand() * worldW, y = rand() * worldH;
      ctx.strokeStyle = alpha(slab, aBase * 1.15); ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 14 + rand() * 18, y - 6 + rand() * 14);
      ctx.lineTo(x + 8 + rand() * 16, y + 10 + rand() * 12); ctx.stroke();
    }
  } else if (pat === 'roof_tiles') {
    // Architectural terracotta/slate roof rows & mortar seams (Old Quarter Rooftops)
    ctx.strokeStyle = alpha(toneA, aBase * 1.25);
    ctx.lineWidth = 1.4;
    for (let y = 14; y < worldH; y += 22) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(worldW, y);
      ctx.stroke();
      for (let x = ((y / 22) % 2) * 16; x < worldW; x += 32) {
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x, y + 22);
        ctx.stroke();
      }
    }
    for (let i = 0; i < Math.round(48 * dens); i++) {
      const x = Math.floor(rand() * (worldW / 32)) * 32;
      const y = Math.floor(rand() * (worldH / 22)) * 22;
      ctx.fillStyle = alpha(rand() < 0.5 ? toneA : toneB, aBase * 0.9);
      ctx.fillRect(x + 2, y + 2, 28, 18);
    }
  } else {
    // moss_slabs (jungle / flooded crypts)
    for (let i = 0; i < Math.round(34 * dens); i++) {
      const x = rand() * worldW, y = rand() * worldH;
      ell(ctx, x, y, 18 + rand() * 34, 11 + rand() * 20, alpha(rand() < 0.55 ? toneA : toneB, aBase * 0.8), null, 0, rand() * Math.PI);
    }
    for (let i = 0; i < Math.round(34 * dens); i++) {
      const x = rand() * worldW, y = rand() * worldH;
      const w = 15 + rand() * 16, h = 10 + rand() * 10;
      ctx.save(); ctx.translate(x, y); ctx.rotate((rand() - 0.5) * 0.2);
      rrect(ctx, -w * 0.5, -h * 0.5, w, h, 2, alpha(slab, aBase * 1.1), alpha(OUTLINE, aBase * 0.55), 1.1);
      ctx.restore();
    }
    for (let i = 0; i < Math.round(40 * dens); i++) {
      const x = rand() * worldW, y = rand() * worldH;
      circ(ctx, x, y, 2 + rand() * 2, alpha(toneB, aBase * 1.3));
    }
  }
}

// Compact flat-shaded mesa prop drawers (always small, grounded, drawn under turrets).
function drawMesaCactus(ctx, x, y, s, rand) {
  ell(ctx, x, y + 8 * s, 9 * s, 3 * s, 'rgba(18,14,10,0.24)');
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const flip = rand() < 0.5 ? 1 : -1;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  // left/right arms
  const arm = (side, y0, dx, dy) => {
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 8.4;
    ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(side * dx, y0); ctx.lineTo(side * dx, y0 - dy); ctx.stroke();
    ctx.strokeStyle = '#3d8f4d'; ctx.lineWidth = 4.8;
    ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(side * dx, y0); ctx.lineTo(side * dx, y0 - dy); ctx.stroke();
  };
  arm(-flip, -1, 9, 8);
  arm(flip, 2, 8, 7);
  // main stem
  line(ctx, 0, 8, 0, -14, OUTLINE, 10.2);
  line(ctx, 0, 8, 0, -14, '#3d8f4d', 6.4);
  line(ctx, -1.2, 6, -1.2, -13, '#5cb466', 2.0);
  ctx.restore();
}

function drawMesaRock(ctx, x, y, s, rand, pal) {
  ell(ctx, x, y + 7 * s, 14 * s, 4.2 * s, 'rgba(18,14,10,0.22)');
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const baseCol = shade(pal.cliff || '#7a786e', 0.14);
  const hiCol = shade(baseCol, 0.16);
  const shCol = shade(baseCol, -0.14);
  poly(ctx, [[-12, 6], [-10, -4], [-2, -9], [8, -6], [12, 6]], baseCol, OUTLINE, 2);
  poly(ctx, [[-9, -3], [-2, -8], [5, -5], [-1, 0]], hiCol);
  poly(ctx, [[3, -4], [8, -5], [11, 5], [2, 5]], shCol);
  if (rand() < 0.7) {
    poly(ctx, [[8, 8], [10, 1], [17, 2], [18, 8]], shCol, OUTLINE, 1.6);
  }
  ctx.restore();
}

function drawMesaRuinPillar(ctx, x, y, s, rand, gateCfg) {
  ell(ctx, x, y + 10 * s, 14 * s, 4.2 * s, 'rgba(18,14,10,0.25)');
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const st = gateCfg?.stone || '#888a80';
  const hi = gateCfg?.stoneHi || '#aeb0a4';
  const dark = gateCfg?.trim || '#585a52';
  // stepped plinth
  rrect(ctx, -11, 4, 22, 7, 1.5, dark, OUTLINE, 1.9);
  // broken fluted column shaft
  const h = 18 + rand() * 8;
  poly(ctx, [[-7, 5], [-7, -h], [-2, -h - 3], [2, -h + 2], [7, -h - 2], [7, 5]], st, OUTLINE, 2);
  poly(ctx, [[-6, 4], [-6, -h + 1], [-1, -h - 1], [-1, 4]], hi);
  line(ctx, -2, -h + 2, -2, 4, dark, 1.2);
  line(ctx, 2.5, -h + 3, 2.5, 4, dark, 1.2);
  // small fallen drum stone beside plinth
  if (rand() < 0.65) {
    ell(ctx, 13, 8, 5.2, 3.2, st, OUTLINE, 1.5);
    ell(ctx, 12, 7, 2.8, 1.6, hi);
  }
  ctx.restore();
}

function drawMesaTorch(ctx, x, y, s, keepDecor) {
  ell(ctx, x, y + 8 * s, 9 * s, 3 * s, 'rgba(18,14,10,0.25)');
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const metal = keepDecor?.brazier || '#3c3834';
  rrect(ctx, -6, 3, 12, 6, 1.5, '#686a62', OUTLINE, 1.6);
  line(ctx, 0, 4, 0, -11, OUTLINE, 5.6);
  line(ctx, 0, 4, 0, -11, metal, 3.0);
  // brazier cup
  poly(ctx, [[-7.5, -13], [7.5, -13], [5, -7], [-5, -7]], metal, OUTLINE, 1.8);
  ell(ctx, 0, -13, 6.2, 2.4, keepDecor?.flame || '#f0a842', OUTLINE, 1.1);
  ctx.restore();
}

function drawMesaLantern(ctx, x, y, s, keepDecor) {
  ell(ctx, x, y + 9 * s, 8.5 * s, 2.8 * s, 'rgba(18,14,10,0.25)');
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const metal = keepDecor?.brazier || '#343230';
  rrect(ctx, -5, 4, 10, 5.5, 1.5, '#6a6c64', OUTLINE, 1.6);
  line(ctx, 0, 5, 0, -18, OUTLINE, 5.2);
  line(ctx, 0, 5, 0, -18, metal, 2.6);
  line(ctx, 0, -17, 7, -17, OUTLINE, 4.0);
  line(ctx, 0, -17, 7, -17, metal, 2.0);
  // lantern glass housing
  rrect(ctx, 3.5, -14, 7, 8.5, 1.5, keepDecor?.flame || '#f2bc58', OUTLINE, 1.5);
  rrect(ctx, 5.2, -12, 3.5, 4.5, 1, '#fff6dc');
  poly(ctx, [[2.5, -14], [7, -17.5], [11.5, -14]], metal, OUTLINE, 1.3);
  ctx.restore();
}

function drawMesaBannerPost(ctx, x, y, s) {
  ell(ctx, x, y + 9 * s, 9 * s, 2.8 * s, 'rgba(18,14,10,0.24)');
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -5.5, 4, 11, 5.5, 1.5, '#72746c', OUTLINE, 1.6);
  line(ctx, 0, 5, 0, -24, OUTLINE, 5.0);
  line(ctx, 0, 5, 0, -24, '#5a4228', 2.4);
  circ(ctx, 0, -25.5, 2.6, BRASS_LIGHT, OUTLINE, 1.2);
  ctx.restore();
}

function drawMesaCrystal(ctx, x, y, s, rand, pal) {
  ell(ctx, x, y + 6 * s, 9 * s, 3 * s, 'rgba(18,14,10,0.22)');
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const cMain = col(pal.accent, '#8ecad4');
  const cHi = shade(cMain, 0.22);
  const cDark = shade(cMain, -0.18);
  const shard = (ox, h, w, ang, fill) => {
    const dx = Math.cos(ang), dy = Math.sin(ang), px = -dy, py = dx;
    poly(ctx, [[ox + px * w, 5 + py * w], [ox + dx * h, 5 + dy * h], [ox - px * w, 5 - py * w]], fill, OUTLINE, 1.5);
  };
  shard(-4, 11 + rand() * 3, 3.0, -2.0, cDark);
  shard(4, 10 + rand() * 3, 2.8, -1.15, cMain);
  shard(0, 15 + rand() * 4, 3.6, -Math.PI / 2, cHi);
  ctx.restore();
}

function drawForestStump(ctx, x, y, s, rand) {
  ell(ctx, x, y + 8 * s, 12 * s, 4 * s, 'rgba(14,18,10,0.26)');
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -9, -3, 18, 10, 3, '#5c422c', OUTLINE, 1.4);
  ell(ctx, 0, -3, 9, 4.5, '#b89464', OUTLINE, 1.3);
  ell(ctx, 0, -3, 5, 2.3, '#8f6c42');
  if (rand() < 0.6) {
    circ(ctx, 8, 5, 3.2, '#4d7c36', OUTLINE, 1);
    circ(ctx, -8, 4, 2.6, '#5c8c42', OUTLINE, 1);
  }
  ctx.restore();
}

function drawCityChimney(ctx, x, y, s) {
  ell(ctx, x, y + 9 * s, 11 * s, 3.5 * s, 'rgba(12,10,10,0.28)');
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -8, -10, 16, 17, 2, '#6a5248', OUTLINE, 1.4);
  rrect(ctx, -10, -13, 20, 4.5, 1.5, '#8c6c5c', OUTLINE, 1.3);
  ctx.fillStyle = '#241e1c';
  ctx.fillRect(-5, -11.5, 10, 2);
  ctx.restore();
}

function drawCitySkylight(ctx, x, y, s) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -12, -8, 24, 16, 2, '#484440', OUTLINE, 1.4);
  rrect(ctx, -9.5, -5.5, 19, 11, 1, '#58788a', OUTLINE, 1);
  ctx.strokeStyle = '#363230';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(0, -5.5); ctx.lineTo(0, 5.5);
  ctx.moveTo(-9.5, 0); ctx.lineTo(9.5, 0);
  ctx.stroke();
  ctx.restore();
}

// Detailed biome-themed stone arch / ruin gate portal at each spawn channel mouth.
function drawMesaGatePortal(ctx, gx, gy, tx, ty, halfW, gateCfg) {
  const ang = Math.atan2(ty, tx);
  const st = gateCfg?.stone || '#787c72';
  const hi = gateCfg?.stoneHi || '#9ea296';
  const trim = gateCfg?.trim || '#4c5048';
  const glow = gateCfg?.glow || '#e8e2b8';
  const span = halfW + 12;

  ctx.save();
  ctx.translate(gx, gy);
  ctx.rotate(ang);

  // Subtle dark entry threshold sill hugging the outer edge (keeps river crisp & readable)
  rrect(ctx, -26, -halfW * 0.86, 26, halfW * 1.72, 4, 'rgba(4,8,14,0.36)');
  for (let i = -2; i <= 2; i++) {
    const py = i * (halfW * 0.34);
    rrect(ctx, -16, py - 7, 10, 14, 2, alpha(st, 0.30), alpha(OUTLINE, 0.32), 1.2);
  }

  // Carved outer stone arch header hugging the screen-edge side
  rrect(ctx, -30, -span - 8, 22, (span + 8) * 2, 4, trim, OUTLINE, 2.6);
  rrect(ctx, -27, -span - 4, 16, (span + 4) * 2, 3, st, OUTLINE, 1.8);
  rrect(ctx, -25, -span, 6, span * 2, 2, hi);
  // Masonry block joints along lintel
  for (let yj = -span + 18; yj < span - 12; yj += 24) {
    line(ctx, -27, yj, -11, yj, trim, 1.8);
  }
  // Central inward-pointing rune keystone
  poly(ctx, [[-14, -14], [4, 0], [-14, 14], [-24, 9], [-24, -9]], hi, OUTLINE, 2.2);
  poly(ctx, [[-13, -7], [-2, 0], [-13, 7]], glow, OUTLINE, 1.2);

  // Two flanking stone ruin piers anchored on the mesa rims
  const pierCenters = [];
  for (const sgn of [-1, 1]) {
    const py = sgn * (span + 4);
    ell(ctx, 2, py + 4, 18, 16, 'rgba(10,12,16,0.32)');
    rrect(ctx, -18, py - 15, 32, 30, 4, trim, OUTLINE, 2.6);
    rrect(ctx, -15, py - 12, 26, 24, 3, st, OUTLINE, 1.8);
    rrect(ctx, -13, py - 10, 10, 20, 2, hi);
    // Corner battlements + brazier bowl
    circ(ctx, 0, py, 7.2, '#2a2624', OUTLINE, 1.8);
    circ(ctx, 0, py, 4.4, glow);
    pierCenters.push([
      gx - Math.sin(ang) * py,
      gy + Math.cos(ang) * py,
    ]);
  }

  ctx.restore();
  return pierCenters;
}

// Detailed keep surroundings: stone path apron, fence posts, braziers, banner poles.
function drawMesaKeepSurroundings(ctx, keepPos, approachAng, keepDecor, worldW, worldH) {
  const [kx, ky] = keepPos;
  const apron = keepDecor?.apron || '#7f8476';
  const rim = keepDecor?.apronRim || '#54594e';
  const fence = keepDecor?.fence || '#524436';
  const brazier = keepDecor?.brazier || '#484a48';
  const flame = keepDecor?.flame || '#f0a842';
  const ca = Math.cos(approachAng), sa = Math.sin(approachAng);
  const px = -sa, py = ca; // perpendicular to approach

  const clampPt = (x, y, pad = 28) => [
    Math.max(pad, Math.min(worldW - pad, x)),
    Math.max(pad, Math.min(worldH - pad, y)),
  ];

  // 1. Stone path apron tongue toward incoming lane + rounded flagstone courtyard
  ctx.save();
  ctx.translate(kx, ky + 6);
  ctx.rotate(approachAng);
  rrect(ctx, 12, -26, 56, 52, 10, rim, OUTLINE, 2.2);
  rrect(ctx, 14, -22, 50, 44, 8, apron);
  // Subtle fitted stepping slabs on apron tongue
  for (let sx = 22; sx <= 54; sx += 16) {
    line(ctx, sx, -21, sx, 21, alpha(rim, 0.72), 1.6);
  }
  line(ctx, 18, 0, 62, 0, alpha(rim, 0.62), 1.4);
  ctx.restore();

  // Main rounded courtyard plinth under the Keep
  ell(ctx, kx, ky + 10, 78, 58, 'rgba(10,12,16,0.26)');
  ell(ctx, kx, ky + 6, 74, 54, rim, OUTLINE, 2.4);
  ell(ctx, kx, ky + 5, 67, 48, apron);
  ell(ctx, kx, ky + 5, 52, 36, null, alpha(rim, 0.62), 1.5);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    line(ctx, kx + Math.cos(a) * 32, ky + 5 + Math.sin(a) * 22,
      kx + Math.cos(a) * 65, ky + 5 + Math.sin(a) * 46, alpha(rim, 0.55), 1.4);
  }

  // 2. Flanking fence posts & rail segments around courtyard sides (approach lane left wide open)
  const fencePts = [];
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    const diff = Math.abs(Math.atan2(Math.sin(a - approachAng), Math.cos(a - approachAng)));
    if (diff < 0.78) continue; // keep entrance clear
    const fx = kx + Math.cos(a) * 74;
    const fy = ky + 4 + Math.sin(a) * 54;
    if (fx < 18 || fy < 18 || fx > worldW - 18 || fy > worldH - 18) continue;
    fencePts.push([fx, fy, a]);
  }
  // Connect adjacent fence posts with timber/iron rails
  for (let i = 0; i < fencePts.length; i++) {
    const [x1, y1] = fencePts[i];
    const [x2, y2] = fencePts[(i + 1) % fencePts.length];
    if (Math.hypot(x2 - x1, y2 - y1) < 58) {
      line(ctx, x1, y1 - 5, x2, y2 - 5, OUTLINE, 4.2);
      line(ctx, x1, y1 - 5, x2, y2 - 5, fence, 2.2);
    }
  }
  for (const [fx, fy] of fencePts) {
    ell(ctx, fx, fy + 3, 5, 2.2, 'rgba(14,12,10,0.28)');
    rrect(ctx, fx - 3, fy - 11, 6, 13, 1.5, fence, OUTLINE, 1.6);
    circ(ctx, fx, fy - 11.5, 2.2, shade(fence, 0.16), OUTLINE, 1);
  }

  // 3. Flanking braziers beside keep approach
  const braziers = [];
  for (const sgn of [-1, 1]) {
    const [bx, by] = clampPt(kx + px * sgn * 56 + ca * 26, ky + 4 + py * sgn * 44 + sa * 20, 30);
    ell(ctx, bx, by + 6, 11, 4.2, 'rgba(14,12,10,0.32)');
    rrect(ctx, bx - 7.5, by - 2, 15, 8, 2, rim, OUTLINE, 1.8);
    poly(ctx, [[bx - 9, by - 9], [bx + 9, by - 9], [bx + 6, by - 1], [bx - 6, by - 1]], brazier, OUTLINE, 2);
    ell(ctx, bx, by - 9, 7.6, 3.0, flame, OUTLINE, 1.2);
    braziers.push({ x: bx, y: by - 10, r: 58, flameColor: flame });
  }

  // 4. Flanking banner poles beside keep (kept visible above bottom HUD in portrait)
  const banners = [];
  for (const sgn of [-1, 1]) {
    const [bx, by] = clampPt(kx + px * sgn * 74 + ca * 6, ky + py * sgn * 50 + sa * 6, 26);
    ell(ctx, bx, by + 6, 8, 3, 'rgba(14,12,10,0.28)');
    rrect(ctx, bx - 5.5, by + 1, 11, 6, 1.5, rim, OUTLINE, 1.6);
    line(ctx, bx, by + 3, bx, by - 30, OUTLINE, 5.2);
    line(ctx, bx, by + 3, bx, by - 30, '#5a4228', 2.6);
    circ(ctx, bx, by - 31.5, 2.8, BRASS_LIGHT, OUTLINE, 1.2);
    banners.push({ x: bx, y: by - 29, h: 16 });
  }

  return { braziers, banners };
}

function drawMesaMapTexture(scene, map, opts = {}) {
  const portrait = !!(opts && opts.portrait);
  const worldW = portrait ? WORLD_P.w : WORLD_L.w;
  const worldH = portrait ? WORLD_P.h : WORLD_L.h;
  const m = orientMap(map, portrait);
  const mapKey = portrait ? 'map_' + map.id + '_p' : 'map_' + map.id;
  const miniKey = portrait ? 'minimap_' + map.id + '_p' : 'minimap_' + map.id;
  const env = envConfigFor(map);

  const pal = { ...MESA_DEFAULT_PALETTE };
  if (m.palette) {
    for (const k of Object.keys(MESA_DEFAULT_PALETTE)) pal[k] = col(m.palette[k], pal[k]);
  }
  const routes = (m.graph?.edges?.length
    ? m.graph.edges.map((e) => e.pts)
    : (m.routes || [])).filter((r) => Array.isArray(r) && r.length >= 2);
  const carveChannels = (m.carveChannels || []).filter((r) => Array.isArray(r) && r.length >= 2);
  const islands = m.islands || [];
  const terraceBlobs = Array.isArray(m.terraceBlobs) ? m.terraceBlobs : [];
  const rand = rng(hashStr(map.id + (portrait ? '_mesa_p' : '_mesa')));

  const routeSplines = routes.map((routePts, i) =>
    buildSplineRoute(routePts, 4, i, m.channelW || CHANNEL_BASE_W, m.widenZones, false)
  );
  const carveSplines = carveChannels.map((channelPts, i) =>
    buildSplineRoute(channelPts, 4, routes.length + i, m.channelW || CHANNEL_BASE_W, m.widenZones, true)
  );
  const allSplines = [...routeSplines, ...carveSplines];

  const keepPos = Array.isArray(m.keepPos) && m.keepPos.length >= 2
    ? m.keepPos
    : (routes.length ? routes[0][routes[0].length - 1] : [worldW * 0.5, worldH - 180]);

  // HD supersample: terrain texture generated at 1.75x world size, displayed
  // at world size -> crisp mesa silhouettes on DPR 2-3 phone panels.
  const SS = 1.75;
  const SW = Math.round(worldW * SS), SH = Math.round(worldH * SS);
  const c = mkCanvas(SW, SH);
  const ctx = c.getContext('2d');

  // -- Layer 1: Pure crisp flat dark channel floor (horde river readability is king)
  const terrainType = map.terrainType || 'mesa';
  ctx.fillStyle = pal.path;
  ctx.fillRect(0, 0, SW, SH);

  // Subtle flat terrain-specific channel floor texture (low contrast so horde pops 100%)
  ctx.save();
  ctx.scale(SS, SS);
  if (terrainType === 'islands') {
    // Deep ocean wave dashes (flat, crisp, no gradients)
    ctx.strokeStyle = 'rgba(120,205,220,0.16)';
    ctx.lineWidth = 2;
    ctx.lineCap = 'round';
    for (let i = 0; i < 140; i++) {
      const wx = rand() * worldW, wy = rand() * worldH;
      const wl = 16 + rand() * 24;
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + wl, wy);
      ctx.stroke();
    }
  } else if (terrainType === 'forest') {
    // Packed earthy dirt trail pebble specks
    for (let i = 0; i < 200; i++) {
      const px = rand() * worldW, py = rand() * worldH;
      circ(ctx, px, py, 1.4 + rand() * 2.2, rand() < 0.5 ? 'rgba(92,68,48,0.28)' : 'rgba(18,12,8,0.32)');
    }
  } else if (terrainType === 'city') {
    // Dark flat cobblestone street grid
    ctx.strokeStyle = 'rgba(90,98,118,0.16)';
    ctx.lineWidth = 1.2;
    for (let y = 0; y < worldH; y += 26) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(worldW, y); ctx.stroke();
      for (let x = ((y / 26) % 2) * 18; x < worldW; x += 36) {
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 26); ctx.stroke();
      }
    }
  } else if (terrainType === 'icelake') {
    // Crisp flat ice-crack polylines across frozen lake channel
    ctx.strokeStyle = 'rgba(155,220,245,0.22)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    for (let i = 0; i < 75; i++) {
      let cx = rand() * worldW, cy = rand() * worldH;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      for (let s = 0; s < 3; s++) {
        cx += (rand() - 0.5) * 70;
        cy += (rand() - 0.5) * 70;
        ctx.lineTo(cx, cy);
      }
      ctx.stroke();
    }
  }
  ctx.restore();

  // -- Plateau Mask: opaque white minus organic spline-width channel circles
  const platMask = mkCanvas(SW, SH);
  const pmCtx = platMask.getContext('2d');
  pmCtx.fillStyle = '#ffffff';
  pmCtx.fillRect(0, 0, SW, SH);
  pmCtx.globalCompositeOperation = 'destination-out';
  pmCtx.fillStyle = '#000000';
  for (const spline of allSplines) {
    for (const s of spline) {
      pmCtx.beginPath();
      pmCtx.arc(s.x * SS, s.y * SS, Math.max(1, (s.halfW || CHANNEL_BASE_W * 0.5) * SS), 0, Math.PI * 2);
      pmCtx.fill();
    }
  }
  pmCtx.globalCompositeOperation = 'source-over';

  // -- Plateau Top: bright inner flat tone + subtle terrace elevation contour + biome surface texture + crisp rim band & top highlight
  const innerMask = mesaErodeMask(platMask, Math.round(11 * SS), SW, SH);
  const terraceMask = mesaErodeMask(platMask, Math.round(28 * SS), SW, SH);
  const platTop = mkCanvas(SW, SH);
  const ptCtx = platTop.getContext('2d');
  ptCtx.fillStyle = pal.topInner || shade(pal.wall, 0.14);
  ptCtx.fillRect(0, 0, SW, SH);

  // Subtle inner stepped mesa terrace (gives wide plateaus layered elevation without hurting placement clarity)
  const terraceHi = mesaTintMask(terraceMask, shade(pal.topInner || pal.wall, 0.06), SW, SH);
  const terraceRim = mkCanvas(SW, SH);
  const trCtx = terraceRim.getContext('2d');
  trCtx.drawImage(terraceMask, 0, Math.round(3 * SS));
  trCtx.globalCompositeOperation = 'destination-out';
  trCtx.drawImage(terraceMask, 0, 0);
  trCtx.globalCompositeOperation = 'source-in';
  trCtx.fillStyle = shade(pal.wall, -0.14);
  trCtx.fillRect(0, 0, SW, SH);
  ptCtx.save();
  ptCtx.globalAlpha = 0.72;
  ptCtx.drawImage(terraceHi, 0, 0);
  ptCtx.globalAlpha = 0.34;
  ptCtx.drawImage(terraceRim, 0, 0);
  ptCtx.restore();

  // Subtle biome surface variation strictly inside mesa interiors (supersampled crisp)
  ptCtx.save();
  ptCtx.scale(SS, SS);
  drawMesaSurfacePattern(ptCtx, worldW, worldH, env.surface, pal, rand);
  ptCtx.restore();

  // Clean outer rim border band (platMask minus innerMask) keeps mesa silhouettes super clean
  const rimBand = mkCanvas(SW, SH);
  const rbCtx = rimBand.getContext('2d');
  rbCtx.drawImage(platMask, 0, 0);
  rbCtx.globalCompositeOperation = 'destination-out';
  rbCtx.drawImage(innerMask, 0, 0);
  rbCtx.globalCompositeOperation = 'source-in';
  rbCtx.fillStyle = pal.wall;
  rbCtx.fillRect(0, 0, SW, SH);
  ptCtx.drawImage(rimBand, 0, 0);

  // Crisp sunlit rim edge highlight along mesa top bevel
  const strata = env.strata || {};
  const rimHiCol = col(strata.rimHighlight, shade(pal.topInner || pal.wall, 0.22));
  const rimHiBand = mkCanvas(SW, SH);
  const rhCtx = rimHiBand.getContext('2d');
  rhCtx.drawImage(platMask, 0, 0);
  rhCtx.globalCompositeOperation = 'destination-out';
  rhCtx.drawImage(platMask, 0, Math.round(3.5 * SS));
  rhCtx.globalCompositeOperation = 'source-in';
  rhCtx.fillStyle = rimHiCol;
  rhCtx.fillRect(0, 0, SW, SH);
  ptCtx.save();
  ptCtx.globalAlpha = strata.rimAlpha ?? 0.52;
  ptCtx.drawImage(rimHiBand, 0, 0);
  ptCtx.restore();

  // Thin crisp dark south-lip edge separating plateau top from upper cliff terrace
  const lipBand = mkCanvas(SW, SH);
  const lbCtx = lipBand.getContext('2d');
  lbCtx.drawImage(platMask, 0, 0);
  lbCtx.globalCompositeOperation = 'destination-out';
  lbCtx.drawImage(platMask, 0, -Math.round(2.2 * SS));
  lbCtx.globalCompositeOperation = 'source-in';
  lbCtx.fillStyle = OUTLINE;
  lbCtx.fillRect(0, 0, SW, SH);
  ptCtx.save();
  ptCtx.globalAlpha = 0.26;
  ptCtx.drawImage(lipBand, 0, 0);
  ptCtx.restore();

  ptCtx.globalCompositeOperation = 'destination-in';
  ptCtx.drawImage(platMask, 0, 0);
  ptCtx.globalCompositeOperation = 'source-over';

  // -- Layer 2: Channel depth (lighter stepped bank edges + darker center trench) & drop shadow (zero gradients)
  const CLIFF_H = Math.round((terrainType === 'islands' ? 18 : terrainType === 'forest' ? 22 : terrainType === 'icelake' ? 28 : terrainType === 'city' ? 38 : 44) * SS);
  // Flat stepped bank-edge bands hugging the channel shoreline so the river reads with real recessed depth
  const bankOuterMask = mesaDilateMask(platMask, Math.round(20 * SS), SW, SH);
  const bankOuterTint = mesaTintMask(bankOuterMask, pal.pathEdge || shade(pal.path, 0.06), SW, SH);
  ctx.save();
  ctx.globalAlpha = 0.55;
  ctx.drawImage(bankOuterTint, 0, Math.round(CLIFF_H * 0.45));
  const bankInnerMask = mesaDilateMask(platMask, Math.round(9 * SS), SW, SH);
  const bankInnerTint = mesaTintMask(bankInnerMask, shade(pal.pathEdge || pal.path, 0.05), SW, SH);
  ctx.globalAlpha = 0.50;
  ctx.drawImage(bankInnerTint, 0, Math.round(CLIFF_H * 0.62));
  ctx.restore();
  // Deeper center trench line down the middle of each channel
  ctx.save();
  ctx.scale(SS, SS);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = shade(pal.path, -0.05);
  for (const spline of allSplines) {
    if (!spline || spline.length < 2) continue;
    ctx.lineWidth = Math.max(18, (m.channelW || CHANNEL_BASE_W) * 0.34);
    ctx.beginPath();
    ctx.moveTo(spline[0].x, spline[0].y);
    for (let i = 1; i < spline.length; i++) ctx.lineTo(spline[i].x, spline[i].y);
    ctx.stroke();
  }
  ctx.restore();

  if (terrainType === 'islands') {
    // Crisp flat coastal shallow-water & pale seafoam ring around every island
    const shoalMask = mesaDilateMask(platMask, Math.round(14 * SS), SW, SH);
    const shoalTint = mesaTintMask(shoalMask, '#1c5c70', SW, SH);
    ctx.save();
    ctx.globalAlpha = 0.65;
    ctx.drawImage(shoalTint, 0, Math.round(8 * SS));
    ctx.restore();
    const foamMask = mesaDilateMask(platMask, Math.round(6 * SS), SW, SH);
    const foamTint = mesaTintMask(foamMask, '#bce4e6', SW, SH);
    ctx.save();
    ctx.globalAlpha = 0.45;
    ctx.drawImage(foamTint, 0, Math.round(5 * SS));
    ctx.restore();
  }
  const castShadow = mesaTintMask(platMask, '#040910', SW, SH);
  const shAlpha = strata.shadowAlpha ?? 0.32;
  ctx.save();
  ctx.globalAlpha = shAlpha * 0.45;
  ctx.drawImage(castShadow, Math.round(3 * SS), CLIFF_H + Math.round(14 * SS));
  ctx.globalAlpha = shAlpha * 0.85;
  ctx.drawImage(castShadow, Math.round(1.5 * SS), CLIFF_H + Math.round(6 * SS));
  ctx.restore();

  // -- Layer 3: Layered 3-band cliff strata/terraces + subtle vertical rock-facet grooves
  const cliffRaw = mkCanvas(SW, SH);
  const crCtx = cliffRaw.getContext('2d');
  for (let dy = CLIFF_H; dy >= 2; dy -= 2) {
    crCtx.drawImage(platMask, 0, dy);
  }
  crCtx.globalCompositeOperation = 'source-in';
  crCtx.fillStyle = shade(pal.cliff, strata.b1 ?? 0.10);
  crCtx.fillRect(0, 0, SW, SH);
  crCtx.globalCompositeOperation = 'destination-out';
  crCtx.drawImage(platMask, 0, 0);

  crCtx.globalCompositeOperation = 'source-atop';
  const yBand2 = Math.round(CLIFF_H * 0.31);
  const yBand3 = Math.round(CLIFF_H * 0.67);
  const yFoot = CLIFF_H - Math.round(6 * SS);
  const band2Col = shade(pal.cliff, strata.b2 ?? -0.02);
  const band3Col = shade(pal.cliff, strata.b3 ?? -0.22);
  const seamCol = shade(pal.cliff, -0.32);
  const footCol = shade(pal.cliff, strata.foot ?? -0.38);

  crCtx.drawImage(mesaStrataBand(platMask, yBand2, CLIFF_H, band2Col, SW, SH), 0, 0);
  crCtx.drawImage(mesaStrataBand(platMask, yBand3, CLIFF_H, band3Col, SW, SH), 0, 0);

  // Thin dark strata terrace seams + subtle sunlit ledge highlights between bands
  crCtx.save();
  crCtx.globalAlpha = 0.46;
  crCtx.drawImage(mesaShiftBand(platMask, yBand2 + Math.round(2.6 * SS), yBand2, seamCol, SW, SH), 0, 0);
  crCtx.drawImage(mesaShiftBand(platMask, yBand3 + Math.round(2.6 * SS), yBand3, seamCol, SW, SH), 0, 0);
  crCtx.globalAlpha = 0.18;
  crCtx.drawImage(mesaShiftBand(platMask, yBand2, Math.max(1, yBand2 - Math.round(2.2 * SS)), '#fff6dc', SW, SH), 0, 0);
  crCtx.drawImage(mesaShiftBand(platMask, yBand3, Math.max(1, yBand3 - Math.round(2.0 * SS)), '#fff6dc', SW, SH), 0, 0);
  crCtx.globalAlpha = 0.72;
  crCtx.drawImage(mesaShiftBand(platMask, CLIFF_H, yFoot, footCol, SW, SH), 0, 0);
  crCtx.restore();

  // Subtle vertical rock-facet grooves (or city building windows!) strictly masked inside cliffRaw
  crCtx.save();
  if (terrainType === 'city') {
    // Crisp flat masonry lines & warm amber/dark building windows along south-facing facades
    for (const spline of allSplines) {
      for (let i = 4; i < spline.length - 4; i += 10) {
        const s = spline[i];
        for (const side of [-1, 1]) {
          if (s.ny * side >= -0.3) continue;
          const ex = (s.x + s.nx * side * (s.halfW + 1)) * SS;
          const ey = (s.y + s.ny * side * (s.halfW + 1)) * SS;
          const lit = ((i * 7 + (side > 0 ? 3 : 1)) % 5) < 2;
          crCtx.fillStyle = lit ? '#e8bc5c' : '#262220';
          crCtx.fillRect(ex - 3.5 * SS, ey + 8 * SS, 7 * SS, 9 * SS);
          crCtx.fillStyle = lit ? '#c4943c' : '#1b1818';
          crCtx.fillRect(ex - 3.5 * SS, ey + 21 * SS, 7 * SS, 9 * SS);
        }
      }
    }
  } else {
    crCtx.strokeStyle = 'rgba(10,12,18,0.18)';
    crCtx.lineWidth = 2.2 * SS;
    crCtx.lineCap = 'round';
    for (const spline of allSplines) {
      for (let i = 4; i < spline.length - 4; i += 14) {
        const s = spline[i];
        for (const side of [-1, 1]) {
          const edgeY = s.y + s.ny * side * (s.halfW + 1);
          const edgeX = s.x + s.nx * side * (s.halfW + 1);
          // Only south-facing cliff rims (normal pointing toward channel = downward)
          if (s.ny * side >= -0.25) continue;
          crCtx.beginPath();
          crCtx.moveTo(edgeX * SS, (edgeY + 4) * SS);
          crCtx.lineTo(edgeX * SS, edgeY * SS + CLIFF_H - 5 * SS);
          crCtx.stroke();
        }
      }
    }
  }
  crCtx.restore();
  crCtx.globalCompositeOperation = 'source-over';

  ctx.drawImage(cliffRaw, 0, 0);
  ctx.drawImage(platTop, 0, 0);

  // Terrain-specific decorative edge overlays (flat, clear placement boundaries):
  // - islands: decorative wooden plank bridges crossing 3 narrow water necks
  // - forest: lush flat tree-wall canopy scallops hugging the outer edge of clearings
  if (terrainType === 'islands') {
    ctx.save();
    ctx.scale(SS, SS);
    let bridges = 0;
    for (let ei = 0; ei < routeSplines.length && bridges < 3; ei++) {
      const sp = routeSplines[ei];
      if (!sp || sp.length < 18) continue;
      const s = sp[Math.floor(sp.length * 0.52)];
      if (Math.hypot(s.x - keepPos[0], s.y - keepPos[1]) < 180) continue;
      if (s.y < 190 || s.y > worldH - 220) continue;
      drawBridge(ctx, s.x, s.y, Math.atan2(s.ty, s.tx));
      bridges++;
    }
    ctx.restore();
  } else if (terrainType === 'forest') {
    ctx.save();
    ctx.scale(SS, SS);
    // Flat layered pine/oak canopy trees ringing the clearing border (strictly outside channel!)
    for (const sp of routeSplines) {
      for (let i = 6; i < sp.length - 6; i += 13) {
        const s = sp[i];
        for (const side of [-1, 1]) {
          const tx = s.x + s.nx * side * (s.halfW + 10);
          const ty = s.y + s.ny * side * (s.halfW + 10);
          if (tx < 20 || ty < 20 || tx > worldW - 20 || ty > worldH - 20) continue;
          if (Math.hypot(tx - keepPos[0], ty - keepPos[1]) < 130) continue;
          if (distToSplineSamples(allSplines, tx, ty).signedClearance < 5) continue;
          const r = 11 + ((i * 5 + (side > 0 ? 3 : 0)) % 6);
          circ(ctx, tx, ty + 3, r, '#1d3218');
          circ(ctx, tx, ty, r * 0.92, (i + side) % 2 === 0 ? '#2f5228' : '#3d6630', OUTLINE, 1.1);
          circ(ctx, tx - r * 0.22, ty - r * 0.22, r * 0.42, '#5a8844');
        }
      }
    }
    ctx.restore();
  }

  // -- Layer 4: Gate portals, Keep surroundings, and small mesa-top biome props
  const anchors = {
    torches: [],
    banners: [],
    gates: [],
    keepBraziers: [],
    keepBanners: [],
    shimmers: [],
  };

  ctx.save();
  ctx.scale(SS, SS);

  // 4a. Detailed Gate Portals at spawn mouths
  const spawnEdgeList = [];
  if (m.graph?.edges?.length) {
    const spIds = new Set(m.graph.spawns || []);
    for (let i = 0; i < m.graph.edges.length; i++) {
      if (spIds.has(m.graph.edges[i].id)) spawnEdgeList.push(routeSplines[i]);
    }
  }
  if (!spawnEdgeList.length && routeSplines.length) spawnEdgeList.push(routeSplines[0]);

  for (const sp of spawnEdgeList) {
    if (!sp || sp.length < 4) continue;
    const fromTop = sp[0].y < 0;
    const minY = (portrait && fromTop) ? 168 : 22;
    let entryIdx = -1;
    for (let i = 0; i < sp.length; i++) {
      const pt = sp[i];
      if (pt.x >= 22 && pt.x <= worldW - 22 && pt.y >= minY && pt.y <= worldH - 22) {
        entryIdx = Math.min(sp.length - 1, i + 2);
        break;
      }
    }
    if (entryIdx < 0) entryIdx = 0;
    const gs = sp[entryIdx];
    if (anchors.gates.some((g) => Math.hypot(g.x - gs.x, g.y - gs.y) < 70)) continue;
    const piers = drawMesaGatePortal(ctx, gs.x, gs.y, gs.tx, gs.ty, gs.halfW || CHANNEL_BASE_W * 0.5, env.gate);
    anchors.gates.push({
      x: gs.x, y: gs.y, tx: gs.tx, ty: gs.ty, nx: gs.nx, ny: gs.ny,
      halfW: gs.halfW || CHANNEL_BASE_W * 0.5,
      glow: env.gate.glow, dust: env.gate.dust, phase: rand() * Math.PI * 2,
    });
    for (const [px, py] of piers) {
      anchors.torches.push({
        x: px, y: py - 2, r: 46, color: env.gate.glow, flameColor: env.gate.glow,
        kind: 'brazier', phase: rand() * Math.PI * 2,
      });
    }
  }

  // 4b. Keep Surroundings (stone path apron, fence posts, braziers, banner poles)
  let approachAng = -Math.PI / 2;
  if (m.graph?.edges?.length) {
    const keepEdge = m.graph.edges.find((e) => e.to === 'keep' && e.pts?.length >= 2);
    if (keepEdge) {
      const p1 = keepEdge.pts[keepEdge.pts.length - 2];
      const p2 = keepEdge.pts[keepEdge.pts.length - 1];
      approachAng = Math.atan2(p1[1] - p2[1], p1[0] - p2[0]);
    }
  } else if (routes.length) {
    const r = routes[0];
    const p1 = r[r.length - 2], p2 = r[r.length - 1];
    approachAng = Math.atan2(p1[1] - p2[1], p1[0] - p2[0]);
  }
  const keepAnchors = drawMesaKeepSurroundings(ctx, keepPos, approachAng, env.keepDecor, worldW, worldH);
  for (const b of keepAnchors.braziers) {
    anchors.keepBraziers.push({
      ...b, color: env.ambient.torchGlow, phase: rand() * Math.PI * 2,
    });
  }
  for (const bn of keepAnchors.banners) {
    anchors.keepBanners.push({
      ...bn, color: env.keepDecor.banner, trim: env.keepDecor.bannerTrim, phase: rand() * Math.PI * 2,
    });
  }

  // 4c. Data-driven small scattered mesa-top props (away from placement-critical edges, keep, gates)
  const placedProps = [];
  const nearTerraceRim = (x, y) => {
    for (const blob of terraceBlobs) {
      const bx = Array.isArray(blob) ? blob[0] : blob.x;
      const by = Array.isArray(blob) ? blob[1] : blob.y;
      const rx = (Array.isArray(blob) ? blob[2] : blob.rx) || 90;
      const ry = (Array.isArray(blob) ? blob[3] : blob.ry) || rx * 0.72;
      if (bx == null || by == null) continue;
      const nd = Math.hypot((x - bx) / rx, (y - by) / ry);
      if (nd >= 0.78 && nd <= 1.24) return true;
    }
    return false;
  };
  const clearMesaProp = (x, y, minGap, minClearance) => {
    if (x < 40 || y < 40 || x > worldW - 40 || y > worldH - 40) return false;
    if (allSplines.length && distToSplineSamples(allSplines, x, y).signedClearance < minClearance) return false;
    for (const isl of islands) {
      const [ix, iy] = Array.isArray(isl) ? isl : [isl.x, isl.y];
      if (ix != null && Math.hypot(x - ix, y - iy) < 50) return false;
    }
    if (Math.hypot(x - keepPos[0], y - keepPos[1]) < 110) return false;
    for (const g of anchors.gates) {
      if (Math.hypot(x - g.x, y - g.y) < 96) return false;
    }
    if (nearTerraceRim(x, y)) return false;
    for (const [px, py] of placedProps) {
      if (Math.hypot(x - px, y - py) < minGap) return false;
    }
    return true;
  };
  const drawPropByType = (type, x, y, sc) => {
    switch (type) {
      case 'dead_tree':   drawMesaDeadTree(ctx, x, y, sc, rand); break;
      case 'gravestone':  drawMesaTombstone(ctx, x, y, sc, rand); break;
      case 'cactus':      drawMesaCactus(ctx, x, y, sc, rand); break;
      case 'palm':        drawPalmTree(ctx, x, y, sc, rand); break;
      case 'snow_pine':   drawSnowPine(ctx, x, y, sc, rand); break;
      case 'coral':       drawCoralFan(ctx, x, y, sc, rand); break;
      case 'obsidian':    drawObsidianSpire(ctx, x, y, sc, rand); break;
      case 'hibiscus':    drawHibiscusTuft(ctx, x, y, sc, rand); break;
      case 'shell':       drawGiantClam(ctx, x, y, sc); break;
      case 'hull_rib':    drawHullRibs(ctx, x, y, sc, rand); break;
      case 'bones':       drawBones(ctx, x, y, sc, rand); break;
      case 'rock':        drawMesaRock(ctx, x, y, sc, rand, pal); break;
      case 'ruin_pillar': drawMesaRuinPillar(ctx, x, y, sc, rand, env.gate); break;
      case 'crystal':     drawMesaCrystal(ctx, x, y, sc, rand, pal); break;
      case 'stump':       drawForestStump(ctx, x, y, sc, rand); break;
      case 'chimney':     drawCityChimney(ctx, x, y, sc); break;
      case 'skylight':    drawCitySkylight(ctx, x, y, sc); break;
      case 'torch':
        drawMesaTorch(ctx, x, y, sc, env.keepDecor);
        anchors.torches.push({
          x, y: y - 14 * sc, r: 54, color: env.ambient.torchGlow,
          flameColor: env.keepDecor.flame, kind: 'torch', phase: rand() * Math.PI * 2,
        });
        break;
      case 'lantern':
        drawMesaLantern(ctx, x, y, sc, env.keepDecor);
        anchors.torches.push({
          x: x + 7 * sc, y: y - 10 * sc, r: 52, color: env.ambient.torchGlow,
          flameColor: env.keepDecor.flame, kind: 'lantern', phase: rand() * Math.PI * 2,
        });
        break;
      case 'banner':
        drawMesaBannerPost(ctx, x, y, sc);
        anchors.banners.push({
          x, y: y - 22 * sc, h: 14 * sc, color: env.ambient.flag,
          trim: env.ambient.flagTrim, phase: rand() * Math.PI * 2,
        });
        break;
      default:
        drawMesaRock(ctx, x, y, sc, rand, pal);
        break;
    }
  };

  for (const spec of env.props || []) {
    let done = 0;
    let guard = (spec.count || 3) * 140;
    const minClear = spec.clearance || 46;
    const minGap = spec.minGap || 150;
    const baseScale = spec.scale || 0.62;
    while (done < (spec.count || 0) && guard-- > 0) {
      const x = 48 + rand() * (worldW - 96);
      const y = 48 + rand() * (worldH - 96);
      if (!clearMesaProp(x, y, minGap, minClear)) continue;
      placedProps.push([x, y]);
      const sc = baseScale * (0.88 + rand() * 0.24);
      drawPropByType(spec.type, x, y, sc);
      done++;
    }
  }

  ctx.restore();

  // 4d. Pre-sample channel-edge shimmer points hugging the channel shoreline (never mid-river)
  for (const sp of routeSplines) {
    for (let i = 10; i < sp.length - 10 && anchors.shimmers.length < 36; i += 28) {
      const s = sp[i];
      const side = (i % 56 === 10) ? 1 : -1;
      const rx = s.x + s.nx * side * (s.halfW - 4);
      const ry = s.y + s.ny * side * (s.halfW - 4);
      if (rx < 28 || ry < 28 || rx > worldW - 28 || ry > worldH - 28) continue;
      if (Math.hypot(rx - keepPos[0], ry - keepPos[1]) < 105) continue;
      if (distToSplineSamples(allSplines, rx, ry).signedClearance < -9) continue;
      if (anchors.shimmers.some((sh) => Math.hypot(sh.x - rx, sh.y - ry) < 76)) continue;
      anchors.shimmers.push({
        x: rx, y: ry, ang: Math.atan2(s.ty, s.tx),
        len: 16 + rand() * 14, phase: rand() * Math.PI * 2,
      });
    }
  }

  MESA_ENV_ANCHORS.set(mapKey, anchors);
  addCanvas(scene, mapKey, c, true);

  // -- Minimap: flat navy basin + scaled platTop + Keep dot & spawn dots
  const miniW = portrait ? 108 : 192;
  const miniH = portrait ? Math.round(miniW * (worldH / worldW)) : 108;
  const mc = mkCanvas(miniW, miniH);
  const mctx = mc.getContext('2d');
  const sx = miniW / worldW;
  const sy = miniH / worldH;
  mctx.fillStyle = pal.path;
  mctx.fillRect(0, 0, miniW, miniH);
  mctx.drawImage(platTop, 0, 0, miniW, miniH);

  const clampM = (v, max) => Math.max(4, Math.min(max - 4, v));
  for (const route of routes) {
    circ(mctx, clampM(route[0][0] * sx, miniW), clampM(route[0][1] * sy, miniH), 3.4, pal.accent, OUTLINE, 1);
  }
  circ(mctx, clampM(keepPos[0] * sx, miniW), clampM(keepPos[1] * sy, miniH), 4.2, '#f2cb68', OUTLINE, 1.2);
  addCanvas(scene, miniKey, mc, true);
}

// ---- the map itself ----

export function drawMapTexture(scene, map, opts = {}) {
  if (!scene || !scene.textures || !map || !map.id) return;
  if (map.mesaMode) {
    drawMesaMapTexture(scene, map, opts);
    return;
  }
  const portrait = !!(opts && opts.portrait);
  const worldW = portrait ? WORLD_P.w : WORLD_L.w;
  const worldH = portrait ? WORLD_P.h : WORLD_L.h;
  const m = orientMap(map, portrait);
  const mapKey = portrait ? 'map_' + map.id + '_p' : 'map_' + map.id;
  const miniKey = portrait ? 'minimap_' + map.id + '_p' : 'minimap_' + map.id;

  const pal = { ...DEFAULT_PALETTE };
  if (m.palette) for (const k of Object.keys(DEFAULT_PALETTE)) pal[k] = col(m.palette[k], pal[k]);
  const routes = (m.routes || []).filter((r) => Array.isArray(r) && r.length >= 2);
  const islands = m.islands || [];
  const rand = rng(hashStr(map.id + (portrait ? '_p' : '')));

  const c = mkCanvas(worldW, worldH);
  const ctx = c.getContext('2d');

  const tintMask = (maskCanvas, color) => {
    const tc = mkCanvas(worldW, worldH);
    const tctx = tc.getContext('2d');
    tctx.drawImage(maskCanvas, 0, 0);
    tctx.globalCompositeOperation = 'source-in';
    tctx.fillStyle = color;
    tctx.fillRect(0, 0, worldW, worldH);
    return tc;
  };

  // -- LAYER 1: sunken matte canyon trench floor (rich biome storytelling, kept dark/high-contrast!)
  const trenchFloor = shade(pal.path, -0.09);
  ctx.fillStyle = trenchFloor;
  ctx.fillRect(0, 0, worldW, worldH);
  // darker outer curb margin along trench borders for crisp channel depth
  for (const route of routes) {
    strokeRoute(ctx, route, alpha(shade(trenchFloor, -0.18), 0.5), PATH_W + 6);
    strokeRoute(ctx, route, trenchFloor, PATH_W * 0.86);
    strokeRoute(ctx, route, alpha(shade(pal.pathLight, -0.06), 0.34), PATH_W * 0.58);
    strokeRoute(ctx, route, alpha(shade(pal.pathLight, -0.04), 0.24), PATH_W * 0.28);
  }
  // biome-specific trench floor texture (zero gradients)
  if (biome === 'undersea') {
    // subtle flat caustic light ribbons + seabed sand ripples
    for (const route of routes) {
      sampleRoute(route, 85, (x, y, ang) => {
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang + 0.55);
        ell(ctx, 0, (rand() - 0.5) * 32, 30, 8, alpha(TEAL_LIGHT, 0.12));
        ctx.restore();
      });
      sampleRoute(route, 42, (x, y, ang) => {
        const off = (rand() - 0.5) * (PATH_W - 44);
        const rx = x - Math.sin(ang) * off, ry = y + Math.cos(ang) * off;
        arcStroke(ctx, rx, ry, 18, ang - 0.7, ang + 0.7, alpha(shade(pal.pathLight, 0.1), 0.24), 2.4);
        if (rand() < 0.22) circ(ctx, rx + 10, ry, 3.2, alpha('#d97a66', 0.55));
      });
    }
  } else if (biome === 'volcano') {
    // cooling magma fissure flecks & basalt stepping slabs
    for (const route of routes) {
      sampleRoute(route, 68, (x, y, ang) => {
        if (rand() < 0.48) {
          const side = rand() < 0.5 ? -1 : 1;
          const fx = x - Math.sin(ang) * side * (PATH_W * 0.34);
          const fy = y + Math.cos(ang) * side * (PATH_W * 0.34);
          line(ctx, fx, fy, fx + Math.cos(ang) * 18, fy + Math.sin(ang) * 18, alpha(LAVA_MID, 0.34), 2.8);
          circ(ctx, fx + Math.cos(ang) * 8, fy + Math.sin(ang) * 8, 2.2, alpha(LAVA_HOT, 0.45));
        }
      });
    }
  } else if (biome === 'tundra') {
    // icy glaze patches & snow-blown trench curbs
    for (const route of routes) {
      sampleRoute(route, 74, (x, y, ang) => {
        const off = (rand() - 0.5) * (PATH_W - 40);
        const ix = x - Math.sin(ang) * off, iy = y + Math.cos(ang) * off;
        ctx.save(); ctx.translate(ix, iy); ctx.rotate(ang + (rand() - 0.5) * 0.4);
        rrect(ctx, -18, -10, 36, 20, 6, alpha(ICE_LIGHT, 0.16));
        line(ctx, -8, -4, 6, 3, alpha(ICE_WHITE, 0.26), 1.6);
        ctx.restore();
        for (const side of [-1, 1]) {
          if (rand() < 0.45) continue;
          ell(ctx, x - Math.sin(ang) * side * (PATH_W * 0.42), y + Math.cos(ang) * side * (PATH_W * 0.42), 18, 6, alpha(ICE_WHITE, 0.22));
        }
      });
    }
  } else if (biome === 'jungle') {
    // sunken temple stepping slabs & rain puddles
    for (const route of routes) {
      sampleRoute(route, 78, (x, y, ang) => {
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
        if (rand() < 0.65) {
          rrect(ctx, -13, -18 + (rand() - 0.5) * 14, 24, 16, 3, alpha('#6a6c5a', 0.28), alpha(OUTLINE, 0.25), 1.4);
        } else {
          ell(ctx, 0, (rand() - 0.5) * 28, 18, 9, alpha('#2d4a44', 0.3));
        }
        ctx.restore();
      });
    }
  } else if (biome === 'desert') {
    // wind-swept ochre ripple bands & sandstone slabs
    for (const route of routes) {
      sampleRoute(route, 58, (x, y, ang) => {
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
        for (const oy of [-28, 0, 28]) {
          if (rand() < 0.35) continue;
          arcStroke(ctx, 0, oy, 20, -1.1, 1.1, alpha(shade(pal.pathLight, 0.12), 0.24), 2.6);
        }
        if (rand() < 0.3) rrect(ctx, -12, -8, 22, 14, 2, alpha('#c8a872', 0.24), alpha(OUTLINE, 0.2), 1.2);
        ctx.restore();
      });
    }
  } else {
    // graveyard cobble slabs & damp puddles along dirt lane
    for (const route of routes) {
      sampleRoute(route, 92, (x, y, ang) => {
        ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
        if (rand() < 0.52) {
          rrect(ctx, -14, -22 + rand() * 24, 20, 12, 3, alpha('#6e7064', 0.24), alpha(OUTLINE, 0.22), 1.2);
          rrect(ctx, 8, -10 + rand() * 18, 14, 9, 2, alpha('#5d5e54', 0.22));
        } else if (rand() < 0.3) {
          ell(ctx, 0, (rand() - 0.5) * 24, 16, 8, alpha('#2d3834', 0.28));
        }
        ctx.restore();
      });
    }
  }
  // worn wagon ruts
  for (const route of routes) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      let started = false;
      sampleRoute(route, 24, (x, y, ang) => {
        const px = x - Math.sin(ang) * side * PATH_W * 0.22;
        const py = y + Math.cos(ang) * side * PATH_W * 0.22;
        if (!started) { ctx.moveTo(px, py); started = true; } else ctx.lineTo(px, py);
      });
      ctx.strokeStyle = alpha(shade(trenchFloor, -0.14), 0.34);
      ctx.lineWidth = 4.5; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.stroke();
    }
  }
  // sparse gravel grain inside trenches
  for (const route of routes) {
    sampleRoute(route, 32, (x, y, ang) => {
      for (let i = 0; i < 2; i++) {
        const off = (rand() - 0.5) * (PATH_W - 28);
        const along = (rand() - 0.5) * 18;
        const px = x + Math.cos(ang) * along - Math.sin(ang) * off;
        const py = y + Math.sin(ang) * along + Math.cos(ang) * off;
        ctx.fillStyle = alpha(rand() < 0.6 ? shade(trenchFloor, -0.12) : shade(trenchFloor, 0.08), 0.38);
        ctx.beginPath(); ctx.arc(px, py, 1.4 + rand() * 2, 0, Math.PI * 2); ctx.fill();
      }
    });
  }
  // directional flow chevrons down every lane
  for (const route of routes) {
    sampleRoute(route, 210, (x, y, ang) => {
      if (portrait ? (y < 110 || y > worldH - 150) : (x < 110 || x > worldW - 140)) return;
      ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
      ctx.strokeStyle = alpha(pal.pathLight, 0.44); ctx.lineWidth = 4.8;
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.beginPath(); ctx.moveTo(-11, -15); ctx.lineTo(9, 0); ctx.lineTo(-11, 15); ctx.stroke();
      ctx.restore();
    });
  }

  // -- BUILD RAISED PLATEAU MASK
  const platCanvas = mkCanvas(worldW, worldH);
  const pctx = platCanvas.getContext('2d');
  pctx.fillStyle = pal.wall;
  pctx.fillRect(0, 0, worldW, worldH);
  for (let i = 0; i < 54; i++) {
    const x = rand() * worldW, y = rand() * worldH;
    ell(pctx, x, y, 90 + rand() * 230, 58 + rand() * 145,
      alpha(rand() < 0.52 ? pal.wallDark : shade(pal.wall, 0.07), 0.34));
  }
  // Rich biome-specific geological surface patterns on plateau (ZERO gradients)
  if (biome === 'undersea') {
    // flat diagonal caustic shimmer bands + seabed sand contour ripples
    pctx.fillStyle = alpha(TEAL_LIGHT, 0.07);
    for (let i = -2; i < 14; i++) {
      const bx = i * 180 + rand() * 40;
      pctx.beginPath();
      pctx.moveTo(bx, 0); pctx.lineTo(bx + 44, 0);
      pctx.lineTo(bx - 160, worldH); pctx.lineTo(bx - 204, worldH);
      pctx.closePath(); pctx.fill();
    }
    pctx.strokeStyle = alpha(shade(pal.wall, 0.11), 0.28); pctx.lineWidth = 3; pctx.lineCap = 'round';
    for (let i = 0; i < 64; i++) {
      const rx = rand() * worldW, ry = rand() * worldH, len = 52 + rand() * 88;
      pctx.beginPath(); pctx.moveTo(rx, ry); pctx.quadraticCurveTo(rx + len * 0.5, ry - 11, rx + len, ry); pctx.stroke();
    }
  } else if (biome === 'volcano') {
    // hexagonal cooled basalt plate pattern + branching glowing magma veins
    pctx.strokeStyle = alpha('#120c0c', 0.36); pctx.lineWidth = 2.2;
    for (let gy = 0; gy < worldH + 60; gy += 64) {
      for (let gx = (Math.floor(gy / 64) % 2 ? 38 : 0); gx < worldW + 60; gx += 76) {
        if (rand() < 0.45) continue;
        hexPath(pctx, gx + (rand() - 0.5) * 6, gy + (rand() - 0.5) * 6, 32 + rand() * 4);
        pctx.stroke();
      }
    }
    pctx.strokeStyle = alpha(LAVA_MID, 0.32); pctx.lineWidth = 2.8; pctx.lineCap = 'round';
    for (let i = 0; i < 42; i++) {
      let rx = rand() * worldW, ry = rand() * worldH;
      pctx.beginPath(); pctx.moveTo(rx, ry);
      for (let s = 0; s < 3; s++) {
        rx += (rand() - 0.5) * 48; ry += (rand() - 0.5) * 38;
        pctx.lineTo(rx, ry);
      }
      pctx.stroke();
    }
  } else if (biome === 'tundra') {
    // sweeping curved snowdrift shelves & bright glacial facet planes
    for (let i = 0; i < 48; i++) {
      const sx = rand() * worldW, sy = rand() * worldH;
      ell(pctx, sx, sy + 5, 42 + rand() * 72, 16 + rand() * 24, alpha('#2d404e', 0.2));
      ell(pctx, sx, sy, 40 + rand() * 68, 14 + rand() * 22, alpha(ICE_WHITE, 0.16));
    }
    pctx.strokeStyle = alpha(ICE_LIGHT, 0.26); pctx.lineWidth = 2;
    for (let i = 0; i < 30; i++) {
      const ix = rand() * worldW, iy = rand() * worldH;
      pctx.beginPath(); pctx.moveTo(ix, iy); pctx.lineTo(ix + 26 + rand() * 34, iy - 12 + rand() * 24);
      pctx.lineTo(ix + 18 + rand() * 28, iy + 22 + rand() * 18); pctx.stroke();
    }
  } else if (biome === 'jungle') {
    // mossy stepped stone ruin tiles & creeping root vine strands
    for (let i = 0; i < 52; i++) {
      const tx = rand() * worldW, ty = rand() * worldH;
      rrect(pctx, tx, ty, 30 + rand() * 28, 18 + rand() * 16, 3,
        alpha(shade(pal.wall, 0.08), 0.34), alpha('#1d2418', 0.35), 1.6);
    }
    pctx.strokeStyle = alpha('#24381c', 0.36); pctx.lineWidth = 3.2; pctx.lineCap = 'round';
    for (let i = 0; i < 38; i++) {
      const vx = rand() * worldW, vy = rand() * worldH;
      pctx.beginPath(); pctx.moveTo(vx, vy);
      pctx.quadraticCurveTo(vx + 32, vy + (rand() - 0.5) * 44, vx + 74, vy + (rand() - 0.5) * 26); pctx.stroke();
    }
  } else if (biome === 'desert') {
    // wind-carved sandstone dune ridges & sun-bleached stone seams
    for (let i = 0; i < 60; i++) {
      const dx = rand() * worldW, dy = rand() * worldH, len = 70 + rand() * 120;
      pctx.strokeStyle = alpha(shade(pal.wallDark, -0.08), 0.28); pctx.lineWidth = 4; pctx.lineCap = 'round';
      pctx.beginPath(); pctx.moveTo(dx, dy + 3); pctx.quadraticCurveTo(dx + len * 0.5, dy - 12, dx + len, dy + 3); pctx.stroke();
      pctx.strokeStyle = alpha(shade(pal.wall, 0.12), 0.34); pctx.lineWidth = 2.6;
      pctx.beginPath(); pctx.moveTo(dx, dy); pctx.quadraticCurveTo(dx + len * 0.5, dy - 15, dx + len, dy); pctx.stroke();
    }
  } else {
    // graveyard cracked cemetery flagstone patches & mossy plot dividers
    for (let i = 0; i < 48; i++) {
      const fx = rand() * worldW, fy = rand() * worldH;
      rrect(pctx, fx, fy, 28 + rand() * 26, 16 + rand() * 14, 3,
        alpha('#525852', 0.32), alpha('#161b18', 0.38), 1.6);
      if (rand() < 0.4) ell(pctx, fx + 8, fy + 6, 10, 5, alpha('#3a4a3a', 0.35));
    }
  }
  for (let i = 0; i < 3000; i++) {
    const x = rand() * worldW, y = rand() * worldH;
    const s = 2 + (rand() < 0.25 ? 2 : 1);
    pctx.fillStyle = alpha(rand() < 0.55 ? shade(pal.wallDark, -0.04) : shade(pal.wall, 0.08), 0.4);
    pctx.fillRect(x, y, s, s);
  }
  pctx.globalCompositeOperation = 'destination-out';
  pctx.lineJoin = 'round'; pctx.lineCap = 'round';
  for (const route of routes) strokeRoute(pctx, route, '#000', PATH_W);
  pctx.globalCompositeOperation = 'source-over';

  // -- LAYER 2 & 3: cast shadow & 2.5D vertical striated cliff faces
  const cliffShadow = tintMask(platCanvas, '#0e0a06');
  ctx.save(); ctx.globalAlpha = 0.44; ctx.drawImage(cliffShadow, 0, 38); ctx.restore();
  ctx.drawImage(tintMask(platCanvas, OUTLINE), 0, 30);
  ctx.drawImage(tintMask(platCanvas, shade(pal.wallDark, -0.09)), 0, 25);
  ctx.drawImage(tintMask(platCanvas, shade(pal.wallDark, 0.05)), 0, 18);
  ctx.drawImage(tintMask(platCanvas, shade(pal.pathEdge, 0.06)), 0, 10);
  ctx.drawImage(tintMask(platCanvas, OUTLINE), 0, 4);

  // -- LAYER 4: raised plateau surface
  ctx.drawImage(platCanvas, 0, 0);

  // -- LAYER 5: themed cliff rim striations, hanging vines, icicles, magma cracks & boulders
  for (const route of routes) {
    sampleRoute(route, 46, (x, y, ang) => {
      if (Math.cos(ang) > 0.25 || Math.cos(ang) < -0.25) {
        const px = x + Math.sin(ang) * (PATH_W / 2 + 2);
        const py = y - Math.cos(ang) * (PATH_W / 2 + 2);
        if (distToRoutes(routes, px, py) >= PATH_W / 2 - 2) {
          line(ctx, px, py + 4, px, py + 26, alpha(OUTLINE, 0.55), 2.2);
          if (biome === 'jungle' && rand() < 0.55) {
            line(ctx, px + 6, py + 2, px + 4, py + 22 + rand() * 10, '#3e6e34', 3.2);
            circ(ctx, px + 4, py + 24, 3, '#528640');
          } else if (biome === 'tundra' && rand() < 0.55) {
            poly(ctx, [[px - 4, py + 2], [px + 1, py + 19 + rand() * 8], [px + 6, py + 2]], ICE_LIGHT, OUTLINE, 1);
          } else if (biome === 'volcano' && rand() < 0.42) {
            line(ctx, px + 3, py + 5, px + 1, py + 25, LAVA_MID, 2.4);
          } else if (biome === 'undersea' && rand() < 0.4) {
            circ(ctx, px + 4, py + 12, 3.2, '#b0bebc', OUTLINE, 0.9);
          } else if (biome === 'desert' && rand() < 0.5) {
            line(ctx, px - 10, py + 14, px + 10, py + 14, '#705838', 1.8);
          }
        }
      }
      for (const side of [-1, 1]) {
        if (rand() < 0.42) continue;
        const bx = x - Math.sin(ang) * side * (PATH_W / 2 + 12) + (rand() - 0.5) * 4;
        const by = y + Math.cos(ang) * side * (PATH_W / 2 + 12) + (rand() - 0.5) * 4;
        if (distToRoutes(routes, bx, by) < PATH_W / 2 + 5) continue;
        const rimCol = biome === 'undersea' ? (rand() < 0.35 ? '#8e6256' : shade(pal.wallDark, 0.04))
          : biome === 'tundra' ? '#8ea8ba'
            : biome === 'volcano' ? '#2c2426'
              : shade(pal.wallDark, 0.02);
        ell(ctx, bx, by, 7 + rand() * 5.5, 4.5 + rand() * 3, rimCol, OUTLINE, 1.8, ang + (rand() - 0.5) * 0.4);
      }
    });
  }

  // -- LAYER 6: biome-trimmed 2.5D extruded bastion turret pads
  const th = biomeTheme(biome);
  for (const isl of islands) {
    const [ix, iy, ir] = Array.isArray(isl) ? isl : [isl.x, isl.y, isl.r || 56];
    if (ix == null) continue;
    const r = ir || 56;
    hexPath(ctx, ix, iy + 22, r + 4);
    ctx.fillStyle = 'rgba(14,10,6,0.46)'; ctx.fill();
    hexPath(ctx, ix, iy + 14, r);
    ctx.fillStyle = shade(pal.wallDark, -0.09); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3.5; ctx.lineJoin = 'round'; ctx.stroke();
    hexPath(ctx, ix, iy + 7, r);
    ctx.fillStyle = shade(pal.wallDark, 0.04); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.stroke();
    hexPath(ctx, ix, iy, r);
    ctx.fillStyle = shade(pal.wall, 0.14); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3.2; ctx.lineJoin = 'round'; ctx.stroke();
    hexPath(ctx, ix, iy, r * 0.84);
    ctx.strokeStyle = alpha(pal.accent, 0.72); ctx.lineWidth = 2.4; ctx.stroke();
    // radial masonry seams on deck
    ctx.strokeStyle = alpha(OUTLINE, 0.25); ctx.lineWidth = 1.6;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(ix + Math.cos(a) * 26, iy + Math.sin(a) * 26); ctx.lineTo(ix + Math.cos(a) * r * 0.84, iy + Math.sin(a) * r * 0.84); ctx.stroke();
    }
    // biome corner trims & inlays
    if (biome === 'tundra') {
      ell(ctx, ix - r * 0.44, iy - r * 0.48, 13, 5.5, alpha(ICE_WHITE, 0.72));
      ell(ctx, ix + r * 0.36, iy + r * 0.48, 9, 4, alpha(ICE_LIGHT, 0.6));
    } else if (biome === 'volcano') {
      for (let i = 0; i < 6; i += 2) {
        const a = (i / 6) * Math.PI * 2;
        circ(ctx, ix + Math.cos(a) * r * 0.72, iy + Math.sin(a) * r * 0.72, 3.6, LAVA_HOT, OUTLINE, 1.1);
      }
    } else if (biome === 'undersea') {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        circ(ctx, ix + Math.cos(a) * r * 0.76, iy + Math.sin(a) * r * 0.76, 2.8, BRASS_LIGHT, OUTLINE, 1);
      }
      circ(ctx, ix - r * 0.56, iy + r * 0.34, 3.2, '#b0bebc', OUTLINE, 0.9);
    } else if (biome === 'jungle') {
      ell(ctx, ix + r * 0.38, iy + r * 0.44, 11, 5, alpha('#4a6e38', 0.78));
      ell(ctx, ix - r * 0.42, iy - r * 0.38, 8, 3.8, alpha('#3e6030', 0.72));
      circ(ctx, ix, iy - r * 0.72, 3.2, EMERALD_LIGHT, OUTLINE, 1);
    } else if (biome === 'desert') {
      hexPath(ctx, ix, iy, r * 0.68);
      ctx.strokeStyle = alpha(th.checkerA, 0.62); ctx.lineWidth = 2.2; ctx.stroke();
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2;
        circ(ctx, ix + Math.cos(a) * r * 0.68, iy + Math.sin(a) * r * 0.68, 2.8, BRASS_LIGHT, OUTLINE, 0.9);
      }
    } else {
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        circ(ctx, ix + Math.cos(a) * r * 0.78, iy + Math.sin(a) * r * 0.78, 2.2, '#9a8048', OUTLINE, 0.9);
      }
    }
    const padR = Math.min(28, r * 0.48);
    circ(ctx, ix, iy, padR, '#3d362d', OUTLINE, 2.5);
    circ(ctx, ix, iy, padR * 0.72, '#4d4438', alpha(pal.accent, 0.88), 2);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      line(ctx, ix + Math.cos(a) * (padR - 5), iy + Math.sin(a) * (padR - 5),
        ix + Math.cos(a) * (padR + 4), iy + Math.sin(a) * (padR + 4), pal.accent, 2.6);
    }
    circ(ctx, ix, iy, 4.2, pal.accent, OUTLINE, 1.3);
  }

  // -- LAYER 7: dense biome-specific diorama landmarks & framing props strictly clear of routes, islands, and zones
  const zones = mechanicZones(m);
  const clearOf = (x, y, margin) => {
    if (x < 40 || y < 40 || x > worldW - 40 || y > worldH - 40) return false;
    if (routes.length && distToRoutes(routes, x, y) < PATH_W / 2 + margin) return false;
    for (const isl of islands) {
      const [ix, iy, ir] = Array.isArray(isl) ? isl : [isl.x, isl.y, isl.r || 56];
      if (Math.hypot(x - ix, y - iy) < (ir || 56) + margin * 0.85) return false;
    }
    for (const z of zones) {
      if (Math.hypot(x - z.x, y - z.y) < Math.min(z.r || 90, 120) + margin * 0.5) return false;
    }
    return true;
  };
  const placed = [];
  const tryPlace = (count, margin, minGap, draw) => {
    let done = 0, guard = count * 90;
    while (done < count && guard-- > 0) {
      const x = 44 + rand() * (worldW - 88);
      const y = 44 + rand() * (worldH - 88);
      if (!clearOf(x, y, margin)) continue;
      if (placed.some(([px, py]) => Math.hypot(x - px, y - py) < minGap)) continue;
      placed.push([x, y]);
      draw(x, y);
      done++;
    }
  };

  if (biome === 'undersea') {
    tryPlace(3, 52, 340, (x, y) => drawSunkenShipwreck(ctx, x, y, 0.95 + rand() * 0.25, rand));
    tryPlace(8, 36, 175, (x, y) => drawHullRibs(ctx, x, y, 0.95 + rand() * 0.4, rand));
    tryPlace(10, 32, 130, (x, y) => drawCoralShelf(ctx, x, y, 0.95 + rand() * 0.4, rand));
    tryPlace(22, 24, 92, (x, y) => drawCoralFan(ctx, x, y, 0.95 + rand() * 0.65, rand));
    tryPlace(14, 22, 100, (x, y) => drawGiantClam(ctx, x, y, 0.9 + rand() * 0.4));
    tryPlace(14, 18, 86, (x, y) => drawSeaAnemone(ctx, x, y, 0.9 + rand() * 0.45, rand));
    for (let i = 0; i < 190; i++) {
      const x = 24 + rand() * (worldW - 48), y = 24 + rand() * (worldH - 48);
      if (routes.length && distToRoutes(routes, x, y) < PATH_W / 2 + 12) continue;
      drawKelpFrond(ctx, x, y, 0.8 + rand() * 0.75, rand);
    }
  } else if (biome === 'volcano') {
    tryPlace(4, 48, 310, (x, y) => drawVolcanicCrater(ctx, x, y, 0.95 + rand() * 0.28, rand));
    tryPlace(5, 36, 250, (x, y) => drawForgeChimney(ctx, x, y, 0.9 + rand() * 0.28, rand));
    tryPlace(14, 32, 145, (x, y) => drawMagmaPool(ctx, x, y, 0.95 + rand() * 0.55, rand));
    tryPlace(28, 24, 90, (x, y) => drawObsidianSpire(ctx, x, y, 0.9 + rand() * 0.6, rand));
    tryPlace(12, 22, 110, (x, y) => drawCharredRibs(ctx, x, y, 0.9 + rand() * 0.45, rand));
  } else if (biome === 'tundra') {
    tryPlace(4, 48, 320, (x, y) => drawFrozenPond(ctx, x, y, 0.95 + rand() * 0.3, rand));
    tryPlace(4, 44, 300, (x, y) => drawGlacierArch(ctx, x, y, 0.9 + rand() * 0.25));
    tryPlace(28, 26, 94, (x, y) => drawSnowPine(ctx, x, y, 0.95 + rand() * 0.55, rand));
    tryPlace(22, 22, 88, (x, y) => drawIceCluster(ctx, x, y, 0.9 + rand() * 0.6, rand));
    tryPlace(10, 24, 155, (x, y) => drawRuneStone(ctx, x, y, 0.95 + rand() * 0.35));
    tryPlace(18, 20, 100, (x, y) => drawSnowDrift(ctx, x, y, 0.9 + rand() * 0.5, rand));
  } else if (biome === 'jungle') {
    tryPlace(3, 54, 340, (x, y) => drawSteppedZiggurat(ctx, x, y, 0.88 + rand() * 0.24));
    tryPlace(6, 40, 225, (x, y) => drawZigguratBlock(ctx, x, y, 0.95 + rand() * 0.35));
    tryPlace(6, 30, 190, (x, y) => drawRuinedIdol(ctx, x, y, 0.92 + rand() * 0.25));
    tryPlace(26, 26, 94, (x, y) => drawPalmTree(ctx, x, y, 0.95 + rand() * 0.5, rand));
    tryPlace(12, 22, 125, (x, y) => drawJungleTotem(ctx, x, y, 0.95 + rand() * 0.35));
    tryPlace(20, 20, 82, (x, y) => drawMonsteraPatch(ctx, x, y, 0.85 + rand() * 0.45, rand));
    for (let i = 0; i < 200; i++) {
      const x = 24 + rand() * (worldW - 48), y = 24 + rand() * (worldH - 48);
      if (routes.length && distToRoutes(routes, x, y) < PATH_W / 2 + 12) continue;
      drawGrassTuft(ctx, x, y, 0.85 + rand() * 0.8, rand, pal);
    }
  } else if (biome === 'desert') {
    tryPlace(3, 52, 340, (x, y) => drawOasisPool(ctx, x, y, 0.92 + rand() * 0.24, rand));
    tryPlace(4, 46, 300, (x, y) => drawSandstoneTemple(ctx, x, y, 0.9 + rand() * 0.22));
    tryPlace(8, 36, 210, (x, y) => drawRuinedArch(ctx, x, y, 0.95 + rand() * 0.35));
    tryPlace(16, 26, 120, (x, y) => drawObelisk(ctx, x, y, 0.95 + rand() * 0.45));
    tryPlace(16, 22, 110, (x, y) => drawDesertPalm(ctx, x, y, 0.9 + rand() * 0.5, rand));
    tryPlace(14, 18, 92, (x, y) => drawBuriedPots(ctx, x, y, 0.95 + rand() * 0.35, rand));
    tryPlace(12, 20, 105, (x, y) => drawBones(ctx, x, y, 1.05 + rand() * 0.5, rand, '#e8dcc0'));
  } else {
    tryPlace(3, 52, 340, (x, y) => drawMausoleum(ctx, x, y, 0.95 + rand() * 0.2, pal));
    tryPlace(5, 44, 290, (x, y) => drawCrypt(ctx, x, y, 1.0 + rand() * 0.3, rand, pal));
    tryPlace(10, 22, 165, (x, y) => drawLanternPost(ctx, x, y, 0.95 + rand() * 0.2));
    tryPlace(12, 26, 130, (x, y) => drawGraveCluster(ctx, x, y, 0.95 + rand() * 0.25, rand, pal));
    tryPlace(24, 26, 100, (x, y) => drawDeadTree(ctx, x, y, 0.95 + rand() * 0.65, rand));
    tryPlace(28, 22, 68, (x, y) => drawTombstone(ctx, x, y, 0.85 + rand() * 0.65, rand, pal));
    tryPlace(10, 26, 160, (x, y) => drawFence(ctx, x, y, 0.95 + rand() * 0.45, rand));
    tryPlace(14, 18, 92, (x, y) => drawBones(ctx, x, y, 1.1 + rand() * 0.65, rand));
    for (let i = 0; i < 230; i++) {
      const x = 24 + rand() * (worldW - 48), y = 24 + rand() * (worldH - 48);
      if (routes.length && distToRoutes(routes, x, y) < PATH_W / 2 + 12) continue;
      drawGrassTuft(ctx, x, y, 0.75 + rand() * 0.8, rand, pal);
    }
  }

  // -- static mechanic visuals
  for (const z of zones) drawMechanic(ctx, z, routes, pal, rand);

  // -- unique exits & spawner mouths
  const exits = [];
  for (const route of routes) {
    const [ex, ey] = route[route.length - 1];
    const prev = route[route.length - 2];
    const eAng = Math.atan2(ey - prev[1], ex - prev[0]);
    if (!exits.some((e) => Math.hypot(e.x - ex, e.y - ey) < 24)) exits.push({ x: ex, y: ey, ang: eAng });
  }
  for (const e of exits) drawExitGlow(ctx, e.x, e.y, e.ang, worldW, worldH, biome);
  for (const route of routes) {
    const [sx, sy] = route[0];
    const sAng = Math.atan2(route[1][1] - sy, route[1][0] - sx);
    drawCave(ctx, sx, sy, sAng, biome);
  }
  for (const e of exits) drawExit(ctx, e.x, e.y, e.ang, pal, worldW, worldH, biome);

  ctx.strokeStyle = alpha(shade(pal.wallDark, -0.2), 0.9);
  ctx.lineWidth = 6;
  ctx.strokeRect(3, 3, worldW - 6, worldH - 6);

  addCanvas(scene, mapKey, c, true);

  // -- minimap (portrait 108x172, landscape 192x108)
  const miniW = portrait ? 108 : 192;
  const miniH = portrait ? 172 : 108;
  const mc = mkCanvas(miniW, miniH);
  const mctx = mc.getContext('2d');
  const S = miniW / worldW;
  mctx.fillStyle = pal.wall;
  mctx.fillRect(0, 0, miniW, miniH);
  for (const route of routes) {
    const scaled = route.map(([x, y]) => [x * S, y * S]);
    strokeRoute(mctx, scaled, pal.pathEdge, PATH_W * S + 3);
    strokeRoute(mctx, scaled, pal.path, PATH_W * S);
    strokeRoute(mctx, scaled, alpha(pal.pathLight, 0.6), PATH_W * S * 0.5);
  }
  for (const isl of islands) {
    const [ix, iy, ir] = Array.isArray(isl) ? isl : [isl.x, isl.y, isl.r || 70];
    if (ix == null) continue;
    hexPath(mctx, ix * S, iy * S, Math.max(4, (ir || 70) * S));
    mctx.fillStyle = shade(pal.wall, 0.1); mctx.fill();
    mctx.strokeStyle = shade(pal.wallDark, -0.14); mctx.lineWidth = 1.4; mctx.stroke();
  }
  for (const z of zones) circ(mctx, z.x * S, z.y * S, 3.4, pal.accent, OUTLINE, 1);
  const clampM = (v, max) => Math.max(5, Math.min(max - 5, v));
  for (const route of routes) {
    circ(mctx, clampM(route[0][0] * S, miniW), clampM(route[0][1] * S, miniH), 4.4, '#140f0a', '#f2ebd6', 1.2);
    const e = route[route.length - 1];
    rrect(mctx, clampM(e[0] * S, miniW) - 3.4, clampM(e[1] * S, miniH) - 3.4, 6.8, 6.8, 1.4, th.checkerA, '#f2ebd6', 1.2);
  }
  mctx.strokeStyle = alpha(shade(pal.wallDark, -0.2), 0.9);
  mctx.lineWidth = 2;
  mctx.strokeRect(1, 1, miniW - 2, miniH - 2);
  addCanvas(scene, miniKey, mc, true);
}
