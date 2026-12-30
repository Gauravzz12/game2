// Horde Defense — all design data & balance (see CONTRACT.md for the API).
//
// Conventions the engine can rely on:
//  - World is 1920x1080 in landscape (WORLD_L) or 1080x1720 in portrait (WORLD_P).
//    Routes are full spawn -> exit polylines inside it; orientMap(map, portrait) maps them.
//  - Colors are '#rrggbb' strings (canvas fillStyle / CSS friendly; convert for Phaser Graphics).
//  - Enemy `reward` may be fractional: coins are a float economy, display floored.
//  - wavePlan().boss is a COUNT of boss enemies to spawn that wave (0 = none),
//    and wavePlan().bossId specifies which boss enemy definition to use.
//  - wavePlan().mix excludes bosses and the portal-only golden skeleton.
//  - META_UPGRADES[].perLevel is { effectKey: valuePerLevel }; pct values are
//    percentage points (damagePct: 6 means +6% per level; abilityCdPct: 6 means
//    cooldowns 6% shorter per level).
//  - upgradeCost(weapon, 5) returns Infinity (already max level).
//  - overclockCost(weapon) returns the coin cost for a Level 5 POWER/RAPID spec.

// ---------------------------------------------------------------------------
// WORLD & ORIENTATION — adaptive landscape (1920x1080) & portrait (1080x1720).
// ---------------------------------------------------------------------------

export const WORLD_L = { w: 1920, h: 1080 };
export const WORLD_P = { w: 1080, h: 1720 };

export function orientPoint(x, y, portrait) {
  return portrait ? [Math.round(y), Math.round(x * (WORLD_P.h / WORLD_L.w))] : [x, y];
}

