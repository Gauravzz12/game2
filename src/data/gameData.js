// Graveyard Defense — all design data & balance (see CONTRACT.md for the API).
//
// Conventions the engine can rely on:
//  - World is 1920x1080 in landscape (WORLD_L) or 1080x1720 in portrait (WORLD_P).
//    Routes are full spawn -> exit polylines inside it; orientMap(map, portrait) maps them.
//  - Colors are '#rrggbb' strings (canvas fillStyle / CSS friendly; convert for Phaser Graphics).
//  - Enemy `reward` may be fractional: coins are a float economy, display floored.
//    (Wave 1 = ~300 kills funding ~2-4 cheap turrets forces sub-1 rewards.)
//  - wavePlan().boss is a COUNT of boss enemies to spawn that wave (0 = none).
//  - wavePlan().mix excludes the boss and the portal-only golden skeleton.
//  - META_UPGRADES[].perLevel is { effectKey: valuePerLevel }; pct values are
//    percentage points (damagePct: 6 means +6% per level; abilityCdPct: 6 means
//    cooldowns 6% shorter per level).
//  - upgradeCost(weapon, 5) returns Infinity (already max level).

// ---------------------------------------------------------------------------
// WORLD & ORIENTATION — adaptive landscape (1920x1080) & portrait (1080x1720).
// ---------------------------------------------------------------------------

export const WORLD_L = { w: 1920, h: 1080 };
export const WORLD_P = { w: 1080, h: 1720 };

export function orientPoint(x, y, portrait) {
  return portrait ? [Math.round(y), Math.round(x * (WORLD_P.h / WORLD_L.w))] : [x, y];
}

export function orientMap(map, portrait) {
  if (!portrait || !map) return map;
  const routes = (map.routes || []).map((route) =>
    Array.isArray(route) ? route.map(([x, y]) => orientPoint(x, y, true)) : route
  );
  const islands = (map.islands || []).map((isl) => {
    if (Array.isArray(isl)) {
      const [ix, iy] = orientPoint(isl[0], isl[1], true);
      return [ix, iy, isl[2]];
    }
    return isl;
  });
  let mechanic = map.mechanic;
  if (mechanic && typeof mechanic === 'object') {
    mechanic = { ...mechanic };
    if (mechanic.x != null && mechanic.y != null) {
      const [mx, my] = orientPoint(mechanic.x, mechanic.y, true);
      mechanic.x = mx;
      mechanic.y = my;
    }
    if (Array.isArray(mechanic.zones)) {
      mechanic.zones = mechanic.zones.map((z) => {
        if (Array.isArray(z)) {
          const [zx, zy] = orientPoint(z[0], z[1], true);
          return z.length > 2 ? [zx, zy, z[2], ...z.slice(3)] : [zx, zy];
        }
        return z;
      });
    }
    if (Array.isArray(mechanic.bridgeZone)) {
      const [bx, by] = orientPoint(mechanic.bridgeZone[0], mechanic.bridgeZone[1], true);
      mechanic.bridgeZone = mechanic.bridgeZone.length > 2
        ? [bx, by, mechanic.bridgeZone[2], ...mechanic.bridgeZone.slice(3)]
        : [bx, by];
    }
  }
  return { ...map, routes, islands, mechanic };
}

// ---------------------------------------------------------------------------
// MAPS — 5 campaign graveyards, each with a unique mechanic.
// ---------------------------------------------------------------------------

