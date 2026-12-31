// Horde Defense — all design data & balance (see CONTRACT.md for the API).
//
// Conventions the engine can rely on:
//  - World is 1920x1080 in landscape (WORLD_L) or 1080x1920 in portrait (WORLD_P).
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
// WORLD & ORIENTATION — adaptive landscape (1920x1080) & portrait (1080x1920).
// ---------------------------------------------------------------------------

export const WORLD_L = { w: 1920, h: 1080 };
export const WORLD_P = { w: 1080, h: 1920 };

export function orientPoint(x, y, portrait) {
  return portrait ? [Math.round(y), Math.round(x)] : [x, y];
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
  let graph = map.graph;
  if (graph && Array.isArray(graph.edges)) {
    graph = {
      ...graph,
      edges: graph.edges.map((e) => ({ ...e, pts: e.pts.map(([x, y]) => orientPoint(x, y, true)) })),
    };
  }
  const oriented = { ...map, routes, islands, mechanic, graph };
  if (Array.isArray(map.carveChannels)) {
    oriented.carveChannels = map.carveChannels.map((poly) =>
      Array.isArray(poly) ? poly.map(([x, y]) => orientPoint(x, y, true)) : poly
    );
  }
  if (Array.isArray(map.accentMesaSeeds)) {
    oriented.accentMesaSeeds = map.accentMesaSeeds.map(([x, y]) => orientPoint(x, y, true));
  }
  if (Array.isArray(map.keepPos) && map.keepPos.length >= 2) {
    oriented.keepPos = orientPoint(map.keepPos[0], map.keepPos[1], true);
  }
  if (Array.isArray(map.widenZones)) {
    oriented.widenZones = map.widenZones.map((zone) => {
      if (!Array.isArray(zone) || zone.length < 2) return zone;
      const [ox, oy] = orientPoint(zone[0], zone[1], true);
      return [ox, oy, ...zone.slice(2)];
    });
  }
  if (Array.isArray(map.terraceBlobs)) {
    oriented.terraceBlobs = map.terraceBlobs.map((blob) => {
      if (!Array.isArray(blob) || blob.length < 4) return blob;
      const [ox, oy] = orientPoint(blob[0], blob[1], true);
      return [ox, oy, blob[3], blob[2], ...blob.slice(4)];
    });
  }
  return oriented;
}

// ---------------------------------------------------------------------------
// SPLINE & VARIABLE-WIDTH CHANNEL HELPERS (Mesa maps)
// ---------------------------------------------------------------------------

export const CHANNEL_BASE_W = 158;

export function channelHalfWidthAt(routeIdx, t, baseW = CHANNEL_BASE_W, widenZones = null, x = 0, y = 0, isCarve = false) {
  let factor = isCarve
    ? Math.max(
      0.90,
      Math.min(1.15, 1 + 0.08 * Math.sin(t * Math.PI * 1.4 + routeIdx * 1.7 + 0.4)),
    )
    : Math.max(
      0.82,
      Math.min(
        1.38,
        1 + 0.12 * Math.sin(t * Math.PI * 2.2 + routeIdx * 1.9 + 0.5)
          + 0.05 * Math.cos(t * Math.PI * 3.8 + routeIdx * 1.1),
      ),
    );
  if (Array.isArray(widenZones)) {
    for (let i = 0; i < widenZones.length; i++) {
      const z = widenZones[i];
      if (!Array.isArray(z) || z.length < 4) continue;
      const [zx, zy, zr, mul] = z;
      if (!zr || zr <= 0) continue;
      const d = Math.hypot(x - zx, y - zy);
      if (d < zr) {
        const w = 0.5 * (1 + Math.cos((Math.PI * d) / zr));
        factor = Math.max(factor, 1 + (mul - 1) * w);
      }
    }
  }
  return (baseW * Math.min(1.48, factor)) * 0.5;
}