function orientCoordList(list) {
  return list.map((entry) => {
    if (Array.isArray(entry) && entry.length >= 2 && typeof entry[0] === 'number' && typeof entry[1] === 'number') {
      const [ox, oy] = orientPoint(entry[0], entry[1], true);
      return entry.length > 2 ? [ox, oy, ...entry.slice(2)] : [ox, oy];
    }
    if (entry && typeof entry === 'object' && entry.x != null && entry.y != null) {
      const [ox, oy] = orientPoint(entry.x, entry.y, true);
      return { ...entry, x: ox, y: oy };
    }
    return entry;
  });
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
      mechanic.zones = orientCoordList(mechanic.zones);
    }
    if (Array.isArray(mechanic.vents)) {
      mechanic.vents = orientCoordList(mechanic.vents);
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
// MAPS — 10 multi-biome realms across 6 biomes, each with a unique mechanic.
// Every island sits inside [90..1830] x [90..990] with distToRoutes >= 84.
// ---------------------------------------------------------------------------

export const MAPS = [
  {
    id: 'boot-hill',
    name: 'Boot Hill Hollow',
    biome: 'graveyard',
    difficulty: 'HARD',
    desc: 'Three carved canyon tunnels split and merge past sunken bone ridges. Hold every choke with capped turret pads.',
    waves: 10,
    startCoins: 175,
    health: 16,
    unlockAfter: null,
    bossId: 'grave_king',
    palette: {
      wall: '#2f3834', wallDark: '#1d2421', path: '#5c4a38', pathEdge: '#2e241b',
      pathLight: '#735e48', accent: '#d8b664', decor: '#3e4c42',
    },
    routes: [
      [[0, 200], [340, 200], [560, 280], [820, 210], [1160, 210], [1400, 340], [1640, 480], [1920, 520]],
      [[0, 540], [300, 540], [520, 450], [740, 560], [1040, 560], [1260, 460], [1480, 540], [1920, 520]],
      [[0, 880], [360, 880], [640, 800], [880, 880], [1220, 860], [1460, 700], [1640, 560], [1920, 520]],
    ],
    islands: [
      [250, 370, 56], [460, 120, 54], [690, 370, 62], [960, 385, 62],
      [1210, 345, 56], [1560, 305, 56], [240, 710, 56], [560, 645, 58],
      [880, 710, 62], [1180, 705, 60], [1480, 855, 54], [1740, 360, 56],
      [1740, 690, 56], [1030, 110, 54],
    ],
    mechanic: {
      type: 'burrow',
      trapId: 'burrow-pit',
      name: 'Spiked Pit Traps',
      desc: 'Dig spiked pit holes directly on the road. Each hole swallows skeletons until full.',
      cost: 35, capacity: 22, radius: 52,
    },
  },
  {
    id: 'abyssal-reef',
    name: 'Abyssal Reef Trench',
    biome: 'undersea',
    difficulty: 'HARD',
    desc: 'Three diverging seabed trenches weave between coral ridges as tidal undertows surge every 22 seconds.',
    waves: 10,
    startCoins: 185,
    health: 16,
    unlockAfter: null,
    bossId: 'leviathan',
    palette: {
      wall: '#1b2d38', wallDark: '#101c24', path: '#4e4a3d', pathEdge: '#23241e',
      pathLight: '#635e4e', accent: '#76b2ad', decor: '#27404c',
    },
    routes: [
      [[0, 220], [320, 220], [540, 390], [740, 440], [980, 260], [1260, 220], [1420, 380], [1660, 470], [1920, 540]],
      [[0, 540], [380, 540], [740, 540], [1080, 540], [1420, 540], [1700, 540], [1920, 540]],
      [[0, 860], [320, 860], [540, 690], [740, 640], [980, 820], [1260, 860], [1420, 700], [1660, 610], [1920, 540]],
    ],
    islands: [
      [180, 380, 56], [180, 700, 56], [490, 175, 56], [490, 905, 56],
      [760, 220, 58], [760, 860, 58], [1080, 395, 62], [1080, 685, 62],
      [1300, 395, 56], [1300, 685, 56], [1540, 270, 58], [1540, 810, 58],
      [1740, 360, 56], [1740, 720, 56],
    ],
    mechanic: {
      type: 'undertow',
      name: 'Tidal Undertow',
      interval: 22,
      zones: [[740, 540, 210], [1420, 540, 200]],
      damage: 36,
      push: 155,
      desc: 'Ocean currents surge every 22s, damaging & pushing sea hordes back.',
    },
  },
  {
    id: 'ember-caldera',
    name: 'Ember Caldera',
    biome: 'volcano',
    difficulty: 'HARD',
    desc: 'Three charred lava-rim trails converge across active vents that erupt in scorching magma geysers.',
    waves: 10,
    startCoins: 195,
    health: 16,
    unlockAfter: null,
    bossId: 'molten_titan',
    palette: {
      wall: '#2c2524', wallDark: '#1a1514', path: '#50423b', pathEdge: '#271f1b',
      pathLight: '#66544b', accent: '#d87b3a', decor: '#3d312e',
    },
    routes: [
      [[0, 170], [360, 170], [640, 320], [900, 390], [1080, 490], [1360, 470], [1640, 520], [1920, 540]],
      [[0, 540], [380, 540], [660, 540], [1080, 540], [1360, 540], [1660, 540], [1920, 540]],
      [[0, 910], [360, 910], [640, 760], [900, 690], [1080, 590], [1360, 610], [1640, 560], [1920, 540]],
    ],
    islands: [
      [250, 355, 58], [250, 725, 58], [460, 390, 56], [460, 690, 56],
      [780, 210, 58], [780, 870, 58], [1040, 260, 60], [1040, 820, 60],
      [1290, 320, 58], [1290, 760, 58], [1540, 350, 58], [1540, 730, 58],
      [1760, 360, 54], [1760, 720, 54],
    ],
    mechanic: {
      type: 'geyser',
      name: 'Magma Geysers',
      interval: 20,
      zones: [[640, 320, 175], [1080, 540, 200], [640, 760, 175]],
      damage: 45,
      dot: 14,
      dotDur: 3,
      desc: 'Caldera vents erupt every 20s, scorching enemies caught over the fissures.',
    },
  },
  {
    id: 'flooded-crypts',
    name: 'The Flooded Crypts',
    biome: 'graveyard',
    difficulty: 'BRUTAL',
    desc: 'Four drowned shafts pour into twin flood basins before the gate. Time the surge.',
    waves: 10,
    startCoins: 210,
    health: 18,
    unlockAfter: 'boot-hill',
    bossId: 'grave_king',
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
    id: 'sunken-galleon',
    name: 'Sunken Galleon Shoals',
    biome: 'undersea',
    difficulty: 'BRUTAL',
    desc: 'Four wreck trenches funnel past a shattered galleon hull. Open abyssal whirlpools to swallow the horde.',
    waves: 10,
    startCoins: 225,
    health: 18,
    unlockAfter: 'abyssal-reef',
    bossId: 'leviathan',
    palette: {
      wall: '#1f2e36', wallDark: '#131d24', path: '#4b493c', pathEdge: '#23221c',
      pathLight: '#615e4e', accent: '#c49d56', decor: '#2c414b',
    },
    routes: [
      [[0, 150], [400, 150], [740, 220], [1080, 370], [1380, 480], [1680, 525], [1920, 540]],
      [[0, 420], [340, 420], [660, 470], [960, 470], [1300, 510], [1680, 535], [1920, 540]],
      [[0, 660], [340, 660], [660, 610], [960, 610], [1300, 570], [1680, 545], [1920, 540]],
      [[0, 930], [400, 930], [740, 860], [1080, 710], [1380, 600], [1680, 555], [1920, 540]],
    ],
    islands: [
      [250, 285, 56], [250, 795, 56], [560, 315, 56], [560, 765, 56],
      [800, 360, 54], [800, 720, 54], [1020, 175, 58], [1020, 905, 58],
      [1290, 285, 58], [1290, 795, 58], [1540, 345, 58], [1540, 735, 58],
      [1760, 360, 54], [1760, 720, 54],
    ],
    mechanic: {
      type: 'whirlpool',
      trapId: 'whirlpool-trap',
      name: 'Abyssal Whirlpools',
      cost: 40,
      capacity: 24,
      radius: 54,
      desc: 'Open vortex holes on the seabed road to swallow sea hordes.',
    },
  },
  {
    id: 'frostbite-glacier',
    name: 'Frostbite Glacier',
    biome: 'tundra',
    difficulty: 'BRUTAL',
    desc: 'Twin glacial switchbacks wind through carved slate ice. Every 24 seconds a blizzard chills the whole valley.',
    waves: 10,
    startCoins: 235,
    health: 18,
    unlockAfter: 'ember-caldera',
    bossId: 'frost_lord',
    palette: {
      wall: '#273640', wallDark: '#172229', path: '#424d54', pathEdge: '#22292e',
      pathLight: '#55626b', accent: '#99c2cc', decor: '#364a57',
    },
    routes: [
      [[0, 210], [380, 210], [560, 420], [820, 420], [1020, 190], [1340, 190], [1500, 440], [1700, 520], [1920, 540]],
      [[0, 870], [380, 870], [560, 660], [820, 660], [1020, 890], [1340, 890], [1500, 640], [1700, 560], [1920, 540]],
    ],
    islands: [
      [250, 390, 58], [250, 690, 58], [320, 540, 58], [660, 240, 60],
      [660, 840, 60], [720, 540, 60], [1160, 340, 62], [1160, 740, 62],
      [1120, 540, 62], [1340, 490, 56], [1560, 250, 58], [1560, 830, 58],
      [1760, 355, 56], [1760, 725, 56],
    ],
    mechanic: {
      type: 'blizzard',
      name: 'Blizzard Gust',
      interval: 24,
      dur: 5,
      slow: 0.45,
      damage: 18,
      desc: 'Freezing squalls sweep the glacier every 24s, chilling & damaging all foes.',
    },
  },
  {
    id: 'overgrown-ziggurat',
    name: 'Overgrown Ziggurat',
    biome: 'jungle',
    difficulty: 'SAVAGE',
    desc: 'Three tangled clay trails wind past sunken temple stones. Plant briar snares to trap raiding packs.',
    waves: 10,
    startCoins: 255,
    health: 20,
    unlockAfter: 'flooded-crypts',
    bossId: 'grave_king',
    palette: {
      wall: '#263326', wallDark: '#161f16', path: '#624133', pathEdge: '#2e1d16',
      pathLight: '#7a5241', accent: '#95b259', decor: '#354833',
    },
    routes: [
      [[0, 180], [360, 180], [600, 320], [920, 180], [1240, 260], [1460, 440], [1700, 520], [1920, 540]],
      [[0, 540], [300, 540], [540, 620], [820, 470], [1100, 600], [1380, 500], [1680, 540], [1920, 540]],
      [[0, 900], [360, 900], [660, 800], [960, 900], [1260, 800], [1500, 640], [1700, 560], [1920, 540]],
    ],
    islands: [
      [250, 360, 58], [250, 720, 58], [520, 435, 54], [690, 650, 56],
      [960, 360, 60], [960, 720, 60], [1230, 405, 56], [1260, 665, 54],
      [1520, 275, 58], [1520, 805, 58], [1740, 360, 56], [1740, 720, 56],
      [620, 145, 52], [680, 940, 52],
    ],
    mechanic: {
      type: 'briar',
      trapId: 'briar-trap',
      name: 'Briar Snares',
      cost: 38,
      capacity: 26,
      radius: 52,
      desc: 'Plant thorny pit snares on the clay trail to entangle & swallow raiders.',
    },
  },
  {
    id: 'scorched-dunes',
    name: 'Scorched Sun Dunes',
    biome: 'desert',
    difficulty: 'SAVAGE',
    desc: 'Crossed sandstone roads collide in quicksand basins that slow and grind desert swarms down.',
    waves: 10,
    startCoins: 270,
    health: 20,
    unlockAfter: 'sunken-galleon',
    bossId: 'dune_pharaoh',
    palette: {
      wall: '#3e2e22', wallDark: '#261b13', path: '#6b5338', pathEdge: '#332618',
      pathLight: '#826546', accent: '#d8b25a', decor: '#523d2c',
    },
    routes: [
      [[0, 200], [360, 240], [640, 540], [900, 700], [1160, 720], [1480, 820], [1920, 840]],
      [[0, 540], [360, 540], [640, 540], [920, 540], [1200, 540], [1540, 540], [1920, 540]],
      [[0, 880], [360, 840], [640, 540], [900, 380], [1160, 360], [1480, 260], [1920, 240]],
    ],
    islands: [
      [250, 385, 56], [250, 695, 56], [620, 220, 60], [620, 860, 60],
      [880, 200, 58], [880, 880, 58], [1140, 170, 58], [1140, 910, 58],
      [1420, 405, 56], [1420, 675, 56], [1660, 380, 58], [1660, 700, 58],
      [1760, 115, 52], [1760, 965, 52],
    ],
    mechanic: {
      type: 'quicksand',
      name: 'Quicksand Basins',
      zones: [[640, 540, 210], [1160, 360, 180], [1160, 720, 180]],
      slowPct: 45,
      dps: 12,
      desc: 'Shifting sand basins drag enemies to a crawl and wear them down.',
    },
  },
  {
    id: 'hollow-bell',
    name: 'Chapel of the Hollow Bell',
    biome: 'graveyard',
    difficulty: 'RELENTLESS',
    desc: 'Twin roads wrap the haunted chapel twice. When the bell tolls, the dead freeze.',
    waves: 10,
    startCoins: 285,
    health: 22,
    unlockAfter: 'frostbite-glacier',
    bossId: 'grave_king',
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
      [150, 540, 52], [1540, 165, 54],
    ],
    mechanic: {
      type: 'bell',
      name: 'The Hollow Bell',
      desc: 'The chapel bell tolls every 30 seconds, stunning every skeleton within earshot.',
      interval: 30, radius: 520, stunDur: 2.5, x: 940, y: 580,
    },
  },
  {
    id: 'sunken-king',
    name: 'The Obsidian Throne',
    biome: 'volcano',
    difficulty: 'NIGHTMARE',
    desc: 'Three volcanic siege roads, portal ambushers, and a collapsing bridge. Only overclocked garrisons survive.',
    waves: 10,
    startCoins: 315,
    health: 24,
    unlockAfter: 'scorched-dunes',
    bossId: 'molten_titan',
    palette: {
      wall: '#231f21', wallDark: '#141112', path: '#453b37', pathEdge: '#201b19',
      pathLight: '#594c46', accent: '#e0a243', decor: '#332c2e',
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
// WEAPONS — 23 turrets across 6 biomes.
// aimMode: 'fixed' | 'sweep' | 'track' | 'aura' | 'spin'
// biomeNative: true grants free play inside maps matching `biome`.
// ---------------------------------------------------------------------------

export const WEAPONS = [
  // Starters (5)
  {
    id: 'ballista', name: 'Bone Ballista', shortName: 'Ballista', kind: 'stream', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 25, maxPlaced: 3,
    range: 310, damage: 5, rate: 4, arc: 26, sweep: 0, projSpeed: 760,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 2,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#b08954',
    desc: 'Cheap, fast fixed-lane bolts that punch through two skeletons. The backbone of every line.',
  },
  {
    id: 'cannon', name: 'Siege Cannon', shortName: 'Cannon', kind: 'shell', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 60, maxPlaced: 2,
    range: 340, damage: 26, rate: 0.55, arc: 28, sweep: 0, projSpeed: 540,
    aoe: 72, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#6e5a44',
    desc: 'Heavy fixed-lane shells that burst in a packed road. Big hits shrug off armor.',
  },
  {
    id: 'frost', name: 'Frost Crystal', shortName: 'Frost', kind: 'frost', aimMode: 'aura',
    biome: 'tundra', biomeNative: false, cost: 55, maxPlaced: 2,
    range: 255, damage: 3, rate: 1.6, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 255, slow: 0.45, slowDur: 2.2, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#8fb3b8',
    desc: 'Stationary crystal pulsing 360° chills. Put it before your kill zone, not inside it.',
  },
  {
    id: 'gatling', name: 'Rotary Repeater', shortName: 'Repeater', kind: 'gatling', aimMode: 'sweep',
    biome: null, biomeNative: false, cost: 75, maxPlaced: 2,
    range: 315, damage: 4.2, rate: 7.5, arc: 72, sweep: 58, projSpeed: 880,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 1,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#b89558',
    desc: 'Brass multi-barrel repeater that sweeps wide arcs with a relentless hail of bolts.',
  },
  {
    id: 'harpoon', name: 'Abyssal Harpoon', shortName: 'Harpoon', kind: 'harpoon', aimMode: 'fixed',
    biome: 'undersea', biomeNative: true, cost: 65, maxPlaced: 2,
    range: 360, damage: 22, rate: 1.15, arc: 24, sweep: 0, projSpeed: 860,
    aoe: 0, slow: 0.32, slowDur: 1.8, dot: 0, dotDur: 0, chain: 0, pierce: 5,
    pellets: 0, knockback: 70, stunDur: 0,
    unlock: null, color: '#6c9ea3',
    desc: 'Barbed fixed-lane spear that pierces five foes, slows, and drags them backward.',
  },

  // Biome-native & unlockable (18)
  {
    id: 'hydro_jet', name: 'Tidal Sweeper', shortName: 'Hydro Jet', kind: 'hydro', aimMode: 'sweep',
    biome: 'undersea', biomeNative: true, cost: 80, maxPlaced: 2,
    range: 295, damage: 6.5, rate: 4.2, arc: 68, sweep: 46, projSpeed: 0,
    aoe: 0, slow: 0.35, slowDur: 1.6, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 115, stunDur: 0,
    unlock: { meta: 'unlock_hydro' }, color: '#5a9ab5',
    desc: 'Pressurized water cannon sweeping an arc to chill and shove hordes back down the trench.',
  },
  {
    id: 'torpedo', name: 'Depth Torpedo', shortName: 'Torpedo', kind: 'torpedo', aimMode: 'track',
    biome: 'undersea', biomeNative: true, cost: 95, maxPlaced: 2,
    range: 410, damage: 38, rate: 0.65, arc: 360, sweep: 0, projSpeed: 480,
    aoe: 95, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_torpedo' }, color: '#4d7f91',
    desc: 'Tracking swivel launcher firing homing depth torpedoes with heavy blast radius.',
  },
  {
    id: 'coral_spire', name: 'Reef Shockspire', shortName: 'Shockspire', kind: 'coral', aimMode: 'aura',
    biome: 'undersea', biomeNative: false, cost: 85, maxPlaced: 2,
    range: 275, damage: 16, rate: 1.1, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 275, slow: 0, slowDur: 0, dot: 8, dotDur: 2.5, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'sunken-galleon' }, color: '#6fa89b',
    desc: 'Bio-electric sea coral pulsing stinging 360° shockwaves with lingering venom.',
  },
  {
    id: 'flamer', name: 'Pyre Thrower', shortName: 'Pyre', kind: 'cone', aimMode: 'sweep',
    biome: 'volcano', biomeNative: true, cost: 70, maxPlaced: 2,
    range: 275, damage: 4.5, rate: 5, arc: 56, sweep: 44, projSpeed: 0,
    aoe: 0, slow: 0, slowDur: 0, dot: 8, dotDur: 3, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'boot-hill' }, color: '#c06a35',
    desc: 'A sweeping cone of fire that sets the horde burning. Burn damage ignores armor.',
  },
  {
    id: 'magma', name: 'Magma Lobber', shortName: 'Magma', kind: 'magma', aimMode: 'fixed',
    biome: 'volcano', biomeNative: true, cost: 105, maxPlaced: 2,
    range: 400, damage: 34, rate: 0.42, arc: 30, sweep: 0, projSpeed: 400,
    aoe: 105, slow: 0, slowDur: 0, dot: 13, dotDur: 4, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_magma' }, color: '#b8542a',
    desc: 'Fixed-lane obsidian mortar lobbing molten stone that leaves burning lava pools.',
  },
  {
    id: 'mortar', name: 'Tomb Mortar', shortName: 'Mortar', kind: 'mortar', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 95, maxPlaced: 2,
    range: 430, damage: 44, rate: 0.36, arc: 30, sweep: 0, projSpeed: 390,
    aoe: 116, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'flooded-crypts' }, color: '#7a6a4f',
    desc: 'Lobs massive fixed-arc shells over ridges. Devastating on hairpins and kill-boxes.',
  },
  {
    id: 'tesla', name: 'Tesla Spire', shortName: 'Tesla', kind: 'zap', aimMode: 'aura',
    biome: null, biomeNative: false, cost: 85, maxPlaced: 2,
    range: 305, damage: 9.5, rate: 2.2, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 0, slow: 0.15, slowDur: 0.6, dot: 0, dotDur: 0, chain: 5, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_tesla' }, color: '#7d9bb3',
    desc: 'Stationary spire chaining lightning through five foes in every direction.',
  },
  {
    id: 'rail', name: 'Widow Rail', shortName: 'Rail', kind: 'sniper', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 90, maxPlaced: 1,
    range: 450, damage: 78, rate: 0.42, arc: 18, sweep: 0, projSpeed: 1800,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 8,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_rail' }, color: '#9a8f7a',
    desc: 'A piercing rail spike down one fixed corridor. Deletes brutes, shields, and bosses.',
  },
  {
    id: 'flak', name: 'Iron Flak', shortName: 'Flak', kind: 'flak', aimMode: 'track',
    biome: null, biomeNative: false, cost: 85, maxPlaced: 2,
    range: 355, damage: 14, rate: 2.1, arc: 360, sweep: 0, projSpeed: 920,
    aoe: 58, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_flak' }, color: '#82878c',
    desc: 'Twin-barrel tracking mount firing airburst flak. Shreds runners and phasing wisps.',
  },
  {
    id: 'blowdart', name: 'Venom Spitter', shortName: 'Venom', kind: 'venom', aimMode: 'fixed',
    biome: 'jungle', biomeNative: true, cost: 50, maxPlaced: 3,
    range: 325, damage: 3.5, rate: 4.6, arc: 24, sweep: 0, projSpeed: 860,
    aoe: 0, slow: 0, slowDur: 0, dot: 9, dotDur: 4.5, chain: 0, pierce: 1,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_blowdart' }, color: '#719949',
    desc: 'Rapid fixed-lane totem darts laced with virulent jungle poison that ignores armor.',
  },
  {
    id: 'acid', name: 'Bile Lobber', shortName: 'Bile', kind: 'acid', aimMode: 'fixed',
    biome: 'jungle', biomeNative: false, cost: 75, maxPlaced: 2,
    range: 330, damage: 6.5, rate: 0.82, arc: 28, sweep: 0, projSpeed: 470,
    aoe: 90, slow: 0.2, slowDur: 1.6, dot: 12, dotDur: 4, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'overgrown-ziggurat' }, color: '#7d9b4f',
    desc: 'Fixed-arc acid puddles that slow packs and melt armor long after impact.',
  },
  {
    id: 'cryo_lance', name: 'Glacier Lance', shortName: 'Cryo', kind: 'cryo', aimMode: 'fixed',
    biome: 'tundra', biomeNative: true, cost: 95, maxPlaced: 2,
    range: 390, damage: 36, rate: 0.78, arc: 20, sweep: 0, projSpeed: 1100,
    aoe: 0, slow: 0.65, slowDur: 2.6, dot: 0, dotDur: 0, chain: 0, pierce: 4,
    pellets: 0, knockback: 0, stunDur: 0.85,
    unlock: { meta: 'unlock_cryo' }, color: '#8cb8cc',
    desc: 'Piercing ice lance down one fixed lane. Heavy chill plus a brief freeze on the lead target.',
  },
  {
    id: 'scatter', name: 'Dune Scattergun', shortName: 'Scatter', kind: 'scatter', aimMode: 'fixed',
    biome: 'desert', biomeNative: true, cost: 70, maxPlaced: 2,
    range: 265, damage: 9.5, rate: 1.15, arc: 46, sweep: 0, projSpeed: 760,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 5, knockback: 110, stunDur: 0,
    unlock: { meta: 'unlock_scatter' }, color: '#c49a52',
    desc: 'Wide bronze blunderbuss firing five knockback slugs down a fixed canyon cone.',
  },
  {
    id: 'beam', name: 'Sunbeam Reliquary', shortName: 'Sunbeam', kind: 'beam', aimMode: 'fixed',
    biome: 'desert', biomeNative: true, cost: 120, maxPlaced: 1,
    range: 420, damage: 17, rate: 4, arc: 18, sweep: 0, projSpeed: 0,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 12,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'scorched-dunes' }, color: '#d8c690',
    desc: 'Sustained fixed-corridor sunlight beam. Spears entire lines and burns ghosts solid.',
  },
  {
    id: 'shredder', name: 'Bone Shredder', shortName: 'Shredder', kind: 'shredder', aimMode: 'spin',
    biome: 'graveyard', biomeNative: false, cost: 65, maxPlaced: 2,
    range: 245, damage: 7.5, rate: 5, arc: 360, sweep: 220, projSpeed: 0,
    aoe: 245, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'flooded-crypts' }, color: '#a8a29a',
    desc: 'Spinning radial saw ring that chews everything walking past a tight road bend.',
  },
  {
    id: 'quake', name: 'Seismic Slammer', shortName: 'Quake', kind: 'quake', aimMode: 'aura',
    biome: 'volcano', biomeNative: false, cost: 110, maxPlaced: 1,
    range: 270, damage: 46, rate: 0.48, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 270, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 165, stunDur: 0.9,
    unlock: { meta: 'unlock_quake' }, color: '#967352',
    desc: 'Stationary hydraulic slammer unleashing armor-ignoring shockwaves, stun, and knockback.',
  },
  {
    id: 'nova', name: 'Soul Nova', shortName: 'Nova', kind: 'nova', aimMode: 'aura',
    biome: null, biomeNative: false, cost: 110, maxPlaced: 1,
    range: 290, damage: 30, rate: 0.5, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 290, slow: 0.3, slowDur: 1.2, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_nova' }, color: '#b39a7d',
    desc: 'Periodic 360° shockwave. One nova on a loop covers multiple branches at once.',
  },
  {
    id: 'holy', name: 'Chapel Bell', shortName: 'Bell', kind: 'holy', aimMode: 'aura',
    biome: 'graveyard', biomeNative: false, cost: 100, maxPlaced: 1,
    range: 320, damage: 15, rate: 0.72, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 320, slow: 0.9, slowDur: 0.75, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'hollow-bell' }, color: '#c8b280',
    desc: 'Stationary bell that stuns all nearby foes and cracks both ghost and shield alike.',
  },
];

