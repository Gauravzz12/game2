// Graveyard Defense — procedural canvas art.
// Flat muted earthy palette, dark outlines, baked drop shadows.
// NO gradients, NO neon. All textures are generated once and cached by Phaser.
//
//   createTextures(scene, data)  data = { WEAPONS, ENEMIES, ABILITIES } (all optional)
//   drawMapTexture(scene, map, opts)  creates `map_<id>` (1920x1080) + `minimap_<id>` (192x108),
//                                     or with `{ portrait: true }`: `map_<id>_p` (1080x1720) + `minimap_<id>_p` (108x172)
//
// Enemy sheets: `enemy_<id>`, 4 walk frames of 36x44 (frame names 0..3).
// Turrets:      `turret_<id>`, 56x56, pointing RIGHT (engine rotates).
// Effects:      proj_*, corpse, explosion, zap, flame, frostNova, beam, spawnRing, ghostRing, coin,
//               muzzle, airstrike_glider, puff_white, vortex_ring, muzzle_cone, torch_pool.

import { WORLD_L, WORLD_P, orientMap } from '../data/gameData.js';

const OUTLINE = '#140f0a';
const BONE = '#f2ebd6';
const BONE_SHADE = '#c9bb98';
const WOOD = '#7a5636';
const WOOD_DARK = '#54391f';
const WOOD_LIGHT = '#9a744a';
const STONE = '#8b8d82';
const STONE_DARK = '#5f6259';
const IRON = '#454a4e';
const IRON_LIGHT = '#767e84';
const BRASS = '#b08a3e';
const BRASS_LIGHT = '#d3ab5c';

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

/** A bone limb: dark outline pass, then bone pass, with a knob at the end. */
function limb(ctx, x1, y1, x2, y2, w) {
  line(ctx, x1, y1, x2, y2, OUTLINE, (w || 3) + 2.4);
  line(ctx, x1, y1, x2, y2, BONE, w || 3);
  circ(ctx, x2, y2, (w || 3) * 0.72, BONE, OUTLINE, 1.4);
}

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
  ell(ctx, x, y, rx, ry, `rgba(24,17,10,${a == null ? 0.3 : a})`);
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

// ------------------------------------------------------------------ enemies

const ENEMY_STYLE = {
  normal: { tunic: '#2f2820', accent: '#99482c', eye: '#e6ae4c', bodyW: 9.4 },
  runner: { tunic: '#3e2d1e', accent: '#a83c28', eye: '#edb64c', bodyW: 8.4, lean: 2 },
  armored: { tunic: '#2d3337', accent: '#949ca3', eye: '#e6ae4c', bodyW: 10.2 },
  brute: { tunic: '#291e17', accent: '#824c28', eye: '#d95830', bodyW: 12.2, big: 1 },
  shield: { tunic: '#332b21', accent: '#755a3a', eye: '#e6ae4c', bodyW: 9.4 },
  bomber: { tunic: '#333620', accent: '#ad3e28', eye: '#eb903c', bodyW: 9.4 },
  necro: { tunic: '#31263c', accent: '#8570a4', eye: '#c4b2e4', bodyW: 9.4 },
  ghost: { tunic: '#b7c7c2', accent: '#728d85', eye: '#22302d', bodyW: 9.4 },
  boss: { tunic: '#341c20', accent: '#cfa640', eye: '#e85a38', bodyW: 12.4, big: 1 },
};

function behaviorOf(enemy) {
  const b = String((enemy && enemy.behavior) || '').toLowerCase();
  if (ENEMY_STYLE[b]) return b;
  const id = String((enemy && enemy.id) || '').toLowerCase();
  if (/boss|king|lord|giant|champion/.test(id)) return 'boss';
  if (/ghost|wraith|spirit|spect|phantom|shade/.test(id)) return 'ghost';
  if (/necro|mage|priest|cult|lich|warlock/.test(id)) return 'necro';
  if (/bomb|barrel|keg|powder|explod/.test(id)) return 'bomber';
  if (/shield|guard|tower|warden/.test(id)) return 'shield';
  if (/brute|ogre|hulk|heavy|golem/.test(id)) return 'brute';
  if (/armor|knight|plate|iron|steel/.test(id)) return 'armored';
  if (/run|fast|scout|swift|sprinter|hound/.test(id)) return 'runner';
  return 'normal';
}

function drawSkull(ctx, cx, cy, r, style, behavior) {
  // jaw
  rrect(ctx, cx - r * 0.62, cy + r * 0.42, r * 1.24, r * 0.72, r * 0.3,
    behavior === 'ghost' ? '#d7e0da' : BONE_SHADE, OUTLINE, 1.8);
  // cranium
  ell(ctx, cx, cy, r, r * 1.06, behavior === 'ghost' ? '#e2eae4' : BONE, OUTLINE, 2);
  // cheek shading
  ell(ctx, cx + r * 0.52, cy + r * 0.34, r * 0.34, r * 0.44, alpha(BONE_SHADE, 0.55));
  // eye sockets + ember pupils
  const ey = cy + r * 0.08, ex = r * 0.42;
  ell(ctx, cx - ex, ey, r * 0.27, r * 0.34, '#17110b');
  ell(ctx, cx + ex, ey, r * 0.27, r * 0.34, '#17110b');
  circ(ctx, cx - ex, ey + 0.5, Math.max(1.1, r * 0.11), style.eye);
  circ(ctx, cx + ex, ey + 0.5, Math.max(1.1, r * 0.11), style.eye);
  // nose hole
  poly(ctx, [[cx, cy + r * 0.34], [cx - r * 0.16, cy + r * 0.62], [cx + r * 0.16, cy + r * 0.62]], '#17110b');
  // teeth
  ctx.strokeStyle = 'rgba(36,27,18,0.75)'; ctx.lineWidth = 1.1;
  for (let i = -1; i <= 1; i++) {
    ctx.beginPath();
    ctx.moveTo(cx + i * r * 0.3, cy + r * 0.78);
    ctx.lineTo(cx + i * r * 0.3, cy + r * 1.06);
    ctx.stroke();
  }
  // crack on some skulls
  if (behavior === 'normal' || behavior === 'bomber' || behavior === 'brute') {
    ctx.strokeStyle = 'rgba(36,27,18,0.6)'; ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx + r * 0.3, cy - r * 0.92);
    ctx.lineTo(cx + r * 0.48, cy - r * 0.55);
    ctx.lineTo(cx + r * 0.34, cy - r * 0.3);
    ctx.stroke();
  }
}