export function buildSplineRoute(route, step = 14, routeIdx = 0, baseW = CHANNEL_BASE_W, widenZones = null, isCarve = false) {
  if (!Array.isArray(route) || route.length === 0) return [];
  if (route.length === 1) {
    const [x, y] = route[0];
    return [{
      x, y, tx: 1, ty: 0, nx: 0, ny: 1, t: 0,
      halfW: channelHalfWidthAt(routeIdx, 0, baseW, widenZones, x, y, isCarve),
    }];
  }
  const n = route.length;
  const gp = (i) => route[Math.max(0, Math.min(n - 1, i))];
  const dense = [];
  let cumLen = 0;
  for (let i = 0; i < n - 1; i++) {
    const p0 = gp(i - 1);
    const p1 = gp(i);
    const p2 = gp(i + 1);
    const p3 = gp(i + 2);
    const segLen = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const sub = Math.max(12, Math.ceil(segLen / 3));
    for (let j = i === 0 ? 0 : 1; j <= sub; j++) {
      const u = j / sub;
      const u2 = u * u;
      const u3 = u2 * u;
      const x = 0.5 * (
        2 * p1[0]
        + (-p0[0] + p2[0]) * u
        + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * u2
        + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * u3
      );
      const y = 0.5 * (
        2 * p1[1]
        + (-p0[1] + p2[1]) * u
        + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * u2
        + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * u3
      );
      if (dense.length > 0) {
        const prev = dense[dense.length - 1];
        cumLen += Math.hypot(x - prev.x, y - prev.y);
      }
      dense.push({ x, y, s: cumLen });
    }
  }
  const totalLen = cumLen;
  const safeStep = Math.max(2, step);
  const count = Math.max(2, Math.round(totalLen / safeStep) + 1);
  const pts = [];
  let di = 0;
  for (let k = 0; k < count; k++) {
    const target = totalLen * (k / (count - 1));
    while (di < dense.length - 2 && dense[di + 1].s < target) di++;
    const a = dense[di];
    const b = dense[di + 1] || a;
    const span = b.s - a.s;
    const f = span > 1e-6 ? Math.max(0, Math.min(1, (target - a.s) / span)) : 0;
    const x = a.x + (b.x - a.x) * f;
    const y = a.y + (b.y - a.y) * f;
    const t = totalLen > 0 ? target / totalLen : 0;
    pts.push({ x, y, t });
  }
  const out = new Array(pts.length);
  for (let k = 0; k < pts.length; k++) {
    const prev = pts[Math.max(0, k - 1)];
    const next = pts[Math.min(pts.length - 1, k + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy);
    const tx = len > 1e-6 ? dx / len : 1;
    const ty = len > 1e-6 ? dy / len : 0;
    const nx = -ty;
    const ny = tx;
    const { x, y, t } = pts[k];
    out[k] = {
      x, y, tx, ty, nx, ny, t,
      halfW: channelHalfWidthAt(routeIdx, t, baseW, widenZones, x, y, isCarve),
    };
  }
  return out;
}

export function distToSplineSamples(samplesList, x, y) {
  if (!Array.isArray(samplesList) || samplesList.length === 0) {
    return { dist: Infinity, signedClearance: Infinity, sample: null };
  }
  const lists = Array.isArray(samplesList[0]) ? samplesList : [samplesList];
  let bestSigned = Infinity;
  let bestDist = Infinity;
  let bestSample = null;
  for (let i = 0; i < lists.length; i++) {
    const arr = lists[i];
    if (!Array.isArray(arr)) continue;
    for (let j = 0; j < arr.length; j++) {
      const s = arr[j];
      const d = Math.hypot(x - s.x, y - s.y);
      const sc = d - s.halfW;
      if (sc < bestSigned) {
        bestSigned = sc;
        bestDist = d;
        bestSample = s;
      }
    }
  }
  return { dist: bestDist, signedClearance: bestSigned, sample: bestSample };
}

// ---------------------------------------------------------------------------
// BIOME_MESA_PALETTES — flat-shaded 6-biome palettes (no gradients, no neon).
// ---------------------------------------------------------------------------

export const BIOME_MESA_PALETTES = {
  // Clean amoeba mesas + tiny color-patch horde (user refs): one flat top tone,
  // darker rim band, navy channel, horde color contrasts the mesas.
  graveyard: {
    wall: '#7fbc52', wallAlt: '#e9e2c4', topInner: '#8ecb57', cliff: '#4e7030', wallDark: '#3c5a24',
    path: '#0a1e2e', pathEdge: '#06141f', pathLight: '#0a1e2e', accent: '#f2ebd6', decor: '#5d7d44',
    horde: '#f5f1e2',
  },
  desert: {
    wall: '#e88a35', wallAlt: '#f9d976', topInner: '#f7ad3d', cliff: '#b44a1e', wallDark: '#8a3512',
    path: '#101a33', pathEdge: '#0b1020', pathLight: '#101a33', accent: '#45b8ac', decor: '#c98e24',
    horde: '#f7f2df',
  },
  undersea: {
    wall: '#2aa893', wallAlt: '#8fe3d2', topInner: '#3fc4ac', cliff: '#14524a', wallDark: '#0e3d37',
    path: '#0a1a2e', pathEdge: '#050e1a', pathLight: '#0a1a2e', accent: '#e87872', decor: '#3a9c8b',
    horde: '#ffd9ec',
  },
  volcano: {
    wall: '#f0b41c', wallAlt: '#f5c542', topInner: '#ffc92e', cliff: '#8a5f10', wallDark: '#6b480a',
    path: '#141433', pathEdge: '#0b0b20', pathLight: '#141433', accent: '#f2cc4b', decor: '#a65324',
    horde: '#ec1c9c',
  },
  tundra: {
    wall: '#c4dcea', wallAlt: '#eef6f8', topInner: '#e2f0f6', cliff: '#6d8fa3', wallDark: '#527386',
    path: '#16283a', pathEdge: '#0c1824', pathLight: '#16283a', accent: '#3e7a56', decor: '#b5ccd6',
    horde: '#e5486c',
  },
  jungle: {
    wall: '#ef4f9d', wallAlt: '#f27bb4', topInner: '#ff67ae', cliff: '#8e2560', wallDark: '#6e1a49',
    path: '#1c0f2e', pathEdge: '#12081f', pathLight: '#1c0f2e', accent: '#e8668b', decor: '#4d8c32',
    horde: '#4fe03a',
  },
};

// ---------------------------------------------------------------------------
// MAPS — 10 multi-biome realms across 6 biomes, each with a unique mechanic.
// All 10 realms use organic flat-shaded mesa layouts (mesaMode: true).
// ---------------------------------------------------------------------------

export const MAPS = [
  {
    id: 'boot-hill',
    name: 'Boot Hill Hollow',
    biome: 'graveyard',
    difficulty: 'HARD',
    mesaMode: true,
    skullBonus: 1.0,
    desc: 'An organic S-bend splits around a sunken mesa island before converging on the Keep. Hold every cliff edge.',
    waves: 10,
    startCoins: 115,
    health: 16,
    unlockAfter: null,
    unlockRule: null,
    bossId: 'grave_king',
    palette: BIOME_MESA_PALETTES.graveyard,
    // Route GRAPH: 2 spawn gates -> forks f1/f2 (split around mesa islands)
    // -> merge basin M -> fork f3 -> keep. Enemies choose branches by
    // flowing through forks; weights shift per raid.
    graph: {
      spawns: ['gateA', 'gateB'],
      edges: [
        { id: 'gateA', from: 'gateA', to: 'merge', w: 1, pts: [[-80, 290], [220, 320], [430, 440], [580, 540]] },
        { id: 'gateB', from: 'gateB', to: 'merge', w: 1, pts: [[-80, 790], [220, 760], [430, 640], [580, 540]] },
        { id: 'merge-fork', from: 'merge', to: 'fork', w: 1, pts: [[580, 540], [800, 455], [1040, 475]] },
        { id: 'fork-upper', from: 'fork', to: 'merge2', w: 1, pts: [[1040, 475], [1220, 300], [1430, 310], [1620, 540]] },
        { id: 'fork-lower', from: 'fork', to: 'merge2', w: 1, pts: [[1040, 475], [1220, 730], [1430, 725], [1620, 540]] },
        { id: 'merge2-keep', from: 'merge2', to: 'keep', w: 1, pts: [[1620, 540], [1830, 540]] },
      ],
    },
    routes: [],
    carveChannels: [],
    accentMesaSeeds: [[560, 170], [1080, 880], [1400, 180]],
    terraceBlobs: [],
    keepPos: [1810, 540],
    widenZones: [[580, 540, 150, 1.16], [1040, 475, 140, 1.14], [1620, 540, 140, 1.14]],
    islands: [
      [305, 301, 36], [407, 431, 36], [225, 575, 36], [313, 703, 36], [510, 608, 36], [540, 838, 36], [674, 586, 36], [675, 509, 36], [877, 623, 36], [957, 485, 36], [847, 222, 36], [1044, 345, 36], [1092, 138, 36], [1327, 244, 36], [1135, 375, 36], [1228, 511, 36], [1494, 560, 36], [1275, 636, 36], [1472, 619, 36], [1635, 642, 36], [1602, 872, 36],
    ],
    mechanic: null,
  },
  {
    id: 'abyssal-reef',
    name: 'Abyssal Reef Trench',
    biome: 'undersea',
    difficulty: 'HARD',
    mesaMode: true,
    skullBonus: 1.05,
    desc: 'Twin coral trenches curve past staggered reef mesas before converging in a tidal basin above the Keep.',
    waves: 10,
    startCoins: 120,
    health: 16,
    unlockAfter: null,
    unlockRule: null,
    bossId: 'leviathan',
    palette: BIOME_MESA_PALETTES.undersea,
    routes: [
      [[0, 340], [180, 330], [360, 195], [580, 175], [790, 285], [910, 480], [1070, 390], [1300, 395], [1510, 490], [1720, 540]],
      [[0, 740], [180, 725], [350, 600], [585, 625], [790, 535], [915, 720], [1100, 885], [1345, 875], [1530, 640], [1720, 540]],
      [[910, 480], [965, 605], [915, 720]],
    ],
    carveChannels: [
      [[0, 140], [160, 95], [320, 0]],
      [[0, 540], [170, 540], [320, 580]],
      [[290, 1080], [370, 910], [490, 860]],
      [[920, 0], [990, 160], [1100, 210]],
      [[1540, 1080], [1620, 910], [1780, 810]],
      [[1680, 0], [1780, 190], [1920, 260]],
    ],
    accentMesaSeeds: [[580, 405], [1220, 645]],
    terraceBlobs: [[1225, 640, 76, 98]],
    keepPos: [1765, 540],
    widenZones: [[910, 480, 125, 1.24], [1590, 545, 145, 1.38]],
    islands: [
      [710, 458, 36], [1396, 542, 36], [962, 584, 36], [1592, 724, 36],
      [262, 402, 36], [906, 290, 36], [1214, 808, 36], [598, 710, 36],
      [514, 262, 36], [1690, 430, 36], [248, 794, 36], [892, 836, 36],
      [1284, 304, 36], [1438, 934, 36], [276, 136, 36], [52, 640, 36],
      [724, 122, 36], [52, 248, 36], [472, 514, 36], [1074, 976, 36],
      [1144, 472, 36], [1494, 374, 36], [780, 668, 36], [52, 444, 36],
      [472, 66, 36], [52, 836, 36], [402, 682, 36], [1256, 1004, 36],
    ],
    mechanic: {
      type: 'undertow',
      name: 'Tidal Undertow',
      interval: 22,
      zones: [[910, 480, 180], [1605, 540, 195]],
      damage: 36,
      push: 155,
      desc: 'Ocean currents surge every 22s, damaging & pushing sea hordes back.'
    },
  },
  {
    id: 'ember-caldera',
    name: 'Ember Caldera',
    biome: 'volcano',
    difficulty: 'HARD',
    mesaMode: true,
    skullBonus: 1.1,
    desc: 'A single north gorge splits into three sweeping volcanic channels around a great central caldera mesa.',
    waves: 10,
    startCoins: 125,
    health: 16,
    unlockAfter: null,
    unlockRule: { bestRaid: 4, skullsSpent: 80 },
    bossId: 'molten_titan',
    palette: BIOME_MESA_PALETTES.volcano,
    routes: [
      [[0, 520], [170, 510], [340, 260], [640, 140], [1040, 140], [1350, 235], [1550, 455], [1725, 540]],
      [[0, 520], [170, 510], [390, 620], [690, 675], [1050, 670], [1355, 625], [1565, 550], [1725, 540]],
      [[0, 520], [170, 510], [340, 760], [650, 935], [1070, 940], [1395, 860], [1585, 645], [1725, 540]],
    ],
    carveChannels: [
      [[0, 240], [150, 170], [280, 0]],
      [[0, 830], [170, 900], [290, 1080]],
      [[1540, 0], [1650, 190], [1920, 250]],
      [[1680, 1080], [1770, 890], [1920, 830]],
    ],
    accentMesaSeeds: [[870, 405]],
    terraceBlobs: [[890, 405, 130, 100]],
    keepPos: [1770, 540],
    widenZones: [[330, 560, 125, 1.22], [875, 672, 135, 1.28], [1565, 550, 135, 1.32]],
    islands: [
      [738, 584, 36], [178, 696, 36], [318, 472, 36], [1410, 500, 36],
      [486, 752, 36], [1298, 738, 36], [1606, 766, 36], [976, 850, 36],
      [52, 416, 36], [1662, 402, 36], [1074, 234, 36], [584, 248, 36],
      [1088, 570, 36], [1438, 192, 36], [1214, 1018, 36], [570, 1018, 36],
      [332, 150, 36], [738, 850, 36], [822, 220, 36], [1438, 948, 36],
      [1242, 94, 36], [318, 864, 36], [500, 556, 36], [192, 290, 36],
      [640, 52, 36], [1270, 290, 36], [990, 52, 36], [1774, 654, 36],
    ],
    mechanic: {
      type: 'geyser',
      name: 'Magma Geysers',
      interval: 20,
      zones: [[640, 140, 165], [875, 672, 185], [1565, 550, 185]],
      damage: 45,
      dot: 14,
      dotDur: 3,
      desc: 'Caldera vents erupt every 20s, scorching enemies caught over the fissures.'
    },
  },
  {
    id: 'flooded-crypts',
    name: 'The Flooded Crypts',
    biome: 'graveyard',
    difficulty: 'BRUTAL',
    mesaMode: true,
    skullBonus: 1.2,
    desc: 'Twin drowned crypt mouths pour into a central flood basin, then split around a sunken diamond vault.',
    waves: 10,
    startCoins: 135,
    health: 16,
    unlockAfter: null,
    unlockRule: { bestRaid: 6, skullsSpent: 120 },
    bossId: 'grave_king',
    palette: BIOME_MESA_PALETTES.graveyard,
    routes: [
      [[0, 210], [220, 200], [450, 320], [685, 515], [910, 495], [1165, 200], [1425, 425], [1575, 500], [1730, 500]],
      [[0, 855], [220, 845], [450, 725], [685, 515], [910, 495], [1175, 815], [1425, 595], [1575, 500], [1730, 500]],
    ],
    carveChannels: [
      [[0, 535], [210, 535], [320, 520]],
      [[640, 0], [690, 160], [820, 220]],
      [[640, 1080], [695, 920], [835, 860]],
      [[1560, 0], [1645, 195], [1920, 240]],
      [[1580, 1080], [1670, 890], [1920, 825]],
    ],
    accentMesaSeeds: [[1175, 505]],
    terraceBlobs: [[1175, 505, 88, 92]],
    keepPos: [1775, 500],
    widenZones: [[695, 515, 155, 1.4], [1560, 500, 130, 1.28]],
    islands: [
      [1088, 416, 36], [822, 374, 36], [794, 640, 36], [1298, 584, 36],
      [1494, 360, 36], [486, 570, 36], [1592, 612, 36], [570, 290, 36],
      [304, 346, 36], [1032, 822, 36], [248, 738, 36], [1312, 864, 36],
      [1298, 164, 36], [206, 94, 36], [52, 304, 36], [94, 948, 36],
      [1760, 388, 36], [1046, 164, 36], [486, 808, 36], [402, 164, 36],
      [1116, 612, 36], [1270, 388, 36], [1438, 724, 36], [52, 752, 36],
      [290, 920, 36], [626, 682, 36], [948, 696, 36], [1774, 612, 36],
    ],
    mechanic: {
      type: 'floodgate',
      name: 'Floodgate Surge',
      desc: 'Every 25 seconds the crypt gates burst, damaging goblins in the flood zones and washing them back.',
      interval: 25,
      zones: [[695, 515, 205], [1560, 500, 185]],
      damage: 38,
      push: 140
    },
  },
  {
    id: 'sunken-galleon',
    name: 'Sunken Galleon Shoals',
    biome: 'undersea',
    difficulty: 'BRUTAL',
    mesaMode: true,
    skullBonus: 1.3,
    desc: 'A figure-8 archipelago wraps two elongated reef mesas across a treacherous central cross-cut choke.',
    waves: 10,
    startCoins: 140,
    health: 18,
    unlockAfter: null,
    unlockRule: { bestRaid: 8, skullsSpent: 220 },
    bossId: 'leviathan',
    palette: BIOME_MESA_PALETTES.undersea,
    routes: [
      [[0, 290], [220, 225], [520, 185], [760, 345], [895, 540], [1040, 755], [1295, 890], [1525, 795], [1655, 650], [1725, 620]],
      [[0, 790], [220, 845], [520, 875], [760, 725], [895, 540], [1040, 315], [1305, 180], [1555, 285], [1645, 500], [1725, 620]],
    ],
    carveChannels: [
      [[885, 0], [885, 120], [900, 200]],
      [[885, 1080], [890, 955], [905, 875]],
      [[0, 540], [160, 540], [250, 540]],
      [[1710, 0], [1770, 195], [1920, 265]],
      [[1700, 1080], [1760, 920], [1920, 880]],
    ],
    accentMesaSeeds: [[520, 535], [1295, 535]],
    terraceBlobs: [[515, 535, 92, 118], [1300, 535, 96, 118]],
    keepPos: [1770, 620],
    widenZones: [[895, 540, 130, 1.32], [1635, 600, 125, 1.24]],
    islands: [
      [752, 486, 36], [1074, 416, 36], [920, 752, 36], [1536, 500, 36],
      [1228, 780, 36], [626, 724, 36], [1368, 290, 36], [290, 766, 36],
      [388, 290, 36], [1676, 780, 36], [766, 220, 36], [150, 136, 36],
      [1620, 206, 36], [1438, 948, 36], [514, 962, 36], [1158, 122, 36],
      [52, 906, 36], [66, 374, 36], [542, 80, 36], [1774, 500, 36],
      [1466, 724, 36], [990, 234, 36], [1368, 80, 36], [598, 332, 36],
      [52, 696, 36], [1046, 612, 36], [346, 94, 36], [1074, 892, 36],
    ],
    mechanic: null,
  },
  {
    id: 'frostbite-glacier',
    name: 'Frostbite Glacier',
    biome: 'tundra',
    difficulty: 'BRUTAL',
    mesaMode: true,
    skullBonus: 1.4,
    desc: 'A triple-hairpin glacial canyon winds through carved snow mesas while periodic blizzards chill the pass.',
    waves: 10,
    startCoins: 145,
    health: 18,
    unlockAfter: null,
    unlockRule: { bestRaid: 10, skullsSpent: 350 },
    bossId: 'frost_lord',
    palette: BIOME_MESA_PALETTES.tundra,
    routes: [
      [[0, 205], [220, 215], [295, 490], [315, 800], [505, 880], [670, 770], [705, 460], [740, 205], [935, 165], [1085, 290], [1120, 620], [1185, 855], [1385, 855], [1515, 650], [1585, 455], [1725, 440]],
      [[0, 855], [220, 845], [390, 760], [505, 880], [670, 770], [705, 460], [740, 205], [935, 165], [1085, 290], [1120, 620], [1185, 855], [1385, 855], [1515, 650], [1585, 455], [1725, 440]],
      [[705, 460], [905, 540], [1120, 620]],
    ],
    carveChannels: [
      [[0, 850], [115, 880], [180, 1080]],
      [[740, 0], [740, 110], [740, 205]],
      [[930, 1080], [930, 910], [945, 790]],
      [[1185, 1080], [1185, 970], [1185, 855]],
      [[1375, 0], [1405, 180], [1470, 260]],
      [[1750, 1080], [1780, 860], [1920, 760]],
    ],
    accentMesaSeeds: [[500, 495], [1340, 500]],
    terraceBlobs: [[505, 495, 60, 130]],
    keepPos: [1770, 440],
    widenZones: [[505, 875, 115, 1.22], [935, 175, 115, 1.22], [1285, 855, 120, 1.24]],
    islands: [
      [598, 668, 36], [1382, 710, 36], [934, 276, 36], [178, 402, 36],
      [1032, 612, 36], [1648, 556, 36], [206, 780, 36], [598, 962, 36],
      [1186, 346, 36], [626, 262, 36], [1284, 990, 36], [794, 500, 36],
      [192, 94, 36], [402, 514, 36], [1074, 850, 36], [822, 66, 36],
      [1746, 332, 36], [360, 962, 36], [360, 262, 36], [1522, 374, 36],
      [416, 766, 36], [1102, 150, 36], [766, 808, 36], [1480, 906, 36],
      [1578, 738, 36], [612, 458, 36], [1214, 640, 36], [206, 584, 36],
    ],
    mechanic: {
      type: 'blizzard',
      name: 'Blizzard Gust',
      interval: 24,
      dur: 5,
      slow: 0.45,
      damage: 18,
      desc: 'Freezing squalls sweep the glacier every 24s, chilling & damaging all foes.'
    },
  },
  {
    id: 'overgrown-ziggurat',
    name: 'Overgrown Ziggurat',
    biome: 'jungle',
    difficulty: 'SAVAGE',
    mesaMode: true,
    skullBonus: 1.55,
    desc: 'Twin jungle tributaries feed a split river wrapping a grand stepped temple mesa before converging on the Keep.',
    waves: 10,
    startCoins: 155,
    health: 18,
    unlockAfter: null,
    unlockRule: { bestRaid: 12, skullsSpent: 520 },
    bossId: 'grave_king',
    palette: BIOME_MESA_PALETTES.jungle,
    routes: [
      [[0, 195], [220, 200], [450, 320], [640, 200], [985, 150], [1345, 220], [1545, 470], [1730, 540]],
      [[0, 540], [210, 540], [400, 440], [640, 200], [985, 150], [1345, 220], [1545, 470], [1730, 540]],
      [[0, 540], [210, 540], [400, 640], [640, 880], [985, 930], [1345, 860], [1545, 610], [1730, 540]],
      [[0, 885], [220, 880], [450, 760], [640, 880], [985, 930], [1345, 860], [1545, 610], [1730, 540]],
    ],
    carveChannels: [
      [[980, 0], [985, 80]],
      [[980, 1080], [985, 1000]],
      [[1560, 0], [1660, 190], [1920, 240]],
      [[1560, 1080], [1660, 890], [1920, 840]],
    ],
    accentMesaSeeds: [[985, 540]],
    terraceBlobs: [[985, 540, 165, 175], [985, 540, 96, 105]],
    keepPos: [1775, 540],
    widenZones: [[420, 540, 120, 1.24], [1550, 540, 140, 1.32]],
    islands: [
      [1466, 542, 36], [248, 430, 36], [262, 738, 36], [1312, 318, 36],
      [528, 430, 36], [1214, 808, 36], [808, 822, 36], [1704, 430, 36],
      [514, 164, 36], [780, 262, 36], [1060, 248, 36], [528, 934, 36],
      [1480, 864, 36], [570, 682, 36], [220, 94, 36], [1074, 1018, 36],
      [1242, 80, 36], [164, 990, 36], [1662, 668, 36], [892, 52, 36],
      [52, 290, 36], [52, 640, 36], [1536, 276, 36], [724, 1018, 36],
      [696, 80, 36], [1312, 976, 36], [1004, 836, 36], [1368, 696, 36],
    ],
    mechanic: null,
  },
  {
    id: 'scorched-dunes',
    name: 'Scorched Sun Dunes',
    biome: 'desert',
    difficulty: 'SAVAGE',
    mesaMode: true,
    skullBonus: 1.65,
    desc: 'Sweeping sandstone S-bends wind around twin rounded dunes into a vast quicksand basin before the Keep.',
    waves: 10,
    startCoins: 160,
    health: 18,
    unlockAfter: null,
    unlockRule: { bestRaid: 14, skullsSpent: 750 },
    bossId: 'dune_pharaoh',
    palette: BIOME_MESA_PALETTES.desert,
    graph: {
      spawns: ['gateA', 'gateB'],
      edges: [
        { id: 'gateA', from: 'gateA', to: 'merge', w: 1, pts: [[-80, 255], [230, 300], [440, 435], [590, 540]] },
        { id: 'gateB', from: 'gateB', to: 'merge', w: 1, pts: [[-80, 825], [230, 780], [440, 645], [590, 540]] },
        { id: 'merge-fork', from: 'merge', to: 'fork', w: 1, pts: [[590, 540], [810, 625], [1050, 600]] },
        { id: 'fork-upper', from: 'fork', to: 'merge2', w: 1, pts: [[1050, 600], [1240, 390], [1440, 380], [1625, 540]] },
        { id: 'fork-lower', from: 'fork', to: 'merge2', w: 1, pts: [[1050, 600], [1240, 760], [1440, 735], [1625, 540]] },
        { id: 'merge2-keep', from: 'merge2', to: 'keep', w: 1, pts: [[1625, 540], [1830, 540]] },
      ],
    },
    routes: [],
    carveChannels: [],
    accentMesaSeeds: [[700, 540], [1250, 480]],
    terraceBlobs: [[505, 535, 90, 112], [1315, 535, 92, 112]],
    keepPos: [1810, 540],
    widenZones: [[590, 540, 150, 1.16], [1050, 600, 140, 1.14], [1625, 540, 140, 1.14]],
    islands: [
      [135, 660, 36], [232, 527, 36], [419, 663, 36], [516, 530, 36], [613, 396, 36], [679, 195, 36], [908, 309, 36], [707, 425, 36], [790, 568, 36], [1073, 598, 36], [869, 709, 36], [1223, 698, 36], [1203, 929, 36], [1435, 817, 36], [1345, 547, 36], [1532, 684, 36], [1405, 419, 36], [1617, 249, 36], [1596, 480, 36],
    ],
    mechanic: {
      type: 'quicksand',
      name: 'Quicksand Basins',
      zones: [[590, 540, 200], [1240, 390, 150], [1240, 760, 150]],
      slowPct: 45,
      dps: 12,
      desc: 'Shifting sand basins drag enemies to a crawl and wear them down.'
    },
  },
  {
    id: 'hollow-bell',
    name: 'Chapel of the Hollow Bell',
    biome: 'graveyard',
    difficulty: 'RELENTLESS',
    mesaMode: true,
    skullBonus: 1.8,
    desc: 'Twin roads merge and wrap three-quarters around a haunted chapel mesa. Every 30 seconds the bell tolls.',
    waves: 10,
    startCoins: 170,
    health: 20,
    unlockAfter: null,
    unlockRule: { bestRaid: 16, skullsSpent: 1050 },
    bossId: 'grave_king',
    palette: BIOME_MESA_PALETTES.graveyard,
    routes: [
      [[0, 235], [180, 260], [320, 470], [450, 255], [750, 150], [1120, 170], [1355, 365], [1350, 675], [1110, 880], [740, 880], [495, 700], [475, 480], [705, 340], [1045, 345], [1370, 470], [1565, 525], [1730, 540]],
      [[0, 845], [180, 815], [320, 600], [495, 700], [740, 880], [1110, 880], [1350, 675], [1355, 365], [1120, 170], [750, 150], [450, 255], [320, 470], [475, 480], [705, 340], [1045, 345], [1370, 470], [1565, 525], [1730, 540]],
    ],
    carveChannels: [
      [[0, 540], [140, 540]],
      [[940, 0], [945, 65]],
      [[940, 1080], [945, 1005]],
      [[1560, 0], [1660, 205], [1920, 250]],
      [[1560, 1080], [1660, 875], [1920, 830]],
    ],
    accentMesaSeeds: [[930, 600]],
    terraceBlobs: [[930, 605, 120, 95]],
    keepPos: [1775, 540],
    widenZones: [[1365, 465, 120, 1.24], [1565, 525, 130, 1.28]],
    islands: [
      [1144, 486, 36], [514, 332, 36], [1466, 374, 36], [948, 234, 36],
      [1452, 668, 36], [542, 598, 36], [234, 542, 36], [1284, 150, 36],
      [766, 430, 36], [1018, 808, 36], [654, 66, 36], [304, 808, 36],
      [752, 794, 36], [276, 206, 36], [1298, 878, 36], [1718, 640, 36],
      [52, 332, 36], [52, 738, 36], [528, 864, 36], [864, 990, 36],
      [1242, 668, 36], [1074, 52, 36], [1676, 430, 36], [122, 948, 36],
      [850, 52, 36], [1116, 976, 36], [458, 136, 36], [962, 430, 36],
    ],
    mechanic: {
      type: 'bell',
      name: 'The Hollow Bell',
      desc: 'The chapel bell tolls every 30 seconds, stunning every goblin within earshot.',
      interval: 30,
      radius: 520,
      stunDur: 2.5,
      x: 930,
      y: 600
    },
  },
  {
    id: 'sunken-king',
    name: 'The Obsidian Throne',
    biome: 'volcano',
    difficulty: 'NIGHTMARE',
    mesaMode: true,
    skullBonus: 2,
    desc: 'Three obsidian canyons funnel through a collapsing central bridge into a scorching caldera before the Keep.',
    waves: 10,
    startCoins: 185,
    health: 20,
    unlockAfter: null,
    unlockRule: { bestRaid: 20, skullsSpent: 1500 },
    bossId: 'molten_titan',
    palette: BIOME_MESA_PALETTES.volcano,
    routes: [
      [[0, 175], [290, 175], [565, 255], [765, 435], [960, 540], [1185, 420], [1405, 385], [1585, 495], [1725, 540]],
      [[0, 540], [340, 540], [660, 540], [960, 540], [1260, 540], [1520, 540], [1725, 540]],
      [[0, 905], [290, 905], [565, 825], [765, 645], [960, 540], [1185, 660], [1405, 695], [1585, 585], [1725, 540]],
    ],
    carveChannels: [
      [[950, 0], [960, 185], [960, 275]],
      [[950, 1080], [960, 895], [960, 805]],
      [[1540, 0], [1655, 200], [1920, 250]],
      [[1540, 1080], [1655, 880], [1920, 830]],
    ],
    accentMesaSeeds: [[410, 355], [410, 725]],
    terraceBlobs: [[1385, 130, 86, 62]],
    keepPos: [1770, 540],
    widenZones: [[960, 540, 110, 1.15], [1410, 540, 165, 1.44]],
    islands: [
      [640, 444, 36], [626, 626, 36], [990, 654, 36], [1060, 388, 36],
      [1536, 738, 36], [1578, 374, 36], [388, 794, 36], [374, 290, 36],
      [1256, 780, 36], [94, 444, 36], [1326, 290, 36], [192, 66, 36],
      [640, 892, 36], [626, 178, 36], [52, 990, 36], [1774, 654, 36],
      [850, 388, 36], [234, 626, 36], [276, 990, 36], [794, 752, 36],
      [402, 94, 36], [164, 822, 36], [458, 458, 36], [178, 276, 36],
      [1774, 430, 36], [472, 962, 36], [430, 626, 36], [52, 640, 36],
    ],
    mechanic: {
      type: 'portal',
      name: 'Grave Portals',
      desc: 'Portals spit golden goblins worth a fortune. The center bridge periodically collapses.',
      interval: 18,
      zones: [[360, 185, 90], [490, 540, 90], [360, 895, 90]],
      bonusReward: 40,
      bridgeZone: [960, 540, 145],
      bridgeCollapseInterval: 40,
      bridgeDownDur: 12
    },
  },
];

// ---------------------------------------------------------------------------
// REALM UNLOCK HELPERS — meta milestone progression (Raid reached OR Fangs spent)
// ---------------------------------------------------------------------------

function maxBestRaid(save) {
  const best = save?.bestWave;
  if (!best || typeof best !== 'object') return 0;
  let max = 0;
  for (const val of Object.values(best)) {
    const n = Number(val) || 0;
    if (n > max) max = n;
  }
  return Math.max(0, Math.floor(max));
}

export function isRealmUnlocked(map, save = {}) {
  if (!map || !map.unlockRule) return true;
  if (Array.isArray(save?.unlockedMaps) && save.unlockedMaps.includes(map.id)) return true;
  if ((Number(save?.bestWave?.[map.id]) || 0) > 0) return true;
  const maxBest = maxBestRaid(save);
  const spent = Math.max(0, Number(save?.stats?.skullsSpent) || 0);
  if (map.unlockRule.bestRaid && maxBest >= map.unlockRule.bestRaid) return true;
  if (map.unlockRule.skullsSpent && spent >= map.unlockRule.skullsSpent) return true;
  return false;
}

export function realmUnlockStatus(map, save = {}) {
  const rule = map?.unlockRule || null;
  const bestRaid = maxBestRaid(save);
  const reqRaid = rule?.bestRaid || 0;
  const skullsSpent = Math.max(0, Math.floor(Number(save?.stats?.skullsSpent) || 0));
  const reqFangs = rule?.skullsSpent || 0;
  const unlocked = isRealmUnlocked(map, save);
  let label = '';
  if (reqRaid > 0 && reqFangs > 0) {
    label = `Reach Raid ${reqRaid} or spend ${reqFangs} Fangs`;
  } else if (reqRaid > 0) {
    label = `Reach Raid ${reqRaid}`;
  } else if (reqFangs > 0) {
    label = `Spend ${reqFangs} Fangs`;
  }
  return { unlocked, bestRaid, reqRaid, skullsSpent, reqFangs, label };
}

// ---------------------------------------------------------------------------
// WEAPONS — 23 turrets across 6 biomes.
// aimMode: 'fixed' | 'sweep' | 'track' | 'aura' | 'spin'
// biomeNative: true grants free play inside maps matching `biome`.
// ---------------------------------------------------------------------------

export const WEAPONS = [
  // Starters (5)
  {
    id: 'ballista', name: 'Crystal Ballista', shortName: 'Ballista', kind: 'stream', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 25, maxPlaced: 3,
    range: 310, damage: 5, rate: 4, arc: 26, sweep: 0, projSpeed: 760,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 2,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#2f7fe0',
    desc: 'Cheap, fast fixed-lane bolts that punch through two goblins. The backbone of every line.',
  },
  {
    id: 'cannon', name: 'Siege Cannon', shortName: 'Cannon', kind: 'shell', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 60, maxPlaced: 2,
    range: 340, damage: 26, rate: 0.55, arc: 28, sweep: 0, projSpeed: 540,
    aoe: 72, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#e06a2a',
    desc: 'Heavy fixed-lane shells that burst in a packed road. Big hits shrug off armor.',
  },
  {
    id: 'frost', name: 'Frost Crystal', shortName: 'Frost', kind: 'frost', aimMode: 'aura',
    biome: 'tundra', biomeNative: false, cost: 55, maxPlaced: 2,
    range: 255, damage: 3, rate: 1.6, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 255, slow: 0.45, slowDur: 2.2, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#3fc1e8',
    desc: 'Stationary crystal pulsing 360° chills. Put it before your kill zone, not inside it.',
  },
  {
    id: 'gatling', name: 'Rotary Repeater', shortName: 'Repeater', kind: 'gatling', aimMode: 'sweep',
    biome: null, biomeNative: false, cost: 75, maxPlaced: 2,
    range: 315, damage: 4.2, rate: 7.5, arc: 72, sweep: 58, projSpeed: 880,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 1,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: null, color: '#8b4fc9',
    desc: 'Brass multi-barrel repeater that sweeps wide arcs with a relentless hail of bolts.',
  },
  {
    id: 'harpoon', name: 'Abyssal Harpoon', shortName: 'Harpoon', kind: 'harpoon', aimMode: 'fixed',
    biome: 'undersea', biomeNative: true, cost: 65, maxPlaced: 2,
    range: 360, damage: 22, rate: 1.15, arc: 24, sweep: 0, projSpeed: 860,
    aoe: 0, slow: 0.32, slowDur: 1.8, dot: 0, dotDur: 0, chain: 0, pierce: 5,
    pellets: 0, knockback: 70, stunDur: 0,
    unlock: null, color: '#1fb6a6',
    desc: 'Barbed fixed-lane spear that pierces five foes, slows, and drags them backward.',
  },

  // Biome-native & unlockable (18)
  {
    id: 'hydro_jet', name: 'Tidal Sweeper', shortName: 'Hydro Jet', kind: 'hydro', aimMode: 'sweep',
    biome: 'undersea', biomeNative: true, cost: 80, maxPlaced: 2,
    range: 295, damage: 6.5, rate: 4.2, arc: 68, sweep: 46, projSpeed: 0,
    aoe: 0, slow: 0.35, slowDur: 1.6, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 115, stunDur: 0,
    unlock: { meta: 'unlock_hydro' }, color: '#2a9fd8',
    desc: 'Pressurized water cannon sweeping an arc to chill and shove hordes back down the trench.',
  },
  {
    id: 'torpedo', name: 'Depth Torpedo', shortName: 'Torpedo', kind: 'torpedo', aimMode: 'track',
    biome: 'undersea', biomeNative: true, cost: 95, maxPlaced: 2,
    range: 410, damage: 38, rate: 0.65, arc: 360, sweep: 0, projSpeed: 480,
    aoe: 95, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_torpedo' }, color: '#3455c9',
    desc: 'Tracking swivel launcher firing homing depth torpedoes with heavy blast radius.',
  },
  {
    id: 'coral_spire', name: 'Reef Shockspire', shortName: 'Shockspire', kind: 'coral', aimMode: 'aura',
    biome: 'undersea', biomeNative: false, cost: 85, maxPlaced: 2,
    range: 275, damage: 16, rate: 1.1, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 275, slow: 0, slowDur: 0, dot: 8, dotDur: 2.5, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'sunken-galleon' }, color: '#ef6fae',
    desc: 'Bio-electric sea coral pulsing stinging 360° shockwaves with lingering venom.',
  },
  {
    id: 'flamer', name: 'Pyre Thrower', shortName: 'Pyre', kind: 'cone', aimMode: 'sweep',
    biome: 'volcano', biomeNative: true, cost: 70, maxPlaced: 2,
    range: 275, damage: 4.5, rate: 5, arc: 56, sweep: 44, projSpeed: 0,
    aoe: 0, slow: 0, slowDur: 0, dot: 8, dotDur: 3, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'boot-hill' }, color: '#e03a2a',
    desc: 'A sweeping cone of fire that sets the horde burning. Burn damage ignores armor.',
  },
  {
    id: 'magma', name: 'Magma Lobber', shortName: 'Magma', kind: 'magma', aimMode: 'fixed',
    biome: 'volcano', biomeNative: true, cost: 105, maxPlaced: 2,
    range: 400, damage: 34, rate: 0.42, arc: 30, sweep: 0, projSpeed: 400,
    aoe: 105, slow: 0, slowDur: 0, dot: 13, dotDur: 4, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_magma' }, color: '#f07b1e',
    desc: 'Fixed-lane obsidian mortar lobbing molten stone that leaves burning lava pools.',
  },
  {
    id: 'mortar', name: 'Stone Mortar', shortName: 'Mortar', kind: 'mortar', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 95, maxPlaced: 2,
    range: 430, damage: 44, rate: 0.36, arc: 30, sweep: 0, projSpeed: 390,
    aoe: 116, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'flooded-crypts' }, color: '#7a5fd0',
    desc: 'Lobs massive fixed-arc shells over ridges. Devastating on hairpins and kill-boxes.',
  },
  {
    id: 'tesla', name: 'Tesla Spire', shortName: 'Tesla', kind: 'zap', aimMode: 'aura',
    biome: null, biomeNative: false, cost: 85, maxPlaced: 2,
    range: 305, damage: 9.5, rate: 2.2, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 0, slow: 0.15, slowDur: 0.6, dot: 0, dotDur: 0, chain: 5, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_tesla' }, color: '#9b59e0',
    desc: 'Stationary spire chaining lightning through five foes in every direction.',
  },
  {
    id: 'rail', name: 'Widow Rail', shortName: 'Rail', kind: 'sniper', aimMode: 'fixed',
    biome: 'graveyard', biomeNative: false, cost: 90, maxPlaced: 1,
    range: 450, damage: 78, rate: 0.42, arc: 18, sweep: 0, projSpeed: 1800,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 8,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_rail' }, color: '#e8b81e',
    desc: 'A piercing rail spike down one fixed corridor. Deletes brutes, shields, and bosses.',
  },
  {
    id: 'flak', name: 'Iron Flak', shortName: 'Flak', kind: 'flak', aimMode: 'track',
    biome: null, biomeNative: false, cost: 85, maxPlaced: 2,
    range: 355, damage: 14, rate: 2.1, arc: 360, sweep: 0, projSpeed: 920,
    aoe: 58, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_flak' }, color: '#5aa84f',
    desc: 'Twin-barrel tracking mount firing airburst flak. Shreds runners and phasing wisps.',
  },
  {
    id: 'blowdart', name: 'Venom Spitter', shortName: 'Venom', kind: 'venom', aimMode: 'fixed',
    biome: 'jungle', biomeNative: true, cost: 50, maxPlaced: 3,
    range: 325, damage: 3.5, rate: 4.6, arc: 24, sweep: 0, projSpeed: 860,
    aoe: 0, slow: 0, slowDur: 0, dot: 9, dotDur: 4.5, chain: 0, pierce: 1,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_blowdart' }, color: '#57c93f',
    desc: 'Rapid fixed-lane totem darts laced with virulent jungle poison that ignores armor.',
  },
  {
    id: 'acid', name: 'Bile Lobber', shortName: 'Bile', kind: 'acid', aimMode: 'fixed',
    biome: 'jungle', biomeNative: false, cost: 75, maxPlaced: 2,
    range: 330, damage: 6.5, rate: 0.82, arc: 28, sweep: 0, projSpeed: 470,
    aoe: 90, slow: 0.2, slowDur: 1.6, dot: 12, dotDur: 4, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'overgrown-ziggurat' }, color: '#a8c93a',
    desc: 'Fixed-arc acid puddles that slow packs and melt armor long after impact.',
  },
  {
    id: 'cryo_lance', name: 'Glacier Lance', shortName: 'Cryo', kind: 'cryo', aimMode: 'fixed',
    biome: 'tundra', biomeNative: true, cost: 95, maxPlaced: 2,
    range: 390, damage: 36, rate: 0.78, arc: 20, sweep: 0, projSpeed: 1100,
    aoe: 0, slow: 0.65, slowDur: 2.6, dot: 0, dotDur: 0, chain: 0, pierce: 4,
    pellets: 0, knockback: 0, stunDur: 0.85,
    unlock: { meta: 'unlock_cryo' }, color: '#7fd8f2',
    desc: 'Piercing ice lance down one fixed lane. Heavy chill plus a brief freeze on the lead target.',
  },
  {
    id: 'scatter', name: 'Dune Scattergun', shortName: 'Scatter', kind: 'scatter', aimMode: 'fixed',
    biome: 'desert', biomeNative: true, cost: 70, maxPlaced: 2,
    range: 265, damage: 9.5, rate: 1.15, arc: 46, sweep: 0, projSpeed: 760,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 5, knockback: 110, stunDur: 0,
    unlock: { meta: 'unlock_scatter' }, color: '#e0a83a',
    desc: 'Wide bronze blunderbuss firing five knockback slugs down a fixed canyon cone.',
  },
  {
    id: 'beam', name: 'Sunbeam Reliquary', shortName: 'Sunbeam', kind: 'beam', aimMode: 'fixed',
    biome: 'desert', biomeNative: true, cost: 120, maxPlaced: 1,
    range: 420, damage: 17, rate: 4, arc: 18, sweep: 0, projSpeed: 0,
    aoe: 0, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 12,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'scorched-dunes' }, color: '#f2d13c',
    desc: 'Sustained fixed-corridor sunlight beam. Spears entire lines and burns ghosts solid.',
  },
  {
    id: 'shredder', name: 'Saw Shredder', shortName: 'Shredder', kind: 'shredder', aimMode: 'spin',
    biome: 'graveyard', biomeNative: false, cost: 65, maxPlaced: 2,
    range: 245, damage: 7.5, rate: 5, arc: 360, sweep: 220, projSpeed: 0,
    aoe: 245, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'flooded-crypts' }, color: '#c94f8a',
    desc: 'Spinning radial saw ring that chews everything walking past a tight road bend.',
  },
  {
    id: 'quake', name: 'Seismic Slammer', shortName: 'Quake', kind: 'quake', aimMode: 'aura',
    biome: 'volcano', biomeNative: false, cost: 110, maxPlaced: 1,
    range: 270, damage: 46, rate: 0.48, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 270, slow: 0, slowDur: 0, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 165, stunDur: 0.9,
    unlock: { meta: 'unlock_quake' }, color: '#b06a3a',
    desc: 'Stationary hydraulic slammer unleashing armor-ignoring shockwaves, stun, and knockback.',
  },
  {
    id: 'nova', name: 'Soul Nova', shortName: 'Nova', kind: 'nova', aimMode: 'aura',
    biome: null, biomeNative: false, cost: 110, maxPlaced: 1,
    range: 290, damage: 30, rate: 0.5, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 290, slow: 0.3, slowDur: 1.2, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { meta: 'unlock_nova' }, color: '#8b5fe0',
    desc: 'Periodic 360° shockwave. One nova on a loop covers multiple branches at once.',
  },
  {
    id: 'holy', name: 'Chapel Bell', shortName: 'Bell', kind: 'holy', aimMode: 'aura',
    biome: 'graveyard', biomeNative: false, cost: 100, maxPlaced: 1,
    range: 320, damage: 15, rate: 0.72, arc: 360, sweep: 0, projSpeed: 0,
    aoe: 320, slow: 0.9, slowDur: 0.75, dot: 0, dotDur: 0, chain: 0, pierce: 0,
    pellets: 0, knockback: 0, stunDur: 0,
    unlock: { map: 'hollow-bell' }, color: '#e8c95a',
    desc: 'Stationary bell that stuns all nearby foes and cracks both ghost and shield alike.',
  },
];