// ---------------------------------------------------------------------------
// ENEMIES — 27 enemies across 6 biomes.
// ---------------------------------------------------------------------------

export const ENEMIES = [
  // Core Graveyard / Shared (11)
  {
    id: 'skeleton', name: 'Skeleton', hp: 12, speed: 68, reward: 0.45,
    damage: 1, scale: 1, fromWave: 1, behavior: 'normal', armor: 0,
    desc: 'The horde itself. One is nothing. Three hundred is a weather event.',
  },
  {
    id: 'runner', name: 'Swiftbones', hp: 9, speed: 128, reward: 0.5,
    damage: 1, scale: 0.92, fromWave: 2, behavior: 'runner', armor: 0,
    desc: 'Runs the road before your sweep comes back around. Frost and tesla food.',
  },
  {
    id: 'armored', name: 'Rustguard', hp: 34, speed: 58, reward: 0.9,
    damage: 2, scale: 1.05, fromWave: 3, behavior: 'armored', armor: 3,
    desc: 'Flat armor eats small fast hits. Answer with cannons, fire, or acid.',
  },
  {
    id: 'bomber', name: 'Powderkeg Bones', hp: 16, speed: 92, reward: 0.75,
    damage: 3, scale: 1, fromWave: 4, behavior: 'bomber', armor: 0,
    desc: 'Explodes when killed, damaging skeletons around it — and costing triple if it leaks.',
  },
  {
    id: 'brute', name: 'Ogre Skeleton', hp: 175, speed: 55, reward: 3.6,
    damage: 5, scale: 1.45, fromWave: 4, behavior: 'brute', armor: 1,
    desc: 'A walking wall of bone. Rail spikes and focused fire, or it walks through.',
  },
  {
    id: 'shield', name: 'Tombshield', hp: 58, speed: 62, reward: 1.3,
    damage: 2, scale: 1.1, fromWave: 5, behavior: 'shield', armor: 4,
    desc: 'Its shield blocks hits from the front. Crossfire, novas, and bells ignore it.',
  },
  {
    id: 'necro', name: 'Necromancer', hp: 85, speed: 60, reward: 4,
    damage: 2, scale: 1.08, fromWave: 6, behavior: 'necro', armor: 0,
    desc: 'Raises fallen skeletons as it walks. Kill it first or fight the same wave twice.',
  },
  {
    id: 'ghost', name: 'Grave Wisp', hp: 27, speed: 105, reward: 1.45,
    damage: 2, scale: 0.95, fromWave: 7, behavior: 'ghost', armor: 0,
    desc: 'Phases in and out — bolts and shells often pass through. Zap, beam, frost, and holy hold it.',
  },
  {
    id: 'direwolf', name: 'Dire Wolf Skeleton', hp: 22, speed: 118, reward: 0.95,
    damage: 2, scale: 1.02, fromWave: 6, behavior: 'runner', armor: 1,
    desc: 'Fast, tough, and it does not stop for anything short of a wall of fire.',
  },
  {
    id: 'golden_skeleton', name: 'Golden Skeleton', hp: 34, speed: 115, reward: 75,
    damage: 0, scale: 1, fromWave: 99, behavior: 'runner', armor: 0,
    desc: 'Portal-spawned bonus runner. Catch it for a fortune; it never harms the gate.',
  },
  {
    id: 'grave_king', name: 'The Grave King', hp: 2600, speed: 55, reward: 95,
    damage: 25, scale: 2.3, fromWave: 5, behavior: 'boss', armor: 2,
    desc: 'He does not hurry. He does not need to. Everything you own, pointed at him, now.',
  },

  // Undersea (5)
  {
    id: 'drowned', name: 'Drowned Sailor', hp: 15, speed: 64, reward: 0.5,
    damage: 1, scale: 1, fromWave: 1, behavior: 'normal', armor: 0,
    desc: 'Seaweed-draped mariners marching out of the trench vents in relentless ranks.',
  },
  {
    id: 'reef_skitter', name: 'Reef Skitter', hp: 11, speed: 126, reward: 0.55,
    damage: 1, scale: 0.94, fromWave: 1, behavior: 'runner', armor: 0,
    desc: 'Scuttling armored reef crab that darts past slow cannons.',
  },
  {
    id: 'coral_crab', name: 'Coral Crab', hp: 40, speed: 54, reward: 1.05,
    damage: 2, scale: 1.12, fromWave: 3, behavior: 'armored', armor: 4,
    desc: 'Barnacle-crusted hulk shrugging off light bolts. Harpoons and torpedoes crack it.',
  },
  {
    id: 'jelly_wisp', name: 'Abyssal Jelly', hp: 29, speed: 98, reward: 1.5,
    damage: 2, scale: 0.98, fromWave: 5, behavior: 'ghost', armor: 0,
    desc: 'Translucent trench drifter that phases past physical rounds.',
  },
  {
    id: 'leviathan', name: 'Trench Leviathan', hp: 2900, speed: 52, reward: 110,
    damage: 25, scale: 2.35, fromWave: 5, behavior: 'boss', armor: 3,
    desc: 'Crowned deep-sea sovereign dragging a wall of tentacles toward the sea fort.',
  },

  // Volcano (4)
  {
    id: 'ash_imp', name: 'Ash Imp', hp: 10, speed: 132, reward: 0.5,
    damage: 1, scale: 0.88, fromWave: 1, behavior: 'runner', armor: 0,
    desc: 'Sprint-born ember fiends that pour out of fissures and shattered golems.',
  },
  {
    id: 'magma_golem', name: 'Magma Golem', hp: 95, speed: 50, reward: 2,
    damage: 4, scale: 1.25, fromWave: 1, behavior: 'splitter', armor: 2,
    splitInto: 'ash_imp', splitCount: 3,
    desc: 'Cracked basalt colossus that shatters into three Ash Imps when destroyed.',
  },
  {
    id: 'obsidian_guard', name: 'Obsidian Guard', hp: 68, speed: 56, reward: 1.5,
    damage: 3, scale: 1.14, fromWave: 4, behavior: 'shield', armor: 5,
    desc: 'Carries a jagged volcanic tower shield. Flank it or burn around its guard.',
  },
  {
    id: 'molten_titan', name: 'Molten Titan', hp: 3100, speed: 50, reward: 115,
    damage: 28, scale: 2.4, fromWave: 5, behavior: 'boss', armor: 4,
    desc: 'Walking caldera crowned in obsidian. Melt his escort before the main blow lands.',
  },

  // Tundra (3)
  {
    id: 'frost_walker', name: 'Frost Walker', hp: 38, speed: 60, reward: 0.95,
    damage: 2, scale: 1.06, fromWave: 1, behavior: 'armored', armor: 3, slowResist: 0.55,
    desc: 'Icicle-clad Nordic warrior shrugging off half of every slow effect.',
  },
  {
    id: 'yeti_brute', name: 'Yeti Brute', hp: 210, speed: 52, reward: 4,
    damage: 5, scale: 1.5, fromWave: 4, behavior: 'brute', armor: 2, slowResist: 0.45,
    desc: 'Hulking snow beast that resists chill and shrugs past light defenses.',
  },
  {
    id: 'frost_lord', name: 'Glacier Lord', hp: 2850, speed: 53, reward: 110,
    damage: 25, scale: 2.3, fromWave: 5, behavior: 'boss', armor: 3, slowResist: 0.5,
    desc: 'Ruler of the frozen pass. Half-immune to cold; bring raw armor-breaking fire.',
  },

  // Jungle (2)
  {
    id: 'goblin_raider', name: 'Goblin Raider', hp: 12, speed: 120, reward: 0.5,
    damage: 1, scale: 0.92, fromWave: 1, behavior: 'runner', armor: 0,
    desc: 'Swift masked raider sprinting between mossy ruins in chattering mobs.',
  },
  {
    id: 'swamp_shaman', name: 'Swamp Shaman', hp: 72, speed: 60, reward: 3,
    damage: 2, scale: 1.05, fromWave: 4, behavior: 'healer', armor: 0,
    desc: 'Periodically heals nearby allies with pulsing emerald rites. Focus it early.',
  },

  // Desert (2)
  {
    id: 'scarab_swarm', name: 'Scarab Swarm', hp: 11, speed: 122, reward: 0.45,
    damage: 1, scale: 0.86, fromWave: 1, behavior: 'runner', armor: 0,
    desc: 'Bronze dune beetles flooding sandstone canyons in tight waves.',
  },
  {
    id: 'dune_pharaoh', name: 'Dune Pharaoh', hp: 2950, speed: 54, reward: 110,
    damage: 25, scale: 2.3, fromWave: 5, behavior: 'boss', armor: 3,
    desc: 'Sun-crowned sovereign of the red sands. Holds strong armor and marches unhurried.',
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
// META_UPGRADES — 32 permanent upgrades bought with Skulls earned win or lose.
// Preserves all 14 legacy IDs + 8 weapon unlocks + 10 new effect upgrades.
// ---------------------------------------------------------------------------

export const META_UPGRADES = [
  // Weapon unlocks (11)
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
    id: 'unlock_hydro', name: 'Tidal Sweeper', max: 1, baseCost: 65, growth: 1,
    desc: 'Unlock the Tidal Sweeper on every realm forever.', perLevel: { 'unlockWeapon:hydro_jet': 1 },
  },
  {
    id: 'unlock_torpedo', name: 'Depth Torpedo', max: 1, baseCost: 95, growth: 1,
    desc: 'Unlock the Depth Torpedo on every realm forever.', perLevel: { 'unlockWeapon:torpedo': 1 },
  },
  {
    id: 'unlock_magma', name: 'Magma Lobber', max: 1, baseCost: 110, growth: 1,
    desc: 'Unlock the Magma Lobber on every realm forever.', perLevel: { 'unlockWeapon:magma': 1 },
  },
  {
    id: 'unlock_flak', name: 'Iron Flak', max: 1, baseCost: 75, growth: 1,
    desc: 'Unlock the Iron Flak tracking cannon forever.', perLevel: { 'unlockWeapon:flak': 1 },
  },
  {
    id: 'unlock_blowdart', name: 'Venom Spitter', max: 1, baseCost: 45, growth: 1,
    desc: 'Unlock the Venom Spitter on every realm forever.', perLevel: { 'unlockWeapon:blowdart': 1 },
  },
  {
    id: 'unlock_cryo', name: 'Glacier Lance', max: 1, baseCost: 95, growth: 1,
    desc: 'Unlock the Glacier Lance on every realm forever.', perLevel: { 'unlockWeapon:cryo_lance': 1 },
  },
  {
    id: 'unlock_scatter', name: 'Dune Scattergun', max: 1, baseCost: 60, growth: 1,
    desc: 'Unlock the Dune Scattergun on every realm forever.', perLevel: { 'unlockWeapon:scatter': 1 },
  },
  {
    id: 'unlock_quake', name: 'Seismic Slammer', max: 1, baseCost: 125, growth: 1,
    desc: 'Unlock the Seismic Slammer turret forever.', perLevel: { 'unlockWeapon:quake': 1 },
  },

  // Economy & garrison (11 legacy)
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
    desc: 'Earn +15% more Skulls from every run, win or lose.', perLevel: { metaPct: 15 },
  },

  // Expansion mastery upgrades (10)
  {
    id: 'biome_mastery', name: 'Realm Mastery', max: 5, baseCost: 50, growth: 1.6,
    desc: 'Biome-matched turrets deal +10% extra damage per level.', perLevel: { biomeBonusPct: 10 },
  },
  {
    id: 'trap_engineering', name: 'Deep Excavation', max: 5, baseCost: 40, growth: 1.55,
    desc: 'Pit, whirlpool, and briar traps hold +8 more foes.', perLevel: { trapCapBonus: 8 },
  },
  {
    id: 'critical_strikes', name: 'Vital Strikes', max: 6, baseCost: 55, growth: 1.6,
    desc: '+5% chance for turret hits to deal double damage.', perLevel: { critChancePct: 5 },
  },
  {
    id: 'armor_breaker', name: 'Armor Breaker', max: 5, baseCost: 55, growth: 1.6,
    desc: 'All hits ignore 1 point of enemy armor per level.', perLevel: { armorPen: 1 },
  },
  {
    id: 'blast_radius', name: 'Blast Radius', max: 5, baseCost: 50, growth: 1.6,
    desc: 'Splash and aura radii expand +6% per level.', perLevel: { aoePct: 6 },
  },
  {
    id: 'elemental_potency', name: 'Lingering Scourge', max: 5, baseCost: 45, growth: 1.55,
    desc: 'Burn, venom, acid, and reef DoT deal +12% damage.', perLevel: { dotPct: 12 },
  },
  {
    id: 'ability_power', name: 'Relic Wrath', max: 5, baseCost: 50, growth: 1.6,
    desc: 'Active abilities deal +12% more damage.', perLevel: { abilityDmgPct: 12 },
  },
  {
    id: 'fortified_walls', name: 'Mended Gates', max: 5, baseCost: 45, growth: 1.55,
    desc: 'Restore +2 gate health after clearing each wave.', perLevel: { waveHeal: 2 },
  },
  {
    id: 'field_forging', name: 'Field Forging', max: 5, baseCost: 55, growth: 1.65,
    desc: 'Turret upgrades and overclocks cost 5% less.', perLevel: { upgradeDiscountPct: 5 },
  },
  {
    id: 'carnage_bounty', name: 'Carnage Bounty', max: 5, baseCost: 45, growth: 1.6,
    desc: 'Kill streak bounties pay +15% more coins.', perLevel: { streakBonusPct: 15 },
  },
];