export const MAPS = [
  {
    id: 'boot-hill',
    name: 'Boot Hill Hollow',
    difficulty: 'HARD',
    desc: 'Three carved canyon tunnels split and merge past sunken bone ridges. Hold every choke with capped turret pads.',
    waves: 10,
    startCoins: 110, // tight opening — early runs are meant to hurt until meta upgrades kick in
    health: 16,
    unlockAfter: null,
    palette: {
      wall: '#2f3834', wallDark: '#1d2421', path: '#5c4a38', pathEdge: '#2e241b',
      pathLight: '#735e48', accent: '#d8b664', decor: '#3e4c42',
    },
    // Three diverging/reconverging canyon tunnels creating dense tactical peninsulas & kill-boxes.
    routes: [
      // North flank
      [[0, 200], [340, 200], [560, 280], [820, 210], [1160, 210], [1400, 340], [1640, 480], [1920, 520]],
      // Center switchback
      [[0, 540], [300, 540], [520, 450], [740, 560], [1040, 560], [1260, 460], [1480, 540], [1920, 520]],
      // South gorge
      [[0, 880], [360, 880], [640, 800], [880, 880], [1220, 860], [1460, 700], [1640, 560], [1920, 520]],
    ],
    // 14 raised stone bastion turret pads packed around forks, islands, and final choke.
    islands: [
      [250, 370, 56], [460, 120, 54], [690, 370, 62], [960, 385, 62],
      [1260, 300, 58], [1560, 340, 58], [240, 710, 56], [560, 645, 58],
      [880, 710, 62], [1180, 705, 60], [1480, 855, 54], [1740, 360, 56],
      [1740, 690, 56], [1030, 120, 54],
    ],
    mechanic: {
      type: 'burrow',
      name: 'Gravedigger Pits',
      desc: 'Dig pit traps directly on the road. Each pit swallows skeletons until it fills up.',
      cost: 35, capacity: 22, radius: 52,
    },
  },
  {
    id: 'flooded-crypts',
    name: 'The Flooded Crypts',
    difficulty: 'BRUTAL',
    desc: 'Four drowned shafts pour into twin flood basins before the gate. Time the surge.',
    waves: 10,
    startCoins: 135,
    health: 18,
    unlockAfter: 'boot-hill',
    palette: {
      wall: '#2a3338', wallDark: '#1a2125', path: '#52463a', pathEdge: '#2b241d',
      pathLight: '#68594b', accent: '#8ab4b8', decor: '#39474d',
    },
    routes: [
      [[0, 160], [340, 160], [580, 290], [820, 440], [1120, 470], [1420, 500], [1680, 540], [1920, 540]],
      [[0, 430], [320, 430], [580, 330], [820, 440], [1120, 470], [1420, 500], [1680, 540], [1920, 540]],
      [[0, 660], [320, 660], [580, 760], [820, 640], [1120, 610], [1420, 580], [1680, 540], [1920, 540]],
      [[0, 920], [340, 920], [580, 790], [820, 640], [1120, 610], [1420, 580], [1680, 540], [1920, 540]],
    ],
    islands: [
      [250, 295, 56], [250, 790, 56], [560, 540, 64], [790, 260, 58],
      [790, 820, 58], [1050, 295, 58], [1050, 785, 58], [1290, 325, 56],
      [1290, 755, 56], [1560, 340, 58], [1560, 740, 58], [1760, 355, 54],
      [1760, 725, 54], [950, 540, 56],
    ],
    mechanic: {
      type: 'floodgate',
      name: 'Floodgate Surge',
      desc: 'Every 25 seconds the crypt gates burst, damaging skeletons in the flood zones and washing them back.',
      interval: 25,
      zones: [[820, 540, 210], [1520, 540, 190]],
      damage: 38, push: 140,
    },
  },
  {
    id: 'hollow-bell',
    name: 'Chapel of the Hollow Bell',
    difficulty: 'SAVAGE',
    desc: 'Twin roads wrap the haunted chapel twice. When the bell tolls, the dead freeze.',
    waves: 10,
    startCoins: 160,
    health: 20,
    unlockAfter: 'flooded-crypts',
    palette: {
      wall: '#3a322c', wallDark: '#231e1a', path: '#614d3b', pathEdge: '#33281e',
      pathLight: '#7a624b', accent: '#d8b054', decor: '#4d4238',
    },
    routes: [
      [[0, 240], [380, 240], [640, 170], [1020, 170], [1280, 310], [1340, 540], [1220, 780], [920, 860], [620, 740], [560, 520], [740, 380], [1060, 410], [1460, 500], [1720, 540], [1920, 540]],
      [[0, 840], [340, 840], [520, 680], [560, 520], [740, 380], [1060, 410], [1460, 500], [1720, 540], [1920, 540]],
    ],
    islands: [
      [280, 450, 56], [280, 650, 56], [760, 580, 62], [1120, 595, 60],
      [920, 285, 56], [470, 365, 56], [1420, 290, 58], [1440, 785, 58],
      [1640, 340, 56], [1640, 740, 56], [740, 955, 54], [1160, 955, 54],
      [150, 540, 52], [960, 96, 52],
    ],
    mechanic: {
      type: 'bell',
      name: 'The Hollow Bell',
      desc: 'The chapel bell tolls every 30 seconds, stunning every skeleton within earshot.',
      interval: 30, radius: 520, stunDur: 2.5, x: 940, y: 580,
    },
  },
  {
    id: 'moonlit-mausoleum',
    name: 'Moonlit Mausoleum',
    difficulty: 'RELENTLESS',
    desc: 'Crossed grave roads under a heavy moon. Three lanes collide in the central killing box.',
    waves: 10,
    startCoins: 180,
    health: 22,
    unlockAfter: 'hollow-bell',
    palette: {
      wall: '#2a3236', wallDark: '#191f23', path: '#554c3e', pathEdge: '#2b261f',
      pathLight: '#6d6250', accent: '#d8d2b4', decor: '#3b464a',
    },
    routes: [
      [[0, 170], [420, 220], [720, 380], [960, 540], [1220, 700], [1540, 840], [1920, 870]],
      [[0, 540], [460, 540], [720, 540], [960, 540], [1220, 540], [1580, 540], [1920, 540]],
      [[0, 910], [420, 860], [720, 700], [960, 540], [1220, 380], [1540, 240], [1920, 210]],
    ],
    islands: [
      [300, 370, 56], [300, 710, 56], [620, 210, 56], [620, 870, 56],
      [760, 160, 52], [960, 290, 62], [960, 790, 62], [1160, 160, 52],
      [1300, 210, 56], [1300, 870, 56], [1600, 380, 56], [1600, 700, 56],
      [560, 390, 52], [1360, 690, 52],
    ],
    mechanic: {
      type: 'moonlight',
      name: 'Moonlight Pools',
      desc: 'Turrets in moonlight deal +35% damage. Skeletons crossing it take +25% damage and move 15% slower.',
      zones: [[960, 540, 300], [460, 540, 220], [1480, 540, 220]],
      turretDamagePct: 35, enemyDamageTakenPct: 25, enemySlowPct: 15,
    },
  },
  {
    id: 'sunken-king',
    name: "The Sunken King's Gate",
    difficulty: 'NIGHTMARE',
    desc: 'Three siege roads, portal ambushers, and a collapsing bridge. Only upgraded garrisons survive.',
    waves: 10,
    startCoins: 205,
    health: 24,
    unlockAfter: 'moonlit-mausoleum',
    palette: {
      wall: '#362e29', wallDark: '#201b18', path: '#5e4937', pathEdge: '#30241b',
      pathLight: '#785e47', accent: '#deb14a', decor: '#4a3e35',
    },
    routes: [
      [[0, 160], [420, 160], [700, 260], [940, 420], [1220, 480], [1500, 510], [1740, 540], [1920, 540]],
      [[0, 540], [380, 540], [660, 540], [960, 540], [1240, 540], [1500, 540], [1740, 540], [1920, 540]],
      [[0, 920], [420, 920], [700, 820], [940, 660], [1220, 600], [1500, 570], [1740, 540], [1920, 540]],
    ],
    islands: [
      [250, 345, 56], [250, 735, 56], [560, 345, 58], [560, 735, 58],
      [880, 240, 58], [880, 840, 58], [1160, 290, 58], [1160, 790, 58],
      [1420, 330, 58], [1420, 750, 58], [1680, 340, 58], [1680, 740, 58],
      [1820, 320, 52], [1820, 760, 52],
    ],
    mechanic: {
      type: 'portal',
      name: 'Grave Portals',
      desc: 'Portals spit golden skeletons worth a fortune. The center bridge periodically collapses.',
      interval: 18,
      zones: [[420, 160, 90], [660, 540, 90], [420, 920, 90]],
      bonusReward: 40,
      bridgeZone: [960, 540, 150],
      bridgeCollapseInterval: 40,
      bridgeDownDur: 12,
    },
  },
];