function drawEnemyFrame(ctx, ox, behavior, frame, tint, id) {
  const st = ENEMY_STYLE[behavior] || ENEMY_STYLE.normal;
  const tunic = tint ? col(tint, st.tunic) : st.tunic;
  // walk cycle: 0 = left fwd, 1 = passing (bob up), 2 = right fwd, 3 = passing
  const swing = [-1, 0, 1, 0][frame];
  const bob = [0, -1.4, 0, -1.4][frame];
  const lean = st.lean || 0;
  const cx = ox + 18 + lean * 0.4;
  const big = st.big ? 1.18 : 1;
  const bodyW = st.bodyW * big;
  const headR = (behavior === 'boss' ? 8 : behavior === 'brute' ? 7.6 : 6.8);
  const headY = 10.5 + bob - (st.big ? 1 : 0);
  const shoulderY = headY + headR + 3.5;
  const hipY = shoulderY + 11 * big;
  const footY = 41.5;

  ctx.save();
  if (behavior === 'ghost') ctx.globalAlpha = 0.82;

  shadow(ctx, cx, 41.8, behavior === 'ghost' ? 9 : 12.5 * big, 3.2, behavior === 'ghost' ? 0.16 : 0.32);

  // ---- behind-body pieces: cape, scarf, robe back, staff
  if (behavior === 'boss') {
    poly(ctx, [[cx - bodyW - 1, shoulderY - 2], [cx + bodyW + 1, shoulderY - 2],
      [cx + bodyW + 3.5 + swing * 1.5, 39], [cx - bodyW - 3.5 + swing * 1.5, 39]],
      '#5a2c30', OUTLINE, 1.8);
  }
  if (behavior === 'runner') {
    const wave = [0, 2.2, 0, -2.2][frame];
    poly(ctx, [[cx - 3, shoulderY - 3], [cx - 16, shoulderY - 6 + wave],
      [cx - 15, shoulderY - 1 + wave], [cx - 3, shoulderY + 1]], st.accent, OUTLINE, 1.6);
  }
  if (behavior === 'necro') {
    // staff held to the right, orb on top
    line(ctx, cx + bodyW + 3, 40, cx + bodyW + 5, 8 + bob, OUTLINE, 4.4);
    line(ctx, cx + bodyW + 3, 40, cx + bodyW + 5, 8 + bob, WOOD_DARK, 2.4);
    circ(ctx, cx + bodyW + 5.4, 6.5 + bob, 3.6, '#8d7bb0', OUTLINE, 1.6);
    circ(ctx, cx + bodyW + 4.4, 5.4 + bob, 1.2, '#d9cfee');
  }

  // ---- legs (ghost/necro robe have none)
  if (behavior !== 'ghost' && behavior !== 'necro') {
    const stride = behavior === 'runner' ? 6.5 : 4.6;
    const liftL = swing < 0 ? 2.4 : 0, liftR = swing > 0 ? 2.4 : 0;
    limb(ctx, cx - 3.4 * big, hipY, cx - 3.4 * big + swing * stride, footY - liftL, 3);
    limb(ctx, cx + 3.4 * big, hipY, cx + 3.4 * big - swing * stride, footY - liftR, 3);
    // feet
    ell(ctx, cx - 3.4 * big + swing * stride + 1.4, footY - liftL + 0.6, 3, 1.7, BONE, OUTLINE, 1.3);
    ell(ctx, cx + 3.4 * big - swing * stride + 1.4, footY - liftR + 0.6, 3, 1.7, BONE, OUTLINE, 1.3);
  }

  // ---- back arm
  const armSwing = swing * (behavior === 'runner' ? 5 : 3.6);
  if (behavior !== 'shield' && behavior !== 'bomber') {
    limb(ctx, cx - bodyW + 1, shoulderY + 1.5, cx - bodyW - 2.4 + armSwing, shoulderY + 10.5 * big, st.big ? 3.8 : 2.8);
  }

  // ---- body / tunic / robe
  if (behavior === 'ghost') {
    const wob = [0, 1.6, 0, -1.6][frame];
    ctx.beginPath();
    ctx.moveTo(cx - bodyW, shoulderY - 2);
    ctx.quadraticCurveTo(cx - bodyW - 1.5, hipY + 4, cx - bodyW + 1, 38 + wob);
    ctx.lineTo(cx - bodyW * 0.45, 34.5 - wob);
    ctx.lineTo(cx, 39.5 + wob);
    ctx.lineTo(cx + bodyW * 0.45, 34.5 - wob);
    ctx.lineTo(cx + bodyW - 1, 38 - wob);
    ctx.quadraticCurveTo(cx + bodyW + 1.5, hipY + 4, cx + bodyW, shoulderY - 2);
    ctx.quadraticCurveTo(cx, shoulderY - 6, cx - bodyW, shoulderY - 2);
    ctx.closePath();
    ctx.fillStyle = st.tunic; ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.8; ctx.stroke();
    // hollow ribs showing through
    ctx.strokeStyle = 'rgba(44,58,54,0.55)'; ctx.lineWidth = 1.6;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(cx, shoulderY + 3 + i * 3.4, 5.4 - i * 0.7, 0.25, Math.PI - 0.25);
      ctx.stroke();
    }
  } else if (behavior === 'necro') {
    poly(ctx, [[cx - bodyW + 1, shoulderY - 3], [cx + bodyW - 1, shoulderY - 3],
      [cx + bodyW + 3 + swing * 1.2, 41], [cx - bodyW - 3 + swing * 1.2, 41]], tunic, OUTLINE, 2);
    poly(ctx, [[cx - 3.4, shoulderY - 2], [cx + 3.4, shoulderY - 2], [cx, shoulderY + 7]], shade(tunic, -0.09));
    line(ctx, cx - bodyW - 1, 38.6, cx + bodyW + 1, 38.6, st.accent, 2);
    circ(ctx, cx, shoulderY + 4.5, 2, BRASS, OUTLINE, 1.2);
  } else {
    // tunic trapezoid with torn hem
    const hemY = hipY + 2.5;
    ctx.beginPath();
    ctx.moveTo(cx - bodyW, shoulderY - 2.5);
    ctx.lineTo(cx + bodyW, shoulderY - 2.5);
    ctx.lineTo(cx + bodyW - 1, hemY);
    ctx.lineTo(cx + bodyW * 0.45, hemY - 2.6);
    ctx.lineTo(cx + 1, hemY + 0.6);
    ctx.lineTo(cx - bodyW * 0.45, hemY - 2.6);
    ctx.lineTo(cx - bodyW + 1, hemY);
    ctx.closePath();
    ctx.fillStyle = behavior === 'armored' ? '#565e63' : tunic;
    ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2; ctx.lineJoin = 'round'; ctx.stroke();
    // chest detail
    if (behavior === 'armored') {
      // breastplate: flat steel with centre ridge + rivets
      poly(ctx, [[cx - bodyW + 1.5, shoulderY - 1], [cx + bodyW - 1.5, shoulderY - 1],
        [cx + bodyW - 3, hipY - 1], [cx - bodyW + 3, hipY - 1]], '#7d878e', OUTLINE, 1.6);
      line(ctx, cx, shoulderY, cx, hipY - 1.5, '#4c545a', 1.8);
      line(ctx, cx - bodyW + 2.5, shoulderY + 4.5, cx + bodyW - 2.5, shoulderY + 4.5, '#4c545a', 1.4);
      circ(ctx, cx - bodyW + 3.6, shoulderY + 1.6, 1.1, BRASS_LIGHT);
      circ(ctx, cx + bodyW - 3.6, shoulderY + 1.6, 1.1, BRASS_LIGHT);
    } else {
      // bone ribs over the tunic + belt
      ctx.strokeStyle = BONE; ctx.lineWidth = 2;
      for (let i = 0; i < 2; i++) {
        ctx.beginPath();
        ctx.arc(cx, shoulderY + 2.2 + i * 3.6, 5.6 * big - i * 0.8, 0.3, Math.PI - 0.3);
        ctx.stroke();
      }
      line(ctx, cx, shoulderY - 1, cx, shoulderY + 8.5, BONE_SHADE, 2);
      rrect(ctx, cx - bodyW + 0.5, hipY - 2.6, (bodyW - 0.5) * 2, 3.4, 1.2, WOOD_DARK, OUTLINE, 1.2);
      rrect(ctx, cx - 2.2, hipY - 2.9, 4.4, 4, 1, BRASS, OUTLINE, 1.1);
    }
  }

  // pauldrons for armored / brute / boss
  if (behavior === 'armored' || behavior === 'boss' || behavior === 'brute') {
    const pcol = behavior === 'brute' ? WOOD : '#7d878e';
    circ(ctx, cx - bodyW + 0.5, shoulderY - 1, 4.4 * big, pcol, OUTLINE, 1.8);
    circ(ctx, cx + bodyW - 0.5, shoulderY - 1, 4.4 * big, pcol, OUTLINE, 1.8);
    circ(ctx, cx - bodyW - 0.6, shoulderY - 2.4, 1.3, BRASS_LIGHT);
    circ(ctx, cx + bodyW - 1.6, shoulderY - 2.4, 1.3, BRASS_LIGHT);
  }

  // ---- front arm / held gear
  if (behavior === 'bomber') {
    // powder barrel hugged in front
    const bx = cx + 1, by = shoulderY + 6.2;
    rrect(ctx, bx - 9.5, by - 9.5, 19, 20, 5, '#a87848', OUTLINE, 2);
    line(ctx, bx - 9.5, by - 4, bx + 9.5, by - 4, IRON, 2.8);
    line(ctx, bx - 9.5, by + 5.5, bx + 9.5, by + 5.5, IRON, 2.8);
    line(ctx, bx - 3.2, by - 9.5, bx - 3.2, by + 10.5, WOOD_DARK, 1.5);
    line(ctx, bx + 3.2, by - 9.5, bx + 3.2, by + 10.5, WOOD_DARK, 1.5);
    // red X mark
    line(ctx, bx - 4.6, by - 1.6, bx + 4.6, by + 3.6, '#a83a2a', 2.8);
    line(ctx, bx + 4.6, by - 1.6, bx - 4.6, by + 3.6, '#a83a2a', 2.8);
    // fuse + spark (flickers by frame)
    line(ctx, bx + 5, by - 9.5, bx + 8.5, by - 14, OUTLINE, 1.8);
    const spark = frame % 2 === 0 ? 2.6 : 1.7;
    circ(ctx, bx + 8.9, by - 14.6, spark, '#e8a83e');
    circ(ctx, bx + 8.9, by - 14.6, spark * 0.45, '#f6e3ae');
    limb(ctx, cx - bodyW + 1, shoulderY + 1, bx - 10, by + 1, 2.8);
    limb(ctx, cx + bodyW - 1, shoulderY + 1, bx + 10, by + 1, 2.8);
  } else if (behavior === 'shield') {
    // tower shield covering the front-right of the body
    const sx = cx + 2.5, sy = shoulderY - 1;
    ctx.beginPath();
    ctx.moveTo(sx - 8, sy);
    ctx.lineTo(sx + 8, sy);
    ctx.lineTo(sx + 8, sy + 15);
    ctx.quadraticCurveTo(sx + 8, sy + 21, sx, sy + 23.5);
    ctx.quadraticCurveTo(sx - 8, sy + 21, sx - 8, sy + 15);
    ctx.closePath();
    ctx.fillStyle = '#6e5638'; ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2; ctx.stroke();
    line(ctx, sx - 2.7, sy + 1, sx - 2.7, sy + 19, WOOD_DARK, 1.5);
    line(ctx, sx + 2.7, sy + 1, sx + 2.7, sy + 19, WOOD_DARK, 1.5);
    rrect(ctx, sx - 8, sy, 16, 3.6, 1.4, IRON, OUTLINE, 1.3);
    circ(ctx, sx, sy + 9.5, 3.6, IRON_LIGHT, OUTLINE, 1.6);
    circ(ctx, sx, sy + 9.5, 1.5, BRASS);
    limb(ctx, cx - bodyW + 1, shoulderY + 1.5, cx - bodyW - 2.6 - armSwing, shoulderY + 10.5, 2.8);
  } else if (behavior !== 'necro') {
    limb(ctx, cx + bodyW - 1, shoulderY + 1.5, cx + bodyW + 2.4 - armSwing, shoulderY + 10.5 * big, st.big ? 3.8 : 2.8);
  } else {
    limb(ctx, cx + bodyW - 2, shoulderY + 1.5, cx + bodyW + 3.4, shoulderY + 8, 2.8);
    limb(ctx, cx - bodyW + 1, shoulderY + 1.5, cx - bodyW - 2.2 + armSwing, shoulderY + 10, 2.8);
  }

  // ---- head + headgear
  if (behavior === 'necro') {
    // hood behind skull
    poly(ctx, [[cx, headY - headR - 4.5], [cx + headR + 3, headY + headR + 2],
      [cx - headR - 3, headY + headR + 2]], shade(tunic, -0.06), OUTLINE, 1.8);
  }
  if (behavior === 'brute' || behavior === 'boss') {
    // horns
    const hc = behavior === 'boss' ? '#d8c9a0' : BONE_SHADE;
    poly(ctx, [[cx - headR + 2, headY - 4.5], [cx - headR - 7.5, headY - 7.5], [cx - headR - 6, headY - 1.5], [cx - headR + 2.5, headY - 0.5]], hc, OUTLINE, 1.6);
    poly(ctx, [[cx + headR - 2, headY - 4.5], [cx + headR + 7.5, headY - 7.5], [cx + headR + 6, headY - 1.5], [cx + headR - 2.5, headY - 0.5]], hc, OUTLINE, 1.6);
  }
  drawSkull(ctx, cx, headY, headR, st, behavior);
  if (id && /wolf|hound/.test(id)) {
    // wolf ears + snout so the direwolf is not just a runner recolor
    poly(ctx, [[cx - headR + 0.5, headY - headR + 2.5], [cx - headR - 1.6, headY - headR - 4.6], [cx - headR + 4.6, headY - headR + 0.4]], BONE_SHADE, OUTLINE, 1.5);
    poly(ctx, [[cx + headR - 0.5, headY - headR + 2.5], [cx + headR + 1.6, headY - headR - 4.6], [cx + headR - 4.6, headY - headR + 0.4]], BONE_SHADE, OUTLINE, 1.5);
    ell(ctx, cx, headY + headR * 0.72, headR * 0.52, headR * 0.4, BONE_SHADE, OUTLINE, 1.5);
    circ(ctx, cx, headY + headR * 0.58, 1.7, '#241b12');
    poly(ctx, [[cx - 3.4, headY + headR * 0.92], [cx - 1.8, headY + headR * 1.22], [cx - 0.4, headY + headR * 0.92]], '#f4ecd8', OUTLINE, 0.9);
    poly(ctx, [[cx + 0.4, headY + headR * 0.92], [cx + 1.8, headY + headR * 1.22], [cx + 3.4, headY + headR * 0.92]], '#f4ecd8', OUTLINE, 0.9);
  }

  if (behavior === 'armored') {
    // steel helm dome + nasal guard + crest ridge
    ctx.beginPath();
    ctx.arc(cx, headY - 0.5, headR + 1.1, Math.PI * 1.02, Math.PI * 1.98);
    ctx.quadraticCurveTo(cx, headY - headR - 2.6, cx - headR - 1.1, headY - 0.5);
    ctx.closePath();
    ctx.fillStyle = '#7d878e'; ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.8; ctx.stroke();
    rrect(ctx, cx - 1.3, headY - 1, 2.6, 6.4, 1, '#6a747b', OUTLINE, 1.2);
    line(ctx, cx, headY - headR - 2.2, cx, headY - headR + 1.5, BRASS, 2.4);
    circ(ctx, cx - headR + 0.4, headY - 1.6, 1.1, BRASS_LIGHT);
    circ(ctx, cx + headR - 0.4, headY - 1.6, 1.1, BRASS_LIGHT);
  }
  if (behavior === 'runner') {
    rrect(ctx, cx - headR - 0.6, headY - headR + 1.2, (headR + 0.6) * 2, 3.6, 1.6, st.accent, OUTLINE, 1.4);
    circ(ctx, cx, headY - headR + 3, 1.5, BRASS_LIGHT);
  }
  if (behavior === 'boss') {
    // crown
    const cw = headR + 1.2, cyTop = headY - headR - 7, cyBot = headY - headR + 1.8;
    poly(ctx, [[cx - cw, cyBot], [cx - cw, cyTop + 2.5], [cx - cw * 0.5, cyBot - 2.2],
      [cx, cyTop], [cx + cw * 0.5, cyBot - 2.2], [cx + cw, cyTop + 2.5], [cx + cw, cyBot]],
      '#c9a13e', OUTLINE, 1.8);
    circ(ctx, cx, cyBot - 1.8, 1.9, '#a03d2a', OUTLINE, 1);
    circ(ctx, cx - cw * 0.55, cyBot - 1.6, 1.2, '#5b7d6a');
    circ(ctx, cx + cw * 0.55, cyBot - 1.6, 1.2, '#5b7d6a');
  }
  if (behavior === 'bomber') {
    // singed cap
    ctx.beginPath();
    ctx.arc(cx, headY - 1, headR + 0.7, Math.PI * 1.05, Math.PI * 1.95);
    ctx.closePath();
    ctx.fillStyle = '#4c4436'; ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.6; ctx.stroke();
  }
  ctx.restore();
}

function enemySheet(behavior, tint, id) {
  const c = mkCanvas(36 * 4, 44);
  const ctx = c.getContext('2d');
  for (let f = 0; f < 4; f++) drawEnemyFrame(ctx, f * 36, behavior, f, tint, id);
  return c;
}

// ------------------------------------------------------------------ turrets
// 56x56, pointing RIGHT. Flat wood / stone / brass / iron.