// ---------------------------------------------------------------------------
// Wave plans — biome-specific hordes with brutal incremental progression
// ---------------------------------------------------------------------------

const BIOME_MIX = {
  graveyard: {
    skeleton: 0.48, runner: 0.16, armored: 0.11, bomber: 0.06, brute: 0.04,
    shield: 0.06, necro: 0.03, ghost: 0.06, direwolf: 0.055,
  },
  undersea: {
    drowned: 0.42, reef_skitter: 0.19, coral_crab: 0.15, jelly_wisp: 0.10,
    skeleton: 0.06, brute: 0.04, bomber: 0.04,
  },
  volcano: {
    skeleton: 0.24, ash_imp: 0.28, magma_golem: 0.15, obsidian_guard: 0.14,
    bomber: 0.08, brute: 0.06, armored: 0.05,
  },
  tundra: {
    frost_walker: 0.36, skeleton: 0.22, direwolf: 0.16, yeti_brute: 0.12,
    runner: 0.08, ghost: 0.06,
  },
  jungle: {
    goblin_raider: 0.38, skeleton: 0.20, swamp_shaman: 0.12, runner: 0.10,
    armored: 0.08, bomber: 0.06, brute: 0.06,
  },
  desert: {
    scarab_swarm: 0.34, skeleton: 0.24, armored: 0.12, shield: 0.10,
    runner: 0.08, ghost: 0.06, brute: 0.06,
  },
};