// ---------------------------------------------------------------------------
// WEAPONS — 12 turrets, one per kind. Roles, not just numbers: power /
// support / cleanup, and counters for armored, shielded and ghost enemies.
// arc = sweep width in degrees (360 = all around), sweep = degrees/sec the
// barrel strafes across its arc. Placement + aim geometry decides value.
// ---------------------------------------------------------------------------

export const WEAPONS = [
  {
    id: 'ballista', name: 'Bone Ballista', kind: 'stream', cost: 25, maxPlaced: 3,
    range: 310, damage: 5, rate: 4, arc: 70, sweep: 55, projSpeed: 760,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 2,
    unlock: null, color: '#b08954',
    desc: 'Cheap, fast bolts that punch through two skeletons. The backbone of every line.',
  },
  {
    id: 'cannon', name: 'Grave Cannon', kind: 'shell', cost: 60, maxPlaced: 2,
    range: 340, damage: 26, rate: 0.55, arc: 60, sweep: 35, projSpeed: 540,
    aoe: 72, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    unlock: null, color: '#6e5a44',
    desc: 'Slow shells that burst in a packed lane. Big hits shrug off armor.',
  },
  {
    id: 'frost', name: 'Frost Crypt', kind: 'frost', cost: 55, maxPlaced: 2,
    range: 300, damage: 3, rate: 2, arc: 80, sweep: 45, projSpeed: 620,
    aoe: 62, slow: 0.45, slowDur: 2.2, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    unlock: null, color: '#8fb3b8',
    desc: 'Chilling shards slow whole clumps. Put it before your kill zone, not in it.',
  },
  {
    id: 'flamer', name: 'Pyre Thrower', kind: 'cone', cost: 70, maxPlaced: 2,
    range: 270, damage: 4, rate: 5, arc: 50, sweep: 40, projSpeed: 0,
    aoe: 0, slow: 0, slowDur: 0, dot: 7, dotDur: 3, chain: 0, pierce: 0,
    unlock: { map: 'flooded-crypts' }, color: '#c06a35',
    desc: 'A cone of fire that sets the horde burning. Owns chokepoints; burn ignores armor.',
  },
  {
    id: 'mortar', name: 'Tomb Mortar', kind: 'mortar', cost: 95, maxPlaced: 2,
    range: 420, damage: 42, rate: 0.35, arc: 90, sweep: 25, projSpeed: 380,
    aoe: 112, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    unlock: { map: 'flooded-crypts' }, color: '#7a6a4f',
    desc: 'Lobs huge shells over walls at long range. Devastating where the road bends back on itself.',
  },
  {
    id: 'tesla', name: 'Tesla Spire', kind: 'zap', cost: 85, maxPlaced: 2,
    range: 300, damage: 9, rate: 2.2, arc: 360, sweep: 90, projSpeed: 0,
    aoe: 0, slow: 0.15, slowDur: 0.6, dot: 0, dotDur: 0, chain: 5, pierce: 0,
    unlock: { meta: 'unlock_tesla' }, color: '#7d9bb3',
    desc: 'Lightning that chains through five skeletons in every direction. The great cleanup turret.',
  },
  {
    id: 'rail', name: 'Widow Rail', kind: 'sniper', cost: 90, maxPlaced: 1,
    range: 420, damage: 72, rate: 0.4, arc: 35, sweep: 20, projSpeed: 1700,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 8,
    unlock: { meta: 'unlock_rail' }, color: '#9a8f7a',
    desc: 'A piercing rail spike down one long lane. Deletes brutes, shields and bosses in a line.',
  },
  {
    id: 'acid', name: 'Bile Lobber', kind: 'acid', cost: 75, maxPlaced: 2,
    range: 320, damage: 6, rate: 0.8, arc: 70, sweep: 35, projSpeed: 460,
    aoe: 88, slow: 0.2, slowDur: 1.5, dot: 11, dotDur: 4, chain: 0, pierce: 0,
    unlock: { map: 'hollow-bell' }, color: '#7d9b4f',
    desc: 'Acid puddles melt armor and keep eating bone long after the horde passes.',
  },
  {
    id: 'beam', name: 'Sunbeam Reliquary', kind: 'beam', cost: 120, maxPlaced: 1,
    range: 400, damage: 15, rate: 4, arc: 45, sweep: 30, projSpeed: 0,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 12,
    unlock: { map: 'hollow-bell' }, color: '#d8c690',
    desc: 'A sustained beam of grave-sunlight that spears through the whole lane. Burns ghosts solid.',
  },
  {
    id: 'shredder', name: 'Bone Shredder', kind: 'shredder', cost: 65, maxPlaced: 2,
    range: 250, damage: 7, rate: 5, arc: 360, sweep: 180, projSpeed: 0,
    aoe: 250, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    unlock: { map: 'moonlit-mausoleum' }, color: '#a8a29a',
    desc: 'Spinning blades chew everything that walks past. Park it on the road\'s shoulder at a bend.',
  },
  {
    id: 'nova', name: 'Soul Nova', kind: 'nova', cost: 110, maxPlaced: 1,
    range: 290, damage: 30, rate: 0.5, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 290, slow: 0.3, slowDur: 1.2, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    unlock: { meta: 'unlock_nova' }, color: '#b39a7d',
    desc: 'Periodic shockwave in every direction. One nova on a loop covers the road twice.',
  },
  {
    id: 'holy', name: 'Chapel Bell', kind: 'holy', cost: 100, maxPlaced: 1,
    range: 320, damage: 14, rate: 0.7, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 320, slow: 0.9, slowDur: 0.7, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    unlock: { map: 'sunken-king' }, color: '#c8b280',
    desc: 'Each toll stuns the dead around it and cracks ghost and shield alike. Small mercy, often.',
  },
];