function turretBase(ctx, accent) {
  shadow(ctx, 28, 50, 22, 5, 0.3);
  circ(ctx, 28, 29, 23.5, STONE, OUTLINE, 2.2);
  circ(ctx, 28, 29, 19.5, shade(STONE, 0.05), STONE_DARK, 1.6);
  // plank seams on the wooden deck
  ctx.save();
  ctx.beginPath(); ctx.arc(28, 29, 18.5, 0, Math.PI * 2); ctx.clip();
  ctx.fillStyle = WOOD; ctx.fillRect(9, 10, 38, 38);
  ctx.strokeStyle = WOOD_DARK; ctx.lineWidth = 1.6;
  for (let i = -2; i <= 2; i++) {
    ctx.beginPath(); ctx.moveTo(9, 29 + i * 8); ctx.lineTo(47, 29 + i * 8); ctx.stroke();
  }
  ctx.fillStyle = alpha(WOOD_LIGHT, 0.5);
  ctx.fillRect(9, 13, 38, 4); ctx.fillRect(9, 29, 38, 4); ctx.fillRect(9, 45, 38, 4);
  ctx.restore();
  circ(ctx, 28, 29, 18.5, null, OUTLINE, 1.8);
  // rivets around the stone rim
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.39;
    circ(ctx, 28 + Math.cos(a) * 21.4, 29 + Math.sin(a) * 21.4, 1.7, accent || IRON_LIGHT, OUTLINE, 0.9);
  }
}

function drawTurret(ctx, kind, accentHex) {
  const accent = col(accentHex, BRASS);
  turretBase(ctx, accent);
  const cx = 27, cy = 28;

  if (kind === 'stream') {
    // ballista: stock, curved bow limbs, string, loaded bolt
    rrect(ctx, cx - 13, cy - 3.4, 27, 6.8, 2.4, WOOD_DARK, OUTLINE, 1.8);
    ctx.strokeStyle = WOOD_DARK; ctx.lineWidth = 4.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx + 7, cy - 2); ctx.quadraticCurveTo(cx + 15, cy - 12, cx + 21, cy - 17); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 7, cy + 2); ctx.quadraticCurveTo(cx + 15, cy + 12, cx + 21, cy + 17); ctx.stroke();
    ctx.strokeStyle = WOOD_LIGHT; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(cx + 7, cy - 2); ctx.quadraticCurveTo(cx + 15, cy - 12, cx + 21, cy - 17); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx + 7, cy + 2); ctx.quadraticCurveTo(cx + 15, cy + 12, cx + 21, cy + 17); ctx.stroke();
    line(ctx, cx + 21, cy - 17, cx - 4, cy, '#d8cdb2', 1.6);
    line(ctx, cx + 21, cy + 17, cx - 4, cy, '#d8cdb2', 1.6);
    // bolt
    line(ctx, cx - 6, cy, cx + 24, cy, '#e3d7ba', 2.6);
    poly(ctx, [[cx + 24, cy - 3.2], [cx + 29.5, cy], [cx + 24, cy + 3.2]], IRON_LIGHT, OUTLINE, 1.3);
    poly(ctx, [[cx - 6, cy], [cx - 11, cy - 4.6], [cx - 8.6, cy]], '#a03d2a', OUTLINE, 1.1);
    poly(ctx, [[cx - 6, cy], [cx - 11, cy + 4.6], [cx - 8.6, cy]], '#a03d2a', OUTLINE, 1.1);
    circ(ctx, cx - 8, cy, 5.4, IRON, OUTLINE, 1.8);
    circ(ctx, cx - 8, cy, 2.1, accent);
  } else if (kind === 'shell') {
    // cannon: fat iron barrel, brass bands, side wheels
    circ(ctx, cx - 6, cy - 13, 7, WOOD, OUTLINE, 2);
    circ(ctx, cx - 6, cy + 13, 7, WOOD, OUTLINE, 2);
    circ(ctx, cx - 6, cy - 13, 2.6, IRON, OUTLINE, 1.2);
    circ(ctx, cx - 6, cy + 13, 2.6, IRON, OUTLINE, 1.2);
    poly(ctx, [[cx - 14, cy - 7.5], [cx + 20, cy - 5.2], [cx + 20, cy + 5.2], [cx - 14, cy + 7.5]], IRON, OUTLINE, 2);
    poly(ctx, [[cx - 14, cy - 7.5], [cx + 20, cy - 5.2], [cx + 20, cy - 1.6], [cx - 14, cy - 3.4]], IRON_LIGHT);
    rrect(ctx, cx + 14.5, cy - 6.6, 6.5, 13.2, 2, '#33383c', OUTLINE, 1.8);
    ell(ctx, cx + 21.2, cy, 2.4, 4.6, '#14161a', OUTLINE, 1.4);
    rrect(ctx, cx - 2, cy - 7, 4.4, 14, 1.6, BRASS, OUTLINE, 1.4);
    rrect(ctx, cx - 12.5, cy - 8.2, 4.4, 16.4, 1.6, BRASS, OUTLINE, 1.4);
    circ(ctx, cx - 15.5, cy, 5.6, '#33383c', OUTLINE, 1.8);
    circ(ctx, cx - 15.5, cy, 1.9, accent);
  } else if (kind === 'zap') {
    // tesla: copper coil stack + orb, side prongs
    poly(ctx, [[cx - 12, cy + 12], [cx + 2, cy + 12], [cx - 1, cy - 6], [cx - 9, cy - 6]], WOOD_DARK, OUTLINE, 1.8);
    for (let i = 0; i < 4; i++) {
      ell(ctx, cx - 5, cy + 8 - i * 4.6, 8.6 - i * 0.7, 3.1, i % 2 ? '#a8683a' : '#c07f42', OUTLINE, 1.5);
    }
    line(ctx, cx - 5, cy - 8, cx + 8, cy - 3, IRON, 3.4);
    circ(ctx, cx + 12, cy - 2, 9, '#d8b25e', OUTLINE, 2);
    circ(ctx, cx + 9.4, cy - 5, 3.2, '#f0dc9e');
    circ(ctx, cx + 12, cy - 2, 3.4, accent, OUTLINE, 1.2);
    // prongs reaching right
    line(ctx, cx + 17, cy - 8, cx + 25, cy - 11, IRON_LIGHT, 3);
    line(ctx, cx + 17, cy + 4, cx + 25, cy + 7, IRON_LIGHT, 3);
    circ(ctx, cx + 25.5, cy - 11.4, 2.2, BRASS_LIGHT, OUTLINE, 1.1);
    circ(ctx, cx + 25.5, cy + 7.4, 2.2, BRASS_LIGHT, OUTLINE, 1.1);
  } else if (kind === 'cone') {
    // flamethrower: riveted fuel tank + wide nozzle
    rrect(ctx, cx - 17, cy - 10.5, 24, 21, 8, '#8c4433', OUTLINE, 2);
    rrect(ctx, cx - 17, cy - 10.5, 24, 7, 3.5, '#a85a42');
    line(ctx, cx - 11, cy - 10, cx - 11, cy + 10, '#5f2d20', 2.4);
    line(ctx, cx - 2, cy - 10.4, cx - 2, cy + 10.4, '#5f2d20', 2.4);
    circ(ctx, cx - 13.5, cy - 5.5, 1.6, BRASS_LIGHT);
    circ(ctx, cx - 13.5, cy + 5.5, 1.6, BRASS_LIGHT);
    // pressure gauge
    circ(ctx, cx - 6.5, cy, 4.6, '#e8dfc4', OUTLINE, 1.6);
    line(ctx, cx - 6.5, cy, cx - 4.2, cy - 2.6, '#a03d2a', 1.6);
    // hose + nozzle cone
    ctx.strokeStyle = '#33302c'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx + 5, cy + 7); ctx.quadraticCurveTo(cx + 13, cy + 12, cx + 15, cy + 3); ctx.stroke();
    poly(ctx, [[cx + 6, cy - 4.4], [cx + 24, cy - 8.6], [cx + 24, cy + 8.6], [cx + 6, cy + 4.4]], IRON, OUTLINE, 2);
    poly(ctx, [[cx + 6, cy - 4.4], [cx + 24, cy - 8.6], [cx + 24, cy - 4], [cx + 6, cy - 1.4]], IRON_LIGHT);
    ell(ctx, cx + 24, cy, 2.6, 8.6, '#1d1a16', OUTLINE, 1.5);
    circ(ctx, cx + 24.6, cy, 2.4, '#e08a3a');
    rrect(ctx, cx + 3, cy - 5.4, 5, 10.8, 1.8, BRASS, OUTLINE, 1.4);
  } else if (kind === 'frost') {
    // frost crystal cluster on a stone plinth, main shard pointing right
    poly(ctx, [[cx - 14, cy + 13], [cx + 10, cy + 13], [cx + 6, cy + 5], [cx - 10, cy + 5]], STONE_DARK, OUTLINE, 1.8);
    const shard = (x, y, len, w, ang, fill) => {
      const dx = Math.cos(ang), dy = Math.sin(ang), px = -dy, py = dx;
      poly(ctx, [[x + px * w, y + py * w], [x + dx * len, y + dy * len], [x - px * w, y - py * w]], fill, OUTLINE, 1.7);
      line(ctx, x, y, x + dx * len * 0.92, y + dy * len * 0.92, '#eef4ee', 1.6);
    };
    shard(cx - 7, cy + 7, 19, 5.6, -2.5, '#7fa5b0');
    shard(cx - 6, cy + 7, 26, 6.8, -1.85, '#93b6bf');
    shard(cx - 4, cy + 7, 29, 7.4, -1.15, '#a9c6cc');
    shard(cx - 2, cy + 6, 31, 7.8, -0.28, '#bcd4d8');
    shard(cx - 1, cy + 9, 20, 5.8, 0.5, '#8db0b8');
    circ(ctx, cx - 3, cy + 5, 5.4, '#c2dadd', OUTLINE, 1.7);
    circ(ctx, cx - 4.6, cy + 3.4, 1.8, '#ffffff');
    // snow cap
    ell(ctx, cx - 6, cy + 11.5, 9, 3, '#e6ede6');
  } else if (kind === 'mortar') {
    // mortar: short fat tube angled up-right, base plate, bomb beside it
    ell(ctx, cx - 4, cy + 11, 15, 6.4, STONE_DARK, OUTLINE, 1.8);
    ctx.save();
    ctx.translate(cx - 4, cy + 6); ctx.rotate(0.62);
    rrect(ctx, -6.4, -26, 12.8, 27, 3, IRON, OUTLINE, 2);
    rrect(ctx, -6.4, -26, 5, 27, 2.4, IRON_LIGHT);
    rrect(ctx, -8, -29.5, 16, 6, 2.4, '#33383c', OUTLINE, 1.8);
    ell(ctx, 0, -29.5, 6.4, 2.8, '#14161a');
    rrect(ctx, -7.4, -13, 14.8, 4.2, 1.6, BRASS, OUTLINE, 1.3);
    ctx.restore();
    circ(ctx, cx - 4, cy + 7, 5.6, '#33383c', OUTLINE, 1.7);
    circ(ctx, cx - 4, cy + 7, 2, accent);
    // spare bomb
    circ(ctx, cx + 14, cy + 10, 6.4, '#3c4145', OUTLINE, 1.8);
    circ(ctx, cx + 11.8, cy + 7.8, 1.9, IRON_LIGHT);
    poly(ctx, [[cx + 18, cy + 5], [cx + 23, cy + 1.5], [cx + 20.4, cy + 8.4]], BRASS, OUTLINE, 1.2);
  } else if (kind === 'beam') {
    // laser: brass housing, cooling fins, ruby lens
    rrect(ctx, cx - 15, cy - 8, 26, 16, 5, '#6e5638', OUTLINE, 2);
    rrect(ctx, cx - 15, cy - 8, 26, 5.6, 2.8, '#8a6f47');
    for (let i = 0; i < 3; i++) {
      rrect(ctx, cx - 12.5 + i * 6.8, cy - 13.5, 3.8, 27, 1.6, i % 2 ? BRASS : '#96702f', OUTLINE, 1.4);
    }
    poly(ctx, [[cx + 10, cy - 7], [cx + 21, cy - 10.5], [cx + 21, cy + 10.5], [cx + 10, cy + 7]], IRON, OUTLINE, 2);
    ell(ctx, cx + 21, cy, 3.4, 10.5, '#4a2c28', OUTLINE, 1.6);
    ell(ctx, cx + 21.6, cy, 2.2, 6.8, '#b04a3a');
    ell(ctx, cx + 22.2, cy - 2, 1, 2.6, '#e8a08a');
    circ(ctx, cx - 9, cy, 3.4, accent, OUTLINE, 1.3);
    line(ctx, cx - 15, cy + 11, cx - 19, cy + 15, WOOD_DARK, 3.4);
    line(ctx, cx + 6, cy + 8, cx + 10, cy + 14, WOOD_DARK, 3.4);
  } else if (kind === 'nova') {
    // nova emitter: stone obelisk in a rune ring, floating core
    circ(ctx, cx, cy, 20, null, alpha(accent, 0.9), 2.6);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      circ(ctx, cx + Math.cos(a) * 20, cy + Math.sin(a) * 20, 2.1, accent, OUTLINE, 0.9);
    }
    poly(ctx, [[cx - 8.5, cy + 13], [cx + 8.5, cy + 13], [cx + 4.6, cy - 9], [cx - 4.6, cy - 9]], STONE, OUTLINE, 2);
    poly(ctx, [[cx - 4.6, cy - 9], [cx + 4.6, cy - 9], [cx, cy - 16.5]], STONE_DARK, OUTLINE, 1.8);
    line(ctx, cx, cy - 8, cx, cy + 12, STONE_DARK, 1.8);
    circ(ctx, cx, cy - 1, 4.8, accent, OUTLINE, 1.6);
    circ(ctx, cx - 1.5, cy - 2.6, 1.6, '#f2e6c4');
    // side shards
    poly(ctx, [[cx - 15, cy + 12], [cx - 10.5, cy + 12], [cx - 13.5, cy - 2]], '#7d8478', OUTLINE, 1.6);
    poly(ctx, [[cx + 10.5, cy + 12], [cx + 15, cy + 12], [cx + 13.5, cy - 2]], '#7d8478', OUTLINE, 1.6);
  } else if (kind === 'sniper') {
    // sniper: long thin barrel, scope, wooden stock, bipod
    poly(ctx, [[cx - 19, cy + 3.5], [cx - 8, cy - 2.6], [cx + 2, cy - 2.6], [cx + 2, cy + 3.5], [cx - 12, cy + 7]], WOOD, OUTLINE, 1.8);
    rrect(ctx, cx - 4, cy - 3.2, 29, 4.4, 2, IRON, OUTLINE, 1.7);
    rrect(ctx, cx - 4, cy - 3.2, 29, 1.8, 0.9, IRON_LIGHT);
    rrect(ctx, cx + 21.5, cy - 4.6, 5.6, 7.2, 1.6, '#33383c', OUTLINE, 1.5);
    line(ctx, cx + 24.3, cy - 4.6, cx + 24.3, cy + 2.6, BRASS, 1.6);
    // scope
    rrect(ctx, cx - 8, cy - 10.5, 15, 5, 2.4, '#33383c', OUTLINE, 1.6);
    ell(ctx, cx + 7.2, cy - 8, 1.8, 2.5, '#7fa5b0', OUTLINE, 1.1);
    line(ctx, cx - 3, cy - 5.5, cx - 3, cy - 3, IRON, 2.4);
    line(ctx, cx + 3, cy - 5.5, cx + 3, cy - 3, IRON, 2.4);
    circ(ctx, cx - 1, cy - 13, 2.2, BRASS, OUTLINE, 1.1);
    // bipod
    line(ctx, cx + 13, cy + 1, cx + 9, cy + 14, IRON, 3);
    line(ctx, cx + 13, cy + 1, cx + 18, cy + 14, IRON, 3);
    circ(ctx, cx - 13, cy + 1, 3, accent, OUTLINE, 1.2);
  } else if (kind === 'acid') {
    // acid vat: green glass tank, pipes, spray nozzle, bubbles
    rrect(ctx, cx - 18, cy - 12, 25, 24, 7, '#5d6e3a', OUTLINE, 2);
    rrect(ctx, cx - 18, cy - 4, 25, 16, 7, '#77894a');
    ell(ctx, cx - 5.5, cy - 4, 12.4, 3.4, '#93a95e');
    circ(ctx, cx - 11, cy + 4, 2.6, alpha('#cfe0a0', 0.8));
    circ(ctx, cx - 3, cy + 8, 1.9, alpha('#cfe0a0', 0.8));
    circ(ctx, cx - 7, cy - 1, 1.5, alpha('#e6f0c0', 0.9));
    line(ctx, cx - 18, cy - 8.5, cx + 7, cy - 8.5, IRON, 3);
    line(ctx, cx - 18, cy + 9.5, cx + 7, cy + 9.5, IRON, 3);
    circ(ctx, cx - 15, cy - 8.5, 1.6, BRASS_LIGHT);
    circ(ctx, cx + 4, cy + 9.5, 1.6, BRASS_LIGHT);
    // chimney pipe + nozzle
    rrect(ctx, cx - 14, cy - 18.5, 6.4, 8, 2, IRON, OUTLINE, 1.6);
    ell(ctx, cx - 10.8, cy - 18.5, 3.2, 1.8, '#22261e');
    ctx.strokeStyle = '#4a4a3c'; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx + 6, cy + 6); ctx.quadraticCurveTo(cx + 14, cy + 9, cx + 15, cy + 1); ctx.stroke();
    poly(ctx, [[cx + 8, cy - 4], [cx + 24, cy - 7], [cx + 24, cy + 7], [cx + 8, cy + 4]], '#6e7a52', OUTLINE, 2);
    ell(ctx, cx + 24, cy, 2.6, 7, '#2e3620', OUTLINE, 1.5);
    circ(ctx, cx + 24.6, cy + 2.4, 1.9, '#a9bd6e');
    circ(ctx, cx + 25.4, cy - 3, 1.4, '#c4d68c');
  } else if (kind === 'shredder') {
    // shredder: twin rotary barrels + saw disc
    circ(ctx, cx - 8, cy, 11.5, IRON, OUTLINE, 2);
    circ(ctx, cx - 8, cy, 7.6, '#565e63', OUTLINE, 1.5);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      circ(ctx, cx - 8 + Math.cos(a) * 5.2, cy + Math.sin(a) * 5.2, 1.7, BRASS_LIGHT, OUTLINE, 0.9);
    }
    circ(ctx, cx - 8, cy, 2.6, accent, OUTLINE, 1.2);
    // three barrels fanning right
    for (const dy of [-7.5, 0, 7.5]) {
      rrect(ctx, cx - 1, cy + dy - 2.7, 27, 5.4, 2.4, IRON, OUTLINE, 1.7);
      rrect(ctx, cx - 1, cy + dy - 2.7, 27, 2, 1, IRON_LIGHT);
      ell(ctx, cx + 26, cy + dy, 2, 2.7, '#14161a', OUTLINE, 1.2);
      rrect(ctx, cx + 17, cy + dy - 3.6, 4, 7.2, 1.4, BRASS, OUTLINE, 1.2);
    }
    // saw teeth peeking behind the housing
    ctx.fillStyle = IRON_LIGHT; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.3;
    ctx.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, a2 = a + Math.PI / 12;
      const r1 = 15.5, r2 = 12.6;
      const x1 = cx - 8 + Math.cos(a) * r1, y1 = cy + Math.sin(a) * r1;
      const x2 = cx - 8 + Math.cos(a2) * r2, y2 = cy + Math.sin(a2) * r2;
      if (i === 0) ctx.moveTo(x1, y1); else ctx.lineTo(x1, y1);
      ctx.lineTo(x2, y2);
    }
    ctx.closePath(); ctx.fill(); ctx.stroke();
    circ(ctx, cx - 8, cy, 11.5, IRON, OUTLINE, 2);
    circ(ctx, cx - 8, cy, 4.6, '#565e63', OUTLINE, 1.4);
    circ(ctx, cx - 8, cy, 2, accent);
  } else if (kind === 'holy') {
    // holy bell in a timber frame, sun disc finial
    line(ctx, cx - 14, cy + 14, cx - 11, cy - 13, WOOD_DARK, 5);
    line(ctx, cx + 12, cy + 14, cx + 9, cy - 13, WOOD_DARK, 5);
    rrect(ctx, cx - 16, cy - 17, 30, 6, 2.4, WOOD, OUTLINE, 1.9);
    line(ctx, cx - 14, cy - 11, cx + 12, cy - 11, WOOD_DARK, 2);
    // sun disc
    circ(ctx, cx - 1, cy - 21.5, 4.6, '#d8b25e', OUTLINE, 1.6);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      line(ctx, cx - 1 + Math.cos(a) * 5.4, cy - 21.5 + Math.sin(a) * 5.4,
        cx - 1 + Math.cos(a) * 7.6, cy - 21.5 + Math.sin(a) * 7.6, '#c9a13e', 2);
    }
    // bell body
    ctx.beginPath();
    ctx.moveTo(cx - 1, cy - 11);
    ctx.quadraticCurveTo(cx - 10, cy - 9, cx - 10.5, cy + 3);
    ctx.quadraticCurveTo(cx - 13, cy + 8, cx - 12.5, cy + 10.5);
    ctx.lineTo(cx + 10.5, cy + 10.5);
    ctx.quadraticCurveTo(cx + 11, cy + 8, cx + 8.5, cy + 3);
    ctx.quadraticCurveTo(cx + 8, cy - 9, cx - 1, cy - 11);
    ctx.closePath();
    ctx.fillStyle = '#c9a13e'; ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2; ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 6, cy - 8.5);
    ctx.quadraticCurveTo(cx - 8.6, cy, cx - 8.8, cy + 8);
    ctx.strokeStyle = '#e8cc7e'; ctx.lineWidth = 3; ctx.stroke();
    line(ctx, cx - 12.5, cy + 10.5, cx + 10.5, cy + 10.5, '#96702f', 3.4);
    circ(ctx, cx - 1, cy + 13.6, 3, '#8a6a2e', OUTLINE, 1.4);
    // rope trailing right
    ctx.strokeStyle = '#c9b98e'; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(cx + 9, cy - 8); ctx.quadraticCurveTo(cx + 17, cy - 2, cx + 19, cy + 8); ctx.stroke();
    circ(ctx, cx + 19, cy + 9.6, 2.4, WOOD, OUTLINE, 1.2);
  } else {
    // unknown kind: sturdy generic crossbow-ish emplacement in accent color
    rrect(ctx, cx - 13, cy - 6, 30, 12, 4, WOOD, OUTLINE, 2);
    poly(ctx, [[cx + 16, cy - 5], [cx + 27, cy], [cx + 16, cy + 5]], accent, OUTLINE, 1.8);
    circ(ctx, cx - 7, cy, 6, IRON, OUTLINE, 1.8);
    circ(ctx, cx - 7, cy, 2.4, accent);
  }
}