const DIFF_TIER = {
  HARD: 0,
  BRUTAL: 1,
  SAVAGE: 2,
  RELENTLESS: 3,
  NIGHTMARE: 4,
};

function resolveMap(map) {
  if (!map) return MAPS[0];
  if (typeof map === 'string') return MAPS.find((m) => m.id === map) || MAPS[0];
  return map;
}

/**
 * Plan one wave.
 * Brutal incremental curve: difficulty tiers scale smoothly across all 10 realms
 * so the 3 starter biomes begin equally tense and Skulls upgrades feel transformative.
 */
export function wavePlan(map, wave, endless = false) {
  const m = resolveMap(map);
  const tier = DIFF_TIER[m.difficulty] ?? 0;
  const w = Math.max(1, Math.floor(wave) || 1);

  const growth = w <= 10 ? Math.pow(1.20, w - 1) : Math.pow(1.20, 9) * Math.pow(1.13, w - 10);
  const total = Math.min(2800, Math.round(380 * growth * (1 + tier * 0.12)));

  const interval = Math.max(0.032, 0.115 - w * 0.007 - tier * 0.004);

  let hpMul = (1.32 + (w - 1) * 0.36 + Math.max(0, w - 4) ** 2 * 0.11) * (1 + tier * 0.35);
  if (w > 10) hpMul *= Math.pow(1.24, w - 10);
  if (endless && w <= 10) hpMul *= 1.15;

  const speedMul = Math.min(1.62, 1.08 + (w - 1) * 0.025 + tier * 0.025);
  const armorBonus = Math.floor(Math.max(0, w - 2) / 2) + Math.floor(tier / 2);
  const eliteChance = w < 3 ? 0 : Math.min(0.28, 0.04 + (w - 3) * 0.022 + tier * 0.015);

  let boss = 0;
  if (w % 5 === 0) boss = endless || w > 10 ? 1 + Math.floor(w / 10) : (w === 10 ? 2 : 1);
  const bossId = m.bossId || 'grave_king';

  const mixTable = BIOME_MIX[m.biome] || BIOME_MIX.graveyard;
  const effectiveWave = w + tier * 2;
  const mix = [];
  let weightSum = 0;
  for (const e of ENEMIES) {
    const share = mixTable[e.id];
    if (!share || effectiveWave < e.fromWave) continue;
    const ramp = Math.min(1, (effectiveWave - e.fromWave + 2) / 3.5);
    const weight = share * ramp;
    mix.push({ enemy: e.id, weight });
    weightSum += weight;
  }
  if (weightSum > 0) {
    for (const entry of mix) entry.weight /= weightSum;
  } else {
    mix.push({ enemy: 'skeleton', weight: 1 });
  }

  return { total, interval, mix, hpMul, speedMul, armorBonus, eliteChance, boss, bossId };
}