// ---------------------------------------------------------------------------
// ENEMIES — 27 enemies across 6 biomes.
// ---------------------------------------------------------------------------

export const ENEMIES = [
  // Core Graveyard / Shared (11)
  {
    id: 'skeleton', name: 'Goblin', hp: 12, speed: 68, reward: 0.45,
    damage: 1, scale: 1, fromWave: 1, behavior: 'normal', armor: 0,
    desc: 'The horde itself. One is nothing. Three hundred is a weather event.',
  },
  {
    id: 'runner', name: 'Goblin Runner', hp: 9, speed: 128, reward: 0.5,
    damage: 1, scale: 0.92, fromWave: 2, behavior: 'runner', armor: 0,
    desc: 'Runs the road before your sweep comes back around. Frost and tesla food.',
  },
  {
    id: 'armored', name: 'Armored Goblin', hp: 34, speed: 58, reward: 0.9,
    damage: 2, scale: 1.05, fromWave: 3, behavior: 'armored', armor: 3,
    desc: 'Flat armor eats small fast hits. Answer with cannons, fire, or acid.',
  },
  {
    id: 'bomber', name: 'Bomber Goblin', hp: 16, speed: 92, reward: 0.75,
    damage: 3, scale: 1, fromWave: 4, behavior: 'bomber', armor: 0,
    desc: 'Explodes when killed, damaging goblins around it — and costing triple if it leaks.',
  },
  {
    id: 'brute', name: 'Goblin Brute', hp: 175, speed: 55, reward: 3.6,
    damage: 5, scale: 1.45, fromWave: 4, behavior: 'brute', armor: 1,
    desc: 'A walking wall of bone. Rail spikes and focused fire, or it walks through.',
  },
  {
    id: 'shield', name: 'Shield Goblin', hp: 58, speed: 62, reward: 1.3,
    damage: 2, scale: 1.1, fromWave: 5, behavior: 'shield', armor: 4,
    desc: 'Its shield blocks hits from the front. Crossfire, novas, and bells ignore it.',
  },
  {
    id: 'necro', name: 'Goblin Shaman', hp: 85, speed: 60, reward: 4,
    damage: 2, scale: 1.08, fromWave: 6, behavior: 'necro', armor: 0,
    desc: 'Raises fallen goblins as it walks. Kill it first or fight the same wave twice.',
  },
  {
    id: 'ghost', name: 'Sneak Goblin', hp: 27, speed: 105, reward: 1.45,
    damage: 2, scale: 0.95, fromWave: 7, behavior: 'ghost', armor: 0,
    desc: 'Phases in and out — bolts and shells often pass through. Zap, beam, frost, and holy hold it.',
  },
  {
    id: 'direwolf', name: 'Goblin Rider', hp: 22, speed: 118, reward: 0.95,
    damage: 2, scale: 1.02, fromWave: 6, behavior: 'runner', armor: 1,
    desc: 'Fast, tough, and it does not stop for anything short of a wall of fire.',
  },
  {
    id: 'golden_skeleton', name: 'Golden Goblin', hp: 34, speed: 115, reward: 75,
    damage: 0, scale: 1, fromWave: 99, behavior: 'runner', armor: 0,
    desc: 'Portal-spawned bonus runner. Catch it for a fortune; it never harms the gate.',
  },
  {
    id: 'grave_king', name: 'Goblin King', hp: 2600, speed: 55, reward: 95,
    damage: 25, scale: 2.3, fromWave: 5, behavior: 'boss', armor: 2,
    desc: 'He does not hurry. He does not need to. Everything you own, pointed at him, now.',
  },

  // Undersea (5)
  {
    id: 'drowned', name: 'Drowned Goblin', hp: 15, speed: 64, reward: 0.5,
    damage: 1, scale: 1, fromWave: 1, behavior: 'normal', armor: 0,
    desc: 'Seaweed-draped mariners marching out of the trench vents in relentless ranks.',
  },
  {
    id: 'reef_skitter', name: 'Reef Goblin', hp: 11, speed: 126, reward: 0.55,
    damage: 1, scale: 0.94, fromWave: 1, behavior: 'runner', armor: 0,
    desc: 'Scuttling armored reef crab that darts past slow cannons.',
  },
  {
    id: 'coral_crab', name: 'Coral Goblin', hp: 40, speed: 54, reward: 1.05,
    damage: 2, scale: 1.12, fromWave: 3, behavior: 'armored', armor: 4,
    desc: 'Barnacle-crusted hulk shrugging off light bolts. Harpoons and torpedoes crack it.',
  },
  {
    id: 'jelly_wisp', name: 'Jelly Goblin', hp: 29, speed: 98, reward: 1.5,
    damage: 2, scale: 0.98, fromWave: 5, behavior: 'ghost', armor: 0,
    desc: 'Translucent trench drifter that phases past physical rounds.',
  },
  {
    id: 'leviathan', name: 'Goblin Leviathan', hp: 2900, speed: 52, reward: 110,
    damage: 25, scale: 2.35, fromWave: 5, behavior: 'boss', armor: 3,
    desc: 'Crowned deep-sea sovereign dragging a wall of tentacles toward the sea fort.',
  },

  // Volcano (4)
  {
    id: 'ash_imp', name: 'Ash Goblin', hp: 10, speed: 132, reward: 0.5,
    damage: 1, scale: 0.88, fromWave: 1, behavior: 'runner', armor: 0,
    desc: 'Sprint-born ember fiends that pour out of fissures and shattered golems.',
  },
  {
    id: 'magma_golem', name: 'Magma Goblin', hp: 95, speed: 50, reward: 2,
    damage: 4, scale: 1.25, fromWave: 1, behavior: 'splitter', armor: 2,
    splitInto: 'ash_imp', splitCount: 3,
    desc: 'Cracked basalt colossus that shatters into three Ash Imps when destroyed.',
  },
  {
    id: 'obsidian_guard', name: 'Obsidian Goblin', hp: 68, speed: 56, reward: 1.5,
    damage: 3, scale: 1.14, fromWave: 4, behavior: 'shield', armor: 5,
    desc: 'Carries a jagged volcanic tower shield. Flank it or burn around its guard.',
  },
  {
    id: 'molten_titan', name: 'Goblin Titan', hp: 3100, speed: 50, reward: 115,
    damage: 28, scale: 2.4, fromWave: 5, behavior: 'boss', armor: 4,
    desc: 'Walking caldera crowned in obsidian. Melt his escort before the main blow lands.',
  },

  // Tundra (3)
  {
    id: 'frost_walker', name: 'Frost Goblin', hp: 38, speed: 60, reward: 0.95,
    damage: 2, scale: 1.06, fromWave: 1, behavior: 'armored', armor: 3, slowResist: 0.55,
    desc: 'Icicle-clad Nordic warrior shrugging off half of every slow effect.',
  },
  {
    id: 'yeti_brute', name: 'Yeti Goblin', hp: 210, speed: 52, reward: 4,
    damage: 5, scale: 1.5, fromWave: 4, behavior: 'brute', armor: 2, slowResist: 0.45,
    desc: 'Hulking snow beast that resists chill and shrugs past light defenses.',
  },
  {
    id: 'frost_lord', name: 'Goblin Frost Lord', hp: 2850, speed: 53, reward: 110,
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
    id: 'scarab_swarm', name: 'Scarab Goblin', hp: 11, speed: 122, reward: 0.45,
    damage: 1, scale: 0.86, fromWave: 1, behavior: 'runner', armor: 0,
    desc: 'Bronze dune beetles flooding sandstone canyons in tight waves.',
  },
  {
    id: 'dune_pharaoh', name: 'Goblin Pharaoh', hp: 2950, speed: 54, reward: 110,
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
// META_UPGRADES — 34 permanent upgrades bought with Fangs earned win or lose.
// Preserves all 14 legacy IDs + 11 weapon unlocks + 12 effect/roguelike upgrades.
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
    desc: 'Unlock the Tidal Sweeper on every map forever.', perLevel: { 'unlockWeapon:hydro_jet': 1 },
  },
  {
    id: 'unlock_torpedo', name: 'Depth Torpedo', max: 1, baseCost: 95, growth: 1,
    desc: 'Unlock the Depth Torpedo on every map forever.', perLevel: { 'unlockWeapon:torpedo': 1 },
  },
  {
    id: 'unlock_magma', name: 'Magma Lobber', max: 1, baseCost: 110, growth: 1,
    desc: 'Unlock the Magma Lobber on every map forever.', perLevel: { 'unlockWeapon:magma': 1 },
  },
  {
    id: 'unlock_flak', name: 'Iron Flak', max: 1, baseCost: 75, growth: 1,
    desc: 'Unlock the Iron Flak tracking cannon forever.', perLevel: { 'unlockWeapon:flak': 1 },
  },
  {
    id: 'unlock_blowdart', name: 'Venom Spitter', max: 1, baseCost: 45, growth: 1,
    desc: 'Unlock the Venom Spitter on every map forever.', perLevel: { 'unlockWeapon:blowdart': 1 },
  },
  {
    id: 'unlock_cryo', name: 'Glacier Lance', max: 1, baseCost: 95, growth: 1,
    desc: 'Unlock the Glacier Lance on every map forever.', perLevel: { 'unlockWeapon:cryo_lance': 1 },
  },
  {
    id: 'unlock_scatter', name: 'Dune Scattergun', max: 1, baseCost: 60, growth: 1,
    desc: 'Unlock the Dune Scattergun on every map forever.', perLevel: { 'unlockWeapon:scatter': 1 },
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
    id: 'war_garrisons', name: 'War Garrisons', max: 5, baseCost: 55, growth: 1.75,
    desc: '+1 starting weapon spot on every run.', perLevel: { startSpots: 1 },
  },
  {
    id: 'starting_arsenal', name: 'Starting Arsenal', max: 2, baseCost: 110, growth: 2.0,
    desc: 'Start runs with +1 extra weapon type.', perLevel: { startWeapons: 1 },
  },
  {
    id: 'draft_rerolls', name: 'Draft Rerolls', max: 3, baseCost: 70, growth: 1.8,
    desc: '+1 free draft reroll per run.', perLevel: { draftRerolls: 1 },
  },
  {
    id: 'soul_harvester', name: 'Soul Harvester', max: 6, baseCost: 45, growth: 1.55,
    desc: 'Earn +15% more Fangs from every run, win or lose.', perLevel: { metaPct: 15 },
  },

  // Expansion mastery upgrades (10)
  {
    id: 'biome_mastery', name: 'Map Mastery', max: 5, baseCost: 50, growth: 1.6,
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
 * Plan one raid (scales indefinitely — no campaign wave cap).
 */
export function wavePlan(map, raid) {
  const m = resolveMap(map);
  const tier = DIFF_TIER[m.difficulty] ?? 0;
  const r = Math.max(1, Math.floor(raid) || 1);

  // Jam-packed river hordes: ~3.5x bodies vs the old trickle, each far weaker
  // and worth far less, so total raid HP pool and coin income stay in the
  // same band while the channel visually fills shoulder-to-shoulder.
  const total = Math.min(90000, Math.round(3400 * Math.pow(1.27, r - 1) * (1 + tier * 0.12)));
  const interval = 0.0028; // per-goblin spawn pacing; packs stream continuously
  const hpMul = (0.032 + (r - 1) * 0.020 + Math.max(0, r - 4) ** 2 * 0.010) * (1 + tier * 0.3);
  const rewardMul = 0.039;
  const speedMul = Math.min(2.0, 1.38 + (r - 1) * 0.03 + tier * 0.02);
  const armorBonus = Math.floor(Math.max(0, r - 3) / 2) + Math.floor(tier / 2);
  const eliteChance = r < 3 ? 0 : Math.min(0.35, 0.05 + (r - 3) * 0.025 + tier * 0.015);

  const boss = r % 5 === 0 ? Math.min(4, Math.floor(r / 5)) : 0;
  const bossHpMul = (0.85 + (r - 1) * 0.28 + Math.max(0, r - 4) ** 2 * 0.14) * (1 + tier * 0.3) * (1 + Math.max(0, Math.floor(r / 5) - 1) * 0.45);
  const bossId = m.bossId || 'grave_king';

  const mixTable = BIOME_MIX[m.biome] || BIOME_MIX.graveyard;
  const effectiveWave = r + tier * 2;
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

  return { total, interval, mix, hpMul, bossHpMul, rewardMul, speedMul, armorBonus, eliteChance, boss, bossId };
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
  streakBonuses: { 250: 15, 500: 25, 1000: 45, 2000: 65, 3500: 90 },
  streakRepeatStart: 3500,
  streakRepeatEvery: 1500,
  streakRepeatBonus: 65,
  waveFangsBase: 8,
  waveFangsPerWave: 3,
  victoryFangs: 75,
  lossFangsBase: 14,
  lossFangsPerWave: 6,
  lossFangsPerKill: 0.12,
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
// RUN_CONFIG — core roguelike run parameters
// ---------------------------------------------------------------------------

export const RUN_CONFIG = {
  startWeapons: ['ballista', 'cannon'],
  startAbilities: ['missile'],
  startSpots: 5,
  maxSpotsCap: 24,
  startRerolls: 1,
  skipCoinsBase: 60,
  skipCoinsPerRaid: 15,
  maxAliveEnemies: 3400,
};

// ---------------------------------------------------------------------------
// RELICS — 14 build-defining roguelike relics (RUN_PERKS kept as alias)
// ---------------------------------------------------------------------------

export const RELICS = [
  { id: 'chain_spark', name: 'Arc Coil', icon: 'lightning', tag: 'OFFENSE', desc: 'Every 4th turret hit arcs lightning to 1 nearby foe for 55% damage.', fx: { chainSpark: 1 } },
  { id: 'volatile_burn', name: 'Pyre Ash', icon: 'flame', tag: 'OFFENSE', desc: 'Burning foes explode on death for AoE fire damage.', fx: { volatileBurn: 1 } },
  { id: 'necro_banner', name: 'Goblin Banner', icon: 'banner', tag: 'TACTICS', desc: 'Every 6th kill raises an allied goblin marching back to burst.', fx: { necroBanner: 1 } },
  { id: 'cliff_ricochet', name: 'Cliff Ricochet', icon: 'ricochet', tag: 'OFFENSE', desc: 'Projectiles ricochet off mesa walls once for +20% damage.', fx: { cliffRicochet: 1 } },
  { id: 'blood_ledger', name: 'Blood Ledger', icon: 'ledger', tag: 'ECONOMY', desc: '+45% coins from kills & clears, but leaks deal +1 Keep damage.', fx: { coinPct: 0.45, bloodLedger: 1 } },
  { id: 'frost_shatter', name: 'Rime Shatter', icon: 'frost', tag: 'OFFENSE', desc: 'Slowed or stunned enemies take +35% damage from all hits.', fx: { frostShatter: 1 } },
  { id: 'executioner', name: "Headsman's Mark", icon: 'skull', tag: 'OFFENSE', desc: 'Elites and bosses below 50% HP take +45% damage.', fx: { executioner: 1 } },
  { id: 'gold_interest', name: 'Iron Vault', icon: 'coin', tag: 'ECONOMY', desc: 'Earn +8% extra interest on unspent coins after every raid.', fx: { interestPct: 0.08 } },
  { id: 'lucky_dice', name: 'Goblin Dice', icon: 'dice', tag: 'TACTICS', desc: '+1 draft reroll per run and +10% crit chance.', fx: { draftRerolls: 1, critChancePct: 0.10 } },
  { id: 'vampiric_keep', name: 'Siphon Gate', icon: 'heart', tag: 'DEFENSE', desc: 'Every 120 kills restores +1 Keep HP (up to max).', fx: { vampiricKeep: 1 } },
  { id: 'overcharge_bolts', name: 'Overcharge Bolts', icon: 'bolt', tag: 'OFFENSE', desc: 'All turrets deal +22% damage and ignore +1 enemy armor.', fx: { damagePct: 0.22, armorPen: 1 } },
  { id: 'rapid_gears', name: 'Rapid Gears', icon: 'gear', tag: 'OFFENSE', desc: 'All turrets fire +18% faster.', fx: { ratePct: 0.18 } },
  { id: 'long_optics', name: 'Brass Optics', icon: 'optics', tag: 'TACTICS', desc: 'All turrets gain +15% range and +12% blast radius.', fx: { rangePct: 0.15, aoePct: 0.12 } },
  { id: 'ability_surge', name: 'Relic Surge', icon: 'surge', tag: 'TACTICS', desc: 'Abilities recharge 22% faster and deal +25% damage.', fx: { abilityCdPct: 0.22, abilityDmgPct: 0.25 } },
];

export const RUN_PERKS = RELICS;

// ---------------------------------------------------------------------------
// DRAFT GENERATOR — 3 distinct roguelike reward cards after every raid clear
// ---------------------------------------------------------------------------

const DRAFT_COLORS = {
  new_weapon: '#57a85d',
  add_spot: '#e8b84b',
  weapon_upgrade: '#4f94b8',
  relic: '#b8764a',
  ability: '#7d6bb3',
  economy: '#c9a24b',
};

const EPIC_RELICS = new Set([
  'necro_banner', 'cliff_ricochet', 'chain_spark', 'volatile_burn', 'executioner', 'blood_ledger',
]);

function pickWeightedEntry(entries, rng) {
  if (!entries.length) return null;
  let total = 0;
  for (let i = 0; i < entries.length; i++) total += Math.max(0.01, entries[i].weight || 1);
  let roll = rng() * total;
  for (let i = 0; i < entries.length; i++) {
    roll -= Math.max(0.01, entries[i].weight || 1);
    if (roll <= 0) return entries[i];
  }
  return entries[entries.length - 1];
}

function buildSpotCard(amount, rarity) {
  return {
    card: {
      id: `add_spot_${amount}`,
      category: 'add_spot',
      tag: 'SPOT',
      title: `+${amount} Weapon Spot${amount > 1 ? 's' : ''}`,
      subtitle: amount > 1 ? 'Major Expansion' : 'Expansion',
      desc: `Place up to ${amount} more turret${amount > 1 ? 's' : ''} on cliff edges this run.`,
      rarity,
      iconKey: 'spot',
      color: DRAFT_COLORS.add_spot,
      payload: { amount },
    },
    weight: amount > 1 ? 1.4 : 2.1,
    immediate: true,
  };
}

export function generateDraftChoices(ctx = {}) {
  const rng = typeof ctx.rand === 'function' ? ctx.rand : Math.random;
  const raid = Math.max(1, Math.floor(ctx.raid) || 1);
  const mapObj = resolveMap(ctx.map);
  const mapBiome = mapObj?.biome || 'graveyard';
  const maxSpotsCap = ctx.maxSpotsCap || RUN_CONFIG.maxSpotsCap;
  const maxSpots = ctx.maxSpots ?? RUN_CONFIG.startSpots;
  const remainingSpots = Math.max(0, maxSpotsCap - maxSpots);
  const ownedWeapons = new Set(ctx.ownedWeapons || RUN_CONFIG.startWeapons);
  const ownedAbilities = new Set(ctx.ownedAbilities || RUN_CONFIG.startAbilities);
  const ownedRelics = new Set(ctx.ownedRelics || []);
  const prevIds = new Set(ctx.prevCardIds || []);
  const turretCounts = ctx.turretCounts || {};

  const pool = [];
  const weaponEntries = [];
  let spotOneEntry = null;
  const spotEntries = [];

  // 1. New unowned weapons (biome-matching weighted higher)
  for (const w of WEAPONS) {
    if (ownedWeapons.has(w.id)) continue;
    const weight = w.biome === mapBiome ? 3.0 : (w.biome === null ? 1.6 : 1.0);
    const entry = {
      card: {
        id: `new_weapon_${w.id}`,
        category: 'new_weapon',
        tag: 'WEAPON',
        title: w.name,
        subtitle: `${w.cost}c · ${w.biome ? w.biome.toUpperCase() : 'CORE'}`,
        desc: w.desc,
        rarity: w.cost >= 95 ? 'rare' : 'common',
        iconKey: w.id,
        color: DRAFT_COLORS.new_weapon,
        payload: { weaponId: w.id },
      },
      weight,
      immediate: false,
    };
    weaponEntries.push(entry);
    pool.push(entry);
  }

  // 2. Shared spot expansion (never offered at or above maxSpotsCap)
  if (remainingSpots > 0) {
    spotOneEntry = buildSpotCard(1, 'common');
    spotEntries.push(spotOneEntry);
    pool.push(spotOneEntry);
    if (raid >= 4 && remainingSpots >= 2) {
      const spotTwoEntry = buildSpotCard(2, 'rare');
      spotEntries.push(spotTwoEntry);
      pool.push(spotTwoEntry);
    }
  }

  // 3. Weapon upgrades for owned weapons (cap+rate / free level-up all / type mod)
  for (const wid of ownedWeapons) {
    const w = WEAPONS.find((item) => item.id === wid);
    if (!w) continue;
    const placed = turretCounts[wid] || 0;

    pool.push({
      card: {
        id: `upg_cap_${wid}`,
        category: 'weapon_upgrade',
        tag: 'UPGRADE',
        title: `${w.shortName} Garrison`,
        subtitle: '+1 Cap · +12% Rate',
        desc: `Raise ${w.name} cap by +1 and boost fire rate +12%.`,
        rarity: 'common',
        iconKey: wid,
        color: DRAFT_COLORS.weapon_upgrade,
        payload: { weaponId: wid, addCap: 1, mod: { rateMul: 1.12 } },
      },
      weight: 1.25,
      immediate: true,
    });

    if (placed > 0) {
      pool.push({
        card: {
          id: `upg_lvl_${wid}`,
          category: 'weapon_upgrade',
          tag: 'UPGRADE',
          title: `${w.shortName} Promotion`,
          subtitle: `${placed} Placed +1 Lv`,
          desc: `Upgrade every placed ${w.name} by +1 level for free (max Lv 5).`,
          rarity: 'rare',
          iconKey: wid,
          color: DRAFT_COLORS.weapon_upgrade,
          payload: { weaponId: wid, levelUpAll: 1 },
        },
        weight: 1.85,
        immediate: true,
      });
    }

    let mod;
    let subtitle;
    let desc;
    if (w.aoe > 0) {
      mod = { dmgMul: 1.18, splash: 1.18 };
      subtitle = '+18% DMG · +18% Blast';
      desc = `Enhance ${w.name} with +18% damage and +18% blast radius.`;
    } else if (w.chain > 0) {
      mod = { dmgMul: 1.15, chain: 1 };
      subtitle = '+15% DMG · +1 Chain';
      desc = `Enhance ${w.name} with +15% damage and +1 chain jump.`;
    } else if (w.slow > 0) {
      mod = { rateMul: 1.15, slow: 0.08 };
      subtitle = '+15% Rate · +8% Slow';
      desc = `Enhance ${w.name} with +15% fire rate and +8% deeper slow.`;
    } else {
      mod = { dmgMul: 1.24, rateMul: 1.08 };
      subtitle = '+24% DMG · +8% Rate';
      desc = `Enhance ${w.name} with +24% damage and +8% fire rate.`;
    }
    pool.push({
      card: {
        id: `upg_mod_${wid}`,
        category: 'weapon_upgrade',
        tag: 'UPGRADE',
        title: `${w.shortName} Retrofit`,
        subtitle,
        desc,
        rarity: 'rare',
        iconKey: wid,
        color: DRAFT_COLORS.weapon_upgrade,
        payload: { weaponId: wid, mod },
      },
      weight: placed > 0 ? 1.55 : 0.95,
      immediate: true,
    });
  }

  // 4. Relics (never offer already owned relics)
  for (const r of RELICS) {
    if (ownedRelics.has(r.id)) continue;
    pool.push({
      card: {
        id: `relic_${r.id}`,
        category: 'relic',
        tag: 'RELIC',
        title: r.name,
        subtitle: r.tag,
        desc: r.desc,
        rarity: EPIC_RELICS.has(r.id) ? 'epic' : 'rare',
        iconKey: r.icon,
        color: DRAFT_COLORS.relic,
        payload: { relicId: r.id },
      },
      weight: 1.6,
      immediate: true,
    });
  }

  // 5. Abilities (unlock new or upgrade existing)
  for (const a of ABILITIES) {
    if (!ownedAbilities.has(a.id)) {
      pool.push({
        card: {
          id: `abil_unlock_${a.id}`,
          category: 'ability',
          tag: 'ABILITY',
          title: a.name,
          subtitle: 'New Ability',
          desc: a.desc,
          rarity: 'rare',
          iconKey: a.kind,
          color: DRAFT_COLORS.ability,
          payload: { abilityId: a.id, unlock: true },
        },
        weight: raid >= 2 ? 1.7 : 0.9,
        immediate: true,
      });
    } else {
      pool.push({
        card: {
          id: `abil_upg_${a.id}`,
          category: 'ability',
          tag: 'ABILITY',
          title: `${a.name} +`,
          subtitle: '-20% CD · +25% DMG',
          desc: `Upgrade ${a.name}: 20% faster recharge and +25% damage.`,
          rarity: 'common',
          iconKey: a.kind,
          color: DRAFT_COLORS.ability,
          payload: { abilityId: a.id, cdPct: 0.20, dmgPct: 0.25 },
        },
        weight: 0.95,
        immediate: true,
      });
    }
  }

  // 6. Economy cards (max 1 per draft)
  const coinAmt = 110 + raid * 25;
  pool.push({
    card: {
      id: 'econ_coins',
      category: 'economy',
      tag: 'ECONOMY',
      title: 'War Chest',
      subtitle: `+${coinAmt} Coins`,
      desc: `Claim ${coinAmt} coins immediately for builds and upgrades.`,
      rarity: 'common',
      iconKey: 'coin',
      color: DRAFT_COLORS.economy,
      payload: { coins: coinAmt },
    },
    weight: 1.15,
    immediate: true,
  });

  pool.push({
    card: {
      id: 'econ_keep',
      category: 'economy',
      tag: 'ECONOMY',
      title: 'Masonry Crew',
      subtitle: '+2 Max HP · Heal 5',
      desc: 'Fortify the Keep: +2 max HP and repair 5 HP immediately.',
      rarity: 'common',
      iconKey: 'heart',
      color: DRAFT_COLORS.economy,
      payload: { heal: 5, maxHp: 2 },
    },
    weight: 0.95,
    immediate: true,
  });

  const surgeCoins = 75 + raid * 15;
  pool.push({
    card: {
      id: 'econ_surge',
      category: 'economy',
      tag: 'ECONOMY',
      title: 'Arcane Cache',
      subtitle: `+${surgeCoins}c · Reset CDs`,
      desc: `Gain ${surgeCoins} coins and recharge all active abilities now.`,
      rarity: 'rare',
      iconKey: 'surge',
      color: DRAFT_COLORS.economy,
      payload: { coins: surgeCoins, chargeAbilities: true },
    },
    weight: 0.85,
    immediate: true,
  });

  const picked = [];
  const usedIds = new Set();
  const catCounts = {};
  const addEntry = (entry) => {
    if (!entry || usedIds.has(entry.card.id)) return false;
    picked.push(entry);
    usedIds.add(entry.card.id);
    const cat = entry.card.category;
    catCounts[cat] = (catCounts[cat] || 0) + 1;
    return true;
  };

  const candidatesFor = (list, allowPrev, allowDupCat, limitRepeatCats = true) =>
    list.filter((e) => {
      const { id, category } = e.card;
      if (usedIds.has(id)) return false;
      if (category === 'economy' && (catCounts.economy || 0) >= 1) return false;
      if (category === 'add_spot' && (catCounts.add_spot || 0) >= 1) return false;
      if (!allowPrev && prevIds.has(id)) return false;
      if (!allowDupCat && (catCounts[category] || 0) >= 1) return false;
      if (limitRepeatCats && category === 'new_weapon' && (catCounts.new_weapon || 0) >= 1) return false;
      return true;
    });

  // Raid 1 clear guarantees BOTH a new_weapon AND +1 Weapon Spot
  if (raid === 1) {
    if (weaponEntries.length > 0) {
      const freshWeapons = weaponEntries.filter((e) => !prevIds.has(e.card.id));
      const choice = pickWeightedEntry(freshWeapons.length ? freshWeapons : weaponEntries, rng);
      addEntry(choice);
    }
    if (spotOneEntry) addEntry(spotOneEntry);
  } else if (!ctx.seenSpotCard && raid <= 3 && spotEntries.length > 0) {
    const freshSpots = spotEntries.filter((e) => !prevIds.has(e.card.id));
    const choice = pickWeightedEntry(freshSpots.length ? freshSpots : spotEntries, rng);
    addEntry(choice);
  }

  // Fill remaining slots up to 3 respecting uniqueness, reroll avoidance & category variety
  const tiers = [
    [false, false, true],
    [false, true, true],
    [false, true, false],
    [true, false, true],
    [true, true, true],
    [true, true, false],
  ];
  while (picked.length < 3) {
    let added = false;
    for (const [allowPrev, allowDupCat, limitRepeat] of tiers) {
      const avail = candidatesFor(pool, allowPrev, allowDupCat, limitRepeat);
      if (avail.length > 0) {
        addEntry(pickWeightedEntry(avail, rng));
        added = true;
        break;
      }
    }
    if (!added) break;
  }

  // Ensure at least 1 card is immediately usable right now
  if (picked.length > 0 && !picked.some((e) => e.immediate)) {
    const immPool = pool.filter(
      (e) => e.immediate && !usedIds.has(e.card.id)
        && (e.card.category !== 'economy' || (catCounts.economy || 0) < 1)
        && (e.card.category !== 'add_spot' || (catCounts.add_spot || 0) < 1)
    );
    const immFresh = immPool.filter((e) => !prevIds.has(e.card.id));
    const replacement = pickWeightedEntry(immFresh.length ? immFresh : immPool, rng);
    if (replacement) picked[picked.length - 1] = replacement;
  }

  // Shuffle presentation order using rng
  for (let i = picked.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = picked[i];
    picked[i] = picked[j];
    picked[j] = tmp;
  }

  return picked.map((e) => e.card);
}