const KIND_ALIASES = {
  ballista: 'stream', crossbow: 'stream', bolt: 'stream', arrows: 'stream', archer: 'stream',
  cannon: 'shell', bombard: 'shell', artillery: 'shell',
  tesla: 'zap', lightning: 'zap', coil: 'zap', arc: 'zap', chain: 'zap',
  flamethrower: 'cone', flame: 'cone', fire: 'cone', dragon: 'cone',
  frost: 'frost', ice: 'frost', crystal: 'frost', freeze: 'frost',
  mortar: 'mortar', catapult: 'mortar', trebuchet: 'mortar',
  laser: 'beam', beam: 'beam', prism: 'beam', ray: 'beam',
  nova: 'nova', obelisk: 'nova', pulse: 'nova', shockwave: 'nova',
  sniper: 'sniper', rifle: 'sniper', marksman: 'sniper', railgun: 'sniper',
  acid: 'acid', poison: 'acid', venom: 'acid', toxic: 'acid', sprayer: 'acid',
  shredder: 'shredder', saw: 'shredder', rotary: 'shredder', minigun: 'shredder', gatling: 'shredder',
  holy: 'holy', bell: 'holy', chapel: 'holy', sanctum: 'holy', dawn: 'holy',
};

function kindOf(weapon) {
  const k = String((weapon && weapon.kind) || '').toLowerCase();
  if (['stream', 'shell', 'zap', 'cone', 'frost', 'mortar', 'beam', 'nova', 'sniper', 'acid', 'shredder', 'holy'].includes(k)) return k;
  const id = String((weapon && weapon.id) || '').toLowerCase().replace(/[^a-z]/g, '');
  for (const key of Object.keys(KIND_ALIASES)) if (id.includes(key)) return KIND_ALIASES[key];
  return 'stream';
}