// ---------------------------------------------------------------------------
// Turret upgrading (levels 1..5) & Tier-6 Overclock ('power' | 'rapid')
// ---------------------------------------------------------------------------

function resolveWeapon(weapon) {
  if (weapon && typeof weapon === 'object') return weapon;
  return WEAPONS.find((w) => w.id === weapon) || WEAPONS[0];
}

/**
 * Stats for a turret at a level with optional Lv 5 overclock specialization.
 * Accepts a weapon object or id.
 */
export function turretStats(weapon, level, spec = null) {
  const base = resolveWeapon(weapon);
  const lvl = Math.min(5, Math.max(1, Math.floor(level) || 1));
  const n = lvl - 1;
  const stats = {
    ...base,
    level: lvl,
    spec: spec || null,
    damage: base.damage * Math.pow(1.45, n),
    range: base.range * Math.pow(1.06, n),
    rate: base.rate * Math.pow(1.12, n),
    aoe: base.aoe ? base.aoe * Math.pow(1.1, n) : 0,
    slow: base.slow ? Math.min(0.85, base.slow + 0.04 * n) : 0,
    slowDur: base.slowDur ? base.slowDur * Math.pow(1.15, n) : 0,
    dot: base.dot ? base.dot * Math.pow(1.45, n) : 0,
    chain: base.chain ? base.chain + Math.floor(n / 2) + (lvl === 5 ? 1 : 0) : 0,
    pierce: base.pierce ? base.pierce + (lvl >= 3 ? 1 : 0) + (lvl >= 5 ? 2 : 0) : 0,
    sweep: (base.sweep || 0) * Math.pow(1.08, n),
  };
  if (spec === 'power') {
    stats.damage *= 1.45;
    if (stats.aoe > 0) stats.aoe *= 1.2;
    if (stats.pierce > 0) stats.pierce += 2;
    if (stats.chain > 0) stats.chain += 2;
    if (stats.dot > 0) stats.dot *= 1.35;
  } else if (spec === 'rapid') {
    stats.rate *= 1.42;
    stats.range *= 1.18;
  }
  return stats;
}

