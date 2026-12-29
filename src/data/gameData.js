// Graveyard Defense — all design data & balance (see CONTRACT.md for the API).
//
// Conventions the engine can rely on:
//  - World is 1920x1080 per map. Routes are full spawn -> exit polylines inside it.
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
// MAPS — 5 campaign graveyards, each with a unique mechanic.
// ---------------------------------------------------------------------------

export const MAPS = [
  {
    id: 'boot-hill',
    name: 'Boot Hill Hollow',
    desc: 'One winding dirt road through the old plots. Dig pit traps in the road and let the horde fall in.',
    waves: 10,
    startCoins: 175, // ~7 ballistas, or a mixed opening line
    health: 20,
    unlockAfter: null,
    palette: {
      wall: '#4c5a3d', wallDark: '#37422c', path: '#9a7d55', pathEdge: '#7a6242',
      pathLight: '#b09468', accent: '#c8b280', decor: '#6b7a52',
    },
    // Gentle S-curve: two bends make natural kill zones on the inside corners.
    routes: [
      [
        [0, 560], [300, 560], [470, 470], [580, 320], [760, 250], [980, 270],
        [1120, 420], [1180, 640], [1330, 780], [1560, 790], [1720, 680], [1920, 620],
      ],
    ],
    islands: [
      [330, 350, 85], [620, 520, 80], [900, 480, 90], [1080, 180, 75],
      [1420, 560, 85], [1650, 880, 80], [240, 790, 75], [1050, 930, 80],
    ],
    mechanic: {
      type: 'burrow',
      name: 'Gravedigger Pits',
      desc: 'Dig pit traps directly on the road. Each pit swallows skeletons until it fills up.',
      cost: 30, capacity: 25, radius: 55,
    },
  },
  {
    id: 'flooded-crypts',
    name: 'The Flooded Crypts',
    desc: 'Two drowned tunnels converge on the gate. The floodgates burst on a timer — time your line around the surge.',
    waves: 10,
    startCoins: 200,
    health: 20,
    unlockAfter: 'boot-hill',
    palette: {
      wall: '#3f4a44', wallDark: '#2c352f', path: '#8a7355', pathEdge: '#6b5840',
      pathLight: '#a3895f', accent: '#7d9b8a', decor: '#55665a',
    },
    // Two full routes (upper + lower tunnel) merging into one exit corridor.
    routes: [
      [
        [0, 210], [340, 210], [560, 300], [720, 470], [980, 500], [1240, 470],
        [1480, 520], [1700, 540], [1920, 540],
      ],
      [
        [0, 870], [340, 870], [560, 780], [720, 610], [980, 580], [1240, 610],
        [1480, 560], [1700, 540], [1920, 540],
      ],
    ],
    islands: [
      [300, 440, 80], [300, 650, 80], [960, 300, 85], [960, 790, 85],
      [1300, 300, 75], [1300, 790, 75], [1620, 340, 80], [1620, 750, 80],
      [640, 540, 70],
    ],
    mechanic: {
      type: 'floodgate',
      name: 'Floodgate Surge',
      desc: 'Every 25 seconds the crypt gates burst, damaging skeletons in the flood zones and washing them back down the tunnel.',
      interval: 25,
      zones: [[760, 540, 210], [1500, 540, 190]],
      damage: 35, push: 130,
    },
  },
  {
    id: 'hollow-bell',
    name: 'Chapel of the Hollow Bell',
    desc: 'The road loops the old chapel. When the haunted bell tolls, every skeleton in earshot stops dead.',
    waves: 10,
    startCoins: 225,
    health: 25,
    unlockAfter: 'flooded-crypts',
    palette: {
      wall: '#54483a', wallDark: '#3d332a', path: '#a0815c', pathEdge: '#7d6547',
      pathLight: '#b89a6e', accent: '#b08d4f', decor: '#6e5f4a',
    },
    // Full loop around the chapel at centre, then out the east gate. A turret
    // near the loop covers the road twice.
    routes: [
      [
        [0, 540], [330, 540], [520, 430], [600, 250], [800, 150], [1080, 150],
        [1280, 260], [1340, 500], [1260, 740], [1040, 880], [760, 880],
        [580, 760], [560, 560], [700, 420], [960, 400], [1240, 430],
        [1500, 500], [1720, 540], [1920, 540],
      ],
    ],
    islands: [
      [960, 560, 95], [300, 300, 80], [300, 800, 80], [960, 300, 70],
      [1560, 300, 85], [1560, 800, 85], [150, 760, 65], [1780, 300, 70],
    ],
    mechanic: {
      type: 'bell',
      name: 'The Hollow Bell',
      desc: 'The chapel bell tolls every 30 seconds, stunning every skeleton within earshot.',
      interval: 30, radius: 520, stunDur: 2.5, x: 960, y: 560,
    },
  },
  {
    id: 'moonlit-mausoleum',
    name: 'Moonlit Mausoleum',
    desc: 'Two roads cross under a fat moon. Turrets standing in moonlight hit harder; skeletons caught in it wither.',
    waves: 10,
    startCoins: 250,
    health: 25,
    unlockAfter: 'hollow-bell',
    palette: {
      wall: '#414a4a', wallDark: '#2e3535', path: '#94805f', pathEdge: '#72604a',
      pathLight: '#ac9671', accent: '#c9c2a3', decor: '#5a6660',
    },
    // Crossing roads: both routes pass through the moonlit centre, so one
    // well-placed turret there works both hordes — and both hordes arrive
    // at the crossing at once.
    routes: [
      [
        [0, 200], [400, 240], [700, 380], [960, 540], [1220, 700], [1520, 820],
        [1920, 860],
      ],
      [
        [0, 880], [400, 840], [700, 700], [960, 540], [1220, 380], [1520, 260],
        [1920, 220],
      ],
    ],
    islands: [
      [480, 540, 80], [1440, 540, 80], [960, 270, 80], [960, 810, 80],
      [200, 540, 70], [1720, 540, 70], [620, 150, 65], [1300, 930, 65],
    ],
    mechanic: {
      type: 'moonlight',
      name: 'Moonlight Pools',
      desc: 'Turrets built in moonlight deal +35% damage. Skeletons crossing moonlight take +25% damage and move 15% slower.',
      zones: [[960, 540, 300], [480, 540, 265], [1440, 540, 265]],
      turretDamagePct: 35, enemyDamageTakenPct: 25, enemySlowPct: 15,
    },
  },
  {
    id: 'sunken-king',
    name: "The Sunken King's Gate",
    desc: 'Three grave roads, one gate, and portals that spit out golden skeletons. The old bridge does not hold forever.',
    waves: 10,
    startCoins: 275,
    health: 30,
    unlockAfter: 'moonlit-mausoleum',
    palette: {
      wall: '#4a3f35', wallDark: '#332b24', path: '#9c7f57', pathEdge: '#78603f',
      pathLight: '#b5966a', accent: '#c19a3f', decor: '#63543f',
    },
    // Three converging routes: north, centre (over the bridge), south.
    routes: [
      [
        [0, 160], [420, 160], [700, 260], [940, 430], [1180, 500], [1460, 520],
        [1700, 540], [1920, 540],
      ],
      [
        [0, 540], [380, 540], [660, 540], [960, 540], [1240, 540], [1460, 540],
        [1700, 540], [1920, 540],
      ],
      [
        [0, 920], [420, 920], [700, 820], [940, 650], [1180, 580], [1460, 560],
        [1700, 540], [1920, 540],
      ],
    ],
    islands: [
      [480, 350, 85], [480, 730, 85], [900, 270, 80], [900, 810, 80],
      [1330, 340, 80], [1330, 750, 80], [1680, 330, 75], [1680, 760, 75],
      [180, 350, 65],
    ],
    mechanic: {
      type: 'portal',
      name: 'Grave Portals',
      desc: 'Portals on each road periodically release a golden skeleton worth a fortune if you catch it. The centre bridge periodically collapses on the horde crossing it.',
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
    id: 'ballista', name: 'Bone Ballista', kind: 'stream', cost: 25,
    range: 310, damage: 5, rate: 4, arc: 70, sweep: 55, projSpeed: 760,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 2,
    unlock: null, color: '#b08954',
    desc: 'Cheap, fast bolts that punch through two skeletons. The backbone of every line.',
  },
  {
    id: 'cannon', name: 'Grave Cannon', kind: 'shell', cost: 60,
    range: 340, damage: 26, rate: 0.55, arc: 60, sweep: 35, projSpeed: 540,
    aoe: 72, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    unlock: null, color: '#6e5a44',
    desc: 'Slow shells that burst in a packed lane. Big hits shrug off armor.',
  },
  {
    id: 'frost', name: 'Frost Crypt', kind: 'frost', cost: 55,
    range: 300, damage: 3, rate: 2, arc: 80, sweep: 45, projSpeed: 620,
    aoe: 62, slow: 0.45, slowDur: 2.2, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    unlock: null, color: '#8fb3b8',
    desc: 'Chilling shards slow whole clumps. Put it before your kill zone, not in it.',
  },
  {
    id: 'flamer', name: 'Pyre Thrower', kind: 'cone', cost: 70,
    range: 270, damage: 4, rate: 5, arc: 50, sweep: 40, projSpeed: 0,
    aoe: 0, slow: 0, slowDur: 0, dot: 7, dotDur: 3, chain: 0, pierce: 0,
    unlock: { map: 'flooded-crypts' }, color: '#c06a35',
    desc: 'A cone of fire that sets the horde burning. Owns chokepoints; burn ignores armor.',
  },
  {
    id: 'mortar', name: 'Tomb Mortar', kind: 'mortar', cost: 95,
    range: 420, damage: 42, rate: 0.35, arc: 90, sweep: 25, projSpeed: 380,
    aoe: 112, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    unlock: { map: 'flooded-crypts' }, color: '#7a6a4f',
    desc: 'Lobs huge shells over walls at long range. Devastating where the road bends back on itself.',
  },
  {
    id: 'tesla', name: 'Tesla Spire', kind: 'zap', cost: 85,
    range: 300, damage: 9, rate: 2.2, arc: 360, sweep: 90, projSpeed: 0,
    aoe: 0, slow: 0.15, slowDur: 0.6, dot: 0, dotDur: 0, chain: 5, pierce: 0,
    unlock: { meta: 'unlock_tesla' }, color: '#7d9bb3',
    desc: 'Lightning that chains through five skeletons in every direction. The great cleanup turret.',
  },
  {
    id: 'rail', name: 'Widow Rail', kind: 'sniper', cost: 90,
    range: 420, damage: 72, rate: 0.4, arc: 35, sweep: 20, projSpeed: 1700,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 8,
    unlock: { meta: 'unlock_rail' }, color: '#9a8f7a',
    desc: 'A piercing rail spike down one long lane. Deletes brutes, shields and bosses in a line.',
  },
  {
    id: 'acid', name: 'Bile Lobber', kind: 'acid', cost: 75,
    range: 320, damage: 6, rate: 0.8, arc: 70, sweep: 35, projSpeed: 460,
    aoe: 88, slow: 0.2, slowDur: 1.5, dot: 11, dotDur: 4, chain: 0, pierce: 0,
    unlock: { map: 'hollow-bell' }, color: '#7d9b4f',
    desc: 'Acid puddles melt armor and keep eating bone long after the horde passes.',
  },
  {
    id: 'beam', name: 'Sunbeam Reliquary', kind: 'beam', cost: 120,
    range: 400, damage: 15, rate: 4, arc: 45, sweep: 30, projSpeed: 0,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 12,
    unlock: { map: 'hollow-bell' }, color: '#d8c690',
    desc: 'A sustained beam of grave-sunlight that spears through the whole lane. Burns ghosts solid.',
  },
  {
    id: 'shredder', name: 'Bone Shredder', kind: 'shredder', cost: 65,
    range: 250, damage: 7, rate: 5, arc: 360, sweep: 180, projSpeed: 0,
    aoe: 250, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    unlock: { map: 'moonlit-mausoleum' }, color: '#a8a29a',
    desc: 'Spinning blades chew everything that walks past. Park it on the road\'s shoulder at a bend.',
  },
  {
    id: 'nova', name: 'Soul Nova', kind: 'nova', cost: 110,
    range: 290, damage: 30, rate: 0.5, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 290, slow: 0.3, slowDur: 1.2, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    unlock: { meta: 'unlock_nova' }, color: '#b39a7d',
    desc: 'Periodic shockwave in every direction. One nova on a loop covers the road twice.',
  },
  {
    id: 'holy', name: 'Chapel Bell', kind: 'holy', cost: 100,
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
];

// ---------------------------------------------------------------------------
// Wave plans
// ---------------------------------------------------------------------------

// Relative share of each enemy once fully ramped in. Skeletons always remain
// the bulk of the horde; specials season it, they never replace it.
const MIX_SHARE = {
  skeleton: 0.52, runner: 0.13, armored: 0.1, bomber: 0.06, brute: 0.035,
  shield: 0.06, necro: 0.02, ghost: 0.055, direwolf: 0.05,
};

function mapIndex(map) {
  if (!map) return 0;
  const id = typeof map === 'string' ? map : map.id;
  const i = MAPS.findIndex((m) => m.id === id);
  return i < 0 ? 0 : i;
}

/**
 * Plan one wave.
 * @param {object|string} map  a MAPS entry (or its id)
 * @param {number} wave        1-based wave number
 * @param {boolean} endless    endless mode (waves continue past the campaign 10)
 * @returns {{total:number, interval:number, mix:Array<{enemy:string,weight:number}>,
 *            hpMul:number, speedMul:number, boss:number}}
 *   total = regular enemies to spawn (bosses are extra, see `boss` count),
 *   interval = seconds between spawns, mix weights sum to ~1.
 */
export function wavePlan(map, wave, endless = false) {
  const idx = mapIndex(map);
  const w = Math.max(1, Math.floor(wave) || 1);

  // Count: ~300 on wave 1, ~1,230 by campaign wave 10, more on later maps.
  // Endless keeps growing but a touch slower so spawn interval can floor out.
  const growth = w <= 10 ? Math.pow(1.16, w - 1) : Math.pow(1.16, 9) * Math.pow(1.11, w - 10);
  const taper = w === 1 ? 0.78 : w === 2 ? 0.88 : w === 3 ? 0.95 : 1;
  const total = Math.min(2400, Math.round(300 * growth * taper * (1 + idx * 0.08))); // cap: phone perf, HP keeps scaling

  // Spawn pacing: wave 1 trickles in over ~40s; late waves are a solid river.
  const interval = Math.max(0.038, 0.14 - w * 0.008 - idx * 0.004);

  // Toughness: placement/upgrades must matter, so HP outgrows raw count.
  // Later maps start tougher; endless compounds hard past wave 10.
  let hpMul = (1 + (w - 1) * 0.24) * (1 + idx * 0.26);
  if (w > 10) hpMul *= Math.pow(1.17, w - 10);
  if (endless && w <= 10) hpMul *= 1.1; // endless runs slightly hotter from the start

  const speedMul = Math.min(1.35, 1 + (w - 1) * 0.015 + idx * 0.02);

  // Bosses: campaign waves 5 (x1) and 10 (x2); endless every 5 waves, growing.
  let boss = 0;
  if (w % 5 === 0) boss = endless || w > 10 ? 1 + Math.floor(w / 10) : (w === 10 ? 2 : 1);

  // Mix: an enemy joins at fromWave (earlier on later maps, which assume a
  // fuller arsenal) and ramps to its full share over ~4 waves.
  const effectiveWave = w + idx * 2;
  const mix = [];
  let weightSum = 0;
  for (const e of ENEMIES) {
    const share = MIX_SHARE[e.id];
    if (!share || effectiveWave < e.fromWave) continue;
    const ramp = Math.min(1, (effectiveWave - e.fromWave + 2) / 4);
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