function turretCanvas(kind, accent) {
  const c = mkCanvas(56, 56);
  drawTurret(c.getContext('2d'), kind, accent);
  return c;
}

// ------------------------------------------------------- projectiles & FX

function fxCanvas(w, h, draw) {
  const c = mkCanvas(w, h);
  draw(c.getContext('2d'), w, h);
  return c;
}

const FX_BUILDERS = {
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
  corpse: () => fxCanvas(46, 30, (ctx) => {
    shadow(ctx, 23, 21, 20, 9, 0.36);
    ell(ctx, 22, 19, 13, 6.2, alpha('#4f2e24', 0.48));
    // scattered bones
    const bone = (x, y, ang, len) => {
      const dx = Math.cos(ang) * len / 2, dy = Math.sin(ang) * len / 2;
      line(ctx, x - dx, y - dy, x + dx, y + dy, OUTLINE, 4.6);
      line(ctx, x - dx, y - dy, x + dx, y + dy, BONE, 2.6);
      circ(ctx, x - dx, y - dy, 2.4, BONE, OUTLINE, 1.1);
      circ(ctx, x + dx, y + dy, 2.4, BONE, OUTLINE, 1.1);
    };
    bone(13, 21, 0.5, 15); bone(33, 22, -0.4, 14); bone(23, 25, 0.12, 17);
    // ribcage arcs
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 4.4; ctx.lineCap = 'round';
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(25, 20, 10 - i * 2.6, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); }
    ctx.strokeStyle = BONE; ctx.lineWidth = 2.5;
    for (let i = 0; i < 3; i++) { ctx.beginPath(); ctx.arc(25, 20, 10 - i * 2.6, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke(); }
    // skull on its side
    ell(ctx, 11, 12, 7.4, 6.6, BONE, OUTLINE, 1.9);
    ell(ctx, 8.6, 11.4, 2.3, 2.8, '#17110b');
    ell(ctx, 14.4, 11.4, 2.3, 2.8, '#17110b');
    poly(ctx, [[11.5, 14.4], [9.8, 17.4], [13.2, 17.4]], '#17110b');
    line(ctx, 6.4, 19.4, 15.6, 19.4, BONE_SHADE, 2.6);
  }),
  explosion: () => fxCanvas(104, 104, (ctx) => {
    const cx = 52, cy = 54;
    // smoke puffs behind
    for (const [x, y, r] of [[30, 34, 15], [72, 30, 17], [82, 58, 14], [24, 62, 13], [52, 24, 15]]) {
      circ(ctx, x, y, r, alpha('#6b625a', 0.85));
    }
    // jagged fire star, flat layers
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
    // flying debris
    for (const [x, y, s] of [[14, 26, 4], [90, 22, 5], [94, 78, 4], [12, 82, 5], [52, 8, 4]]) {
      poly(ctx, [[x - s, y + s * 0.6], [x, y - s], [x + s, y + s * 0.4]], '#5a4a3a', OUTLINE, 1.2);
    }
  }),
  zap: () => fxCanvas(300, 26, (ctx) => {
    // horizontal lightning, origin at left-centre, tip at right-centre
    const pts = [[2, 13], [42, 6], [74, 17], [112, 8], [148, 18], [186, 7], [222, 16], [258, 9], [297, 13]];
    const bolt = (color, w) => {
      ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.stroke();
    };
    bolt(alpha('#c98a2e', 0.45), 9);
    bolt('#e8b84a', 4.6);
    bolt('#fdf3d0', 2);
    // branches
    line(ctx, 112, 8, 132, 1.5, '#e8b84a', 2.2);
    line(ctx, 186, 7, 204, 1, '#e8b84a', 2.2);
    line(ctx, 74, 17, 92, 24, '#e8b84a', 2.2);
    line(ctx, 222, 16, 240, 24, '#e8b84a', 2.2);
    circ(ctx, 4, 13, 5, '#f2d98c');
    circ(ctx, 296, 13, 4, '#fdf3d0');
  }),
  flame: () => fxCanvas(128, 68, (ctx) => {
    // cone/teardrop pointing right, origin at left-centre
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
    // tail stabilizers (swept siege-raven feathers)
    poly(ctx, [
      [28, cy - 3], [11, cy - 19], [6, cy - 15], [16, cy],
      [6, cy + 15], [11, cy + 19], [28, cy + 3],
    ], '#d9ccb0', OUTLINE, 2.4);
    line(ctx, 11, cy - 14, 24, cy - 4, '#a83a2a', 2.8);
    line(ctx, 11, cy + 14, 24, cy + 4, '#a83a2a', 2.8);
    // swept bone-ivory main wings
    poly(ctx, [
      [65, cy - 4], [28, 4], [18, 9], [37, cy - 6],
      [37, cy + 6], [18, 63], [28, 68], [65, cy + 4],
    ], BONE, OUTLINE, 2.8);
    // wing feather shading strips & war stripes
    poly(ctx, [[56, cy - 6], [30, 8], [24, 11], [43, cy - 5]], '#dfd3b6');
    poly(ctx, [[56, cy + 6], [30, 64], [24, 61], [43, cy + 5]], '#dfd3b6');
    // crimson & charcoal war-glider wing stripes
    poly(ctx, [[45, 22], [35, 11], [29, 13], [39, 24]], '#a83a2a', OUTLINE, 1.3);
    poly(ctx, [[45, 50], [35, 61], [29, 59], [39, 48]], '#a83a2a', OUTLINE, 1.3);
    poly(ctx, [[32, 10], [26, 6], [21, 9], [27, 13]], '#2e2720');
    poly(ctx, [[32, 62], [26, 66], [21, 63], [27, 59]], '#2e2720');
    // timber spar ribs
    line(ctx, 52, cy - 4, 26, 12, WOOD_DARK, 2);
    line(ctx, 52, cy + 4, 26, 60, WOOD_DARK, 2);
    // narrow fuselage + raven-beak prow pointing right
    poly(ctx, [
      [12, cy], [26, cy - 6], [66, cy - 6.5], [91, cy],
      [66, cy + 6.5], [26, cy + 6],
    ], BONE, OUTLINE, 2.6);
    poly(ctx, [[66, cy - 6.5], [91, cy], [66, cy + 6.5]], '#8c7e65', OUTLINE, 2.2);
    line(ctx, 68, cy, 88, cy, '#f7f2e4', 1.6);
    // cockpit slate visor + brass rivets
    ell(ctx, 53, cy, 7.5, 3.6, '#2b3136', OUTLINE, 1.5);
    ell(ctx, 55, cy - 1, 3, 1.3, '#8ab4b8');
    rrect(ctx, 34, cy - 4.6, 4.5, 9.2, 1.4, BRASS, OUTLINE, 1.2);
    circ(ctx, 22, cy, 2.2, '#a83a2a', OUTLINE, 1);
  }),
  puff_white: () => fxCanvas(72, 72, (ctx) => {
    const lobes = [
      [36, 36, 18], [22, 33, 12.5], [50, 31, 13],
      [29, 21, 11.5], [45, 21, 11.5], [25, 46, 11.5],
      [47, 46, 12], [36, 49, 10.5],
    ];
    // outer comic outline pass
    for (const [x, y, r] of lobes) circ(ctx, x, y, r + 2.8, OUTLINE);
    // base shadow cream layer
    for (const [x, y, r] of lobes) circ(ctx, x, y, r, '#dfd5be');
    // upper-left bright billowing puffs
    for (const [x, y, r] of lobes) circ(ctx, x - 1.6, y - 2.2, r * 0.82, '#f7f2e4');
    circ(ctx, 35, 32, 13, '#f7f2e4');
    // subtle comic contour lines inside the cloud
    ctx.strokeStyle = '#c8bca2'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(28, 37, 8, 0.35, 2.35); ctx.stroke();
    ctx.beginPath(); ctx.arc(44, 38, 7.5, 0.65, 2.6); ctx.stroke();
    ctx.beginPath(); ctx.arc(36, 26, 7, 3.6, 5.5); ctx.stroke();
    // small detached comic pufflets
    for (const [x, y, r] of [[10, 21, 4.4], [62, 22, 4.1], [60, 53, 4.6]]) {
      circ(ctx, x, y, r, '#f7f2e4', OUTLINE, 2.2);
      circ(ctx, x + 0.8, y + 0.9, r * 0.45, '#dfd5be');
    }
  }),
  vortex_ring: () => fxCanvas(148, 148, (ctx) => {
    const cx = 74, cy = 74;
    const arcStroke = (r, a0, a1, color, lw) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, a0, a1);
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.stroke();
    };
    // outer deep slate-teal swirl arcs
    arcStroke(64, 0.15, 1.85, '#5c8c96', 9);
    arcStroke(64, 2.25, 3.85, '#5c8c96', 8);
    arcStroke(64, 4.35, 5.95, '#5c8c96', 9);
    // subtle inner swirl discs for tornado body
    circ(ctx, cx, cy, 52, alpha('#5c8c96', 0.14));
    circ(ctx, cx, cy, 34, alpha('#8ecad4', 0.14));
    // mid turquoise whirlwind bands
    arcStroke(54, 0.65, 2.25, '#8ecad4', 7.5);
    arcStroke(54, 2.75, 4.45, '#8ecad4', 7);
    arcStroke(54, 4.9, 6.45, '#8ecad4', 7.5);
    arcStroke(42, 1.1, 2.85, '#5c8c96', 6);
    arcStroke(42, 3.3, 4.95, '#8ecad4', 6.5);
    arcStroke(42, 5.3, 6.85, '#5c8c96', 5.5);
    // crisp ivory-mist fast inner arcs
    arcStroke(32, 0.2, 1.7, '#d8eef0', 4.6);
    arcStroke(32, 2.3, 3.7, '#d8eef0', 4.4);
    arcStroke(32, 4.2, 5.8, '#d8eef0', 4.6);
    arcStroke(21, 1.0, 2.9, '#8ecad4', 3.8);
    arcStroke(21, 3.9, 5.9, '#d8eef0', 3.4);
    arcStroke(12, 0.4, 2.4, '#d8eef0', 2.8);
    // orbiting flat soul-dust specks
    const motes = [
      [0.3, 68, 3.2, '#d8eef0'], [1.9, 62, 2.8, '#8ecad4'],
      [3.1, 69, 3.4, '#d8eef0'], [4.7, 61, 2.8, '#8ecad4'],
      [5.5, 48, 2.6, '#d8eef0'], [2.5, 48, 2.4, '#d8eef0'],
      [0.9, 37, 2.2, '#d8eef0'], [3.8, 36, 2.2, '#d8eef0'],
    ];
    for (const [a, r, s, c] of motes) {
      circ(ctx, cx + Math.cos(a) * r, cy + Math.sin(a) * r, s, c);
    }
  }),
  muzzle_cone: () => fxCanvas(110, 60, (ctx) => {
    const cy = 30;
    // outer soft cream-amber cone
    poly(ctx, [[4, cy], [90, 4], [108, cy], [90, 56]], 'rgba(248,220,140,0.32)');
    ell(ctx, 50, cy, 46, 23, 'rgba(248,220,140,0.32)');
    // mid bright amber-cream flash
    poly(ctx, [[4, cy], [72, 12], [95, cy], [72, 48]], 'rgba(255,236,178,0.52)');
    ell(ctx, 36, cy, 32, 13.5, 'rgba(255,236,178,0.52)');
    // hot ivory core spike
    poly(ctx, [[5, cy], [42, 21], [68, cy], [42, 39]], '#fff8df');
    ell(ctx, 18, cy, 13, 6.8, '#fff8df');
    // tiny spark flecks downrange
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
];

const FALLBACK_WEAPONS = [
  { id: 'ballista', kind: 'stream' }, { id: 'cannon', kind: 'shell' },
  { id: 'tesla', kind: 'zap' }, { id: 'flamethrower', kind: 'cone' },
  { id: 'frost', kind: 'frost' }, { id: 'mortar', kind: 'mortar' },
  { id: 'laser', kind: 'beam' }, { id: 'nova', kind: 'nova' },
  { id: 'sniper', kind: 'sniper' }, { id: 'acid', kind: 'acid' },
  { id: 'shredder', kind: 'shredder' }, { id: 'holy', kind: 'holy' },
  { id: 'holy_bell', kind: 'holy' }, { id: 'holyBell', kind: 'holy' },
  { id: 'bell', kind: 'holy' }, { id: 'stream', kind: 'stream' },
  { id: 'shell', kind: 'shell' }, { id: 'zap', kind: 'zap' },
  { id: 'cone', kind: 'cone' }, { id: 'beam', kind: 'beam' },
  { id: 'flamer', kind: 'cone' }, { id: 'rail', kind: 'sniper' },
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
    // data enemies may carry their own tint; fallback ids keep the style tunic
    const isData = data && data.ENEMIES && data.ENEMIES.includes(e);
    const tint = (isData && (e.color || e.tint)) ||
      (/golden/.test(e.id) ? '#b8912e' : null);
    addSheet(scene, key, enemySheet(behaviorOf(e), tint, e.id), 36, 44);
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

const PATH_W = 136; // carved canyon trench width in world px

const DEFAULT_PALETTE = {
  wall: '#93a89b', wallDark: '#7d9484', path: '#c2a06b', pathEdge: '#6b4a2f',
  pathLight: '#d3b47e', accent: '#a03d2a', decor: '#5d6b60',
};

function distToSeg(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy || 1;
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  const qx = ax + dx * t, qy = ay + dy * t;
  return Math.hypot(px - qx, py - qy);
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

/** Tangent angle of the route nearest to (x,y). */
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

/** Walk a polyline, calling fn(x, y, angle) every `step` px. */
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

// ---- graveyard decor (walls only; caller checks distance to route) ----

function drawTombstone(ctx, x, y, s, rand, pal) {
  shadow(ctx, x, y + 14 * s, 13 * s, 3.4 * s, 0.22);
  const tilt = (rand() - 0.5) * 0.14;
  ctx.save(); ctx.translate(x, y); ctx.rotate(tilt); ctx.scale(s, s);
  ctx.beginPath();
  ctx.moveTo(-10, 14); ctx.lineTo(-10, -6);
  ctx.quadraticCurveTo(-10, -16, 0, -16);
  ctx.quadraticCurveTo(10, -16, 10, -6);
  ctx.lineTo(10, 14); ctx.closePath();
  ctx.fillStyle = '#a8a89c'; ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2; ctx.stroke();
  ctx.fillStyle = alpha(pal.decor, 0.35); ctx.fillRect(-10, 8, 20, 6);
  line(ctx, 0, -10, 0, 2, '#6e6e62', 2.2);
  line(ctx, -4.4, -6, 4.4, -6, '#6e6e62', 2.2);
  if (rand() < 0.5) { line(ctx, 5, -13, 7.4, -5, 'rgba(36,27,18,0.5)', 1.2); }
  ctx.restore();
}

function drawDeadTree(ctx, x, y, s, rand) {
  shadow(ctx, x, y + 4 * s, 16 * s, 4 * s, 0.22);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.strokeStyle = '#4a3626'; ctx.lineCap = 'round';
  const branch = (bx, by, ang, len, w, depth) => {
    const ex = bx + Math.cos(ang) * len, ey = by + Math.sin(ang) * len;
    ctx.lineWidth = w;
    ctx.beginPath(); ctx.moveTo(bx, by); ctx.lineTo(ex, ey); ctx.stroke();
    if (depth <= 0) return;
    branch(ex, ey, ang - 0.42 - rand() * 0.3, len * 0.72, w * 0.66, depth - 1);
    branch(ex, ey, ang + 0.38 + rand() * 0.3, len * 0.68, w * 0.66, depth - 1);
  };
  // roots
  line(ctx, 0, 2, -11, 6, '#4a3626', 3.4);
  line(ctx, 0, 2, 11, 6, '#4a3626', 3.4);
  branch(0, 3, -Math.PI / 2 + (rand() - 0.5) * 0.16, 30, 7.5, 3);
  ctx.restore();
}

function drawCrypt(ctx, x, y, s, rand, pal) {
  shadow(ctx, x, y + 26 * s, 34 * s, 7 * s, 0.25);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  rrect(ctx, -27, -16, 54, 42, 3, '#8f9184', OUTLINE, 2.4);
  // stone courses
  ctx.strokeStyle = alpha(pal.decor, 0.55); ctx.lineWidth = 1.6;
  for (const yy of [-4, 8, 19]) { ctx.beginPath(); ctx.moveTo(-27, yy); ctx.lineTo(27, yy); ctx.stroke(); }
  for (const xx of [-14, 2, 16]) { ctx.beginPath(); ctx.moveTo(xx, -16); ctx.lineTo(xx, 26); ctx.stroke(); }
  // pitched roof
  poly(ctx, [[-32, -15], [0, -36], [32, -15]], '#5d6259', OUTLINE, 2.4);
  poly(ctx, [[-32, -15], [0, -36], [0, -15]], '#6e7368');
  circ(ctx, 0, -38, 3.6, '#8f9184', OUTLINE, 1.6);
  line(ctx, 0, -44, 0, -38, OUTLINE, 2.2);
  line(ctx, -3.4, -42, 3.4, -42, OUTLINE, 2.2);
  // arched iron door
  ctx.beginPath();
  ctx.moveTo(-9, 26); ctx.lineTo(-9, 2);
  ctx.quadraticCurveTo(-9, -8, 0, -8);
  ctx.quadraticCurveTo(9, -8, 9, 2);
  ctx.lineTo(9, 26); ctx.closePath();
  ctx.fillStyle = '#33383c'; ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.2; ctx.stroke();
  line(ctx, 0, -7, 0, 26, '#1d2126', 2);
  circ(ctx, -3.4, 10, 1.8, BRASS_LIGHT);
  circ(ctx, 3.4, 10, 1.8, BRASS_LIGHT);
  if (rand() < 0.7) ell(ctx, 19, 24, 8, 3.4, alpha(pal.decor, 0.6));
  ctx.restore();
}

function drawFence(ctx, x, y, s, rand) {
  shadow(ctx, x, y + 8 * s, 30 * s, 4 * s, 0.2);
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  ctx.rotate((rand() - 0.5) * 0.1);
  line(ctx, -30, -2, 30, -2, '#3c3833', 3);
  line(ctx, -30, 5, 30, 5, '#3c3833', 3);
  for (let i = -3; i <= 3; i++) {
    const px = i * 10, h = 17 + (i % 2 ? 2.4 : 0);
    line(ctx, px, 9, px, 9 - h, '#2e2b27', 3.2);
    poly(ctx, [[px - 2.6, 9 - h], [px, 4.6 - h], [px + 2.6, 9 - h]], '#2e2b27');
  }
  ctx.restore();
}

function drawBones(ctx, x, y, s, rand) {
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.rotate(rand() * Math.PI);
  shadow(ctx, 0, 5, 13, 3, 0.2);
  line(ctx, -9, 3, 7, -4, OUTLINE, 5);
  line(ctx, -9, 3, 7, -4, BONE, 3);
  circ(ctx, -9.6, 3.4, 2.8, BONE, OUTLINE, 1.2);
  circ(ctx, 7.6, -4.4, 2.8, BONE, OUTLINE, 1.2);
  ell(ctx, 3, 5.4, 5.4, 4.8, BONE_SHADE, OUTLINE, 1.5);
  ell(ctx, 1.4, 5, 1.5, 1.9, '#17110b');
  ell(ctx, 5, 5, 1.5, 1.9, '#17110b');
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
    // paired endpoints (portals / bridge) given as a & b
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
  // arched bell opening
  ctx.beginPath();
  ctx.moveTo(x - 19, y - 6); ctx.lineTo(x - 19, y - 30);
  ctx.quadraticCurveTo(x - 19, y - 44, x, y - 44);
  ctx.quadraticCurveTo(x + 19, y - 44, x + 19, y - 30);
  ctx.lineTo(x + 19, y - 6); ctx.closePath();
  ctx.fillStyle = '#2c2620'; ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.6; ctx.stroke();
  // the bell
  ctx.beginPath();
  ctx.moveTo(x, y - 40);
  ctx.quadraticCurveTo(x - 13, y - 36, x - 13.5, y - 20);
  ctx.quadraticCurveTo(x - 16.5, y - 13, x - 16, y - 10);
  ctx.lineTo(x + 16, y - 10);
  ctx.quadraticCurveTo(x + 16.5, y - 13, x + 13.5, y - 20);
  ctx.quadraticCurveTo(x + 13, y - 36, x, y - 40);
  ctx.closePath();
  ctx.fillStyle = '#c9a13e'; ctx.fill();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.2; ctx.stroke();
  circ(ctx, x, y - 6.4, 3.6, '#8a6a2e', OUTLINE, 1.5);
  // door + slit window
  rrect(ctx, x - 11, y + 22, 22, 32, 8, '#3c2e20', OUTLINE, 2.2);
  rrect(ctx, x - 3.4, y + 8, 6.8, 12, 3, '#2c2620', OUTLINE, 1.6);
}

function drawFloodgate(ctx, x, y, ang, _pal) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  shadow(ctx, 0, 10, PATH_W * 0.56, 12, 0.25);
  // gate planks across the tunnel
  const half = PATH_W / 2 + 14;
  rrect(ctx, -17, -half, 34, half * 2, 4, '#6e5638', OUTLINE, 3);
  ctx.strokeStyle = WOOD_DARK; ctx.lineWidth = 2.4;
  for (let yy = -half + 22; yy < half; yy += 22) {
    ctx.beginPath(); ctx.moveTo(-17, yy); ctx.lineTo(17, yy); ctx.stroke();
  }
  rrect(ctx, -17, -half, 34, 12, 3, IRON, OUTLINE, 2);
  rrect(ctx, -17, half - 12, 34, 12, 3, IRON, OUTLINE, 2);
  line(ctx, -13, -half + 16, 13, half - 16, alpha(WOOD_DARK, 0.8), 5);
  line(ctx, 13, -half + 16, -13, half - 16, alpha(WOOD_DARK, 0.8), 5);
  // stone posts + winding wheel
  rrect(ctx, -26, -half - 22, 52, 26, 4, '#8f9184', OUTLINE, 2.6);
  rrect(ctx, -26, half - 4, 52, 26, 4, '#8f9184', OUTLINE, 2.6);
  circ(ctx, 0, -half - 9, 13, WOOD, OUTLINE, 2.6);
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + 0.4;
    line(ctx, 0, -half - 9, Math.cos(a) * 15, -half - 9 + Math.sin(a) * 15, WOOD_DARK, 3.4);
  }
  circ(ctx, 0, -half - 9, 3.6, IRON, OUTLINE, 1.6);
  // damp stain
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
  // crescent marker (even-odd cut-out, never erases the map beneath)
  ctx.beginPath();
  ctx.arc(x, y, 15, 0, Math.PI * 2);
  ctx.arc(x + 8.5, y - 4.5, 12.5, 0, Math.PI * 2);
  ctx.fillStyle = alpha('#efe9ce', 0.92);
  ctx.fill('evenodd');
  ctx.strokeStyle = alpha(OUTLINE, 0.55); ctx.lineWidth = 1.6;
  ctx.beginPath(); ctx.arc(x, y, 15, Math.PI * 0.62, Math.PI * 1.72); ctx.stroke();
}

function drawPortal(ctx, x, y, pal, rand) {
  shadow(ctx, x, y + 44, 44, 9, 0.28);
  // swirling disc
  ell(ctx, x, y + 6, 40, 46, '#3d4a44', OUTLINE, 3);
  ell(ctx, x, y + 6, 30, 36, '#54665c');
  ell(ctx, x, y + 6, 20, 25, '#71857a');
  ell(ctx, x, y + 6, 10, 13, '#a8bcae');
  ctx.strokeStyle = alpha('#d8e2d2', 0.75); ctx.lineWidth = 3; ctx.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    ctx.beginPath();
    ctx.arc(x, y + 6, 20 - i * 5.5, i * 2.1, i * 2.1 + 2.4);
    ctx.stroke();
  }
  // standing stones around it
  for (const [dx, dy, h] of [[-40, 26, 52], [40, 26, 46], [-30, -34, 34], [32, -32, 38]]) {
    poly(ctx, [[x + dx - 9, y + dy + 14], [x + dx - 6, y + dy + 14 - h],
      [x + dx + 5, y + dy + 10 - h], [x + dx + 9, y + dy + 14]], '#7d8478', OUTLINE, 2.2);
    line(ctx, x + dx - 2, y + dy + 6 - h * 0.5, x + dx + 2, y + dy + 2 - h * 0.5, alpha(pal.accent, 0.8), 2.6);
  }
  for (let i = 0; i < 7; i++) {
    circ(ctx, x + (rand() - 0.5) * 84, y - 34 + rand() * 70, 2.2, alpha('#d8e2d2', 0.8));
  }
}