/** Cost to upgrade from `level` to `level + 1`. Infinity at max level (5). */
export function upgradeCost(weapon, level) {
  const base = resolveWeapon(weapon);
  const lvl = Math.floor(level) || 1;
  if (lvl >= 5) return Infinity;
  return Math.round(base.cost * 0.9 * Math.pow(1.55, lvl - 1));
}

/** Cost to apply a Level 5 Overclock specialization ('power' | 'rapid'). */
export function overclockCost(weapon) {
  return Math.round(resolveWeapon(weapon).cost * 4.2);
}

// ---------------------------------------------------------------------------
// ECONOMY — centralized payout & refund tuning (single source of truth).
// ---------------------------------------------------------------------------

export const ECONOMY = {
  waveClearBase: 60,
  waveClearPerWave: 18,
  baseInterest: 0.06,
  baseSellPct: 0.75,
  bossBonus: 180,
  streakBonuses: { 25: 15, 50: 25, 100: 45, 200: 65, 350: 90 },
  streakRepeatStart: 350,
  streakRepeatEvery: 150,
  streakRepeatBonus: 65,
  waveSkullsBase: 8,
  waveSkullsPerWave: 3,
  victorySkulls: 75,
  lossSkullsBase: 14,
  lossSkullsPerWave: 6,
  lossSkullsPerKill: 0.12,
  supplyBase: 110,
  supplyPerWave: 35,
  supplyMaxPerRun: 2,
  reviveHpPct: 0.5,
  perkWaves: [2, 4, 6, 8],
};