// ---------------------------------------------------------------------------
// ENEMIES — counters matter: armor blunts fast small hits, shields block the
// front, ghosts phase through physical shots, necros refill the horde.
// ---------------------------------------------------------------------------

export const ENEMIES = [
  {
    id: 'skeleton', name: 'Skeleton', hp: 12, speed: 68, reward: 0.25,
    damage: 1, scale: 1, fromWave: 1, behavior: 'normal', armor: 0,
    desc: 'The horde itself. One is nothing. Three hundred is a weather event.',
  },
  {
    id: 'runner', name: 'Swiftbones', hp: 9, speed: 128, reward: 0.3,
    damage: 1, scale: 0.92, fromWave: 2, behavior: 'runner', armor: 0,
    desc: 'Runs the road before your sweep comes back around. Frost and tesla food.',
  },
  {
    id: 'armored', name: 'Rustguard', hp: 34, speed: 58, reward: 0.55,
    damage: 2, scale: 1.05, fromWave: 3, behavior: 'armored', armor: 3,
    desc: 'Flat armor eats small fast hits. Answer with cannons, fire or acid.',
  },
  {
    id: 'bomber', name: 'Powderkeg Bones', hp: 16, speed: 92, reward: 0.45,
    damage: 3, scale: 1, fromWave: 4, behavior: 'bomber', armor: 0,
    desc: 'Explodes when killed, damaging skeletons around it — and costing triple if it leaks.',
  },
  {
    id: 'brute', name: 'Ogre Skeleton', hp: 175, speed: 55, reward: 2.2,
    damage: 5, scale: 1.45, fromWave: 4, behavior: 'brute', armor: 1,
    desc: 'A walking wall of bone. Rail spikes and focused fire, or it walks through.',
  },
  {
    id: 'shield', name: 'Tombshield', hp: 58, speed: 62, reward: 0.8,
    damage: 2, scale: 1.1, fromWave: 5, behavior: 'shield', armor: 4,
    desc: 'Its shield blocks hits from the front. Crossfire, novas and bells ignore it.',
  },
  {
    id: 'necro', name: 'Necromancer', hp: 85, speed: 60, reward: 2.5,
    damage: 2, scale: 1.08, fromWave: 6, behavior: 'necro', armor: 0,
    desc: 'Raises fallen skeletons as it walks. Kill it first or fight the same wave twice.',
  },
  {
    id: 'ghost', name: 'Grave Wisp', hp: 27, speed: 105, reward: 0.9,
    damage: 2, scale: 0.95, fromWave: 7, behavior: 'ghost', armor: 0,
    desc: 'Phases in and out — bolts and shells often pass through. Zap, beam, frost and holy hold it.',
  },
  {
    id: 'direwolf', name: 'Dire Wolf Skeleton', hp: 22, speed: 118, reward: 0.6,
    damage: 2, scale: 1.02, fromWave: 6, behavior: 'runner', armor: 1,
    desc: 'Fast, tough, and it does not stop for anything short of a wall of fire.',
  },
  {
    id: 'golden_skeleton', name: 'Golden Skeleton', hp: 34, speed: 115, reward: 40,
    damage: 0, scale: 1, fromWave: 99, behavior: 'runner', armor: 0,
    desc: 'Portal-spawned bonus runner. Catch it for a fortune; it never harms the gate.',
  },
  {
    id: 'grave_king', name: 'The Grave King', hp: 2600, speed: 55, reward: 60,
    damage: 25, scale: 2.3, fromWave: 5, behavior: 'boss', armor: 2,
    desc: 'He does not hurry. He does not need to. Everything you own, pointed at him, now.',
  },
];