function drawBridge(ctx, x, y, ang) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang + Math.PI / 2);
  const half = PATH_W / 2 + 26;
  shadow(ctx, 0, 14, half, 14, 0.25);
  // plank deck across the tunnel
  rrect(ctx, -half, -34, half * 2, 68, 4, '#8a6a42', OUTLINE, 3);
  ctx.strokeStyle = WOOD_DARK; ctx.lineWidth = 2.4;
  for (let xx = -half + 20; xx < half; xx += 20) {
    ctx.beginPath(); ctx.moveTo(xx, -34); ctx.lineTo(xx, 34); ctx.stroke();
  }
  ctx.fillStyle = alpha(WOOD_LIGHT, 0.45);
  ctx.fillRect(-half + 3, -30, half * 2 - 6, 9);
  // rails
  for (const side of [-1, 1]) {
    line(ctx, -half, side * 40, half, side * 40, WOOD_DARK, 6);
    for (let xx = -half + 8; xx <= half - 4; xx += 34) {
      circ(ctx, xx, side * 40, 5, WOOD, OUTLINE, 2);
    }
  }
  ctx.restore();
}

function drawMechanic(ctx, zone, routes, pal, rand) {
  const { type, x, y, r } = zone;
  const ang = zone.angle != null ? zone.angle : routeAngleAt(routes, x, y);
  if (/bell|tower|chapel/.test(type)) drawBellTower(ctx, x, y, pal);
  else if (/flood|gate|dam|sluice/.test(type)) drawFloodgate(ctx, x, y, ang, pal);
  else if (/moon|light|circle|blessing|shrine/.test(type)) drawMoonlight(ctx, x, y, r || 120);
  else if (/portal|rift|warp|teleport/.test(type)) drawPortal(ctx, x, y, pal, rand);
  else if (/bridge|crossing/.test(type)) drawBridge(ctx, x, y, ang);
  else {
    // generic zone: dashed-feel ring of stones in the accent color
    circ(ctx, x, y, r || 90, alpha(pal.accent, 0.12));
    circ(ctx, x, y, r || 90, null, alpha(pal.accent, 0.65), 3.4);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      circ(ctx, x + Math.cos(a) * (r || 90), y + Math.sin(a) * (r || 90), 4, pal.accent, OUTLINE, 1.2);
    }
  }
}