// ---------------------------------------------------------------------------
// ELITE_MODS — escalating champion modifiers spawned from Wave 3+
// ---------------------------------------------------------------------------

export const ELITE_MODS = [
  {
    id: 'juggernaut', name: 'Ironclad', minWave: 3, weight: 0.45,
    hpMul: 2.25, speedMul: 0.92, armorAdd: 2, scaleMul: 1.2,
    rewardMul: 3.2, ringColor: '#c8a14a', tint: 0xd9c28a,
  },
  {
    id: 'frenzy', name: 'Frenzied', minWave: 3, weight: 0.35,
    hpMul: 1.45, speedMul: 1.34, armorAdd: 0, scaleMul: 1.06,
    rewardMul: 2.6, ringColor: '#c95b42', tint: 0xf09d82,
  },
  {
    id: 'warlord', name: 'Warlord', minWave: 5, weight: 0.20,
    hpMul: 2.9, speedMul: 1.04, armorAdd: 3, scaleMul: 1.3,
    rewardMul: 5.0, ringColor: '#e8c456', tint: 0xf7e396,
  },
];

// ---------------------------------------------------------------------------
// RUN_PERKS — Orc Problem-style mid-run field perk draft cards (pick 1 of 3)
// ---------------------------------------------------------------------------

export const RUN_PERKS = [
  { id: 'hollow_bolts', name: 'Hollow-Point Bolts', tag: 'OFFENSE', desc: '+18% damage for all turrets this run.', fx: { damagePct: 0.18 } },
  { id: 'greased_gears', name: 'Greased Gears', tag: 'OFFENSE', desc: '+15% fire rate for all turrets this run.', fx: { ratePct: 0.15 } },
  { id: 'long_sights', name: 'Brass Optics', tag: 'TACTICS', desc: '+12% turret range this run.', fx: { rangePct: 0.12 } },
  { id: 'armor_shred', name: 'Barbed Iron', tag: 'OFFENSE', desc: 'All hits ignore +2 enemy armor this run.', fx: { armorPen: 2 } },
  { id: 'vital_edges', name: 'Keen Edges', tag: 'OFFENSE', desc: '+12% chance for double-damage crits.', fx: { critChancePct: 0.12 } },
  { id: 'shrapnel', name: 'Packed Powder', tag: 'OFFENSE', desc: '+22% splash & aura radius this run.', fx: { aoePct: 0.22 } },
  { id: 'scourge_vials', name: 'Virulent Vials', tag: 'TACTICS', desc: '+30% burn, venom & acid DoT damage.', fx: { dotPct: 0.30 } },
  { id: 'plunderers', name: 'Bounty Ledger', tag: 'ECONOMY', desc: '+25% coins from kills & wave clears.', fx: { coinPct: 0.25 } },
  { id: 'deep_pockets', name: 'Quartermaster', tag: 'ECONOMY', desc: '+5% wave interest on saved coins.', fx: { interestPct: 0.05 } },
  { id: 'iron_gate', name: 'Ironclad Gate', tag: 'DEFENSE', desc: '+6 max Gate HP and repair 6 HP now.', fx: { health: 6 } },
  { id: 'quick_relics', name: 'Eager Relics', tag: 'TACTICS', desc: '-18% active ability cooldowns.', fx: { abilityCdPct: 0.18 } },
  { id: 'field_bonus', name: 'War Spoils', tag: 'ECONOMY', desc: '+180 coins immediately & +10% streak gold.', fx: { instantCoins: 180, streakBonusPct: 0.10 } },
];