// ---------------------------------------------------------------------------
// ABILITIES — active panic buttons during a wave. Timing beats panic.
// ---------------------------------------------------------------------------

export const ABILITIES = [
  {
    id: 'missile', name: 'Grave Missile', kind: 'missile', cooldown: 35,
    radius: 155, damage: 230,
    desc: 'One heavy missile where you tap. The reliable lane-saver.',
  },
  {
    id: 'soul_nova', name: 'Soul Nova', kind: 'nova', cooldown: 50,
    radius: 270, damage: 150,
    desc: 'A shockwave of restless souls that also slows everything it touches.',
  },
  {
    id: 'deep_freeze', name: 'Deep Freeze', kind: 'freeze', cooldown: 45,
    radius: 310, damage: 25,
    desc: 'Freezes a whole stretch of road solid for 3.5 seconds. Buy your line time.',
  },
  {
    id: 'meteor', name: 'Falling Star', kind: 'meteor', cooldown: 70,
    radius: 210, damage: 150,
    desc: 'Calls a meteor onto the densest part of the horde. Aim where they will be.',
  },
];

// ---------------------------------------------------------------------------
// META_UPGRADES — permanent, bought with meta currency earned win or lose.
// Unlocks first (new turrets change runs), then compounding stats.
// ---------------------------------------------------------------------------