// ---- spawn cave & exit checker ----

function drawCave(ctx, x, y, ang) {
  // Upright cave mouth entering from the top edge in portrait (pointing down into the canyon).
  if (Math.abs(Math.sin(ang)) > 0.7 && Math.sin(ang) > 0) {
    ctx.save(); ctx.translate(x, Math.max(0, y));
    // outer rocky hill brow behind and flanking the mouth
    ell(ctx, 0, 10, PATH_W * 0.56, 36, '#575c58', OUTLINE, 3.4);
    ell(ctx, -PATH_W * 0.36, 22, 32, 24, '#6a6f68', OUTLINE, 2.6);
    ell(ctx, PATH_W * 0.36, 22, 32, 24, '#6a6f68', OUTLINE, 2.6);
    // dark recessed cavern opening facing down
    ell(ctx, 0, 12, PATH_W * 0.41, 32, '#241c14', OUTLINE, 3);
    ell(ctx, 0, 8, PATH_W * 0.33, 25, '#120d08');
    // stalactite teeth hanging down along the brow
    for (let i = -3; i <= 3; i++) {
      const tx = i * PATH_W * 0.11, ty = 6 + Math.abs(i) * 2.2;
      poly(ctx, [[tx - 8, ty - 6], [tx, ty + 14], [tx + 8, ty - 6]], '#4e524b', OUTLINE, 1.4);
    }
    // bones at the threshold
    circ(ctx, -PATH_W * 0.3, 46, 6, BONE_SHADE, OUTLINE, 1.6);
    circ(ctx, PATH_W * 0.28, 50, 5.2, BONE, OUTLINE, 1.6);
    line(ctx, -PATH_W * 0.18, 52, -PATH_W * 0.06, 56, BONE, 3.2);
    ctx.restore();
    return;
  }

  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  // rocky rim behind the mouth (mouth faces +x, into the map)
  ell(ctx, -6, 0, PATH_W * 0.46, PATH_W * 0.5, '#6e6a5e', OUTLINE, 3.4);
  ell(ctx, -10, -PATH_W * 0.34, 34, 26, '#7d7868', OUTLINE, 2.6);
  ell(ctx, -10, PATH_W * 0.34, 34, 26, '#7d7868', OUTLINE, 2.6);
  ell(ctx, -4, 0, PATH_W * 0.37, PATH_W * 0.41, '#241c14', OUTLINE, 3);
  ell(ctx, 2, 0, PATH_W * 0.28, PATH_W * 0.33, '#120d08');
  // stalactite teeth along the top of the mouth
  for (let i = -3; i <= 3; i++) {
    const tx = -4 + Math.abs(i) * 3.4, ty = i * PATH_W * 0.115;
    poly(ctx, [[tx - 7, ty - 8], [tx + 12, ty], [tx - 7, ty + 8]], '#57534a', OUTLINE, 1.4);
  }
  // bones at the threshold
  circ(ctx, PATH_W * 0.34, -PATH_W * 0.3, 6, BONE_SHADE, OUTLINE, 1.6);
  circ(ctx, PATH_W * 0.4, PATH_W * 0.26, 5, BONE, OUTLINE, 1.6);
  ctx.restore();
}

function clampExit(x, y, ang, worldW, worldH) {
  let px = x, py = y;
  for (let i = 0; i < 60 && (px > worldW - 44 || px < 44 || py > worldH - 44 || py < 44); i++) {
    px -= Math.cos(ang) * 6; py -= Math.sin(ang) * 6;
  }
  return [px, py];
}

function drawExitGlow(ctx, x, y, ang, worldW = WORLD_L.w, worldH = WORLD_L.h) {
  const [px, py] = clampExit(x, y, ang, worldW, worldH);
  // Warm flat-layered hearth glow in front of the Exit Gatehouse (NO gradients).
  if (Math.abs(Math.sin(ang)) > 0.7) {
    const dir = Math.sin(ang) > 0 ? -1 : 1;
    const gy = py + dir * 82;
    ell(ctx, px, gy, 136, 78, 'rgba(235,176,88,0.10)');
    ell(ctx, px, gy, 96, 56, 'rgba(240,186,96,0.13)');
    ell(ctx, px, gy, 58, 34, 'rgba(248,208,120,0.16)');
    return;
  }
  ctx.save(); ctx.translate(px, py); ctx.rotate(ang);
  ell(ctx, -82, 0, 78, 136, 'rgba(235,176,88,0.10)');
  ell(ctx, -82, 0, 56, 96, 'rgba(240,186,96,0.13)');
  ell(ctx, -82, 0, 34, 58, 'rgba(248,208,120,0.16)');
  ctx.restore();
}

function drawExit(ctx, x, y, ang, _pal, worldW = WORLD_L.w, worldH = WORLD_L.h) {
  const [px, py] = clampExit(x, y, ang, worldW, worldH);
  const half = PATH_W / 2 + 12;

  // Upright horizontal gatehouse for vertical canyon mouths (portrait bottom exit).
  if (Math.abs(Math.sin(ang)) > 0.7) {
    const dir = Math.sin(ang) > 0 ? -1 : 1; // -1 = canyon is north (above gate)
    const w = 28, cell = 14;
    const stripY = dir < 0 ? py - 22 - w : py + 22;
    ctx.save();
    ctx.beginPath(); ctx.rect(px - half + 10, stripY, (half - 10) * 2, w); ctx.clip();
    const cols = Math.ceil((half * 2) / cell);
    for (let cIdx = 0; cIdx < cols; cIdx++) {
      for (let row = 0; row < 2; row++) {
        ctx.fillStyle = (row + cIdx) % 2 ? '#e9ddbd' : '#9c3626';
        ctx.fillRect(px - half + 10 + cIdx * cell, stripY + row * cell, cell, cell);
      }
    }
    ctx.restore();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.4;
    ctx.strokeRect(px - half + 10, stripY, (half - 10) * 2, w);

    // 2.5D cast shadow beneath the upright gatehouse wall & towers
    shadow(ctx, px, py + 14, half + 28, 30, 0.36);

    // south-facing arch skirt & overhead stone lintel
    rrect(ctx, px - half - 4, py - 8, (half + 4) * 2, 24, 4, '#484b44', OUTLINE, 3);
    rrect(ctx, px - half - 4, py - 22, (half + 4) * 2, 22, 4, '#6d7066', OUTLINE, 3);
    rrect(ctx, px - half + 6, py - 18, (half - 6) * 2, 8, 2, '#8b8d82');
    // upright crenellations across the lintel parapet
    for (let bx = px - half + 12; bx < px + half - 18; bx += 26) {
      rrect(ctx, bx, py - 26, 13, 8, 1.5, '#8b8d82', OUTLINE, 1.6);
    }
    // dark iron portcullis bars across the gate mouth
    ctx.fillStyle = '#241c14';
    for (let xx = px - half + 16; xx < px + half - 14; xx += 18) {
      ctx.fillRect(xx, py - 1, 6, 11);
    }

    // west & east upright bastion gate towers with south-facing skirts
    for (const sgn of [-1, 1]) {
      const tx = px + sgn * (half + 10);
      rrect(ctx, tx - 22, py - 16, 44, 42, 6, '#484b44', OUTLINE, 3); // south skirt
      rrect(ctx, tx - 22, py - 30, 44, 38, 6, '#7d8076', OUTLINE, 3); // top deck
      // upright corner battlements
      for (const bx of [-17, 7]) {
        for (const by of [-25, -5]) {
          rrect(ctx, tx + bx, py + by, 10, 9, 1.5, '#92958a', OUTLINE, 1.6);
        }
      }
      // lit brazier finial + warm flat ember ring
      circ(ctx, tx, py - 11, 17, 'rgba(235,176,88,0.18)');
      circ(ctx, tx, py - 11, 6.8, '#b08a3e', OUTLINE, 2);
      circ(ctx, tx, py - 11, 3.6, '#f0b64a');
      circ(ctx, tx, py - 11, 1.8, '#fdf3d0');
    }
    return;
  }

  ctx.save(); ctx.translate(px, py); ctx.rotate(ang);
  // checker defense line just inside the gate
  const w = 28, cell = 14;
  ctx.save();
  ctx.beginPath(); ctx.rect(-w - 22, -half + 10, w, (half - 10) * 2); ctx.clip();
  for (let row = 0; row < Math.ceil((half * 2) / cell); row++) {
    for (let cIdx = 0; cIdx < 2; cIdx++) {
      ctx.fillStyle = (row + cIdx) % 2 ? '#e9ddbd' : '#9c3626';
      ctx.fillRect(-w - 22 + cIdx * cell, -half + 10 + row * cell, cell, cell);
    }
  }
  ctx.restore();
  ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.4;
  ctx.strokeRect(-w - 22, -half + 10, w, (half - 10) * 2);
  // 2.5D cast shadow from gate towers
  shadow(ctx, -6, 12, 34, half + 20, 0.34);
  // overhead stone arch lintel + portcullis bars
  rrect(ctx, -20, -half - 4, 28, (half + 4) * 2, 4, '#6d7066', OUTLINE, 3);
  rrect(ctx, -16, -half + 6, 8, (half - 6) * 2, 2, '#8b8d82');
  ctx.fillStyle = '#241c14';
  for (let yy = -half + 18; yy < half - 14; yy += 18) {
    ctx.fillRect(-1, yy, 6, 10);
  }
  // north & south bastion gate towers
  for (const sgn of [-1, 1]) {
    const ty = sgn * (half + 10);
    rrect(ctx, -28, ty - 18, 42, 40, 6, '#484b44', OUTLINE, 3); // tower skirt
    rrect(ctx, -28, ty - 24, 42, 36, 6, '#7d8076', OUTLINE, 3); // tower top
    // battlements
    for (const bx of [-22, -4]) {
      for (const by of [-20, 2]) {
        rrect(ctx, bx, ty + by, 10, 9, 1.5, '#92958a', OUTLINE, 1.6);
      }
    }
    // brass finial / brazier ember + warm flat ring
    circ(ctx, -7, ty - 6, 17, 'rgba(235,176,88,0.18)');
    circ(ctx, -7, ty - 6, 6.6, '#b08a3e', OUTLINE, 2);
    circ(ctx, -7, ty - 6, 3.4, '#f0b64a');
    circ(ctx, -7, ty - 6, 1.6, '#fdf3d0');
  }
  ctx.restore();
}

// ---- the map itself ----

export function drawMapTexture(scene, map, opts = {}) {
  if (!scene || !scene.textures || !map || !map.id) return;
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

  // Helper to paint a solid tinted silhouette of a masked canvas
  const tintMask = (maskCanvas, color) => {
    const tc = mkCanvas(worldW, worldH);
    const tctx = tc.getContext('2d');
    tctx.drawImage(maskCanvas, 0, 0);
    tctx.globalCompositeOperation = 'source-in';
    tctx.fillStyle = color;
    tctx.fillRect(0, 0, worldW, worldH);
    return tc;
  };

  // -- LAYER 1: sunken matte canyon trench floor
  const trenchFloor = shade(pal.path, -0.09);
  ctx.fillStyle = trenchFloor;
  ctx.fillRect(0, 0, worldW, worldH);
  // calm worn center lanes & wheel ruts
  for (const route of routes) {
    strokeRoute(ctx, route, alpha(shade(pal.pathLight, -0.06), 0.34), PATH_W * 0.58);
    strokeRoute(ctx, route, alpha(shade(pal.pathLight, -0.04), 0.24), PATH_W * 0.28);
  }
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
    sampleRoute(route, 34, (x, y, ang) => {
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
  // faint directional chevrons showing horde direction down every branch
  for (const route of routes) {
    sampleRoute(route, 220, (x, y, ang) => {
      if (portrait ? (y < 110 || y > worldH - 150) : (x < 110 || x > worldW - 140)) return;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(ang);
      ctx.strokeStyle = alpha(pal.pathLight, 0.38);
      ctx.lineWidth = 4.6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-10, -15);
      ctx.lineTo(9, 0);
      ctx.lineTo(-10, 15);
      ctx.stroke();
      ctx.restore();
    });
  }

  // -- BUILD RAISED PLATEAU MASK (entire world minus carved multi-branch canyon trenches)
  const platCanvas = mkCanvas(worldW, worldH);
  const pctx = platCanvas.getContext('2d');
  pctx.fillStyle = pal.wall;
  pctx.fillRect(0, 0, worldW, worldH);
  // broad organic earth & slate tonal patches (zero gradients)
  for (let i = 0; i < 42; i++) {
    const x = rand() * worldW, y = rand() * worldH;
    ell(pctx, x, y, 90 + rand() * 220, 60 + rand() * 140,
      alpha(rand() < 0.52 ? pal.wallDark : shade(pal.wall, 0.06), 0.32));
  }
  // stippled matte texture grain
  for (let i = 0; i < 3200; i++) {
    const x = rand() * worldW, y = rand() * worldH;
    const s = 2 + (rand() < 0.25 ? 2 : 1);
    pctx.fillStyle = alpha(rand() < 0.55 ? shade(pal.wallDark, -0.04) : shade(pal.wall, 0.08), 0.42);
    pctx.fillRect(x, y, s, s);
  }
  // sparse weathered terrace flagstones
  for (let i = 0; i < 44; i++) {
    const x = 40 + rand() * (worldW - 80), y = 40 + rand() * (worldH - 80);
    rrect(pctx, x, y, 22 + rand() * 24, 11 + rand() * 10, 3,
      alpha(shade(pal.wall, 0.08), 0.45), alpha(pal.wallDark, 0.65), 1.4);
  }
  // Carve the multi-branch canyon silhouette cleanly out of the plateau
  pctx.globalCompositeOperation = 'destination-out';
  pctx.lineJoin = 'round';
  pctx.lineCap = 'round';
  for (const route of routes) {
    strokeRoute(pctx, route, '#000', PATH_W);
  }
  pctx.globalCompositeOperation = 'source-over';

  // -- LAYER 2: solid cast ambient drop shadow onto the sunken trench floor
  const cliffShadow = tintMask(platCanvas, '#0e0a06');
  ctx.save();
  ctx.globalAlpha = 0.42;
  ctx.drawImage(cliffShadow, 0, 38);
  ctx.restore();

  // -- LAYER 3: true 2.5D vertical striated cliff faces (extruded south 30px in flat rock strata!)
  const cliffBase = tintMask(platCanvas, OUTLINE);
  const cliffDeep = tintMask(platCanvas, shade(pal.wallDark, -0.08));
  const cliffMid = tintMask(platCanvas, shade(pal.wallDark, 0.04));
  const cliffLedge = tintMask(platCanvas, shade(pal.pathEdge, 0.05));
  ctx.drawImage(cliffBase, 0, 30);
  ctx.drawImage(cliffDeep, 0, 25);
  ctx.drawImage(cliffMid, 0, 18);
  ctx.drawImage(cliffLedge, 0, 10);
  ctx.drawImage(cliffBase, 0, 4);

  // -- LAYER 4: raised plateau top surface
  ctx.drawImage(platCanvas, 0, 0);

  // -- LAYER 5: vertical cliff strata lines & boulders hugging canyon rims (never inside intersections)
  for (const route of routes) {
    sampleRoute(route, 48, (x, y, ang) => {
      // south-facing vertical striations on north edge of each trench
      if (Math.cos(ang) > 0.25 || Math.cos(ang) < -0.25) {
        const px = x + Math.sin(ang) * (PATH_W / 2 + 2);
        const py = y - Math.cos(ang) * (PATH_W / 2 + 2);
        if (distToRoutes(routes, px, py) >= PATH_W / 2 - 2) {
          line(ctx, px, py + 4, px, py + 25, alpha(OUTLINE, 0.5), 2.2);
        }
      }
      for (const side of [-1, 1]) {
        if (rand() < 0.45) continue;
        const bx = x - Math.sin(ang) * side * (PATH_W / 2 + 12) + (rand() - 0.5) * 4;
        const by = y + Math.cos(ang) * side * (PATH_W / 2 + 12) + (rand() - 0.5) * 4;
        if (distToRoutes(routes, bx, by) < PATH_W / 2 + 5) continue;
        ell(ctx, bx, by, 7 + rand() * 5, 4.5 + rand() * 3, shade(pal.wallDark, 0.02), OUTLINE, 1.8, ang + (rand() - 0.5) * 0.4);
      }
    });
  }

  // -- LAYER 6: chunky 2.5D extruded stone turret-pad bastions (14 dedicated placement slots)
  for (const isl of islands) {
    const [ix, iy, ir] = Array.isArray(isl) ? isl : [isl.x, isl.y, isl.r || 56];
    if (ix == null) continue;
    const r = ir || 56;
    // deep grounded cast shadow
    hexPath(ctx, ix, iy + 22, r + 4);
    ctx.fillStyle = 'rgba(14,10,6,0.44)'; ctx.fill();
    // tall 2.5D stone cliff pedestal skirt
    hexPath(ctx, ix, iy + 14, r);
    ctx.fillStyle = shade(pal.wallDark, -0.08); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3.5; ctx.lineJoin = 'round'; ctx.stroke();
    hexPath(ctx, ix, iy + 7, r);
    ctx.fillStyle = shade(pal.wallDark, 0.04); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.6; ctx.lineJoin = 'round'; ctx.stroke();
    // top bastion deck
    hexPath(ctx, ix, iy, r);
    ctx.fillStyle = shade(pal.wall, 0.14); ctx.fill();
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3.2; ctx.lineJoin = 'round'; ctx.stroke();
    // warm top bevel ring
    hexPath(ctx, ix, iy, r * 0.84);
    ctx.strokeStyle = alpha(pal.accent, 0.62); ctx.lineWidth = 2.2; ctx.stroke();
    // crisp turret mounting socket (unmistakable slot!)
    const padR = Math.min(28, r * 0.48);
    circ(ctx, ix, iy, padR, '#3d362d', OUTLINE, 2.5);
    circ(ctx, ix, iy, padR * 0.72, '#4d4438', alpha(pal.accent, 0.82), 2);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      line(ctx,
        ix + Math.cos(a) * (padR - 5), iy + Math.sin(a) * (padR - 5),
        ix + Math.cos(a) * (padR + 4), iy + Math.sin(a) * (padR + 4),
        pal.accent, 2.6);
    }
    circ(ctx, ix, iy, 4.2, pal.accent, OUTLINE, 1.3);
  }

  // -- LAYER 7: dense graveyard diorama props strictly on the raised plateau ridges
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
    let done = 0, guard = count * 80;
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
  tryPlace(4, 48, 340, (x, y) => drawCrypt(ctx, x, y, 1.05 + rand() * 0.35, rand, pal));
  tryPlace(24, 28, 105, (x, y) => drawDeadTree(ctx, x, y, 0.95 + rand() * 0.65, rand));
  tryPlace(38, 22, 68, (x, y) => drawTombstone(ctx, x, y, 0.85 + rand() * 0.65, rand, pal));
  tryPlace(9, 28, 165, (x, y) => drawFence(ctx, x, y, 0.95 + rand() * 0.45, rand));
  tryPlace(14, 18, 92, (x, y) => drawBones(ctx, x, y, 1.1 + rand() * 0.65, rand));
  for (let i = 0; i < 210; i++) {
    const x = 24 + rand() * (worldW - 48), y = 24 + rand() * (worldH - 48);
    if (routes.length && distToRoutes(routes, x, y) < PATH_W / 2 + 12) continue;
    drawGrassTuft(ctx, x, y, 0.75 + rand() * 0.8, rand, pal);
  }

  // -- static mechanic visuals (bell tower, floodgate, moonlight, portals, bridge)
  for (const z of zones) drawMechanic(ctx, z, routes, pal, rand);

  // -- collect unique exit gatehouses so translucent hearth glow does not stack on converging lanes
  const exits = [];
  for (const route of routes) {
    const [ex, ey] = route[route.length - 1];
    const prev = route[route.length - 2];
    const eAng = Math.atan2(ey - prev[1], ex - prev[0]);
    if (!exits.some((e) => Math.hypot(e.x - ex, e.y - ey) < 24)) {
      exits.push({ x: ex, y: ey, ang: eAng });
    }
  }
  for (const e of exits) drawExitGlow(ctx, e.x, e.y, e.ang, worldW, worldH);

  // -- spawn caves + exit gatehouses on top
  for (const route of routes) {
    const [sx, sy] = route[0];
    const sAng = Math.atan2(route[1][1] - sy, route[1][0] - sx);
    drawCave(ctx, sx, sy, sAng);
  }
  for (const e of exits) drawExit(ctx, e.x, e.y, e.ang, pal, worldW, worldH);

  // vignette-free edge frame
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
  for (const z of zones) {
    circ(mctx, z.x * S, z.y * S, 3.4, pal.accent, OUTLINE, 1);
  }
  const clampM = (v, max) => Math.max(5, Math.min(max - 5, v));
  for (const route of routes) {
    circ(mctx, clampM(route[0][0] * S, miniW), clampM(route[0][1] * S, miniH), 4.4, '#140f0a', '#f2ebd6', 1.2);
    const e = route[route.length - 1];
    rrect(mctx, clampM(e[0] * S, miniW) - 3.4, clampM(e[1] * S, miniH) - 3.4, 6.8, 6.8, 1.4, '#a83a2a', '#f2ebd6', 1.2);
  }
  mctx.strokeStyle = alpha(shade(pal.wallDark, -0.2), 0.9);
  mctx.lineWidth = 2;
  mctx.strokeRect(1, 1, miniW - 2, miniH - 2);
  addCanvas(scene, miniKey, mc, true);
}