export const META_UPGRADES = [
  {
    id: 'unlock_tesla', name: 'Tesla Spire', max: 1, baseCost: 60, growth: 1,
    desc: 'Unlock the Tesla Spire turret forever.', perLevel: { 'unlockWeapon:tesla': 1 },
  },
  {
    id: 'unlock_rail', name: 'Widow Rail', max: 1, baseCost: 90, growth: 1,
    desc: 'Unlock the Widow Rail turret forever.', perLevel: { 'unlockWeapon:rail': 1 },
  },
  {
    id: 'unlock_nova', name: 'Soul Nova', max: 1, baseCost: 140, growth: 1,
    desc: 'Unlock the Soul Nova turret forever.', perLevel: { 'unlockWeapon:nova': 1 },
  },
  {
    id: 'war_chest', name: 'War Chest', max: 5, baseCost: 40, growth: 1.6,
    desc: '+25 starting coins on every map.', perLevel: { startCoins: 25 },
  },
  {
    id: 'gate_reinforcement', name: 'Gate Reinforcement', max: 5, baseCost: 40, growth: 1.6,
    desc: '+5 gate health on every map.', perLevel: { health: 5 },
  },
  {
    id: 'sharpened_bone', name: 'Sharpened Bone', max: 8, baseCost: 50, growth: 1.55,
    desc: 'All turrets deal +6% damage.', perLevel: { damagePct: 6 },
  },
  {
    id: 'quick_hands', name: 'Quick Hands', max: 8, baseCost: 50, growth: 1.55,
    desc: 'All turrets fire +4% faster.', perLevel: { ratePct: 4 },
  },
  {
    id: 'tall_towers', name: 'Tall Towers', max: 5, baseCost: 55, growth: 1.6,
    desc: 'All turrets gain +3% range.', perLevel: { rangePct: 3 },
  },
  {
    id: 'grave_robber', name: 'Grave Robber', max: 6, baseCost: 45, growth: 1.6,
    desc: 'Kills pay +8% more coins.', perLevel: { coinPct: 8 },
  },
  {
    id: 'eager_spirits', name: 'Eager Spirits', max: 5, baseCost: 50, growth: 1.6,
    desc: 'Abilities recharge 6% faster.', perLevel: { abilityCdPct: 6 },
  },
  {
    id: 'scrap_dealer', name: 'Scrap Dealer', max: 4, baseCost: 35, growth: 1.5,
    desc: 'Selling a turret refunds +5% more of its cost.', perLevel: { sellPct: 5 },
  },
  {
    id: 'coin_hoard', name: 'Coin Hoard', max: 5, baseCost: 60, growth: 1.65,
    desc: 'Earn 2% interest on unspent coins after each wave.', perLevel: { interestPct: 2 },
  },
  {
    id: 'war_garrisons', name: 'War Garrisons', max: 4, baseCost: 55, growth: 1.75,
    desc: '+1 max placed cap for every turret type.', perLevel: { turretCap: 1 },
  },
  {
    id: 'soul_harvester', name: 'Soul Harvester', max: 6, baseCost: 45, growth: 1.55,
    desc: 'Earn +15% more Bones from every run, win or lose.', perLevel: { metaPct: 15 },
  },
];

// ---------------------------------------------------------------------------
// Wave plans
// ---------------------------------------------------------------------------

// Relative share of each enemy once fully ramped in. Skeletons always remain
// the bulk of the horde; specials season it, they never replace it.
const MIX_SHARE = {
  skeleton: 0.50, runner: 0.16, armored: 0.11, bomber: 0.06, brute: 0.04,
  shield: 0.06, necro: 0.025, ghost: 0.055, direwolf: 0.055,
};

function mapIndex(map) {
  if (!map) return 0;
  const id = typeof map === 'string' ? map : map.id;
  const i = MAPS.findIndex((m) => m.id === id);
  return i < 0 ? 0 : i;
}

/**
 * Plan one wave.
 * Brutal incremental curve: first run overwhelms fast, funding permanent Bones upgrades.
 */
export function wavePlan(map, wave, endless = false) {
  const idx = mapIndex(map);
  const w = Math.max(1, Math.floor(wave) || 1);

  // Dense living river right from Wave 1 (380+ skeletons pouring down all branches).
  const growth = w <= 10 ? Math.pow(1.20, w - 1) : Math.pow(1.20, 9) * Math.pow(1.13, w - 10);
  const total = Math.min(2800, Math.round(380 * growth * (1 + idx * 0.12)));

  // Fast squad-style flooding interval — engine bursts squads per tick for tight horde feel.
  const interval = Math.max(0.032, 0.115 - w * 0.007 - idx * 0.004);

  // Toughness outruns an un-upgraded opening line so meta upgrades feel transformative.
  let hpMul = (1.32 + (w - 1) * 0.34) * (1 + idx * 0.35);
  if (w > 10) hpMul *= Math.pow(1.22, w - 10);
  if (endless && w <= 10) hpMul *= 1.15;

  const speedMul = Math.min(1.5, 1.08 + (w - 1) * 0.02 + idx * 0.025);

  // Bosses: campaign waves 5 (x1) and 10 (x2); endless every 5 waves, growing.
  let boss = 0;
  if (w % 5 === 0) boss = endless || w > 10 ? 1 + Math.floor(w / 10) : (w === 10 ? 2 : 1);

  // Mix: specials arrive earlier so multi-lane choke setups matter right away.
  const effectiveWave = w + idx * 2;
  const mix = [];
  let weightSum = 0;
  for (const e of ENEMIES) {
    const share = MIX_SHARE[e.id];
    if (!share || effectiveWave < e.fromWave) continue;
    const ramp = Math.min(1, (effectiveWave - e.fromWave + 2) / 3.5);
    const weight = share * ramp;
    mix.push({ enemy: e.id, weight });
    weightSum += weight;
  }
  for (const m of mix) m.weight /= weightSum;

  return { total, interval, mix, hpMul, speedMul, boss };
}

// ---------------------------------------------------------------------------
// Turret upgrading (levels 1..5)
// ---------------------------------------------------------------------------

function resolveWeapon(weapon) {
  if (weapon && typeof weapon === 'object') return weapon;
  return WEAPONS.find((w) => w.id === weapon) || WEAPONS[0];
}

/**
 * Stats for a turret at a level. Accepts a weapon object or id.
 * Damage compounds hardest (upgrading a good spot beats spamming new ones),
 * range/rate grow gently, control effects deepen, chain/pierce step up.
 */
export function turretStats(weapon, level) {
  const base = resolveWeapon(weapon);
  const lvl = Math.min(5, Math.max(1, Math.floor(level) || 1));
  const n = lvl - 1;
  return {
    ...base,
    level: lvl,
    damage: base.damage * Math.pow(1.45, n),
    range: base.range * Math.pow(1.06, n),
    rate: base.rate * Math.pow(1.12, n),
    aoe: base.aoe ? base.aoe * Math.pow(1.1, n) : 0,
    slow: base.slow ? Math.min(0.85, base.slow + 0.04 * n) : 0,
    slowDur: base.slowDur ? base.slowDur * Math.pow(1.15, n) : 0,
    dot: base.dot ? base.dot * Math.pow(1.45, n) : 0,
    chain: base.chain ? base.chain + Math.floor(n / 2) + (lvl === 5 ? 1 : 0) : 0,
    pierce: base.pierce ? base.pierce + (lvl >= 3 ? 1 : 0) + (lvl >= 5 ? 2 : 0) : 0,
    sweep: base.sweep * Math.pow(1.08, n),
  };
}

/** Cost to upgrade from `level` to `level + 1`. Infinity at max level (5). */
export function upgradeCost(weapon, level) {
  const base = resolveWeapon(weapon);
  const lvl = Math.floor(level) || 1;
  if (lvl >= 5) return Infinity;
  return Math.round(base.cost * 0.9 * Math.pow(1.55, lvl - 1));
}
